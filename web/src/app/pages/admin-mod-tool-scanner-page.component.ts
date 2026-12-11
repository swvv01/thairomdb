import { Location } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Patch, Translator } from '../models/patch.models';
import { PatchRepository } from '../repositories/patch.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import {
  AcknowledgedGameVersion,
  ModToolDiffCard,
  ModToolScannerService,
  PREFILL_DONE_STORAGE_KEY,
  ScanUpdateDateMode,
  buildAcknowledgedGameKey,
  diffScannedGames,
  mapDirectCatalogItems,
  normalizeVersionLine,
  resolveScanUpdateDateIso
} from '../services/mod-tool-scanner.service';
import { StatusMessageService } from '../shared/status-message.service';

type ResultTab = 'actionable' | 'new' | 'update' | 'uptodate' | 'all';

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
  private readonly patchRepo = inject(PatchRepository);
  private readonly status = inject(StatusMessageService);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  protected readonly translators = signal<Translator[]>([]);
  protected readonly modToolTranslators = computed(() =>
    [...this.translators()]
      .filter((t) => {
        const profile = this.scanner.findTranslatorProfile(t);
        if (!profile || profile.enabled === false) return false;
        return Boolean((profile.scanUrl ?? t.modTool)?.trim());
      })
      .sort((a, b) => a.shortName.localeCompare(b.shortName, 'th', { sensitivity: 'base' }))
  );

  protected readonly selectedTranslatorId = signal(this.scanner.getSelectedTranslatorId());
  protected readonly selectedTranslator = computed(() => {
    const list = this.modToolTranslators();
    if (list.length === 0) return null;
    const id = this.selectedTranslatorId();
    return list.find((t) => t.id === id) ?? list[0];
  });
  protected readonly translatorSearchText = signal<string | null>(null);
  protected readonly translatorAutocompleteOpen = signal(false);
  protected readonly maxGames = signal(this.scanner.getMaxGames());
  protected readonly updateDateMode = signal<ScanUpdateDateMode>(this.scanner.getUpdateDateMode());

  protected readonly scanning = signal(false);
  protected readonly scanStatusText = signal('');
  protected readonly scanProgress = signal({ done: 0, total: 0 });
  protected readonly scanProgressPercent = computed(() => {
    const { done, total } = this.scanProgress();
    return total > 0 ? Math.round((done / total) * 100) : 0;
  });

  protected readonly cards = signal<ModToolDiffCard[]>([]);
  protected readonly acknowledgedVersions = signal<Record<string, AcknowledgedGameVersion>>({});
  protected readonly acknowledgedSyncedAt = signal<string | null>(null);
  protected readonly syncingAcknowledged = signal(false);
  protected readonly savingAcknowledgedKey = signal<string | null>(null);
  protected readonly openedKeys = signal<string[]>([]);
  protected readonly completedKeys = signal<string[]>([]);
  protected readonly lastScannedAt = signal<string | null>(null);

  protected readonly activeTab = signal<ResultTab>('actionable');
  protected readonly updatingKey = signal<string | null>(null);

  private readonly previewObjectUrls = new Map<string, string>();
  private readonly previewFailed = new Set<string>();
  private readonly previewLoading = new Set<string>();
  private scanAbortController: AbortController | null = null;
  private activeAckSyncPromise: Promise<boolean> | null = null;

  protected readonly selectedTranslatorLabel = computed(() => {
    const selected = this.selectedTranslator();
    return selected ? `${selected.shortName} - ${selected.name}` : 'ไม่พบทีมแปลที่รองรับ';
  });

  protected readonly translatorInputValue = computed(() =>
    this.translatorSearchText() ?? this.selectedTranslatorLabel()
  );

  protected readonly filteredModToolTranslators = computed(() => {
    const list = this.modToolTranslators();
    const query = (this.translatorSearchText() ?? '').trim().toLocaleLowerCase('th');
    if (!query) {
      return list;
    }
    return list.filter((t) => `${t.shortName} ${t.name}`.toLocaleLowerCase('th').includes(query));
  });

  protected readonly counts = computed(() => {
    const allCards = this.cards();
    return {
      actionable: allCards.filter((c) => (c.kind === 'new' || c.kind === 'update') && !this.isCardUpToDate(c)).length,
      new: allCards.filter((c) => c.kind === 'new' && !this.isCardUpToDate(c)).length,
      update: allCards.filter((c) => c.kind === 'update' && !this.isCardUpToDate(c)).length,
      uptodate: allCards.filter((c) => this.isCardUpToDate(c)).length,
      all: allCards.length
    };
  });

  protected readonly filteredCards = computed(() => {
    const tab = this.activeTab();
    const allCards = this.cards();
    if (tab === 'actionable') return allCards.filter((c) => (c.kind === 'new' || c.kind === 'update') && !this.isCardUpToDate(c));
    if (tab === 'new') return allCards.filter((c) => c.kind === 'new' && !this.isCardUpToDate(c));
    if (tab === 'update') return allCards.filter((c) => c.kind === 'update' && !this.isCardUpToDate(c));
    if (tab === 'uptodate') return allCards.filter((c) => this.isCardUpToDate(c));
    return allCards;
  });

  protected readonly actionableInCurrentTabCount = computed(() =>
    this.filteredCards().filter((c) => !this.isCardUpToDate(c)).length
  );

  constructor() {
    const saved = this.scanner.loadScanState();
    this.cards.set(saved.cards);
    this.openedKeys.set(saved.openedKeys);
    this.completedKeys.set(saved.completedKeys);
    this.lastScannedAt.set(saved.lastScannedAt);
    void this.syncAcknowledgedVersions(false);

    this.translatorRepo.watchAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((rows) => {
      this.translators.set(rows);
      const list = this.modToolTranslators();
      if (list.length > 0 && !list.some((t) => t.id === this.selectedTranslatorId())) {
        this.selectedTranslatorId.set(list[0].id);
      }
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
      const targetCard = this.cards().find((c) => c.key === parsed.cardKey);
      let changed = false;
      if (!this.completedKeys().includes(parsed.cardKey)) {
        this.completedKeys.update((keys) => [...keys, parsed.cardKey!]);
        changed = true;
      }
      if (targetCard) {
        if (changed) {
          this.persistState();
        }
        void this.markCardUpToDate(targetCard, true);
      } else if (changed) {
        this.persistState();
      }
    } catch {
      // ignore invalid storage payload
    }
  }

  protected openTranslatorAutocomplete(event: FocusEvent): void {
    this.translatorAutocompleteOpen.set(true);
    (event.target as HTMLInputElement).select();
  }

  protected onTranslatorSearchInput(value: string): void {
    this.translatorSearchText.set(value);
    this.translatorAutocompleteOpen.set(true);
  }

  protected selectTranslator(translator: Translator): void {
    this.selectedTranslatorId.set(translator.id);
    this.scanner.saveSelectedTranslatorId(translator.id);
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

  protected onMaxGamesChange(rawValue: string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val) || val < 0) return;
    this.maxGames.set(val);
    this.scanner.saveMaxGames(val);
  }

  protected onUpdateDateModeChange(rawValue: string): void {
    if (rawValue !== 'source' && rawValue !== 'now' && rawValue !== 'yesterday' && rawValue !== 'tomorrow') return;
    this.updateDateMode.set(rawValue);
    this.scanner.saveUpdateDateMode(rawValue);
  }

  protected async forceSyncAcknowledged(): Promise<void> {
    if (this.scanning() || this.syncingAcknowledged() || this.savingAcknowledgedKey() !== null) return;
    await this.syncAcknowledgedVersions(true);
  }

  private syncAcknowledgedVersions(showFeedback: boolean): Promise<boolean> {
    if (this.activeAckSyncPromise) return this.activeAckSyncPromise;

    this.syncingAcknowledged.set(true);
    if (showFeedback) {
      this.status.show('กำลังซิงค์รายการ Up-to-date…');
    }

    const run = (async (): Promise<boolean> => {
      try {
        const remote = await this.scanner.loadAcknowledgedVersions();
        this.acknowledgedVersions.set(remote);
        this.acknowledgedSyncedAt.set(new Date().toISOString());
        if (showFeedback) {
          this.status.show('ซิงค์รายการ Up-to-date สำเร็จ', 'success');
        }
        return true;
      } catch (error) {
        this.status.show(error instanceof Error ? error.message : 'ไม่สามารถซิงค์รายการ Up-to-date ได้', 'error');
        return false;
      } finally {
        this.activeAckSyncPromise = null;
        this.syncingAcknowledged.set(false);
      }
    })();

    this.activeAckSyncPromise = run;
    return run;
  }

  protected async startScan(): Promise<void> {
    if (this.scanning()) return;
    const target = this.selectedTranslator();
    await this.runScanForTargets(target ? [target] : []);
  }

  protected cancelScan(): void {
    this.scanAbortController?.abort();
  }

  private async runScanForTargets(targets: Translator[]): Promise<void> {
    if (targets.length === 0) {
      this.status.show('ไม่พบทีมแปลที่มีลิงก์ Mod Tool', 'error');
      return;
    }

    this.cards.set([]);
    this.persistState();

    this.scanning.set(true);
    this.scanProgress.set({ done: 0, total: targets.length });
    this.scanStatusText.set('กำลังโหลดข้อมูลแพตช์เดิม...');
    const controller = new AbortController();
    this.scanAbortController = controller;
    let scanErrorMessage: string | null = null;

    try {
      const [existingPatches] = await Promise.all([
        firstValueFrom(this.patchRepo.watchAll()),
        this.syncAcknowledgedVersions(false)
      ]);

      for (let i = 0; i < targets.length; i++) {
        if (controller.signal.aborted) break;
        const translator = targets[i];
        this.scanStatusText.set(`กำลังสแกน ${translator.shortName} - ${translator.name}...`);

        const profile = this.scanner.findTranslatorProfile(translator);
        const targetUrl = (profile?.scanUrl ?? translator.modTool ?? '').trim();
        try {
          const res = await this.scanner.scanTranslatorModTool(
            {
              url: targetUrl,
              translatorName: `${translator.shortName} - ${translator.name}`,
              systems: [],
              model: 'direct-json',
              maxGames: profile?.maxGames ?? this.maxGames(),
              sortBy: profile?.sortBy,
              sortDirection: profile?.sortDirection,
              includeFields: profile?.includeFields,
              filterEquals: profile?.filterEquals,
              filterNotEquals: profile?.filterNotEquals,
              directJson: true
            },
            undefined,
            controller.signal
          );

          const nowIso = new Date().toISOString();
          const scannedGames = res.rawCatalog
            ? mapDirectCatalogItems(res.rawCatalog, res.finalUrl, profile?.platformMap, profile?.patchToolUrlTemplate, {
                stripTitlePlatformSuffix: profile?.stripTitlePlatformSuffix,
                stripTitleThaiSubtitle: profile?.stripTitleThaiSubtitle,
                descriptionMarkers: profile?.descriptionMarkers,
                stripNoteVersionPrefix: profile?.stripNoteVersionPrefix,
                extractVersionOnly: profile?.extractVersionOnly,
                coverUrlReplace: profile?.coverUrlReplace
              })
            : res.games;
          const newCards = diffScannedGames(translator, scannedGames, existingPatches, this.acknowledgedVersions());
          this.replaceCardsForTranslator(translator.id, newCards);
          this.lastScannedAt.set(nowIso);
          this.persistState();
        } catch (error) {
          if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
            break;
          }
          scanErrorMessage = error instanceof Error ? error.message : 'สแกนไม่สำเร็จ';
        }

        this.scanProgress.set({ done: i + 1, total: targets.length });
      }

      if (controller.signal.aborted) {
        this.status.show('ยกเลิกการสแกนแล้ว', 'info');
      } else if (scanErrorMessage) {
        this.status.show(scanErrorMessage, 'error');
      } else {
        this.activeTab.set('actionable');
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
    const updateDate = resolveScanUpdateDateIso(this.updateDateMode(), card.updatedAtIso);
    const token = this.scanner.savePrefill({
      cardKey: card.key,
      translatorId: card.translatorId,
      gameTitle: card.gameTitle,
      system: card.system,
      patchVersion: (card.editablePatchVersion ?? card.patchVersion).trim(),
      patchTool: card.patchTool || undefined,
      coverUrl: card.coverUrl || undefined,
      haveUpdateFlag: false,
      updateDate
    });
    this.markOpened(card.key);
    const url = this.location.prepareExternalUrl(`/add?prefill=${encodeURIComponent(token)}`);
    window.open(url, '_blank');
  }

  protected async quickUpdate(card: ModToolDiffCard, silent = false): Promise<void> {
    if (!card.existingPatchId || this.updatingKey()) return;
    const nextVersion = (card.editablePatchVersion ?? card.patchVersion).trim();
    if (!nextVersion) {
      this.status.show('กรุณาระบุ Patch Version ก่อนอัปเดต', 'error');
      return;
    }

    this.updatingKey.set(card.key);
    this.status.show('กำลังอัปเดตเวอร์ชัน…');
    try {
      const updateDate = silent ? null : resolveScanUpdateDateIso(this.updateDateMode(), card.updatedAtIso);
      await this.patchRepo.quickUpdateVersion(
        card.existingPatchId,
        nextVersion,
        updateDate,
        !silent
      );
      if (!this.completedKeys().includes(card.key)) {
        this.completedKeys.update((keys) => [...keys, card.key]);
      }
      this.persistState();
      const ackSynced = await this.markCardUpToDate(card, true);
      if (ackSynced) {
        this.status.show(silent ? 'อัปเดตเงียบสำเร็จ' : 'อัปเดตเวอร์ชันสำเร็จ', 'success');
      } else {
        this.status.show(
          silent ? 'อัปเดตเงียบสำเร็จ แต่ซิงค์สถานะ Up-to-date ไม่สำเร็จ' : 'อัปเดตเวอร์ชันสำเร็จ แต่ซิงค์สถานะ Up-to-date ไม่สำเร็จ',
          'error'
        );
      }
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถอัปเดตเวอร์ชันได้', 'error');
    } finally {
      this.updatingKey.set(null);
    }
  }

  protected getCardVersionLine(card: ModToolDiffCard): string {
    const raw = card.editablePatchVersion ?? card.patchVersion;
    const idx = raw.search(/\r?\n/);
    return idx === -1 ? raw : raw.slice(0, idx);
  }

  protected getCardDescription(card: ModToolDiffCard): string {
    const raw = card.editablePatchVersion ?? card.patchVersion;
    const match = raw.match(/\r?\n/);
    return match?.index !== undefined ? raw.slice(match.index + match[0].length) : '';
  }

  protected onEditableVersionLineInput(cardKey: string, versionLine: string): void {
    this.cards.update((list) =>
      list.map((c) => {
        if (c.key !== cardKey) return c;
        const cleanLine = versionLine.replace(/\r?\n/g, ' ');
        const desc = this.getCardDescription(c);
        return { ...c, editablePatchVersion: this.composePatchVersion(cleanLine, desc) };
      })
    );
    this.persistState();
  }

  protected onEditableDescriptionInput(cardKey: string, description: string): void {
    this.cards.update((list) =>
      list.map((c) => {
        if (c.key !== cardKey) return c;
        const line = this.getCardVersionLine(c);
        return { ...c, editablePatchVersion: this.composePatchVersion(line, description) };
      })
    );
    this.persistState();
  }

  protected clearCardDescription(cardKey: string): void {
    this.cards.update((list) =>
      list.map((c) => {
        if (c.key !== cardKey) return c;
        const line = this.getCardVersionLine(c).trim();
        return { ...c, editablePatchVersion: line };
      })
    );
    this.persistState();
  }

  private composePatchVersion(versionLine: string, description: string): string {
    const line = versionLine.trim();
    const desc = description.trim();
    if (line && desc) return `${line}\n${desc}`;
    return line || desc;
  }

  protected isCardUpToDate(card: ModToolDiffCard): boolean {
    if (card.kind === 'existing') return true;
    const ackKey = buildAcknowledgedGameKey(card.translatorId, card.gameTitle);
    const ack = this.acknowledgedVersions()[ackKey];
    if (!ack) return false;
    return ack.version === normalizeVersionLine(card.patchVersion);
  }

  protected canUnmarkUpToDate(card: ModToolDiffCard): boolean {
    if (card.kind === 'existing') return false;
    const ackKey = buildAcknowledgedGameKey(card.translatorId, card.gameTitle);
    const ack = this.acknowledgedVersions()[ackKey];
    if (!ack) return false;
    return ack.version === normalizeVersionLine(card.patchVersion);
  }

  protected async markCardUpToDate(card: ModToolDiffCard, silentFeedback = false): Promise<boolean> {
    if (this.savingAcknowledgedKey() !== null || this.syncingAcknowledged()) return false;
    const ackKey = buildAcknowledgedGameKey(card.translatorId, card.gameTitle);
    this.savingAcknowledgedKey.set(card.key);
    if (!silentFeedback) {
      this.status.show('กำลังบันทึกสถานะ Up-to-date…');
    }
    try {
      const next = await this.scanner.saveAcknowledgedDelta(
        this.acknowledgedVersions(),
        {
          [ackKey]: {
            version: normalizeVersionLine(card.patchVersion),
            updatedAt: Date.now()
          }
        }
      );
      this.acknowledgedVersions.set(next);
      if (!silentFeedback) {
        this.status.show('บันทึก Up-to-date สำเร็จ', 'success');
      }
      return true;
    } catch (error) {
      if (!silentFeedback) {
        this.status.show(error instanceof Error ? error.message : 'ไม่สามารถบันทึกสถานะ Up-to-date ได้', 'error');
      }
      return false;
    } finally {
      this.savingAcknowledgedKey.set(null);
    }
  }

  protected async unmarkCardUpToDate(card: ModToolDiffCard): Promise<void> {
    if (this.savingAcknowledgedKey() !== null || this.syncingAcknowledged()) return;
    const ackKey = buildAcknowledgedGameKey(card.translatorId, card.gameTitle);
    if (!this.acknowledgedVersions()[ackKey]) return;
    this.savingAcknowledgedKey.set(card.key);
    this.status.show('กำลังยกเลิกสถานะ Up-to-date…');
    try {
      const next = await this.scanner.saveAcknowledgedDelta(this.acknowledgedVersions(), {}, [ackKey]);
      this.acknowledgedVersions.set(next);
      this.status.show('ยกเลิก Up-to-date สำเร็จ', 'success');
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถยกเลิกสถานะ Up-to-date ได้', 'error');
    } finally {
      this.savingAcknowledgedKey.set(null);
    }
  }

  protected async markAllTabUpToDate(): Promise<void> {
    if (this.scanning() || this.syncingAcknowledged() || this.savingAcknowledgedKey() !== null) return;
    const targets = this.filteredCards().filter((c) => !this.isCardUpToDate(c));
    if (targets.length === 0) return;
    const now = Date.now();
    const upserts: Record<string, AcknowledgedGameVersion> = {};
    targets.forEach((card, index) => {
      const ackKey = buildAcknowledgedGameKey(card.translatorId, card.gameTitle);
      upserts[ackKey] = {
        version: normalizeVersionLine(card.patchVersion),
        updatedAt: now + index
      };
    });
    this.savingAcknowledgedKey.set('__all__');
    this.status.show(`กำลังบันทึก Up-to-date ${targets.length} รายการ…`);
    try {
      const next = await this.scanner.saveAcknowledgedDelta(this.acknowledgedVersions(), upserts);
      this.acknowledgedVersions.set(next);
      this.status.show(`ทำเครื่องหมาย Up-to-date แล้ว ${targets.length} รายการ`, 'success');
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถบันทึกสถานะ Up-to-date ได้', 'error');
    } finally {
      this.savingAcknowledgedKey.set(null);
    }
  }

  protected clearResults(): void {
    this.revokeAllPreviewUrls();
    this.cards.set([]);
    this.openedKeys.set([]);
    this.completedKeys.set([]);
    this.lastScannedAt.set(null);
    this.persistState();
    this.status.show('ล้างผลสแกนแล้ว', 'info');
  }

  protected isOpened(key: string): boolean {
    return this.openedKeys().includes(key);
  }

  protected isCompleted(key: string): boolean {
    return this.completedKeys().includes(key);
  }

  protected getPreviewImageSrc(card: ModToolDiffCard): string | null {
    if ((card.kind === 'update' || card.kind === 'existing') && card.existingCoverUrl) {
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
      translatorLogs: {},
      acknowledgedVersions: {},
      hiddenKeys: [],
      openedKeys: this.openedKeys(),
      completedKeys: this.completedKeys(),
      lastScannedAt: this.lastScannedAt()
    });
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
