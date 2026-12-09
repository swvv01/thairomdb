import { Location } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Patch, SystemMaster, Translator } from '../models/patch.models';
import { PatchRepository } from '../repositories/patch.repository';
import { SystemRepository } from '../repositories/system.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import {
  GeminiModelOption,
  ModToolDiffCard,
  ModToolScannerError,
  ModToolScannerService,
  PREFILL_DONE_STORAGE_KEY,
  TranslatorScanLog,
  diffScannedGames
} from '../services/mod-tool-scanner.service';
import { StatusMessageService } from '../shared/status-message.service';

type ResultTab = 'all' | 'new' | 'update' | 'hidden';

@Component({
  selector: 'app-admin-mod-tool-scanner-page',
  standalone: true,
  imports: [],
  templateUrl: './admin-mod-tool-scanner-page.component.html',
  styleUrl: './admin-mod-tool-scanner-page.component.css'
})
export class AdminModToolScannerPageComponent {
  private readonly scanner = inject(ModToolScannerService);
  private readonly translatorRepo = inject(TranslatorRepository);
  private readonly systemRepo = inject(SystemRepository);
  private readonly patchRepo = inject(PatchRepository);
  private readonly status = inject(StatusMessageService);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  protected readonly translators = signal<Translator[]>([]);
  protected readonly systems = signal<SystemMaster[]>([]);
  protected readonly disabledTeamShortNames = signal<string[]>(this.scanner.getDisabledTeamShortNames());
  protected readonly modToolTranslators = computed(() =>
    [...this.translators()]
      .filter((t) => {
        const profile = this.scanner.findTranslatorProfile(t);
        if (!profile) return false;
        return Boolean((profile.scanUrl ?? t.modTool)?.trim());
      })
      .sort((a, b) => a.shortName.localeCompare(b.shortName, 'th', { sensitivity: 'base' }))
  );
  protected readonly enabledModToolTranslators = computed(() =>
    this.modToolTranslators().filter((t) => this.isTeamEnabled(t))
  );

  protected readonly apiKey = signal(this.scanner.getSavedApiKey());
  protected readonly showApiKey = signal(false);
  protected readonly models = signal<GeminiModelOption[]>(this.scanner.getSavedModels());
  protected readonly selectedModel = signal(this.scanner.getSelectedModel());
  protected readonly loadingModels = signal(false);
  protected readonly selectedTranslatorId = signal('all');
  protected readonly translatorSearchText = signal<string | null>(null);
  protected readonly translatorAutocompleteOpen = signal(false);
  protected readonly maxContentChars = signal(this.scanner.getMaxContentChars());
  protected readonly maxGames = signal(this.scanner.getMaxGames());
  protected readonly forceRescan = signal(false);

  protected readonly scanning = signal(false);
  protected readonly scanStatusText = signal('');
  protected readonly scanProgress = signal({ done: 0, total: 0 });
  protected readonly scanProgressPercent = computed(() => {
    const { done, total } = this.scanProgress();
    return total > 0 ? Math.round((done / total) * 100) : 0;
  });

  protected readonly cards = signal<ModToolDiffCard[]>([]);
  protected readonly translatorHashes = signal<Record<string, string>>({});
  protected readonly translatorLogs = signal<Record<string, TranslatorScanLog>>({});
  protected readonly hiddenKeys = signal<string[]>([]);
  protected readonly openedKeys = signal<string[]>([]);
  protected readonly completedKeys = signal<string[]>([]);
  protected readonly lastScannedAt = signal<string | null>(null);

  protected readonly logsExpanded = signal(false);
  protected readonly activeTab = signal<ResultTab>('all');
  protected readonly updatingKey = signal<string | null>(null);
  protected readonly promptsByTranslator = signal<Record<string, string>>({});
  protected readonly viewingPrompt = signal<{ translatorName: string; prompt: string } | null>(null);

  private readonly previewObjectUrls = new Map<string, string>();
  private readonly previewFailed = new Set<string>();
  private readonly previewLoading = new Set<string>();
  private scanAbortController: AbortController | null = null;

  protected readonly logEntries = computed(() =>
    Object.values(this.translatorLogs()).sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))
  );

  protected readonly selectedTranslatorLabel = computed(() => {
    const id = this.selectedTranslatorId();
    const list = this.modToolTranslators();
    const enabledCount = this.enabledModToolTranslators().length;
    if (id === 'all') {
      return `ทุกทีมที่รองรับ (${enabledCount} ทีม)`;
    }
    const found = list.find((t) => t.id === id);
    return found ? `${found.shortName} - ${found.name}` : `ทุกทีมที่รองรับ (${enabledCount} ทีม)`;
  });

  protected readonly translatorInputValue = computed(() =>
    this.translatorSearchText() ?? this.selectedTranslatorLabel()
  );

  protected readonly filteredModToolTranslators = computed(() => {
    const list = this.modToolTranslators();
    const query = (this.translatorSearchText() ?? '').trim().toLocaleLowerCase('th');
    if (!query || query.startsWith('ทุกทีมที่รองรับ')) {
      return list;
    }
    return list.filter((t) => `${t.shortName} ${t.name}`.toLocaleLowerCase('th').includes(query));
  });

  protected readonly counts = computed(() => {
    const hiddenSet = new Set(this.hiddenKeys());
    const allCards = this.cards();
    const visible = allCards.filter((c) => !hiddenSet.has(c.key));
    return {
      all: visible.length,
      new: visible.filter((c) => c.kind === 'new').length,
      update: visible.filter((c) => c.kind === 'update').length,
      hidden: allCards.filter((c) => hiddenSet.has(c.key)).length
    };
  });

  protected readonly filteredCards = computed(() => {
    const tab = this.activeTab();
    const hiddenSet = new Set(this.hiddenKeys());
    const allCards = this.cards();
    if (tab === 'hidden') return allCards.filter((c) => hiddenSet.has(c.key));
    const visible = allCards.filter((c) => !hiddenSet.has(c.key));
    if (tab === 'new') return visible.filter((c) => c.kind === 'new');
    if (tab === 'update') return visible.filter((c) => c.kind === 'update');
    return visible;
  });

  constructor() {
    const saved = this.scanner.loadScanState();
    this.cards.set(saved.cards);
    this.translatorHashes.set(saved.translatorHashes);
    this.translatorLogs.set(saved.translatorLogs);
    this.hiddenKeys.set(saved.hiddenKeys);
    this.openedKeys.set(saved.openedKeys);
    this.completedKeys.set(saved.completedKeys);
    this.lastScannedAt.set(saved.lastScannedAt);

    this.translatorRepo.watchAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((rows) => {
      this.translators.set(rows);
    });
    this.systemRepo.watchAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((rows) => {
      this.systems.set(rows);
    });

    this.destroyRef.onDestroy(() => {
      this.scanAbortController?.abort();
      this.revokeAllPreviewUrls();
    });
  }

  @HostListener('window:storage', ['$event'])
  protected onStorageEvent(event: StorageEvent): void {
    if (event.key !== PREFILL_DONE_STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as { cardKey?: string };
      if (!parsed.cardKey) return;
      if (!this.completedKeys().includes(parsed.cardKey)) {
        this.completedKeys.update((keys) => [...keys, parsed.cardKey!]);
        this.persistState();
      }
    } catch {
      // ignore invalid storage payload
    }
  }

  protected onApiKeyChange(value: string): void {
    this.apiKey.set(value);
    this.scanner.saveApiKey(value);
  }

  protected clearApiKey(): void {
    this.apiKey.set('');
    this.scanner.saveApiKey('');
    this.status.show('ล้าง Gemini API Key แล้ว (จะใช้คีย์หลักจาก Worker)', 'info');
  }

  protected toggleShowApiKey(): void {
    this.showApiKey.update((v) => !v);
  }

  protected onModelChange(modelId: string): void {
    this.selectedModel.set(modelId);
    this.scanner.saveSelectedModel(modelId);
  }

  protected openTranslatorAutocomplete(event: FocusEvent): void {
    this.translatorAutocompleteOpen.set(true);
    (event.target as HTMLInputElement).select();
  }

  protected onTranslatorSearchInput(value: string): void {
    this.translatorSearchText.set(value);
    this.translatorAutocompleteOpen.set(true);
  }

  protected selectAllTranslators(): void {
    this.selectedTranslatorId.set('all');
    this.translatorSearchText.set(null);
    this.translatorAutocompleteOpen.set(false);
  }

  protected selectTranslator(translator: Translator): void {
    this.selectedTranslatorId.set(translator.id);
    this.translatorSearchText.set(null);
    this.translatorAutocompleteOpen.set(false);
  }

  @HostListener('document:click')
  protected closeTranslatorAutocomplete(): void {
    if (this.translatorAutocompleteOpen() || this.translatorSearchText() !== null) {
      this.translatorAutocompleteOpen.set(false);
      this.translatorSearchText.set(null);
    }
  }

  protected onMaxContentCharsChange(rawValue: string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val) || val < 0) return;
    this.maxContentChars.set(val);
    this.scanner.saveMaxContentChars(val);
  }

  protected onMaxGamesChange(rawValue: string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val) || val < 0) return;
    this.maxGames.set(val);
    this.scanner.saveMaxGames(val);
  }

  protected async refreshModels(): Promise<void> {
    if (this.loadingModels() || this.scanning()) return;
    this.loadingModels.set(true);
    this.status.show('กำลังดึงรายชื่อโมเดล Gemini...');
    try {
      const fetched = await this.scanner.fetchGeminiModels(this.apiKey());
      if (fetched.length === 0) {
        this.status.show('ไม่พบโมเดลที่รองรับ generateContent', 'error');
        return;
      }
      this.models.set(fetched);
      this.scanner.saveModels(fetched);
      if (!fetched.some((m) => m.id === this.selectedModel())) {
        this.onModelChange(fetched[0].id);
      }
      this.status.show(`ดึงรายชื่อโมเดลสำเร็จ (${fetched.length} โมเดล)`, 'success');
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถดึงรายชื่อโมเดลได้', 'error');
    } finally {
      this.loadingModels.set(false);
    }
  }

  protected isTeamEnabled(translator: Translator): boolean {
    const profile = this.scanner.findTranslatorProfile(translator);
    if (!profile || profile.enabled === false) return false;
    return !this.disabledTeamShortNames().includes(translator.shortName.trim().toLowerCase());
  }

  protected toggleTeamEnabled(translator: Translator, event: Event): void {
    event.stopPropagation();
    const key = translator.shortName.trim().toLowerCase();
    const next = this.disabledTeamShortNames().includes(key)
      ? this.disabledTeamShortNames().filter((item) => item !== key)
      : [...this.disabledTeamShortNames(), key];
    this.disabledTeamShortNames.set(next);
    this.scanner.saveDisabledTeamShortNames(next);
  }

  protected async startScan(): Promise<void> {
    if (this.scanning()) return;
    const targetId = this.selectedTranslatorId();
    const targets = targetId === 'all'
      ? this.enabledModToolTranslators()
      : this.modToolTranslators().filter((t) => t.id === targetId);
    await this.runScanForTargets(targets);
  }

  protected async rescanSingleTranslator(translatorId: string): Promise<void> {
    if (this.scanning()) return;
    const targets = this.modToolTranslators().filter((t) => t.id === translatorId);
    await this.runScanForTargets(targets);
  }

  protected cancelScan(): void {
    this.scanAbortController?.abort();
  }

  private async runScanForTargets(targets: Translator[]): Promise<void> {
    if (targets.length === 0) {
      this.status.show('ไม่พบทีมแปลที่มีลิงก์ Mod Tool', 'error');
      return;
    }

    this.scanning.set(true);
    this.scanProgress.set({ done: 0, total: targets.length });
    this.scanStatusText.set('กำลังโหลดข้อมูลแพตช์เดิม...');
    const controller = new AbortController();
    this.scanAbortController = controller;
    let quotaHit = false;

    try {
      const existingPatches: Patch[] = await firstValueFrom(this.patchRepo.watchAll());
      const systemNames = this.systems().map((s) => s.shortName).filter(Boolean);
      const model = this.selectedModel();
      const customKey = this.apiKey();

      for (let i = 0; i < targets.length; i++) {
        if (controller.signal.aborted) break;
        const translator = targets[i];
        this.scanStatusText.set(`กำลังสแกน ${translator.shortName} - ${translator.name}...`);

        const profile = this.scanner.findTranslatorProfile(translator);
        const targetUrl = (profile?.scanUrl ?? translator.modTool ?? '').trim();
        const prevHash = this.forceRescan() ? undefined : this.translatorHashes()[translator.id];
        try {
          const res = await this.scanner.scanTranslatorModTool(
            {
              url: targetUrl,
              translatorName: `${translator.shortName} - ${translator.name}`,
              systems: systemNames,
              previousHash: prevHash,
              model,
              maxContentChars: profile?.maxContentChars ?? this.maxContentChars(),
              maxGames: profile?.maxGames ?? this.maxGames(),
              sortBy: profile?.sortBy,
              sortDirection: profile?.sortDirection,
              includeFields: profile?.includeFields
            },
            customKey,
            controller.signal
          );

          if (res.hash) {
            this.translatorHashes.update((h) => ({ ...h, [translator.id]: res.hash }));
          }

          const nowIso = new Date().toISOString();
          if (res.unchanged) {
            this.translatorLogs.update((logs) => ({
              ...logs,
              [translator.id]: {
                translatorId: translator.id,
                translatorName: `${translator.shortName} - ${translator.name}`,
                status: 'unchanged',
                message: 'หน้าเว็บไม่เปลี่ยนแปลง (ข้ามการเรียก AI)',
                gameCount: 0,
                newCount: 0,
                updateCount: 0,
                scannedAt: nowIso
              }
            }));
          } else {
            if (res.prompt) {
              this.promptsByTranslator.update((map) => ({ ...map, [translator.id]: res.prompt! }));
            }
            const newCards = diffScannedGames(translator, res.games, existingPatches);
            this.replaceCardsForTranslator(translator.id, newCards);
            const newCount = newCards.filter((c) => c.kind === 'new').length;
            const updateCount = newCards.filter((c) => c.kind === 'update').length;
            this.translatorLogs.update((logs) => ({
              ...logs,
              [translator.id]: {
                translatorId: translator.id,
                translatorName: `${translator.shortName} - ${translator.name}`,
                status: 'ok',
                message: `พบ ${res.games.length} เกม (ใหม่ ${newCount} / อัปเดต ${updateCount})`,
                gameCount: res.games.length,
                newCount,
                updateCount,
                scannedAt: nowIso
              }
            }));
          }
          this.lastScannedAt.set(nowIso);
          this.persistState();
        } catch (error) {
          if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
            break;
          }
          const nowIso = new Date().toISOString();
          const isQuota = error instanceof ModToolScannerError && error.isQuotaExceeded;
          if (error instanceof ModToolScannerError && error.prompt) {
            this.promptsByTranslator.update((map) => ({ ...map, [translator.id]: error.prompt! }));
          }
          const message = error instanceof Error ? error.message : 'สแกนไม่สำเร็จ';
          this.translatorLogs.update((logs) => ({
            ...logs,
            [translator.id]: {
              translatorId: translator.id,
              translatorName: `${translator.shortName} - ${translator.name}`,
              status: isQuota ? 'quota' : 'error',
              message,
              gameCount: 0,
              newCount: 0,
              updateCount: 0,
              scannedAt: nowIso
            }
          }));
          this.persistState();

          if (isQuota) {
            quotaHit = true;
            this.status.show('โควต้า Gemini API เต็ม (429) - หยุดสแกนชั่วคราว กรุณาสลับโมเดลหรือเปลี่ยน API Key', 'error');
            break;
          }
        }

        this.scanProgress.set({ done: i + 1, total: targets.length });
      }

      if (controller.signal.aborted) {
        this.status.show('ยกเลิกการสแกนแล้ว', 'info');
      } else if (!quotaHit) {
        this.status.show('สแกน Mod Tool เสร็จสิ้น', 'success');
      }
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถเริ่มสแกนได้', 'error');
    } finally {
      this.scanAbortController = null;
      this.scanning.set(false);
    }
  }

  private replaceCardsForTranslator(translatorId: string, nextCards: ModToolDiffCard[]): void {
    this.cards.update((current) => [
      ...current.filter((c) => c.translatorId !== translatorId),
      ...nextCards
    ]);
  }

  protected openAddTab(card: ModToolDiffCard): void {
    const token = this.scanner.savePrefill({
      cardKey: card.key,
      translatorId: card.translatorId,
      gameTitle: card.gameTitle,
      system: card.system,
      patchVersion: card.patchVersion,
      coverUrl: card.coverUrl || undefined,
      haveUpdateFlag: false
    });
    this.markOpened(card.key);
    const url = this.location.prepareExternalUrl(`/add?prefill=${encodeURIComponent(token)}`);
    window.open(url, '_blank');
  }

  protected openUpdateTab(card: ModToolDiffCard): void {
    if (!card.existingPatchId) return;
    const token = this.scanner.savePrefill({
      cardKey: card.key,
      translatorId: card.translatorId,
      gameTitle: card.gameTitle,
      system: card.system,
      patchVersion: (card.editablePatchVersion ?? card.patchVersion).trim(),
      haveUpdateFlag: true
    });
    this.markOpened(card.key);
    const url = this.location.prepareExternalUrl(`/add/${encodeURIComponent(card.existingPatchId)}?prefill=${encodeURIComponent(token)}`);
    window.open(url, '_blank');
  }

  protected async quickUpdate(card: ModToolDiffCard): Promise<void> {
    if (!card.existingPatchId || this.updatingKey()) return;
    const nextVersion = (card.editablePatchVersion ?? card.patchVersion).trim();
    if (!nextVersion) {
      this.status.show('กรุณาระบุ Patch Version ก่อนอัปเดต', 'error');
      return;
    }

    this.updatingKey.set(card.key);
    this.status.show('กำลังอัปเดตเวอร์ชัน…');
    try {
      await this.patchRepo.quickUpdateVersion(
        card.existingPatchId,
        nextVersion,
        new Date().toISOString(),
        true
      );
      if (!this.completedKeys().includes(card.key)) {
        this.completedKeys.update((keys) => [...keys, card.key]);
      }
      this.persistState();
      this.status.show('อัปเดตเวอร์ชันสำเร็จ', 'success');
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถอัปเดตเวอร์ชันได้', 'error');
    } finally {
      this.updatingKey.set(null);
    }
  }

  protected onEditableVersionInput(cardKey: string, value: string): void {
    this.cards.update((list) =>
      list.map((c) => (c.key === cardKey ? { ...c, editablePatchVersion: value } : c))
    );
    this.persistState();
  }

  protected hideCard(cardKey: string): void {
    if (!this.hiddenKeys().includes(cardKey)) {
      this.hiddenKeys.update((keys) => [...keys, cardKey]);
      this.persistState();
    }
  }

  protected unhideCard(cardKey: string): void {
    this.hiddenKeys.update((keys) => keys.filter((k) => k !== cardKey));
    this.persistState();
  }

  protected clearResults(): void {
    this.revokeAllPreviewUrls();
    this.cards.set([]);
    this.translatorLogs.set({});
    this.promptsByTranslator.set({});
    this.viewingPrompt.set(null);
    this.hiddenKeys.set([]);
    this.openedKeys.set([]);
    this.completedKeys.set([]);
    this.lastScannedAt.set(null);
    this.persistState();
    this.status.show('ล้างผลสแกนแล้ว', 'info');
  }

  protected hasPrompt(translatorId: string): boolean {
    return Boolean(this.promptsByTranslator()[translatorId]);
  }

  protected openPromptModal(translatorId: string, translatorName: string): void {
    const prompt = this.promptsByTranslator()[translatorId];
    if (!prompt) return;
    this.viewingPrompt.set({ translatorName, prompt });
  }

  protected closePromptModal(): void {
    this.viewingPrompt.set(null);
  }

  @HostListener('document:keydown.escape')
  protected onEscapeKey(): void {
    if (this.viewingPrompt()) {
      this.closePromptModal();
    }
  }

  protected async copyViewingPrompt(): Promise<void> {
    const current = this.viewingPrompt();
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.prompt);
      this.status.show('คัดลอก Prompt แล้ว', 'success');
    } catch {
      this.status.show('ไม่สามารถคัดลอก Prompt ได้', 'error');
    }
  }

  protected isHidden(key: string): boolean {
    return this.hiddenKeys().includes(key);
  }

  protected isOpened(key: string): boolean {
    return this.openedKeys().includes(key);
  }

  protected isCompleted(key: string): boolean {
    return this.completedKeys().includes(key);
  }

  protected getPreviewImageSrc(card: ModToolDiffCard): string | null {
    if (card.kind === 'update' && card.existingCoverUrl) {
      return card.existingCoverUrl;
    }
    if (!card.coverUrl || this.previewFailed.has(card.key)) {
      return null;
    }
    const cached = this.previewObjectUrls.get(card.key);
    if (cached) return cached;

    if (!this.previewLoading.has(card.key)) {
      this.previewLoading.add(card.key);
      void this.loadProxiedPreview(card.key, card.coverUrl);
    }
    return null;
  }

  protected onPreviewImageError(cardKey: string): void {
    this.previewFailed.add(cardKey);
  }

  private async loadProxiedPreview(cardKey: string, coverUrl: string): Promise<void> {
    try {
      const blob = await this.scanner.fetchProxiedImage(coverUrl);
      const objectUrl = URL.createObjectURL(blob);
      this.previewObjectUrls.set(cardKey, objectUrl);
      this.cdr.markForCheck();
    } catch {
      this.previewFailed.add(cardKey);
    } finally {
      this.previewLoading.delete(cardKey);
    }
  }

  private revokeAllPreviewUrls(): void {
    for (const url of this.previewObjectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.previewObjectUrls.clear();
  }

  private markOpened(cardKey: string): void {
    if (!this.openedKeys().includes(cardKey)) {
      this.openedKeys.update((keys) => [...keys, cardKey]);
      this.persistState();
    }
  }

  private persistState(): void {
    this.scanner.saveScanState({
      cards: this.cards(),
      translatorHashes: this.translatorHashes(),
      translatorLogs: this.translatorLogs(),
      hiddenKeys: this.hiddenKeys(),
      openedKeys: this.openedKeys(),
      completedKeys: this.completedKeys(),
      lastScannedAt: this.lastScannedAt()
    });
  }

  protected logStatusLabel(status: TranslatorScanLog['status']): string {
    switch (status) {
      case 'ok': return 'สำเร็จ';
      case 'unchanged': return 'ไม่เปลี่ยนแปลง';
      case 'quota': return 'โควต้าเต็ม';
      case 'error': return 'ผิดพลาด';
    }
  }

  protected formatDateTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date);
  }
}
