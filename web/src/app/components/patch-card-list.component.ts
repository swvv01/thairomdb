import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, Output, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Location, NgTemplateOutlet } from '@angular/common';
import { Patch, Tag, Translator } from '../models/patch.models';
import { browseRoute } from '../shared/browse-route.util';
import { SystemMaster } from '../repositories/system.repository';
import { StatusMessageService } from '../shared/status-message.service';
import { GameLibraryService } from '../services/game-library.service';
import { BrowseGridModeService } from '../services/browse-grid-mode.service';
import { ImageProcessorService } from '../services/image-processor.service';

@Component({
  selector: 'app-patch-card-list',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './patch-card-list.component.html',
  styleUrl: './patch-card-list.component.css'
})
export class PatchCardListComponent implements AfterViewInit, OnDestroy {
  private static readonly newGameWindowMs = 7 * 24 * 60 * 60 * 1000;
  private readonly status = inject(StatusMessageService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly location = inject(Location);
  private readonly imageProcessor = inject(ImageProcessorService);
  protected readonly libraryService = inject(GameLibraryService);
  protected readonly gridModeService = inject(BrowseGridModeService);

  protected readonly patchesSignal = signal<Patch[]>([]);
  @Input() set patches(value: Patch[]) {
    this.patchesSignal.set(value || []);
  }
  get patches(): Patch[] {
    return this.patchesSignal();
  }

  @Input() translators: Translator[] = [];
  @Input() systems: SystemMaster[] = [];
  @Input() tags: Tag[] = [];
  @Input() canEdit = false;
  @Input() forceCardMode = false;
  @Input() set externalDetailPatch(patch: Patch | null) {
    if (patch) {
      this.activeDetailPatch.set(patch);
    }
  }
  @Output() detailModalClosed = new EventEmitter<void>();
  protected readonly loadedImages = signal(new Set<string>());
  protected readonly downloadingPatchId = signal<string | null>(null);
  protected readonly togglingLibraryId = signal<string | null>(null);
  protected readonly sharingPatchId = signal<string | null>(null);
  protected readonly activeVersionPatch = signal<Patch | null>(null);
  protected readonly activeDetailPatch = signal<Patch | null>(null);

  protected readonly columnCount = signal(4);
  private resizeObserver: ResizeObserver | null = null;

  protected readonly masonryColumns = computed(() => {
    const cols = this.columnCount();
    const result: Patch[][] = Array.from({ length: cols }, () => []);
    const list = this.patchesSignal();
    for (let i = 0; i < list.length; i++) {
      result[i % cols].push(list[i]);
    }
    return result;
  });

  ngAfterViewInit(): void {
    if (typeof window !== 'undefined' && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.contentRect.width;
          if (width > 0) {
            const count = Math.max(1, width >= 440 ? Math.max(2, Math.floor((width + 12) / (250 + 12))) : 1);
            this.columnCount.set(count);
          }
        }
      });
      this.resizeObserver.observe(this.hostEl.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  @HostListener('document:keydown.escape')
  protected onEscapeKey(): void {
    if (this.activeVersionPatch()) {
      this.closeVersionModal();
      return;
    }
    if (this.activeDetailPatch()) {
      this.closeDetailModal();
    }
  }

  openDetailModal(patch: Patch): void {
    this.activeDetailPatch.set(patch);
  }

  closeDetailModal(): void {
    if (!this.activeDetailPatch()) return;
    this.activeDetailPatch.set(null);
    this.detailModalClosed.emit();
  }

  protected isMobile(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 34rem)').matches;
  }

  protected coverPatchTarget(patch: Patch): { url: string; label: string } | null {
    const patchTool = patch.patchTool?.trim();
    if (patchTool) {
      return { url: patchTool, label: 'เปิด Patch Tool' };
    }
    const patchFileUrl = patch.patchFileUrl?.trim();
    if (patchFileUrl) {
      return { url: patchFileUrl, label: 'เปิด Patch' };
    }
    return null;
  }

  protected onCoverClick(patch: Patch): void {
    if (this.isMobile()) {
      this.openDetailModal(patch);
      return;
    }
    const target = this.coverPatchTarget(patch);
    if (target && typeof window !== 'undefined') {
      window.open(target.url, '_blank', 'noopener,noreferrer');
    }
  }

  protected openVersionModal(patch: Patch): void {
    this.activeVersionPatch.set(patch);
  }

  protected closeVersionModal(): void {
    this.activeVersionPatch.set(null);
  }

  protected getFirstVersionLine(patchVersion: string): string {
    const firstLine = patchVersion.trim().split(/\r?\n/)[0];
    return firstLine ? firstLine.trim() : '';
  }

  protected hasMultipleVersionLines(patchVersion: string): boolean {
    const lines = patchVersion.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.length > 1;
  }

  protected async toggleLibrary(patch: Patch): Promise<void> {
    if (this.togglingLibraryId() === patch.id) return;
    this.togglingLibraryId.set(patch.id);
    try {
      await this.libraryService.toggleLibrary(patch.id, patch.gameTitle);
    } finally {
      this.togglingLibraryId.set(null);
    }
  }

  protected buildShareUrl(patch: Patch): string {
    const translator = (this.translatorShortName(patch) ?? this.translatorName(patch)).trim();
    const baseRoute = translator ? browseRoute('translator', translator) : '/';
    const separator = baseRoute.includes('?') ? '&' : '?';
    const internalUrl = `${baseRoute}${separator}game=${encodeURIComponent(patch.id)}`;
    const externalUrl = this.location.prepareExternalUrl(internalUrl);
    if (typeof window === 'undefined') {
      return externalUrl;
    }
    return new URL(externalUrl, window.location.href).toString();
  }

  protected async sharePatch(patch: Patch): Promise<void> {
    if (this.sharingPatchId() === patch.id) return;
    this.sharingPatchId.set(patch.id);
    const shareUrl = this.buildShareUrl(patch);
    const translator = this.translatorName(patch).trim();
    const shareText = translator
      ? `${patch.gameTitle}${patch.system.trim() ? ` [${patch.system.trim()}]` : ''} - แปลไทยโดย ${translator}`
      : patch.gameTitle;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: patch.gameTitle,
            text: shareText,
            url: shareUrl
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Fall through to clipboard copy if Web Share fails for non-cancel reasons.
        }
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        this.status.show('คัดลอกลิงก์เกมแล้ว', 'success');
      } else {
        this.status.show('ไม่สามารถคัดลอกลิงก์ได้', 'error');
      }
    } catch {
      this.status.show('ไม่สามารถคัดลอกลิงก์ได้', 'error');
    } finally {
      this.sharingPatchId.set(null);
    }
  }
  protected translatorLink(patch: Patch): string | undefined {
    return this.translators.find((translator) => translator.id === patch.translatorId)?.link;
  }
  protected translatorTool(patch: Patch): string | undefined {
    return this.translators.find((translator) => translator.id === patch.translatorId)?.modTool;
  }
  protected translatorShortName(patch: Patch): string | undefined {
    return this.translators.find((translator) => translator.id === patch.translatorId)?.shortName;
  }
  protected translatorName(patch: Patch): string {
    return this.translators.find((translator) => translator.id === patch.translatorId)?.name ?? patch.translatedBy;
  }
  protected coverFilename(patch: Patch): string {
    const gameTitle = patch.gameTitle.trim().replace(/:/g, ' -').replace(/\s+/g, ' ');
    const shortName = this.translators.find((item) => item.id === patch.translatorId)?.shortName.trim().replace(/\s+/g, ' ');
    return `${shortName ? `${gameTitle} (Thai by ${shortName})` : gameTitle || 'cover'}.png`;
  }
  protected cardTags(patch: Patch): Tag[] {
    return patch.tags.map((id) => this.tags.find((tag) => tag.id === id)).filter((tag): tag is Tag => Boolean(tag));
  }
  protected browseRoute = browseRoute;
  protected systemName(shortName: string): string {
    return this.systems.find((system) => system.shortName === shortName)?.name ?? shortName;
  }
  protected hasTags(tags: string[]): boolean {
    return tags.some((tag) => tag.trim().length > 0);
  }
  protected hasDownloadLinks(patch: Patch): boolean {
    return Boolean(patch.coverUrl || patch.patchTool || patch.patchFileUrl || patch.referenceUrl || patch.walkthroughUrl || patch.patchedRomUrl);
  }
  protected formatUpdateDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('th-TH', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(date);
  }
  protected formatCardPlayTime(patch: Patch): string {
    if (patch.playTime === 0) {
      return 'ไม่มีข้อมูล';
    }
    const hasPlayTime = patch.playTime != null && patch.playTime > 0;
    const hasPlayTimeFull = patch.playTimeFull != null && patch.playTimeFull > 0;
    if (hasPlayTime && hasPlayTimeFull) {
      if (patch.playTime === patch.playTimeFull) {
        return `${patch.playTime} ชั่วโมง`;
      }
      return `${patch.playTime} - ${patch.playTimeFull} ชั่วโมง`;
    }
    if (hasPlayTime) {
      return `${patch.playTime} ชั่วโมง`;
    }
    return `${patch.playTimeFull} ชั่วโมง`;
  }
  protected onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = 'assets/images/no-image.jpg';
  }
  protected onImageLoad(patchId: string): void {
    this.loadedImages.update((loaded) => new Set(loaded).add(patchId));
  }
  protected imageUrl(patch: Patch): string {
    return patch.coverUrl || 'assets/images/no-image.jpg';
  }
  protected async downloadCover(event: Event, patch: Patch): Promise<void> {
    const mouseEvent = event as MouseEvent;
    if (mouseEvent.ctrlKey || mouseEvent.metaKey || mouseEvent.button === 1) {
      return;
    }
    event.preventDefault();
    if (this.downloadingPatchId() === patch.id) return;
    this.downloadingPatchId.set(patch.id);

    this.status.show('กำลังดาวน์โหลดภาพปก…');
    try {
      const sep = patch.coverUrl.includes('?') ? '&' : '?';
      const downloadUrl = `${patch.coverUrl}${sep}download=1`;
      const response = await fetch(downloadUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let blob = await response.blob();
      if (blob.type !== 'image/png') {
        blob = await this.imageProcessor.convertToPng(blob);
      }
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = this.coverFilename(patch);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
      this.status.show('ดาวน์โหลดภาพปกสำเร็จ', 'success');
    } catch {
      window.open(patch.coverUrl, '_blank', 'noopener,noreferrer');
      this.status.show('ไม่สามารถดาวน์โหลดภาพปกโดยตรงได้ ระบบได้เปิดรูปในแท็บใหม่ให้แล้ว', 'error');
    } finally {
      this.downloadingPatchId.set(null);
    }
  }
  protected isNewGame(updateDate: string): boolean {
    const timestamp = Date.parse(updateDate);
    const now = Date.now();
    return !Number.isNaN(timestamp)
      && timestamp >= now - PatchCardListComponent.newGameWindowMs
      && timestamp <= now;
  }
}
