import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PatchRepository } from '../repositories/patch.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import { GameListSortField, Patch, Tag, Translator } from '../models/patch.models';
import { GameListControlsComponent } from '../components/game-list-controls.component';
import { PatchCardListComponent } from '../components/patch-card-list.component';
import { AuthService } from '../services/auth.service';
import { BrowseFilterStateService } from '../shared/browse-filter-state.service';
import { BrowseRouteKind, isPortMasterSystem, normalizeBrowseName } from '../shared/browse-route.util';
import { SystemMaster, SystemRepository } from '../repositories/system.repository';
import { PatchCacheService } from '../services/patch-cache.service';
import { TagRepository } from '../repositories/tag.repository';
import { StatusMessageService } from '../shared/status-message.service';
import { GameLibraryService } from '../services/game-library.service';
import { BrowseGridModeService } from '../services/browse-grid-mode.service';

@Component({
  selector: 'app-browse-page',
  standalone: true,
  imports: [RouterLink, GameListControlsComponent, PatchCardListComponent],
  styleUrl: './browse-page.component.css',
  templateUrl: './browse-page.component.html'
})
export class BrowsePageComponent implements OnInit, OnDestroy {
  private static readonly homeTitle = 'รวมข้อมูล ROM Hack แปลไทย | THAI ROM DB Since 2026';
  private static readonly todayWindowMs = 24 * 60 * 60 * 1000;
  private static readonly weekWindowMs = 7 * 24 * 60 * 60 * 1000;
  private readonly titleService = inject(Title);
  private readonly patchRepository = inject(PatchRepository);
  private readonly filterState = inject(BrowseFilterStateService);
  private readonly translatorRepository = inject(TranslatorRepository);
  private readonly tagRepository = inject(TagRepository);
  private readonly systemRepository = inject(SystemRepository);
  private readonly patchCache = inject(PatchCacheService);
  private readonly statusMessageService = inject(StatusMessageService);
  private readonly libraryService = inject(GameLibraryService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly gridModeService = inject(BrowseGridModeService);
  protected readonly isOffline = signal(typeof navigator !== 'undefined' && !navigator.onLine);
  protected readonly hasBottomBanner = computed(() => this.isOffline() || !!this.statusMessageService.message());
  private lastClearAllRequest = this.filterState.clearAllRequested();
  protected readonly patches = signal<Patch[]>([]);
  protected readonly keyword = signal('');
  protected readonly selectedTag = this.filterState.selectedTag;
  protected readonly selectedTranslatorId = this.filterState.selectedTranslatorId;
  protected readonly selectedSystem = this.filterState.selectedSystem;
  protected readonly systems = computed(() => {
    const kind = this.routeKind();
    const patches = this.patches().filter((patch) => {
      if (kind === 'library') return this.libraryService.isInLibrary(patch.id);
      if (kind === 'port') return isPortMasterSystem(patch.system);
      if (kind === null) return !isPortMasterSystem(patch.system);
      return true;
    });
    return [...new Set(patches.map((patch) => patch.system.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { sensitivity: 'base' }));
  });
  protected readonly translators = signal<Translator[]>([]);
  protected readonly tags = signal<Tag[]>([]);
  protected readonly systemMasters = signal<SystemMaster[]>([]);
  private readonly systemsLoaded = signal(false);
  protected readonly loading = signal(true);
  protected readonly unavailable = signal(false);
  protected readonly showBackToTop = signal(false);
  protected readonly showFloatingAddGame = signal(false);
  public static readonly viewModeStorageKey = 'thairomdb_browse_view_mode';
  public static readonly playTimeUnitStorageKey = 'thairomdb_browse_playtime_unit';

  private static getSavedViewMode(): 'scroll' | 'page' {
    if (typeof window === 'undefined') return 'scroll';
    try {
      const saved = window.localStorage.getItem(BrowsePageComponent.viewModeStorageKey);
      return saved === 'page' ? 'page' : 'scroll';
    } catch {
      return 'scroll';
    }
  }

  private static saveViewMode(mode: 'scroll' | 'page'): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BrowsePageComponent.viewModeStorageKey, mode);
    } catch {
      // storage can be unavailable
    }
  }

  private static getSavedPlayTimeUnit(): 'hours' | 'detailed' | 'daily' {
    if (typeof window === 'undefined') return 'hours';
    try {
      const saved = window.localStorage.getItem(BrowsePageComponent.playTimeUnitStorageKey);
      if (saved === 'detailed' || saved === 'daily') return saved;
      return 'hours';
    } catch {
      return 'hours';
    }
  }

  private static savePlayTimeUnit(unit: 'hours' | 'detailed' | 'daily'): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BrowsePageComponent.playTimeUnitStorageKey, unit);
    } catch {
      // storage can be unavailable
    }
  }

  protected readonly playTimeUnit = signal<'hours' | 'detailed' | 'daily'>(BrowsePageComponent.getSavedPlayTimeUnit());

  protected readonly isForcedPageMode = signal(!!this.route.snapshot.data['pageMode']);
  protected readonly isPageMode = signal(
    !!this.route.snapshot.data['pageMode'] || BrowsePageComponent.getSavedViewMode() === 'page'
  );
  protected readonly effectivePageMode = computed(() => !this.gridModeService.activeGridMode() && this.isPageMode());
  private infiniteScrollObserver?: IntersectionObserver;
  private currentSentinel?: HTMLElement;

  @ViewChild('infiniteScrollSentinel')
  set infiniteScrollSentinel(ref: ElementRef<HTMLElement> | undefined) {
    const el = ref?.nativeElement;
    if (this.currentSentinel === el) return;
    if (this.currentSentinel && this.infiniteScrollObserver) {
      this.infiniteScrollObserver.unobserve(this.currentSentinel);
    }
    this.currentSentinel = el;
    if (el && this.infiniteScrollObserver) {
      this.infiniteScrollObserver.observe(el);
    }
  }

  private initInfiniteScrollObserver(): void {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    this.infiniteScrollObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && this.gridModeService.activeGridMode() && this.hasMore()) {
            this.loadMore();
          }
        }
      },
      {
        root: null,
        rootMargin: '400px',
        threshold: 0
      }
    );
    if (this.currentSentinel) {
      this.infiniteScrollObserver.observe(this.currentSentinel);
    }
  }
  protected readonly currentPage = signal(1);
  protected readonly pageSize = computed(() => this.gridModeService.activeGridMode() ? 50 : 10);
  private readonly gridModeEffect = effect(() => {
    this.gridModeService.activeGridMode();
    untracked(() => {
      this.currentPage.set(1);
    });
  });
  protected readonly sortBy = signal<GameListSortField>('updateDate');
  protected readonly direction = signal<'asc' | 'desc'>('desc');
  protected readonly playTimeStatus = signal<'missing' | 'no-max' | null>(null);
  private readonly queryStateReady = signal(false);
  private readonly translatorQuery = signal<string | null>(null);
  protected readonly requestedGameId = signal<string | null>(null);
  protected readonly requestedDetailPatch = signal<Patch | null>(null);
  private resolvingGameId: string | null = null;
  protected readonly routeKind = signal<BrowseRouteKind | null>(null);
  private readonly routeSlug = signal<string | null>(null);
  private readonly clearAllEffect = effect(() => {
    const request = this.filterState.clearAllRequested();
    if (request === this.lastClearAllRequest) return;
    this.lastClearAllRequest = request;
    this.keyword.set('');
    this.playTimeStatus.set(null);
    this.sortBy.set('updateDate');
    this.direction.set('desc');
    this.currentPage.set(1);
  }, { allowSignalWrites: true });
  private isNavigating(): boolean {
    return typeof this.router.getCurrentNavigation === 'function' && this.router.getCurrentNavigation() !== null;
  }
  private areQueryParamsEqual(next: Record<string, string | null>): boolean {
    const currentMap = this.route.snapshot?.queryParamMap;
    const currentKeys = currentMap ? currentMap.keys.filter((k) => !!currentMap.get(k)) : [];
    const nextKeys = Object.keys(next).filter((k) => next[k] != null && next[k] !== '');
    if (currentKeys.length !== nextKeys.length) return false;
    for (const key of nextKeys) {
      if (currentMap?.get(key) !== next[key]) return false;
    }
    return true;
  }
  private readonly queryStateEffect = effect(() => {
    if (!this.queryStateReady()) return;
    const keyword = this.keyword().trim();
    const translatorId = this.selectedTranslatorId();
    const system = this.selectedSystem();
    const sortBy = this.sortBy();
    const direction = this.direction();
    const page = untracked(() => this.currentPage());
    const playTimeStatus = untracked(() => this.playTimeStatus());
    const translator = this.translators().find((item) => item.id === translatorId)?.shortName || null;
    const nextParams: Record<string, string | null> = {
      q: keyword || null,
      translator: translator || null,
      system: system || null,
      playTimeStatus: playTimeStatus || null,
      sort: sortBy === 'updateDate' ? null : sortBy,
      dir: direction === 'desc' ? null : direction,
      page: this.effectivePageMode() && page > 1 ? String(page) : null,
      game: this.requestedGameId() || null
    };

    if (this.isNavigating()) return;
    if (this.areQueryParamsEqual(nextParams)) return;

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: nextParams,
      replaceUrl: true
    });
  });
  private readonly requestedGameEffect = effect(() => {
    const gameId = this.requestedGameId();
    if (!gameId) {
      this.requestedDetailPatch.set(null);
      return;
    }
    const found = this.patches().find((patch) => patch.id === gameId);
    if (found) {
      this.requestedDetailPatch.set(found);
      return;
    }
    if (this.patchesLoaded() && this.resolvingGameId !== gameId) {
      this.resolvingGameId = gameId;
      void this.resolveMissingRequestedGame(gameId);
    }
  }, { allowSignalWrites: true });

  private async resolveMissingRequestedGame(gameId: string): Promise<void> {
    try {
      const patch = await this.patchRepository.getById(gameId);
      if (this.requestedGameId() !== gameId) return;
      if (patch) {
        this.requestedDetailPatch.set(patch);
      } else {
        this.statusMessageService.show('ไม่พบข้อมูลเกมที่ต้องการ', 'error');
        this.onDetailModalClosed();
      }
    } catch {
      if (this.requestedGameId() !== gameId) return;
      this.statusMessageService.show('ไม่พบข้อมูลเกมที่ต้องการ', 'error');
      this.onDetailModalClosed();
    } finally {
      if (this.resolvingGameId === gameId) {
        this.resolvingGameId = null;
      }
    }
  }

  protected onDetailModalClosed(): void {
    this.requestedGameId.set(null);
    this.requestedDetailPatch.set(null);
    if (this.route.snapshot?.queryParamMap?.has('game')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { game: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }
  }

  private readonly forceRefreshEffect = effect(() => {
    if (this.patchCache.refreshRequested() === 0) return;
    this.loading.set(true);
    this.unavailable.set(false);
    this.loadPatches();
  }, { allowSignalWrites: true });
  private readonly selectedRouteLabels = computed(() => {
    const translator = this.translators().find((item) => item.id === this.selectedTranslatorId());
    return [translator?.name.trim() ?? '', this.selectedSystem()?.trim() ?? ''].filter(Boolean);
  });
  protected readonly activeRouteLabel = computed(() => {
    const kind = this.routeKind();
    const selectedLabels = this.selectedRouteLabels();
    if (kind === 'library') return this.joinRouteLabels('คลังเกมของฉัน', ...selectedLabels);
    if (kind === 'rom') return this.joinRouteLabels('รอมแปลไทย', ...selectedLabels);
    if (kind === 'port') return this.joinRouteLabels('Port Master', ...selectedLabels);
    if (kind === 'walkthrough') return this.joinRouteLabels('มีบทสรุป', ...selectedLabels);
    if (kind === 'today') return this.joinRouteLabels('เกมใหม่วันนี้', ...selectedLabels);
    if (kind === 'week') return this.joinRouteLabels('เกมใหม่สัปดาห์นี้', ...selectedLabels);
    if (kind === 'tag') {
      const slug = this.routeSlug();
      const tag = this.tags().find((item) => item.slug === (slug ? decodeURIComponent(slug) : ''));
      return this.joinRouteLabels(tag?.name ?? '', ...selectedLabels) || 'เกมทั้งหมด';
    }
    const playTimeStatus = this.playTimeStatus();
    if (playTimeStatus === 'missing') return this.joinRouteLabels('ยังไม่ระบุเวลาเล่น', ...selectedLabels);
    if (playTimeStatus === 'no-max') return this.joinRouteLabels('ยังไม่ระบุเวลาเล่นสูงสุด', ...selectedLabels);
    return this.joinRouteLabels(...selectedLabels) || 'เกมทั้งหมด';
  });

  private readonly pageTitleEffect = effect(() => {
    const kind = this.routeKind();
    let title = BrowsePageComponent.homeTitle;
    if (kind === 'today') {
      title = 'อัปเดตวันนี้ - THAI ROM DB';
    } else if (kind === 'week') {
      title = 'อัปเดตสัปดาห์นี้ - THAI ROM DB';
    } else if (kind === 'rom') {
      title = 'รวมเกมแปลไทย - THAI ROM DB';
    } else if (kind === 'port') {
      title = 'PortMaster แปลไทย - THAI ROM DB';
    } else if (kind === 'walkthrough') {
      title = 'บทสรุปเกม - THAI ROM DB';
    } else if (kind === 'library') {
      title = 'คลังเกม - THAI ROM DB';
    } else if (kind === 'system') {
      const system = this.selectedSystem()?.trim() ?? '';
      title = system ? `${system} - THAI ROM DB` : 'เครื่องเกม - THAI ROM DB';
    } else if (kind === 'translator') {
      const translator = this.translators().find((item) => item.id === this.selectedTranslatorId())?.name.trim() ?? '';
      title = translator ? `${translator} - THAI ROM DB` : 'ทีมแปล - THAI ROM DB';
    } else if (kind === 'tag') {
      const slug = this.routeSlug();
      const decoded = slug ? decodeURIComponent(slug) : '';
      const tag = this.tags().find((item) => item.slug === decoded)?.name.trim() ?? '';
      title = tag ? `${tag} - THAI ROM DB` : 'หมวดหมู่ - THAI ROM DB';
    }
    this.titleService.setTitle(title);
  });

  private joinRouteLabels(...labels: string[]): string {
    return labels.filter(Boolean).join(' - ');
  }
  private readonly patchesLoaded = signal(false);
  private readonly translatorsLoaded = signal(false);
  private readonly tagsLoaded = signal(false);
  protected readonly filters = computed(() => ({ keyword: this.keyword(), tag: this.selectedTag(), translatorId: this.selectedTranslatorId(), system: this.selectedSystem(), sortBy: this.sortBy(), sortDirection: this.direction() }));
  private matchesPatchBase(patch: Patch): boolean {
    if (this.routeKind() === 'library' && !this.libraryService.isInLibrary(patch.id)) return false;
    if (this.routeKind() === 'rom' && !patch.patchedRomUrl?.trim()) return false;
    if (this.routeKind() === 'walkthrough' && !patch.walkthroughUrl?.trim()) return false;
    if (this.routeKind() === 'port' && !isPortMasterSystem(patch.system)) return false;
    if (this.routeKind() === null && isPortMasterSystem(patch.system)) return false;
    const kind = this.routeKind();
    if ((kind === 'today' || kind === 'week') && !this.isInRecentWindow(patch.updateDate, kind)) return false;
    const playTimeStatus = this.playTimeStatus();
    if (playTimeStatus === 'missing' && patch.playTime != null) return false;
    if (playTimeStatus === 'no-max' && !(typeof patch.playTime === 'number' && patch.playTime > 0 && patch.playTimeFull == null)) return false;
    const tag = this.selectedTag();
    if (tag && !patch.tags.includes(tag)) return false;
    const query = this.keyword().trim().toLocaleLowerCase('th');
    if (!query) return true;
    return [patch.gameTitle, patch.patchVersion, patch.system, patch.translatedBy]
      .some((value) => value.trim().toLocaleLowerCase('th').includes(query));
  }

  protected readonly translatorCounts = computed(() => {
    const counts: Record<string, number> = {};
    const system = this.selectedSystem();
    const normalizedSystem = system ? normalizeBrowseName(system).toLocaleLowerCase('th') : null;

    for (const patch of this.patches()) {
      if (!this.matchesPatchBase(patch)) continue;
      if (normalizedSystem && normalizeBrowseName(patch.system).toLocaleLowerCase('th') !== normalizedSystem) {
        continue;
      }
      if (patch.translatorId) {
        counts[patch.translatorId] = (counts[patch.translatorId] || 0) + 1;
      }
    }
    return counts;
  });

  protected readonly systemCounts = computed(() => {
    const counts: Record<string, number> = {};
    const translatorId = this.selectedTranslatorId();

    for (const patch of this.patches()) {
      if (!this.matchesPatchBase(patch)) continue;
      if (translatorId && patch.translatorId !== translatorId) {
        continue;
      }
      const key = normalizeBrowseName(patch.system).toLocaleLowerCase('th');
      if (key) {
        counts[key] = (counts[key] || 0) + 1;
      }
    }
    return counts;
  });

  protected readonly sortedPatches = computed(() => this.patches().filter((patch) => {
    if (!this.matchesPatchBase(patch)) return false;
    const translatorId = this.selectedTranslatorId();
    if (translatorId && patch.translatorId !== translatorId) return false;
    const system = this.selectedSystem();
    if (system && normalizeBrowseName(patch.system).toLocaleLowerCase('th') !== normalizeBrowseName(system).toLocaleLowerCase('th')) return false;
    return true;
  }).sort((a, b) => {
    const field = this.sortBy();
    if (field === 'playTime') {
      const tierA = typeof a.playTime === 'number' && a.playTime > 0 ? 1 : a.playTime === 0 ? 2 : 3;
      const tierB = typeof b.playTime === 'number' && b.playTime > 0 ? 1 : b.playTime === 0 ? 2 : 3;
      if (tierA !== tierB) return tierA - tierB;
      if (tierA === 1) {
        const diff = (a.playTime! - b.playTime!) * (this.direction() === 'asc' ? 1 : -1);
        if (diff !== 0) return diff;
      }
      return a.gameTitle.localeCompare(b.gameTitle, 'th', { sensitivity: 'base' });
    }
    const primary = field === 'updateDate'
      ? (Number.isNaN(Date.parse(a.updateDate)) ? Number.NEGATIVE_INFINITY : Date.parse(a.updateDate))
      - (Number.isNaN(Date.parse(b.updateDate)) ? Number.NEGATIVE_INFINITY : Date.parse(b.updateDate))
      : a[field].localeCompare(b[field], 'th', { sensitivity: 'base' });
    if (primary !== 0) return primary * (this.direction() === 'asc' ? 1 : -1);
    return a.id.localeCompare(b.id);
  }));
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.sortedPatches().length / this.pageSize())));
  protected readonly pageNumbers = computed(() => Array.from({ length: this.totalPages() }, (_, index) => index + 1));
  protected readonly paginatedPatches = computed(() => {
    if (this.effectivePageMode()) {
      const page = Math.min(this.currentPage(), this.totalPages());
      const start = (page - 1) * this.pageSize();
      return this.sortedPatches().slice(start, start + this.pageSize());
    }
    const count = Math.min(this.currentPage() * this.pageSize(), this.sortedPatches().length);
    return this.sortedPatches().slice(0, count);
  });
  protected readonly hasMore = computed(() => this.paginatedPatches().length < this.sortedPatches().length);
  protected readonly remainingCount = computed(() => Math.max(0, this.sortedPatches().length - this.paginatedPatches().length));
  protected readonly nextLoadCount = computed(() => Math.min(this.pageSize(), this.remainingCount()));
  protected togglePlayTimeUnit(): void {
    const current = this.playTimeUnit();
    const next: 'hours' | 'detailed' | 'daily' =
      current === 'hours' ? 'detailed' : current === 'detailed' ? 'daily' : 'hours';
    this.playTimeUnit.set(next);
    BrowsePageComponent.savePlayTimeUnit(next);
  }

  protected readonly playTimeStats = computed(() => {
    let total = 0;
    let count = 0;
    for (const patch of this.sortedPatches()) {
      if (patch.playTime && patch.playTime > 0) {
        total += patch.playTime;
        count++;
      }
    }
    const unit = this.playTimeUnit();
    let label = 'ต้องใช้เวลาเล่น:';
    let formattedDuration = '';

    if (unit === 'hours') {
      formattedDuration = this.formatPlayDurationHours(total);
    } else if (unit === 'detailed') {
      formattedDuration = this.formatPlayDuration(total);
    } else {
      label = 'ถ้าเล่นวันละ 1 ชม. ใช้เวลา:';
      formattedDuration = this.formatPlayDurationDaily(total);
    }

    return {
      label,
      formattedDuration,
      count,
      hasData: count > 0
    };
  });

  private formatPlayDurationDaily(totalHours: number): string {
    if (totalHours <= 0) return '0 วัน';

    const daysInMonth = 30;
    const daysInYear = 365;

    let remainingDays = Math.ceil(totalHours);

    const years = Math.floor(remainingDays / daysInYear);
    remainingDays %= daysInYear;

    const months = Math.floor(remainingDays / daysInMonth);
    remainingDays %= daysInMonth;

    const days = remainingDays;

    const parts: string[] = [];
    if (years > 0) parts.push(`${years} ปี`);
    if (months > 0) parts.push(`${months} เดือน`);
    if (days > 0 || parts.length === 0) {
      parts.push(`${days} วัน`);
    }

    return parts.join(' ');
  }

  private formatPlayDurationHours(totalHours: number): string {
    const roundedHours = Math.ceil(totalHours);
    return `${roundedHours.toLocaleString('th-TH')} ชั่วโมง`;
  }

  private formatPlayDuration(totalHours: number): string {
    if (totalHours <= 0) return '0 ชั่วโมง';

    const hoursInDay = 24;
    const daysInMonth = 30;
    const daysInYear = 365;

    let remaining = Math.ceil(totalHours);

    const years = Math.floor(remaining / (daysInYear * hoursInDay));
    remaining %= (daysInYear * hoursInDay);

    const months = Math.floor(remaining / (daysInMonth * hoursInDay));
    remaining %= (daysInMonth * hoursInDay);

    const days = Math.floor(remaining / hoursInDay);
    remaining %= hoursInDay;

    const hours = remaining;

    const parts: string[] = [];
    if (years > 0) parts.push(`${years} ปี`);
    if (months > 0) parts.push(`${months} เดือน`);
    if (days > 0) parts.push(`${days} วัน`);
    if (hours > 0 || parts.length === 0) {
      parts.push(`${hours} ชั่วโมง`);
    }

    return parts.join(' ');
  }
  private readonly paginationClampEffect = effect(() => {
    if (!this.patchesLoaded()) return;
    const lastPage = this.totalPages();
    if (this.currentPage() > lastPage) {
      if (this.effectivePageMode()) {
        this.setPage(lastPage);
      } else {
        this.currentPage.set(lastPage);
      }
    }
  }, { allowSignalWrites: true });
  private readonly routeFilterEffect = effect(() => {
    const kind = this.routeKind();
    const slug = this.routeSlug();
    if (kind !== 'tag' && this.selectedTag() !== null) {
      this.filterState.selectedTag.set(null);
    }
    if (kind === null) {
      return;
    }
    if (kind === 'rom' || kind === 'walkthrough' || kind === 'port') {
      this.filterState.selectedSystem.set(null);
      this.filterState.selectedTranslatorId.set(null);
      this.filterState.selectedTag.set(null);
      return;
    }
    if (!slug) return;
    const value = decodeURIComponent(slug);
    if (kind === 'system') {
      if (!this.patchesLoaded() || !this.systemsLoaded()) return;
      const master = this.systemMasters().find((system) => normalizeBrowseName(system.shortName) === normalizeBrowseName(value));
      if (!master) return void this.router.navigateByUrl('/');
      this.filterState.selectedSystem.set(master.shortName);
      this.filterState.selectedTranslatorId.set(null);
      this.filterState.selectedTag.set(null);
    } else if (kind === 'translator') {
      if (!this.translatorsLoaded()) return;
      const translator = this.translators().find((item) => normalizeBrowseName(item.shortName) === normalizeBrowseName(value));
      if (!translator) return void this.router.navigateByUrl('/');
      this.filterState.selectedSystem.set(null);
      this.filterState.selectedTranslatorId.set(translator.id);
      this.filterState.selectedTag.set(null);
    } else if (kind === 'tag') {
      if (!this.patchesLoaded() || !this.tagsLoaded()) return;
      const tag = this.tags().find((item) => item.slug === value);
      if (!tag) return void this.router.navigateByUrl('/');
      this.filterState.selectedSystem.set(null);
      this.filterState.selectedTranslatorId.set(null);
      this.filterState.selectedTag.set(tag.id);
    }
  }, { allowSignalWrites: true });
  private readonly queryTranslatorEffect = effect(() => {
    const queryValue = this.translatorQuery();
    if (!this.translatorsLoaded()) return;
    const normalized = queryValue ? normalizeBrowseName(queryValue).toLocaleLowerCase('th') : '';
    const translator = this.translators().find((item) => normalizeBrowseName(item.shortName).toLocaleLowerCase('th') === normalized);
    this.filterState.selectedTranslatorId.set(translator?.id ?? null);
    this.queryStateReady.set(true);
  }, { allowSignalWrites: true });
  protected setSort(value: GameListSortField): void { this.sortBy.set(value); }
  protected isInRecentWindow(updateDate: string, window: 'today' | 'week'): boolean {
    const timestamp = Date.parse(updateDate);
    const now = Date.now();
    return !Number.isNaN(timestamp)
      && timestamp >= now - (window === 'today' ? BrowsePageComponent.todayWindowMs : BrowsePageComponent.weekWindowMs)
      && timestamp <= now;
  }
  protected toggleDirection(): void { this.direction.update((value) => value === 'asc' ? 'desc' : 'asc'); }
  protected setKeyword(value: string): void { this.keyword.set(value); }
  protected clearKeyword(): void { this.keyword.set(''); }
  protected clearAllFilters(): void {
    this.filterState.clearAll();
    this.currentPage.set(1);
    this.playTimeStatus.set(null);
    const targetUrl = (this.isForcedPageMode() && !this.gridModeService.activeGridMode()) ? '/page' : '/';
    void this.router.navigateByUrl(targetUrl, { replaceUrl: true });
  }
  protected toggleTag(tag: string): void { this.selectedTag.update((current) => current === tag ? null : tag); this.currentPage.set(1); }
  protected clearTag(): void { this.selectedTag.set(null); this.currentPage.set(1); }
  protected setTranslator(value: string): void { this.selectedTranslatorId.set(value || null); }
  protected setSystem(value: string): void { this.selectedSystem.set(value || null); }
  protected clearSystem(): void { this.selectedSystem.set(null); }
  protected clearTranslator(): void { this.selectedTranslatorId.set(null); }
  protected setFilters(value: import('../models/patch.models').GameListFilters): void { this.keyword.set(value.keyword); this.selectedTag.set(value.tag); this.selectedTranslatorId.set(value.translatorId); this.selectedSystem.set(value.system); this.sortBy.set(value.sortBy); this.direction.set(value.sortDirection); this.currentPage.set(1); }
  protected setPage(page: number): void {
    const nextPage = Math.max(1, Math.min(page, this.totalPages()));
    if (nextPage === this.currentPage()) return;
    this.currentPage.set(nextPage);
    if (this.effectivePageMode()) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { page: nextPage > 1 ? nextPage : null },
        queryParamsHandling: 'merge'
      });
    }
    requestAnimationFrame(() => {
      document.querySelector('.browse-route-label')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  protected readonly currentFilterQueryParams = computed(() => {
    const filters = this.filters();
    const translator = this.translators().find((item) => item.id === filters.translatorId)?.shortName || null;
    const params: Record<string, string> = {};
    if (filters.keyword.trim()) params['q'] = filters.keyword.trim();
    if (translator) params['translator'] = translator;
    if (filters.system) params['system'] = filters.system;
    if (filters.sortBy !== 'updateDate') params['sort'] = filters.sortBy;
    if (filters.sortDirection !== 'desc') params['dir'] = filters.sortDirection;
    return params;
  });
  protected toggleMode(event?: Event): void {
    event?.preventDefault();
    if (this.isForcedPageMode() || this.gridModeService.activeGridMode()) return;
    const nextMode = !this.isPageMode();
    this.isPageMode.set(nextMode);
    BrowsePageComponent.saveViewMode(nextMode ? 'page' : 'scroll');
    this.currentPage.set(1);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: null },
      queryParamsHandling: 'merge'
    });
  }
  protected switchMode(event?: MouseEvent, _route?: string): void {
    this.toggleMode(event);
  }
  protected loadMore(): void {
    if (!this.hasMore()) return;
    this.currentPage.update((page) => page + 1);
  }

  protected retry(): void {
    this.loading.set(true);
    this.unavailable.set(false);
    this.loadPatches();
  }
  @HostListener('window:scroll')
  @HostListener('window:resize')
  protected updateScrollVisibility(): void {
    this.updateBackToTopVisibility();
  }

  protected updateBackToTopVisibility(): void {
    this.showBackToTop.set(typeof window !== 'undefined' && window.scrollY > 400);
  }

  @HostListener('window:online')
  protected onOnline(): void {
    this.isOffline.set(false);
  }

  @HostListener('window:offline')
  protected onOffline(): void {
    this.isOffline.set(true);
  }

  ngOnInit(): void {
    this.updateScrollVisibility();
    this.initInfiniteScrollObserver();
  }

  ngOnDestroy(): void {
    if (this.infiniteScrollObserver) {
      this.infiniteScrollObserver.disconnect();
      this.infiniteScrollObserver = undefined;
    }
    this.currentSentinel = undefined;
  }

  protected focusSearch(): void {
    if (typeof document === 'undefined') return;
    const searchInput = document.getElementById('game-search') as HTMLInputElement | null;
    if (searchInput) {
      searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      searchInput.focus({ preventScroll: true });
      searchInput.select();
    }
  }

  protected backToTop(): void { window.scrollTo({ top: 0, behavior: 'smooth' }); }
  protected scrollToBottom(): void {
    if (typeof document === 'undefined') return;
    const bottomTarget = document.querySelector('.load-more-section, .mode-toggle-section, .pagination:not(.pagination--top)');
    if (bottomTarget) {
      bottomTarget.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    }
  }
  private loadPatches(): void {
    this.patchRepository.watchAll().subscribe({ next: (patches) => { this.patches.set(patches); this.patchesLoaded.set(true); this.loading.set(false); }, error: () => { this.unavailable.set(true); this.loading.set(false); } });
  }
  constructor() {
    this.loadPatches();
    this.systemRepository.watchAll().subscribe({ next: (systems) => { this.systemMasters.set(systems); this.systemsLoaded.set(true); }, error: () => this.unavailable.set(true) });
    this.translatorRepository.watchAll().subscribe({ next: (translators) => { this.translators.set(translators); this.translatorsLoaded.set(true); }, error: () => this.unavailable.set(true) });
    this.tagRepository.watchAll().subscribe({ next: (tags) => { this.tags.set(tags); this.tagsLoaded.set(true); }, error: () => this.unavailable.set(true) });
    this.route.data.subscribe((data) => {
      this.routeKind.set((data['browseKind'] as BrowseRouteKind | undefined) ?? null);
      const isForcedPage = !!data['pageMode'];
      this.isForcedPageMode.set(isForcedPage);
      const activePageMode = isForcedPage || BrowsePageComponent.getSavedViewMode() === 'page';
      this.isPageMode.set(activePageMode);
      if (this.effectivePageMode()) {
        const pageParam = this.route.snapshot.queryParamMap.get('page');
        const parsedPage = pageParam ? Number.parseInt(pageParam, 10) : 1;
        if (Number.isInteger(parsedPage) && parsedPage > 0) {
          this.currentPage.set(parsedPage);
        }
      }
    });
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug');
      this.routeSlug.set(slug);
      if (!slug) return;
      const kind = this.route.snapshot.data['browseKind'] as 'system' | 'translator' | undefined;
      const queryKey = kind === 'system' ? 'system' : kind === 'translator' ? 'translator' : null;
      if (!queryKey || this.route.snapshot.queryParamMap.has(queryKey)) return;
      void this.router.navigate([`/${kind}`], {
        queryParams: { [queryKey]: decodeURIComponent(slug) },
        replaceUrl: true
      });
    });
    this.route.queryParamMap.subscribe((params) => {
      const sort = params.get('sort');
      const direction = params.get('dir');
      const playTimeStatus = params.get('playTimeStatus');
      const gameParam = params.get('game')?.trim() || null;
      this.requestedGameId.set(gameParam);
      this.playTimeStatus.set(playTimeStatus === 'missing' || playTimeStatus === 'no-max' ? playTimeStatus : null);
      this.keyword.set(params.get('q') ?? '');
      this.translatorQuery.set(params.get('translator'));
      this.filterState.selectedSystem.set(params.get('system'));
      this.sortBy.set(sort === 'gameTitle' || sort === 'translatedBy' || sort === 'system' || sort === 'updateDate' || sort === 'playTime' ? sort : 'updateDate');
      this.direction.set(direction === 'asc' ? 'asc' : 'desc');
      if (this.effectivePageMode()) {
        const pageParam = params.get('page');
        const parsedPage = pageParam ? Number.parseInt(pageParam, 10) : 1;
        this.currentPage.set(Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1);
      }
    });
  }
}
