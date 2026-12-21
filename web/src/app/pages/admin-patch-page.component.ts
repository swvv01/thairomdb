import { AfterViewInit, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatorRepository } from '../repositories/translator.repository';
import { TagRepository } from '../repositories/tag.repository';
import { removeFacebookReference } from '../shared/url.util';
import { SystemMaster, SystemRepository } from '../repositories/system.repository';
import { CoverInputComponent } from '../components/cover-input.component';
import { PatchRepository } from '../repositories/patch.repository';
import { CoverStorageService } from '../services/cover-storage.service';
import { StatusMessageService } from '../shared/status-message.service';
import { Tag, Translator } from '../models/patch.models';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ConfirmDialogComponent } from '../components/confirm-dialog.component';
import { AuthService } from '../services/auth.service';
import { showEdgeSyncFeedback } from '../shared/edge-sync-feedback.util';
import { getAndroidBridge, readAndroidClipboardText } from '../shared/android-bridge.util';
import { DEFAULT_GEMINI_MODELS, GeminiModelOption, ModToolScannerService } from '../services/mod-tool-scanner.service';

const compareDropdownLabels = (a: { shortName: string; name: string }, b: { shortName: string; name: string }): number =>
  a.shortName.localeCompare(b.shortName, 'th', { sensitivity: 'base' }) || a.name.localeCompare(b.name, 'th', { sensitivity: 'base' });
const defaultDocumentTitle = 'เกมแปลไทย เกมย้อนยุค ROM Hack และปกเกม | THAI ROM DB';

export interface QuickNavSection {
  id: string;
  label: string;
  icon: string;
  targetId: string;
  focusSelector?: string;
}

@Component({
  selector: 'app-admin-patch-page', styleUrl: './admin-patch-page.component.css',
  standalone: true,
  imports: [ReactiveFormsModule, AsyncPipe, CoverInputComponent, ConfirmDialogComponent],
  templateUrl: './admin-patch-page.component.html'
})
export class AdminPatchPageComponent implements OnInit, AfterViewInit {
  @ViewChild(CoverInputComponent) private coverInput?: CoverInputComponent;
  @ViewChild('tagInput') private tagInput?: ElementRef<HTMLInputElement>;
  @ViewChild('playTimeInput') private playTimeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('playTimeFullInput') private playTimeFullInput?: ElementRef<HTMLInputElement>;
  @ViewChild('translatorInput') private translatorInput?: ElementRef<HTMLInputElement>;
  @ViewChild('systemInput') private systemInput?: ElementRef<HTMLInputElement>;
  @ViewChild('gameTitleInput') private gameTitleInput?: ElementRef<HTMLInputElement>;
  @ViewChild('patchToolInput') private patchToolInput?: ElementRef<HTMLInputElement>;
  @ViewChild('patchFileUrlInput') private patchFileUrlInput?: ElementRef<HTMLInputElement>;
  @ViewChild('updateDateInput') private updateDateInput?: ElementRef<HTMLInputElement>;
  @ViewChild('fbPostTextarea') private fbPostTextarea?: ElementRef<HTMLTextAreaElement>;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly translatorRepository = inject(TranslatorRepository);
  private readonly patchRepository = inject(PatchRepository);
  private readonly coverStorage = inject(CoverStorageService);
  private readonly status = inject(StatusMessageService);
  private readonly tagRepository = inject(TagRepository);
  private readonly systemRepository = inject(SystemRepository);
  private readonly auth = inject(AuthService);
  private readonly modToolScanner = inject(ModToolScannerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  private async isNotAdmin(): Promise<boolean> {
    return !this.auth.isAdmin() && !(await this.auth.waitForAdminCheck(1500));
  }
  protected readonly translators = this.translatorRepository.watchAll();
  protected readonly tags = this.tagRepository.watchAll();
  protected readonly systems = this.systemRepository.watchAll();
  protected systemOptions: SystemMaster[] = [];
  protected systemSearchText = '';
  protected systemAutocompleteOpen = false;
  protected readonly form = this.fb.nonNullable.group({ updateDate: [this.todayInputDate(), Validators.required], haveUpdateFlag: [false], patchVersion: [''], playTime: [null as number | null, [Validators.required, Validators.min(0)]], playTimeFull: [null as number | null, [Validators.required, Validators.min(0)]], gameTitle: ['', Validators.required], system: ['', Validators.required], translatorId: ['', Validators.required], patchTool: [''], patchFileUrl: [''], patchedRomUrl: [''], referenceText: [''], referenceUrl: [''], walkthroughUrl: [''] });
  protected cover?: Blob;
  protected saving = false;
  protected readonly showFloatingSave = signal(true);
  protected readonly isOffline = signal(typeof navigator !== 'undefined' && !navigator.onLine);
  protected readonly hasBottomBanner = computed(() => this.isOffline() || !!(typeof this.status.message === 'function' ? this.status.message() : false));
  protected pastingField: string | null = null;
  protected deleteConfirmOpen = false;
  protected editId: string | null = null;
  protected existingCoverUrl = '';
  protected newTranslatorName = '';
  protected newTranslatorShortName = '';
  protected newTranslatorLink = '';
  protected newTranslatorModTool = '';
  protected newTranslatorAutoPatchTool = true;
  protected translatorDialogOpen = false;
  protected readonly quickTags: readonly string[] = ['romhack', 'พากย์ไทย'];
  protected selectedTags: string[] = [];
  protected newTagName = '';
  protected tagSuggestions: Tag[] = [];
  protected tagAutocompleteOpen = false;
  protected translatorSearchText = '';
  protected translatorAutocompleteOpen = false;
  protected newSystemName = '';
  protected newSystemShortName = '';
  protected systemDialogOpen = false;
  protected fbPostDialogOpen = false;
  protected fbPostText = '';
  protected parsingFbPost = false;
  protected pastingFbPost = false;
  protected fbPostApiKey = '';
  protected showFbPostApiKey = false;
  protected fbPostModels: GeminiModelOption[] = [...DEFAULT_GEMINI_MODELS];
  protected fbPostModel = 'gemini-3.5-flash-lite';
  protected loadingFbPostModels = false;
  protected savingTranslator = false;
  protected savingSystem = false;
  protected loadingData = false;
  private editLoadRequest = 0;
  private saveRequestId = 0;
  private saveAbortController: AbortController | null = null;
  private skipDeactivateConfirm = false;
  protected exitConfirmOpen = false;
  private hasExitGuardState = false;
  private prefillCardKey: string | null = null;
  private pendingPrefillToken: string | null = null;
  private appliedPrefillToken: string | null = null;
  private viewInitialized = false;
  private pendingPrefillCoverBlob: Blob | null = null;

  canDeactivate(): boolean {
    if (this.skipDeactivateConfirm) return true;
    return window.confirm('ต้องการออกจากหน้านี้หรือไม่? ข้อมูลที่ยังไม่ได้บันทึกจะหายไป');
  }

  static readonly navRailStorageKey = 'thairomdb_admin_nav_rail_collapsed';
  static readonly navRailMobileQuery = '(max-width: 900px)';

  private static isMobileViewport(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(AdminPatchPageComponent.navRailMobileQuery).matches;
  }

  private static readInitialNavRailCollapsed(): boolean {
    if (typeof window === 'undefined') return false;
    if (AdminPatchPageComponent.isMobileViewport()) return true;
    try {
      return window.localStorage.getItem(AdminPatchPageComponent.navRailStorageKey) === 'true';
    } catch {
      return false;
    }
  }

  protected navRailCollapsed = signal(AdminPatchPageComponent.readInitialNavRailCollapsed());

  protected readonly navSections: QuickNavSection[] = [
    {
      id: 'game-info',
      label: 'ข้อมูลเกม',
      icon: 'fa-solid fa-gamepad',
      targetId: 'section-game-info',
      focusSelector: 'input[formControlName="gameTitle"]'
    },
    {
      id: 'cover',
      label: 'ภาพปก',
      icon: 'fa-solid fa-image',
      targetId: 'section-cover'
    },
    {
      id: 'tags',
      label: 'Tag',
      icon: 'fa-solid fa-tags',
      targetId: 'section-tags',
      focusSelector: 'input[placeholder="พิมพ์เพื่อค้นหา tag"]'
    },
    {
      id: 'playtime',
      label: 'เวลาเล่น',
      icon: 'fa-solid fa-clock',
      targetId: 'section-playtime',
      focusSelector: 'input[formControlName="playTime"]'
    },
    {
      id: 'patch',
      label: 'ไฟล์แพตช์',
      icon: 'fa-solid fa-screwdriver-wrench',
      targetId: 'section-patch',
      focusSelector: 'input[formControlName="patchFileUrl"]'
    },
    {
      id: 'walkthrough',
      label: 'บทสรุป',
      icon: 'fa-solid fa-book-open',
      targetId: 'section-walkthrough',
      focusSelector: 'input[formControlName="walkthroughUrl"]'
    },
    {
      id: 'version',
      label: 'เวอร์ชัน',
      icon: 'fa-solid fa-code-branch',
      targetId: 'section-version',
      focusSelector: 'textarea[formControlName="patchVersion"]'
    }
  ];

  protected toggleNavRail(): void {
    this.navRailCollapsed.update(v => {
      const next = !v;
      if (!AdminPatchPageComponent.isMobileViewport()) {
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(AdminPatchPageComponent.navRailStorageKey, String(next));
          }
        } catch {
          // ignore localStorage write errors
        }
      }
      return next;
    });
  }

  protected jumpToSection(section: QuickNavSection): void {
    const targetEl = document.getElementById(section.targetId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (section.focusSelector) {
      setTimeout(() => {
        const inputEl = document.querySelector<HTMLElement>(section.focusSelector!);
        inputEl?.focus();
      }, 250);
    }
  }

  protected clearField(
    controlName: 'gameTitle' | 'patchTool' | 'patchFileUrl' | 'patchedRomUrl' | 'referenceUrl' | 'referenceText' | 'walkthroughUrl' | 'patchVersion',
    inputEl?: HTMLElement
  ): void {
    const control = this.form.controls[controlName];
    if (control) {
      control.setValue('');
      control.markAsDirty();
    }
    if (inputEl) {
      inputEl.focus();
    }
  }

  ngOnInit(): void {
    if (typeof window !== 'undefined' && window.history) {
      window.history.pushState({ appExitGuard: true }, '', window.location.href);
      this.hasExitGuardState = true;
    }
  }

  ngAfterViewInit(): void {
    this.viewInitialized = true;
    if (this.pendingPrefillCoverBlob && this.coverInput) {
      const blob = this.pendingPrefillCoverBlob;
      this.pendingPrefillCoverBlob = null;
      void this.coverInput.loadFromBlob(blob).then(() => {
        this.status.show('โหลดรูปปกสำเร็จ', 'success');
        this.cdr.markForCheck();
      });
    }
  }

  @HostListener('window:popstate')
  protected onPopState(): void {
    if (this.skipDeactivateConfirm) return;
    this.hasExitGuardState = false;
    if (this.exitConfirmOpen) {
      this.cancelExit();
      return;
    }
    if (!this.form.dirty) {
      this.skipDeactivateConfirm = true;
      window.close();
      if (!window.closed) {
        void this.router.navigateByUrl('/', { replaceUrl: true });
      }
      return;
    }
    this.exitConfirmOpen = true;
    this.cdr.markForCheck();
  }

  protected cancelExit(): void {
    this.exitConfirmOpen = false;
    if (typeof window !== 'undefined' && window.history) {
      window.history.pushState({ appExitGuard: true }, '', window.location.href);
      this.hasExitGuardState = true;
    }
  }

  protected confirmExit(): void {
    this.exitConfirmOpen = false;
    this.skipDeactivateConfirm = true;
    window.close();
    if (!window.closed) {
      void this.router.navigateByUrl('/', { replaceUrl: true });
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.skipDeactivateConfirm || !this.form.dirty) return;
    event.preventDefault();
    event.returnValue = '';
  }
  constructor() {
    this.initializeFilenameGeneration();
    this.destroyRef.onDestroy(() => {
      this.saveAbortController?.abort();
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (!id) this.skipDeactivateConfirm = false;
      void this.loadEditRecord(id);
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const token = params.get('prefill');
      this.pendingPrefillToken = token;
      if (token && !this.loadingData) {
        void this.applyPendingPrefill();
      }
    });
  }



  protected translatorOptions: Translator[] = [];

  private initializeFilenameGeneration(): void {
    this.translators.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (translators) => {
        this.translatorOptions = [...translators].sort(compareDropdownLabels);
        const selected = this.translatorOptions.find((item) => item.id === this.form.controls.translatorId.value);
        if (selected) {
          this.translatorSearchText = this.translatorLabel(selected);
          if (!this.editId && this.prefillCardKey && !this.form.controls.patchTool.value) {
            this.form.controls.patchTool.setValue(this.resolveAutoPatchTool(selected), { emitEvent: false });
          }
        }
      }
    });
    this.systems.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((systems) => {
      this.systemOptions = [...systems].sort(compareDropdownLabels);
      const currentSystem = this.form.controls.system.value;
      const selected = this.systemOptions.find(
        (item) => item.shortName.toLowerCase() === currentSystem.toLowerCase()
      );
      if (selected) {
        if (selected.shortName !== currentSystem) {
          this.form.controls.system.setValue(selected.shortName, { emitEvent: false });
        }
        this.systemSearchText = this.systemLabel(selected);
      }
    });
    this.form.controls.gameTitle.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((gameTitle) => {
      const normalizedTitle = this.normalizeGameTitle(gameTitle);
      if (normalizedTitle !== gameTitle) this.form.controls.gameTitle.setValue(normalizedTitle, { emitEvent: false });
    });
    this.form.controls.translatorId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((translatorId) => {
      const translator = this.translatorOptions.find((item) => item.id === translatorId);
      if (translator) {
        this.translatorSearchText = this.translatorLabel(translator);
        this.form.controls.patchTool.setValue(this.resolveAutoPatchTool(translator));
      } else if (!translatorId) {
        this.translatorSearchText = '';
        this.form.controls.patchTool.setValue('');
      }
    });
    this.tags.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((tags) => {
      this.tagSuggestions = tags;
      this.selectedTags = this.selectedTags.filter((id) => tags.some((tag) => tag.id === id));
    });
  }

  private resolveAutoPatchTool(translator?: Translator): string {
    return translator && translator.autoPatchTool !== false ? (translator.modTool ?? '') : '';
  }

  private normalizeGameTitle(value: string): string { return value.replace(/é/g, 'e'); }
  protected systemLabel(system: SystemMaster): string { return `${system.shortName} — ${system.name}`; }
  protected filteredSystemOptions(): SystemMaster[] {
    const query = this.systemSearchText.trim().toLocaleLowerCase();
    if (!query) return this.systemOptions;
    return this.systemOptions.filter((system) =>
      `${system.shortName} ${system.name}`.toLocaleLowerCase().includes(query));
  }
  protected openSystemAutocomplete(event: FocusEvent): void {
    this.systemAutocompleteOpen = true;
    (event.target as HTMLInputElement).select();
  }
  protected onSystemInput(value: string): void {
    this.systemSearchText = value;
    this.systemAutocompleteOpen = true;
    if (!this.systemOptions.some((system) => system.shortName === this.form.controls.system.value && this.systemLabel(system) === value)) {
      this.form.controls.system.setValue('', { emitEvent: false });
    }
  }
  protected selectSystem(system: SystemMaster): void {
    this.systemSearchText = this.systemLabel(system);
    this.systemAutocompleteOpen = false;
    this.form.controls.system.setValue(system.shortName);
  }
  protected translatorLabel(translator: Translator): string { return `${translator.shortName} — ${translator.name}`; }
  protected filteredTranslatorOptions(): Translator[] {
    const query = this.translatorSearchText.trim().toLocaleLowerCase();
    if (!query) return this.translatorOptions;
    return this.translatorOptions.filter((translator) =>
      `${translator.shortName} ${translator.name}`.toLocaleLowerCase().includes(query));
  }
  protected openTranslatorAutocomplete(event: FocusEvent): void {
    this.translatorAutocompleteOpen = true;
    (event.target as HTMLInputElement).select();
  }
  protected onTranslatorInput(value: string): void {
    this.translatorSearchText = value;
    this.translatorAutocompleteOpen = true;
    if (!this.translatorOptions.some((translator) => this.form.controls.translatorId.value === translator.id && this.translatorLabel(translator) === value)) {
      this.form.controls.translatorId.setValue('', { emitEvent: false });
      this.form.controls.patchTool.setValue('');
    }
  }
  protected selectTranslator(translator: Translator): void {
    this.translatorSearchText = this.translatorLabel(translator);
    this.translatorAutocompleteOpen = false;
    this.form.controls.translatorId.setValue(translator.id);
  }

  private focusElement(el?: ElementRef<HTMLElement>): void {
    if (el?.nativeElement) {
      if (typeof el.nativeElement.scrollIntoView === 'function') {
        el.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      el.nativeElement.focus();
    }
  }

  protected cancelSave(): void {
    this.saveAbortController?.abort();
    this.saveAbortController = null;
    this.saveRequestId++;
    this.saving = false;
    this.status.clear();
  }

  protected async save(): Promise<void> {
    if (this.saving) return;

    if (!this.form.controls.translatorId.value) {
      this.form.markAllAsTouched();
      this.status.show('กรุณาเลือกทีมแปล', 'error');
      this.focusElement(this.translatorInput);
      return;
    }

    if (!this.form.controls.system.value) {
      this.form.markAllAsTouched();
      this.status.show('กรุณาเลือกเครื่องเกม', 'error');
      this.focusElement(this.systemInput);
      return;
    }

    if (!this.form.controls.gameTitle.value.trim()) {
      this.form.markAllAsTouched();
      this.status.show('กรุณากรอกชื่อเกม', 'error');
      this.focusElement(this.gameTitleInput);
      return;
    }

    const isInvalidPlayTime = (v: unknown): boolean =>
      v == null || v === '' || Number.isNaN(Number(v)) || Number(v) < 0;

    if (isInvalidPlayTime(this.form.controls.playTime.value)) {
      this.form.markAllAsTouched();
      this.status.show('กรุณาระบุเวลาในการเล่น', 'error');
      this.focusElement(this.playTimeInput);
      return;
    }

    if (isInvalidPlayTime(this.form.controls.playTimeFull.value)) {
      this.form.markAllAsTouched();
      this.status.show('กรุณาระบุเวลาในการเล่น', 'error');
      this.focusElement(this.playTimeFullInput);
      return;
    }

    const hasPatchFileUrl = !!this.form.controls.patchFileUrl.value.trim();
    const hasPatchTool = !!this.form.controls.patchTool.value.trim();
    if (!hasPatchFileUrl && !hasPatchTool) {
      this.form.markAllAsTouched();
      this.status.show('กรุณากรอก Patch หรือ Patch Tool ก่อนบันทึก', 'error');
      const translator = this.translatorOptions.find((item) => item.id === this.form.controls.translatorId.value);
      const targetInput = translator?.modTool?.trim() ? this.patchToolInput : this.patchFileUrlInput;
      this.focusElement(targetInput);
      return;
    }

    if (!this.form.controls.updateDate.value) {
      this.form.markAllAsTouched();
      this.status.show('กรุณาระบุวันที่และเวลาอัปเดต', 'error');
      this.focusElement(this.updateDateInput);
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.status.show('กรุณากรอกข้อมูลที่จำเป็นให้ครบ', 'error');
      return;
    }
    const requestId = ++this.saveRequestId;
    this.saveAbortController = new AbortController();
    const abortSignal = this.saveAbortController.signal;
    this.saving = true;
    if (await this.isNotAdmin()) {
      if (requestId === this.saveRequestId) {
        this.saveAbortController = null;
        this.saving = false;
        this.status.show('เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถบันทึกแพตช์ได้', 'error');
      }
      return;
    }
    if (requestId !== this.saveRequestId) return;
    this.status.show('กำลังบันทึกแพตช์…');
    try {
      const value = this.form.getRawValue();
      const draft = {
        ...value,
        playTime: value.playTime != null && (value.playTime as unknown) !== '' && !Number.isNaN(Number(value.playTime)) && Number(value.playTime) >= 0 ? Number(value.playTime) : null,
        playTimeFull: value.playTimeFull != null && (value.playTimeFull as unknown) !== '' && !Number.isNaN(Number(value.playTimeFull)) && Number(value.playTimeFull) >= 0 ? Number(value.playTimeFull) : null,
        gameTitle: this.normalizeGameTitle(value.gameTitle.trim()),
        updateDate: this.toIsoDate(value.updateDate),
        patchTool: removeFacebookReference(value.patchTool),
        patchFileUrl: removeFacebookReference(value.patchFileUrl),
        patchedRomUrl: removeFacebookReference(value.patchedRomUrl),
        referenceUrl: removeFacebookReference(value.referenceUrl),
        walkthroughUrl: removeFacebookReference(value.walkthroughUrl),
        tags: this.selectedTags
      };
      let coverUrl = '';
      const patchId = this.editId ?? crypto.randomUUID();
      if (this.cover) {
        const ext = this.cover.type === 'image/webp' ? 'webp' : (this.cover.type === 'image/png' ? 'png' : 'webp');
        coverUrl = await this.coverStorage.upload(patchId, this.cover, `cover_max250px_${Date.now()}.${ext}`, abortSignal);
        if (requestId !== this.saveRequestId) return;
        coverUrl = `${coverUrl.split('?')[0]}?t=${Date.now()}`;
      }
      if (this.editId) {
        await this.patchRepository.update(this.editId, draft, this.cover ? coverUrl : undefined);
        if (requestId !== this.saveRequestId) return;
        if (this.cover && this.existingCoverUrl) {
          const oldBasePath = this.existingCoverUrl.split('?')[0];
          const newBasePath = coverUrl.split('?')[0];
          if (oldBasePath && oldBasePath !== newBasePath) {
            void this.coverStorage.remove(this.existingCoverUrl).catch(() => undefined);
          }
        }
      }
      else {
        await this.patchRepository.create(draft, coverUrl, patchId);
        if (requestId !== this.saveRequestId) return;
      }
      this.status.show('บันทึกแพตช์สำเร็จ', 'success');
      const selectedTranslator = this.translatorOptions.find((item) => item.id === value.translatorId);
      const translatorModTool = this.resolveAutoPatchTool(selectedTranslator);
      this.form.reset({
        updateDate: this.todayInputDate(),
        haveUpdateFlag: false,
        patchVersion: '',
        playTime: null,
        playTimeFull: null,
        gameTitle: '',
        system: value.system,
        translatorId: value.translatorId,
        patchTool: translatorModTool,
        patchFileUrl: '',
        patchedRomUrl: '',
        referenceText: '',
        referenceUrl: '',
        walkthroughUrl: ''
      });
      this.selectedTags = []; this.cover = undefined; this.existingCoverUrl = ''; this.coverInput?.clear();
      if (this.prefillCardKey) {
        this.modToolScanner.markPrefillCompleted(this.prefillCardKey);
        if (this.pendingPrefillToken) {
          this.modToolScanner.clearPrefill(this.pendingPrefillToken);
        }
        this.prefillCardKey = null;
        this.pendingPrefillToken = null;
        this.editId = null;
        this.skipDeactivateConfirm = true;
        window.close();
        if (!window.closed) void this.router.navigateByUrl('/add', { replaceUrl: true });
        return;
      }
      if (this.editId) {
        this.editId = null;
        this.skipDeactivateConfirm = true;
        window.close();
        if (!window.closed) void this.router.navigateByUrl('/add', { replaceUrl: true });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (requestId !== this.saveRequestId || abortSignal.aborted) return;
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถบันทึกแพตช์ได้', 'error');
    } finally {
      if (requestId === this.saveRequestId) {
        this.saveAbortController = null;
        this.saving = false;
      }
    }
  }

  private async readClipboardText(): Promise<string> {
    return (getAndroidBridge() ? (readAndroidClipboardText() ?? '') : await navigator.clipboard.readText()).trim();
  }

  protected async pasteTo(field: 'gameTitle' | 'patchTool' | 'patchFileUrl' | 'patchedRomUrl' | 'referenceUrl' | 'walkthroughUrl' | 'patchVersion'): Promise<void> {
    if (this.pastingField) return;
    this.pastingField = field;
    try {
      const text = await this.readClipboardText();
      if (text) this.form.controls[field].setValue(text);
    } catch {
      // Clipboard access can be denied by the browser; leave the current value unchanged.
    } finally {
      this.pastingField = null;
    }
  }

  protected syncPlayTimeFullFromPlayTime(): void {
    const playTimeValue = this.form.controls.playTime.value;
    this.form.controls.playTimeFull.setValue(playTimeValue ?? null);
  }

  protected onPlayTimeKeyDown(event: KeyboardEvent, controlName: 'playTime' | 'playTimeFull'): void {
    if (event.key !== '.' && event.key !== 'Decimal') {
      return;
    }
    event.preventDefault();
    this.applyPlayTimeDot(controlName, event.target as HTMLInputElement | null);
  }

  protected onPlayTimeBeforeInput(event: InputEvent, controlName: 'playTime' | 'playTimeFull'): void {
    if (event.data !== '.') {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    this.applyPlayTimeDot(controlName, event.target as HTMLInputElement | null);
  }

  protected onPlayTimeInput(event: Event, controlName: 'playTime' | 'playTimeFull'): void {
    const inputEvent = event as InputEvent;
    const target = event.target as HTMLInputElement | null;
    if (inputEvent?.data === '.') {
      this.applyPlayTimeDot(controlName, target);
      return;
    }
    if (target?.value && target.value.endsWith('.')) {
      this.applyPlayTimeDot(controlName, target);
    }
  }

  protected onPlayTimeWheel(event: WheelEvent): void {
    (event.target as HTMLElement)?.blur();
  }

  private applyPlayTimeDot(controlName: 'playTime' | 'playTimeFull', target: HTMLInputElement | null): void {
    const control = this.form.controls[controlName];
    const currentValue = control.value;

    let isAllSelected = false;
    if (target) {
      try {
        if (target.selectionStart === 0 && target.selectionEnd === target.value.length && target.value.length > 0) {
          isAllSelected = true;
        }
      } catch {
        // selectionStart/End may throw on input[type="number"] in some environments
      }
    }

    const rawVal = target && target.value !== '' ? target.value : (currentValue != null ? String(currentValue) : '');

    if (!rawVal || isAllSelected) {
      control.setValue(0.5);
      control.markAsDirty();
      if (target) {
        target.value = '0.5';
      }
      if (controlName === 'playTime') {
        this.focusPlayTimeFull();
      }
      return;
    }

    if (rawVal.includes('.')) {
      return;
    }

    const parsed = Number(rawVal);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const nextVal = Number(`${Math.floor(parsed)}.5`);
      control.setValue(nextVal);
      control.markAsDirty();
      if (target) {
        target.value = String(nextVal);
      }
      if (controlName === 'playTime') {
        this.focusPlayTimeFull();
      }
    } else {
      control.setValue(0.5);
      control.markAsDirty();
      if (target) {
        target.value = '0.5';
      }
      if (controlName === 'playTime') {
        this.focusPlayTimeFull();
      }
    }
  }

  private focusPlayTimeFull(): void {
    setTimeout(() => {
      const inputEl = this.playTimeFullInput?.nativeElement ?? document.querySelector<HTMLInputElement>('input[formControlName="playTimeFull"]');
      inputEl?.focus();
      inputEl?.select();
    }, 0);
  }

  protected setNoPlayTime(): void {
    this.form.controls.playTime.setValue(0);
    this.form.controls.playTimeFull.setValue(0);
    this.form.controls.playTime.markAsDirty();
    this.form.controls.playTimeFull.markAsDirty();
  }

  protected openHowLongToBeat(): void {
    const rawTitle = this.form.controls.gameTitle.value;
    const title = rawTitle.replace(/[:-]/g, ' ').replace(/\s+/g, ' ').trim();
    const query = encodeURIComponent(encodeURIComponent(title));
    const url = title ? `https://howlongtobeat.com/?q=${query}` : 'https://howlongtobeat.com';
    this.focusElement(this.playTimeInput);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  protected async deletePatch(): Promise<void> {
    if (!this.editId || this.saving) return;
    if (await this.isNotAdmin()) {
      this.status.show('เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถลบแพตช์ได้', 'error');
      return;
    }
    this.deleteConfirmOpen = true;
  }

  protected cancelDelete(): void { this.deleteConfirmOpen = false; }

  protected async confirmDelete(): Promise<void> {
    if (!this.editId || this.saving) return;
    this.deleteConfirmOpen = false;
    this.saving = true;
    this.status.show('กำลังลบแพตช์…');
    try {
      await this.patchRepository.delete(this.editId);
      this.status.show('ลบแพตช์สำเร็จ', 'success');
      this.editId = null;
      this.skipDeactivateConfirm = true;
      window.close();
      if (!window.closed) void this.router.navigateByUrl('/add', { replaceUrl: true });
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถลบแพตช์ได้', 'error');
    } finally {
      this.saving = false;
    }
  }

  private async loadEditRecord(id: string | null): Promise<void> {
    const request = ++this.editLoadRequest;
    this.editId = id;
    document.title = defaultDocumentTitle;
    this.existingCoverUrl = '';
    this.cover = undefined;
    this.coverInput?.clear();
    this.selectedTags = [];
    this.systemSearchText = '';
    this.translatorSearchText = '';
    this.form.reset({
      updateDate: this.todayInputDate(),
      haveUpdateFlag: false,
      patchVersion: '',
      playTime: null,
      playTimeFull: null,
      gameTitle: '',
      system: '',
      translatorId: '',
      patchTool: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    });
    if (!id) {
      if (this.pendingPrefillToken) {
        void this.applyPendingPrefill();
      }
      return;
    }
    this.loadingData = true;
    let shouldScrollToPlayTime = false;
    try {
      const patch = await this.patchRepository.getById(id);
      if (request !== this.editLoadRequest) return;
      if (!patch) { this.status.show('ไม่พบแพตช์ที่ต้องการแก้ไข', 'error'); return; }
      this.editId = id;
      document.title = `${patch.gameTitle} | THAI ROM DB`;
      this.existingCoverUrl = patch.coverUrl ?? '';
      this.form.patchValue({ updateDate: this.toInputDate(patch.updateDate), haveUpdateFlag: patch.haveUpdateFlag === true, patchVersion: patch.patchVersion ?? '', playTime: patch.playTime ?? null, playTimeFull: patch.playTimeFull ?? null, gameTitle: patch.gameTitle, system: patch.system, translatorId: patch.translatorId, patchTool: patch.patchTool, patchFileUrl: patch.patchFileUrl, patchedRomUrl: patch.patchedRomUrl ?? '', referenceText: patch.referenceText ?? '', referenceUrl: patch.referenceUrl ?? '', walkthroughUrl: patch.walkthroughUrl ?? '' }, { emitEvent: false });
      const selectedTranslator = this.translatorOptions.find((item) => item.id === patch.translatorId);
      if (selectedTranslator) this.translatorSearchText = this.translatorLabel(selectedTranslator);
      const selectedSystem = this.systemOptions.find((item) => item.shortName === patch.system);
      if (selectedSystem) this.systemSearchText = this.systemLabel(selectedSystem);
      const patchTags = Array.isArray(patch.tags) ? patch.tags : [];
      this.selectedTags = patchTags.filter((tagId) => this.tagSuggestions.some((tag) => tag.id === tagId));
      if (patch.playTime == null || (patch.playTime as unknown) === '' || Number(patch.playTime) < 0) {
        shouldScrollToPlayTime = true;
      }
    } finally {
      if (request === this.editLoadRequest) {
        this.loadingData = false;
        this.cdr.detectChanges();
        if (shouldScrollToPlayTime) {
          this.scrollToPlayTime();
        }
        if (this.pendingPrefillToken) {
          void this.applyPendingPrefill();
        }
      }
    }
  }

  private async applyPendingPrefill(): Promise<void> {
    const token = this.pendingPrefillToken;
    if (!token || this.appliedPrefillToken === token) return;
    const payload = this.modToolScanner.readPrefill(token);
    if (!payload) return;
    this.appliedPrefillToken = token;
    this.prefillCardKey = payload.cardKey;

    const matchedSystem = this.systemOptions.find(
      (item) =>
        item.shortName.toLowerCase() === payload.system.trim().toLowerCase() ||
        item.name.toLowerCase() === payload.system.trim().toLowerCase()
    );
    const resolvedSystem = matchedSystem ? matchedSystem.shortName : payload.system.trim();
    const selectedTranslator = this.translatorOptions.find((item) => item.id === payload.translatorId);

    if (this.editId) {
      this.form.patchValue(
        {
          patchVersion: payload.patchVersion,
          haveUpdateFlag: payload.haveUpdateFlag !== false,
          updateDate: payload.updateDate ? this.toInputDate(payload.updateDate) : this.todayInputDate()
        },
        { emitEvent: false }
      );
      this.form.markAsDirty();
      this.cdr.markForCheck();
      return;
    }

    this.form.patchValue(
      {
        gameTitle: this.normalizeGameTitle(payload.gameTitle),
        system: resolvedSystem,
        translatorId: payload.translatorId,
        patchTool: payload.patchTool || this.resolveAutoPatchTool(selectedTranslator),
        patchVersion: payload.patchVersion,
        haveUpdateFlag: payload.haveUpdateFlag === true,
        ...(payload.updateDate ? { updateDate: this.toInputDate(payload.updateDate) } : {})
      },
      { emitEvent: false }
    );
    if (selectedTranslator) {
      this.translatorSearchText = this.translatorLabel(selectedTranslator);
    }
    if (matchedSystem) {
      this.systemSearchText = this.systemLabel(matchedSystem);
    } else if (resolvedSystem) {
      this.systemSearchText = resolvedSystem;
    }
    this.form.markAsDirty();
    this.cdr.markForCheck();

    if (payload.coverUrl) {
      this.status.show('กำลังโหลดรูปปก…');
      try {
        const blob = await this.modToolScanner.fetchProxiedImage(payload.coverUrl);
        if (this.viewInitialized && this.coverInput) {
          await this.coverInput.loadFromBlob(blob);
          this.status.show('โหลดรูปปกสำเร็จ', 'success');
          this.cdr.markForCheck();
        } else {
          this.pendingPrefillCoverBlob = blob;
        }
      } catch {
        this.status.show('ไม่สามารถโหลดรูปปกอัตโนมัติได้ กรุณาเลือกรูปปกเอง', 'error');
      }
    }
  }

  private scrollToPlayTime(): void {
    requestAnimationFrame(() => {
      setTimeout(() => {
        const inputEl = this.playTimeInput?.nativeElement ?? document.querySelector<HTMLInputElement>('input[formControlName="playTime"]');
        if (inputEl) {
          inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          inputEl.focus({ preventScroll: true });
        }
      }, 150);
    });
  }
  private todayInputDate(): string {
    const now = new Date();
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  private tomorrowInputDate(): string {
    return this.offsetDayInputDate(1, '00:00');
  }
  private yesterdayInputDate(): string {
    return this.offsetDayInputDate(-1, '23:59');
  }
  private offsetDayInputDate(days: number, timeStr: string): string {
    const now = new Date();
    now.setDate(now.getDate() + days);
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${timeStr}`;
  }
  private toInputDate(value: string): string {
    const timestamp = Date.parse(value);
    if (Number.isNaN(timestamp)) return this.todayInputDate();
    const date = new Date(timestamp);
    const pad = (part: number): string => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  private toIsoDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('กรุณาระบุวันที่อัปเดตให้ถูกต้อง');
    return date.toISOString();
  }
  protected setUpdateDateNow(): void { this.form.controls.updateDate.setValue(this.todayInputDate()); }
  protected setUpdateDateTomorrow(): void { this.form.controls.updateDate.setValue(this.tomorrowInputDate()); }
  protected setUpdateDateYesterday(): void { this.form.controls.updateDate.setValue(this.yesterdayInputDate()); }
  protected setDefaultPatchTool(): void {
    const translator = this.translatorOptions.find((item) => item.id === this.form.controls.translatorId.value);
    this.form.controls.patchTool.setValue(translator?.modTool ?? '');
  }
  protected setRomPatcherTool(): void {
    this.form.controls.patchTool.setValue('https://www.marcrobledo.com/RomPatcher.js');
  }
  protected tagName(id: string): string { return this.tagSuggestions.find((tag) => tag.id === id)?.name ?? ''; }
  protected toggleTag(id: string): void { this.selectedTags = this.selectedTags.includes(id) ? this.selectedTags.filter((tag) => tag !== id) : [...this.selectedTags, id]; }
  protected filteredTagSuggestions(): Tag[] {
    const query = this.newTagName.trim().toLocaleLowerCase();
    return this.tagSuggestions
      .filter((tag) => !this.selectedTags.includes(tag.id))
      .filter((tag) => !query || tag.name.toLocaleLowerCase().includes(query))
      .slice(0, 8);
  }
  protected selectTag(tag: Tag): void {
    if (!this.selectedTags.includes(tag.id)) this.selectedTags = [...this.selectedTags, tag.id];
    this.newTagName = '';
    this.tagAutocompleteOpen = false;
    queueMicrotask(() => this.tagInput?.nativeElement.focus());
  }
  protected removeTag(id: string): void { this.selectedTags = this.selectedTags.filter((tag) => tag !== id); }
  protected onTagInput(value: string): void { this.newTagName = value; this.tagAutocompleteOpen = true; }
  protected openTagAutocomplete(): void { this.tagAutocompleteOpen = true; }
  @HostListener('document:click')
  protected closeTagAutocomplete(): void {
    this.tagAutocompleteOpen = false;
    this.translatorAutocompleteOpen = false;
    this.systemAutocompleteOpen = false;
  }
  @HostListener('window:online')
  protected onOnline(): void {
    this.isOffline.set(false);
  }
  @HostListener('window:offline')
  protected onOffline(): void {
    this.isOffline.set(true);
  }
  protected isQuickTagSelected(name: string): boolean {
    const query = name.trim().toLocaleLowerCase();
    const matched = this.tagSuggestions.find((tag) => tag.name.trim().toLocaleLowerCase() === query);
    return matched ? this.selectedTags.includes(matched.id) : false;
  }
  protected async addQuickTag(name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) return;
    const existing = this.tagSuggestions.find((tag) => tag.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase());
    if (existing) {
      this.selectTag(existing);
      return;
    }
    if (await this.isNotAdmin()) {
      this.status.show('เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเพิ่ม tag ได้', 'error');
      return;
    }
    try {
      const { data: tag, edgeSynced } = await this.tagRepository.create(trimmed);
      this.selectTag(tag);
      showEdgeSyncFeedback(this.status, 'เพิ่มหมวดหมู่สำเร็จ', edgeSynced);
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถเพิ่ม tag ได้', 'error');
    }
  }
  protected async createTag(): Promise<void> {
    const name = this.newTagName.trim();
    if (!name) return;
    await this.addQuickTag(name);
  }
  protected async createTranslator(): Promise<void> {
    if (this.savingTranslator) return;
    try {
      const name = this.newTranslatorName.trim();
      if (!name || !this.newTranslatorShortName.trim()) { this.status.show('กรุณาระบุชื่อย่อและชื่อเต็มของทีมแปล', 'error'); return; }
      if (await this.isNotAdmin()) {
        this.status.show('เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเพิ่มทีมแปลได้', 'error');
        return;
      }
      this.savingTranslator = true;
      this.status.show('กำลังบันทึกทีมแปล…');
      const { data: translator, edgeSynced } = await this.translatorRepository.create(this.newTranslatorShortName, name, removeFacebookReference(this.newTranslatorLink), this.newTranslatorModTool, this.newTranslatorAutoPatchTool);
      this.translatorOptions = [...this.translatorOptions.filter((item) => item.id !== translator.id), translator].sort(compareDropdownLabels);
      this.form.controls.translatorId.setValue(translator.id);
      if (!this.editId) this.form.controls.patchTool.setValue(this.resolveAutoPatchTool(translator));
      this.newTranslatorName = '';
      this.newTranslatorShortName = '';
      this.newTranslatorLink = '';
      this.newTranslatorModTool = '';
      this.newTranslatorAutoPatchTool = true;
      this.translatorDialogOpen = false;
      showEdgeSyncFeedback(this.status, 'เพิ่มทีมแปลสำเร็จ', edgeSynced);
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถเพิ่มทีมแปลได้', 'error');
    } finally {
      this.savingTranslator = false;
    }
  }
  protected openTranslatorDialog(): void {
    this.newTranslatorAutoPatchTool = true;
    this.translatorDialogOpen = true;
  }
  protected closeTranslatorDialog(): void { this.translatorDialogOpen = false; }
  protected async createSystem(): Promise<void> {
    if (this.savingSystem) return;
    try {
      if (await this.isNotAdmin()) {
        this.status.show('เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเพิ่มเครื่องเกมได้', 'error');
        return;
      }
      this.savingSystem = true;
      this.status.show('กำลังบันทึกเครื่องเกม…');
      const { data: system, edgeSynced } = await this.systemRepository.create(this.newSystemShortName, this.newSystemName);
      this.form.controls.system.setValue(system.shortName);
      this.systemSearchText = this.systemLabel(system);
      this.newSystemName = '';
      this.newSystemShortName = '';
      this.systemDialogOpen = false;
      showEdgeSyncFeedback(this.status, 'เพิ่มเครื่องเกมสำเร็จ', edgeSynced);
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถเพิ่มเครื่องเกมได้', 'error');
    } finally {
      this.savingSystem = false;
    }
  }

  protected openSystemDialog(): void { this.systemDialogOpen = true; }
  protected closeSystemDialog(): void { this.systemDialogOpen = false; }

  protected openFbPostDialog(): void {
    this.fbPostApiKey = this.modToolScanner.getSavedApiKey?.() ?? '';
    this.fbPostModels = this.modToolScanner.getSavedModels?.() ?? [...DEFAULT_GEMINI_MODELS];
    this.fbPostModel = this.modToolScanner.getSelectedModel?.('gemini-3.5-flash-lite') ?? 'gemini-3.5-flash-lite';
    this.fbPostDialogOpen = true;
    this.cdr.detectChanges();
    const textareaEl = this.fbPostTextarea?.nativeElement;
    if (textareaEl) {
      textareaEl.focus();
      if (this.fbPostText) {
        textareaEl.select();
      }
    }
  }

  protected closeFbPostDialog(): void {
    if (this.parsingFbPost || this.loadingFbPostModels) return;
    this.fbPostDialogOpen = false;
  }

  protected onFbPostApiKeyChange(value: string): void {
    this.fbPostApiKey = value;
    this.modToolScanner.saveApiKey?.(value);
  }

  protected clearFbPostApiKey(): void {
    this.fbPostApiKey = '';
    this.modToolScanner.saveApiKey?.('');
    this.status.show('ล้าง Gemini API Key แล้ว (จะใช้คีย์หลักจาก Worker)', 'info');
  }

  protected toggleShowFbPostApiKey(): void {
    this.showFbPostApiKey = !this.showFbPostApiKey;
  }

  protected onFbPostModelChange(modelId: string): void {
    this.fbPostModel = modelId;
    this.modToolScanner.saveSelectedModel?.(modelId);
  }

  protected async refreshFbPostModels(): Promise<void> {
    if (this.loadingFbPostModels || this.parsingFbPost) return;
    this.loadingFbPostModels = true;
    this.status.show('กำลังดึงรายชื่อโมเดล Gemini...');
    try {
      const fetched = await this.modToolScanner.fetchGeminiModels(this.fbPostApiKey);
      if (fetched.length === 0) {
        this.status.show('ไม่พบโมเดลที่รองรับ generateContent', 'error');
        return;
      }
      this.fbPostModels = fetched;
      this.modToolScanner.saveModels?.(fetched);
      if (!fetched.some((m) => m.id === this.fbPostModel)) {
        this.onFbPostModelChange(fetched[0].id);
      }
      this.status.show(`ดึงรายชื่อโมเดลสำเร็จ (${fetched.length} โมเดล)`, 'success');
    } catch (error) {
      this.status.show(error instanceof Error ? error.message : 'ไม่สามารถดึงรายชื่อโมเดลได้', 'error');
    } finally {
      this.loadingFbPostModels = false;
    }
  }

  protected async pasteFbPostFromClipboard(): Promise<void> {
    if (this.pastingFbPost || this.parsingFbPost) return;
    this.pastingFbPost = true;
    try {
      const text = await this.readClipboardText();
      if (text) {
        this.fbPostText = text;
      }
    } catch {
      // Clipboard access can be denied by the browser; leave the current value unchanged.
    } finally {
      this.pastingFbPost = false;
    }
  }

  protected async analyzeFbPost(): Promise<void> {
    const trimmedText = this.fbPostText.trim();
    if (!trimmedText || this.parsingFbPost) return;

    this.parsingFbPost = true;
    this.status.show('กำลังวิเคราะห์ข้อความจาก Facebook Post…');
    try {
      const systems = this.systemOptions.map((system) => system.shortName);
      const result = await this.modToolScanner.parseFacebookPost(
        trimmedText,
        systems,
        this.fbPostApiKey,
        this.fbPostModel
      );
      const normalizedTitle = result.gameTitle ? this.normalizeGameTitle(result.gameTitle) : '';
      const matchedSystem = result.system ? this.findSystemOption(result.system) : undefined;

      if (!normalizedTitle && !matchedSystem) {
        this.status.show('ไม่พบชื่อเกมหรือเครื่องเกมจากข้อความนี้', 'error');
        return;
      }

      if (normalizedTitle) {
        this.form.controls.gameTitle.setValue(normalizedTitle);
      }
      if (matchedSystem) {
        this.selectSystem(matchedSystem);
      }

      this.fbPostDialogOpen = false;
      if (normalizedTitle && matchedSystem) {
        this.status.show('กรอกชื่อเกมและเครื่องเกมเรียบร้อยแล้ว', 'success');
      } else if (normalizedTitle) {
        this.status.show('กรอกชื่อเกมเรียบร้อยแล้ว (ไม่พบเครื่องเกมที่ตรงกัน)', 'success');
      } else {
        this.status.show('กรอกเครื่องเกมเรียบร้อยแล้ว (ไม่พบชื่อเกม)', 'success');
      }
    } catch (error) {
      this.status.show(
        error instanceof Error ? error.message : 'ไม่สามารถวิเคราะห์ข้อความจาก Facebook Post ได้',
        'error'
      );
    } finally {
      this.parsingFbPost = false;
    }
  }

  private findSystemOption(rawSystem: string): SystemMaster | undefined {
    const needle = rawSystem.trim().toLocaleLowerCase();
    if (!needle) return undefined;
    return (
      this.systemOptions.find((system) => system.shortName.trim().toLocaleLowerCase() === needle) ??
      this.systemOptions.find((system) => system.name.trim().toLocaleLowerCase() === needle)
    );
  }

}
