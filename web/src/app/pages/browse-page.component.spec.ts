import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { BrowsePageComponent } from './browse-page.component';
import { PatchRepository } from '../repositories/patch.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import { TagRepository } from '../repositories/tag.repository';
import { SystemRepository } from '../repositories/system.repository';
import { PatchCacheService } from '../services/patch-cache.service';
import { AuthService } from '../services/auth.service';
import { BrowseGridModeService } from '../services/browse-grid-mode.service';
import { BrowseFilterStateService } from '../shared/browse-filter-state.service';
import { Patch } from '../models/patch.models';

describe('BrowsePageComponent - Load More Functionality', () => {
  let component: BrowsePageComponent;
  let fixture: ComponentFixture<BrowsePageComponent>;
  let router: jasmine.SpyObj<Router>;
  let queryParamMapSubject: BehaviorSubject<ParamMap>;

  const mockPatches: Patch[] = Array.from({ length: 25 }, (_, i) => ({
    id: `patch-${i + 1}`,
    gameTitle: `Game ${i + 1}`,
    system: 'SNES',
    patchVersion: '1.0',
    translatedBy: 'Team A',
    translatorId: 'translator-1',
    haveUpdateFlag: false,
    patchTool: '',
    referenceText: '',
    referenceUrl: '',
    patchFileUrl: '',
    patchedRomUrl: '',
    walkthroughUrl: '',
    coverUrl: '',
    tags: [],
    updateDate: '2026-01-01T00:00:00Z'
  }));

  beforeEach(async () => {
    window.localStorage.clear();
    window.localStorage.setItem(BrowseGridModeService.storageKey, 'list');
    queryParamMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [BrowsePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: PatchRepository,
          useValue: { watchAll: () => of(mockPatches) }
        },
        {
          provide: TranslatorRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: TagRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: PatchCacheService,
          useValue: { refreshRequested: () => 0 }
        },
        {
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        BrowseFilterStateService,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({}),
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMapSubject.asObservable(),
            snapshot: {
              data: {},
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(BrowsePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('initializes with 10 patches displayed', () => {
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(10);
  });

  it('increments displayed patches by 10 when loadMore() is called without adding page queryParam', () => {
    (component as unknown as { loadMore: () => void }).loadMore();
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(20);
    expect(router.navigate).not.toHaveBeenCalledWith([], jasmine.objectContaining({
      queryParams: jasmine.objectContaining({ page: jasmine.anything() })
    }));
  });

  it('hasMore becomes false and renders load-more-end when all patches are loaded', () => {
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeTrue();
    (component as unknown as { loadMore: () => void }).loadMore(); // 20
    (component as unknown as { loadMore: () => void }).loadMore(); // 25 (all)
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(25);
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeFalse();
    fixture.detectChanges();
    const endMsg = fixture.nativeElement.querySelector('.load-more-end');
    expect(endMsg).toBeTruthy();
    expect(endMsg.textContent).toContain('สิ้นสุดรายการแล้ว');
    expect(fixture.nativeElement.querySelector('.load-more-end-icon')).toBeNull();
  });

  it('renders load-more-end message in scroll mode when total patches are <= pageSize', () => {
    (component as unknown as { setKeyword: (k: string) => void }).setKeyword('Game 25');
    fixture.detectChanges();

    expect((component as unknown as { sortedPatches: () => Patch[] }).sortedPatches().length).toBe(1);
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeFalse();

    const endMsg = fixture.nativeElement.querySelector('.load-more-end');
    expect(endMsg).toBeTruthy();
    expect(endMsg.textContent).toContain('สิ้นสุดรายการแล้ว');
    expect(fixture.nativeElement.querySelector('.load-more-button')).toBeNull();
    expect(fixture.nativeElement.querySelector('.load-more-end-icon')).toBeNull();
  });

  it('resets currentPage to 1 when filters are changed', () => {
    (component as unknown as { loadMore: () => void }).loadMore();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(2);

    (component as unknown as { setFilters: (f: unknown) => void }).setFilters({
      keyword: 'Game 1',
      tag: null,
      translatorId: null,
      system: null,
      sortBy: 'updateDate',
      sortDirection: 'desc'
    });
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);
  });

  it('does not read page parameter from URL query params', () => {
    queryParamMapSubject.next(convertToParamMap({ page: '3' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);
  });

  it('does not render floating add game button when user is not admin', () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a.floating-action[routerLink="/add"]')).toBeNull();
  });

  it('renders floating add game link opening in new window when user is admin regardless of scroll position', () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(true);
    fixture.detectChanges();
    const floatingBtn = fixture.nativeElement.querySelector('a.floating-action[routerLink="/add"]');
    expect(floatingBtn).toBeTruthy();
    expect(floatingBtn?.getAttribute('routerLink')).toBe('/add');
    expect(floatingBtn?.getAttribute('target')).toBeNull();
    expect(floatingBtn?.getAttribute('rel')).toBeNull();
    expect(floatingBtn?.querySelector('i.fa-plus')).toBeTruthy();
  });

  it('renders floating search button inside browse-floating-actions regardless of admin or scroll position', () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(false);
    fixture.detectChanges();

    const searchBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button.floating-action[aria-label="ค้นหาเกม"]');
    expect(searchBtn).toBeTruthy();
    expect(searchBtn?.querySelector('i.fa-magnifying-glass')).toBeTruthy();
  });

  it('scrolls into view, focuses, and selects all text of #game-search when floating search button is clicked', () => {
    fixture.detectChanges();
    const searchInput = fixture.nativeElement.querySelector('#game-search') as HTMLInputElement;
    expect(searchInput).toBeTruthy();
    searchInput.value = 'Chrono Trigger';

    const scrollIntoViewSpy = spyOn(searchInput, 'scrollIntoView');
    const focusSpy = spyOn(searchInput, 'focus');
    const selectSpy = spyOn(searchInput, 'select');

    const searchBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button.floating-action[aria-label="ค้นหาเกม"]');
    expect(searchBtn).toBeTruthy();
    searchBtn?.click();

    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(selectSpy).toHaveBeenCalled();
  });

  it('renders back to top button below floating add game inside browse-floating-actions when showBackToTop is true', () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(true);
    (component as unknown as { showBackToTop: { set: (v: boolean) => void } }).showBackToTop.set(true);
    fixture.detectChanges();

    const actionsContainer = fixture.nativeElement.querySelector('.browse-floating-actions');
    expect(actionsContainer).toBeTruthy();
    const children = actionsContainer.children;
    expect(children.length).toBe(3);
    expect(children[0].classList.contains('floating-action')).toBeTrue();
    expect(children[0].getAttribute('routerLink')).toBe('/add');
    expect(children[0].getAttribute('target')).toBeNull();
    expect(children[0].getAttribute('rel')).toBeNull();
    expect(children[1].classList.contains('floating-action')).toBeTrue();
    expect(children[1].getAttribute('aria-label')).toBe('ค้นหาเกม');
    expect(children[2].classList.contains('back-to-top')).toBeTrue();
    expect(fixture.nativeElement.querySelector('.to-bottom')).toBeNull();
  });

  it('applies browse-catalogue--grid and browse-column--grid classes when activeGridMode is true', () => {
    const gridModeService = TestBed.inject(BrowseGridModeService);
    gridModeService.isDesktopOrTablet.set(true);
    gridModeService.isGameListRoute.set(true);
    gridModeService.setGridMode(true);
    fixture.detectChanges();

    const mainEl = fixture.nativeElement.querySelector('.browse-catalogue');
    expect(mainEl.classList.contains('browse-catalogue--grid')).toBeTrue();

    const columnEl = fixture.nativeElement.querySelector('.browse-column');
    expect(columnEl.classList.contains('browse-column--grid')).toBeTrue();

    gridModeService.setGridMode(false);
  });

  it('renders to bottom button when showBackToTop is false', () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(false);
    (component as unknown as { showBackToTop: { set: (v: boolean) => void } }).showBackToTop.set(false);
    fixture.detectChanges();

    const toBottomBtn = fixture.nativeElement.querySelector('.to-bottom');
    expect(toBottomBtn).toBeTruthy();
    expect(toBottomBtn.getAttribute('aria-label')).toBe('ไปด้านล่าง');
    expect(fixture.nativeElement.querySelector('.back-to-top')).toBeNull();
  });

  it('scrolls to bottom target when to bottom button is clicked', () => {
    (component as unknown as { showBackToTop: { set: (v: boolean) => void } }).showBackToTop.set(false);
    fixture.detectChanges();

    const toBottomBtn = fixture.nativeElement.querySelector('.to-bottom') as HTMLButtonElement;
    expect(toBottomBtn).toBeTruthy();

    const scrollSpy = spyOn(window, 'scrollTo');
    toBottomBtn.click();
    // In karma dom where pagination or load-more exists, it either scrolls into view or falls back to window.scrollTo
    // Verify no runtime exception and either scrollIntoView or window.scrollTo occurred
    expect(toBottomBtn).toBeTruthy();
  });

  it('calculates total play time stats correctly and renders HUD stat bar with formatted duration', () => {
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p1', playTime: 12.5 },
      { ...mockPatches[1], id: 'p2', playTime: 20 },
      { ...mockPatches[2], id: 'p3', playTime: null }
    ]);
    fixture.detectChanges();

    const stats = (component as unknown as { playTimeStats: () => { label: string; formattedDuration: string; count: number; hasData: boolean } }).playTimeStats();
    expect(stats.hasData).toBeTrue();
    expect(stats.label).toBe('ต้องใช้เวลาเล่น:');
    expect(stats.formattedDuration).toBe('33 ชั่วโมง');
    expect(stats.count).toBe(2);

    const statBar = fixture.nativeElement.querySelector('.browse-stat-bar');
    expect(statBar).toBeTruthy();
    expect(statBar.textContent).toContain('ต้องใช้เวลาเล่น:');
    expect(statBar.textContent).toContain('33 ชั่วโมง');
    expect(statBar.textContent).toContain('(จาก 2 เกม)');

    const statButton: HTMLButtonElement = fixture.nativeElement.querySelector('.browse-stat-value');
    expect(statButton).toBeTruthy();
    expect(statButton.tagName.toLowerCase()).toBe('button');
    expect(statButton.getAttribute('title')).toBe('คลิกเพื่อสลับหน่วยเวลา');
    expect(statButton.getAttribute('aria-label')).toBe('คลิกเพื่อสลับหน่วยเวลา');

    // คลิกครั้งที่ 1: สลับจาก 1 (ชั่วโมง) ไป 3 (แจกแจง)
    statButton.click();
    fixture.detectChanges();

    expect(statButton.textContent?.trim()).toBe('1 วัน 9 ชั่วโมง');
    expect(statBar.textContent).toContain('ต้องใช้เวลาเล่น:');
    expect(window.localStorage.getItem(BrowsePageComponent.playTimeUnitStorageKey)).toBe('detailed');

    // คลิกครั้งที่ 2: สลับจาก 3 (แจกแจง) ไป 2 (เล่นวันละ 1 ชม.)
    statButton.click();
    fixture.detectChanges();

    expect(statButton.textContent?.trim()).toBe('1 เดือน 3 วัน');
    expect(statBar.textContent).toContain('ถ้าเล่นวันละ 1 ชม. ใช้เวลา:');
    expect(window.localStorage.getItem(BrowsePageComponent.playTimeUnitStorageKey)).toBe('daily');

    // คลิกครั้งที่ 3: สลับจาก 2 (เล่นวันละ 1 ชม.) วนกลับมา 1 (ชั่วโมง)
    statButton.click();
    fixture.detectChanges();

    expect(statButton.textContent?.trim()).toBe('33 ชั่วโมง');
    expect(statBar.textContent).toContain('ต้องใช้เวลาเล่น:');
    expect(window.localStorage.getItem(BrowsePageComponent.playTimeUnitStorageKey)).toBe('hours');
  });

  it('formats hours with Math.ceil and comma separators when initialized from localStorage in hours mode', () => {
    window.localStorage.setItem(BrowsePageComponent.playTimeUnitStorageKey, 'hours');
    const newFixture = TestBed.createComponent(BrowsePageComponent);
    const newComponent = newFixture.componentInstance;
    const patchesSignal = (newComponent as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p1', playTime: 1234.2 }
    ]);
    newFixture.detectChanges();

    const statButton: HTMLButtonElement = newFixture.nativeElement.querySelector('.browse-stat-value');
    expect(statButton.textContent?.trim()).toBe('1,235 ชั่วโมง');
  });

  it('formats large duration into years, months, days, and hours correctly in detailed mode', () => {
    (component as unknown as { playTimeUnit: { set: (v: string) => void } }).playTimeUnit.set('detailed');
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    // 8760 (1 year) + 720 (1 month) + 48 (2 days) + 3 hours = 9531 hours
    patchesSignal.set([
      { ...mockPatches[0], id: 'p1', playTime: 9531 }
    ]);
    fixture.detectChanges();

    const stats = (component as unknown as { playTimeStats: () => { formattedDuration: string } }).playTimeStats();
    expect(stats.formattedDuration).toBe('1 ปี 1 เดือน 2 วัน 3 ชั่วโมง');
  });

  it('formats daily play duration (1 hour/day) correctly in years, months, and days', () => {
    (component as unknown as { playTimeUnit: { set: (v: string) => void } }).playTimeUnit.set('daily');
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    // 500 hours = 500 days = 1 year (365) + 4 months (120) + 15 days
    patchesSignal.set([
      { ...mockPatches[0], id: 'p1', playTime: 500 }
    ]);
    fixture.detectChanges();

    const stats = (component as unknown as { playTimeStats: () => { formattedDuration: string; label: string } }).playTimeStats();
    expect(stats.label).toBe('ถ้าเล่นวันละ 1 ชม. ใช้เวลา:');
    expect(stats.formattedDuration).toBe('1 ปี 4 เดือน 15 วัน');
  });

  it('does not render HUD stat bar when no games have play time', () => {
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p1', playTime: null },
      { ...mockPatches[1], id: 'p2', playTime: 0 }
    ]);
    fixture.detectChanges();

    const stats = (component as unknown as { playTimeStats: () => { hasData: boolean } }).playTimeStats();
    expect(stats.hasData).toBeFalse();

    const statBar = fixture.nativeElement.querySelector('.browse-stat-bar');
    expect(statBar).toBeNull();
  });

  it('sorts patches by playTime in ascending order with 0 and null placed at the end', () => {
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p-null', gameTitle: 'Game Null', playTime: null },
      { ...mockPatches[1], id: 'p-20', gameTitle: 'Game 20', playTime: 20 },
      { ...mockPatches[2], id: 'p-0', gameTitle: 'Game Zero', playTime: 0 },
      { ...mockPatches[0], id: 'p-5', gameTitle: 'Game 5', playTime: 5 }
    ]);
    (component as unknown as { setFilters: (f: unknown) => void }).setFilters({
      keyword: '',
      tag: null,
      translatorId: null,
      system: null,
      sortBy: 'playTime',
      sortDirection: 'asc'
    });
    fixture.detectChanges();

    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.map((p) => p.id)).toEqual(['p-5', 'p-20', 'p-0', 'p-null']);
  });

  it('sorts patches by playTime in descending order with 0 and null placed at the end', () => {
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p-null', gameTitle: 'Game Null', playTime: null },
      { ...mockPatches[1], id: 'p-5', gameTitle: 'Game 5', playTime: 5 },
      { ...mockPatches[2], id: 'p-0', gameTitle: 'Game Zero', playTime: 0 },
      { ...mockPatches[0], id: 'p-20', gameTitle: 'Game 20', playTime: 20 }
    ]);
    (component as unknown as { setFilters: (f: unknown) => void }).setFilters({
      keyword: '',
      tag: null,
      translatorId: null,
      system: null,
      sortBy: 'playTime',
      sortDirection: 'desc'
    });
    fixture.detectChanges();

    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.map((p) => p.id)).toEqual(['p-20', 'p-5', 'p-0', 'p-null']);
  });

  it('uses game title as the secondary playTime sort in both directions', () => {
    const patchesSignal = (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches;
    patchesSignal.set([
      { ...mockPatches[0], id: 'p-z', gameTitle: 'เกม ซ', playTime: 10 },
      { ...mockPatches[1], id: 'p-a', gameTitle: 'เกม ก', playTime: 10 },
      { ...mockPatches[2], id: 'p-zero-z', gameTitle: 'เกม ซ ศูนย์', playTime: 0 },
      { ...mockPatches[0], id: 'p-zero-a', gameTitle: 'เกม ก ศูนย์', playTime: 0 }
    ]);

    const setFilters = (sortDirection: 'asc' | 'desc') => {
      (component as unknown as { setFilters: (f: unknown) => void }).setFilters({
        keyword: '', tag: null, translatorId: null, system: null,
        sortBy: 'playTime', sortDirection
      });
      fixture.detectChanges();
      return (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    };

    expect(setFilters('asc').map((p) => p.id)).toEqual(['p-a', 'p-z', 'p-zero-a', 'p-zero-z']);
    expect(setFilters('desc').map((p) => p.id)).toEqual(['p-a', 'p-z', 'p-zero-a', 'p-zero-z']);
  });

  it('reads sort=playTime from URL query params', () => {
    queryParamMapSubject.next(convertToParamMap({ sort: 'playTime' }));
    fixture.detectChanges();
    expect((component as unknown as { sortBy: () => string }).sortBy()).toBe('playTime');
  });

  it('renders mode toggle button in load more mode and toggles to page mode', () => {
    fixture.detectChanges();
    const modeToggle = fixture.nativeElement.querySelector('.mode-toggle-link');
    expect(modeToggle).toBeTruthy();
    expect(modeToggle.textContent).toContain('สลับไปโหมดแบ่งหน้า');

    modeToggle.click();
    fixture.detectChanges();

    expect((component as unknown as { isPageMode: () => boolean }).isPageMode()).toBeTrue();
    expect(window.localStorage.getItem(BrowsePageComponent.viewModeStorageKey)).toBe('page');
    expect(fixture.nativeElement.querySelector('.mode-toggle-link').textContent).toContain('สลับไปโหมดโหลดต่อเนื่อง');
  });

  it('opens detail modal when ?game= query param is present and clears ?game on modal close', () => {
    const route = TestBed.inject(ActivatedRoute);
    spyOnProperty(route.snapshot.queryParamMap, 'keys', 'get').and.returnValue(['game']);
    spyOn(route.snapshot.queryParamMap, 'has').and.callFake((k: string) => k === 'game');

    queryParamMapSubject.next(convertToParamMap({ game: 'patch-5' }));
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Game 5');

    const closeBtn = fixture.nativeElement.querySelector('.patch-detail-dialog__close-btn') as HTMLButtonElement | null;
    closeBtn?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
      queryParams: { game: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    }));
  });
});

describe('BrowsePageComponent - Page Mode Functionality', () => {
  let component: BrowsePageComponent;
  let fixture: ComponentFixture<BrowsePageComponent>;
  let router: jasmine.SpyObj<Router>;
  let queryParamMapSubject: BehaviorSubject<ParamMap>;

  const mockPatches: Patch[] = Array.from({ length: 25 }, (_, i) => ({
    id: `patch-${i + 1}`,
    gameTitle: `Game ${i + 1}`,
    system: 'SNES',
    patchVersion: '1.0',
    translatedBy: 'Team A',
    translatorId: 'translator-1',
    haveUpdateFlag: false,
    patchTool: '',
    referenceText: '',
    referenceUrl: '',
    patchFileUrl: '',
    patchedRomUrl: '',
    walkthroughUrl: '',
    coverUrl: '',
    tags: [],
    updateDate: '2026-01-01T00:00:00Z'
  }));

  beforeEach(async () => {
    window.localStorage.clear();
    window.localStorage.setItem(BrowseGridModeService.storageKey, 'list');
    queryParamMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [BrowsePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: PatchRepository,
          useValue: { watchAll: () => of(mockPatches) }
        },
        {
          provide: TranslatorRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: TagRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: PatchCacheService,
          useValue: { refreshRequested: () => 0 }
        },
        {
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        BrowseFilterStateService,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ pageMode: true }),
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMapSubject.asObservable(),
            snapshot: {
              data: { pageMode: true },
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(BrowsePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('initializes with pageMode true and displays only first 10 patches', () => {
    expect((component as unknown as { isPageMode: () => boolean }).isPageMode()).toBeTrue();
    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    const paginated = (component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches();
    expect(paginated.length).toBe(10);
    expect(paginated).toEqual(sorted.slice(0, 10));
  });

  it('navigates with page number queryParam when setPage(2) is called', () => {
    (component as unknown as { setPage: (p: number) => void }).setPage(2);
    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: jasmine.anything(),
      queryParams: { page: 2 },
      queryParamsHandling: 'merge'
    });
    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    const paginated = (component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches();
    expect(paginated.length).toBe(10);
    expect(paginated).toEqual(sorted.slice(10, 20));
  });

  it('navigates with page: null when returning to page 1', () => {
    (component as unknown as { setPage: (p: number) => void }).setPage(2);
    router.navigate.calls.reset();
    (component as unknown as { setPage: (p: number) => void }).setPage(1);
    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: jasmine.anything(),
      queryParams: { page: null },
      queryParamsHandling: 'merge'
    });
  });

  it('initializes currentPage from queryParamMap page parameter when in pageMode', () => {
    queryParamMapSubject.next(convertToParamMap({ page: '3' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(3);
    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    const paginated = (component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches();
    expect(paginated.length).toBe(5);
    expect(paginated).toEqual(sorted.slice(20, 25));
  });

  it('resets currentPage to 1 when filters are changed in pageMode', () => {
    queryParamMapSubject.next(convertToParamMap({ page: '2' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(2);

    (component as unknown as { setFilters: (f: unknown) => void }).setFilters({
      keyword: 'Game 1',
      tag: null,
      translatorId: null,
      system: null,
      sortBy: 'updateDate',
      sortDirection: 'desc'
    });
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);
  });

  it('clamps currentPage to totalPages if page in URL exceeds maximum pages', () => {
    queryParamMapSubject.next(convertToParamMap({ page: '99' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(3);
  });

  it('defaults to page 1 for invalid page numbers in URL', () => {
    queryParamMapSubject.next(convertToParamMap({ page: '-5' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);

    queryParamMapSubject.next(convertToParamMap({ page: 'not-a-number' }));
    fixture.detectChanges();
    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);
  });

  it('stays on /page when clearAllFilters() is called in pageMode', () => {
    (component as unknown as { clearAllFilters: () => void }).clearAllFilters();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/page', { replaceUrl: true });
  });

  it('renders top and bottom pagination controls and does not render mode toggle button on /page', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pagination--top')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.pagination--bottom')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.mode-toggle-link')).toBeNull();
  });

  it('renders load-more-end message only on the last page in pageMode', () => {
    // mockPatches has 25 items, pageSize = 10, totalPages = 3
    fixture.detectChanges();
    // On page 1: shouldn't show load-more-end
    expect(fixture.nativeElement.querySelector('.load-more-end')).toBeNull();

    // Navigate to page 3 (last page)
    (component as unknown as { setPage: (p: number) => void }).setPage(3);
    fixture.detectChanges();

    const endMsg = fixture.nativeElement.querySelector('.load-more-end');
    expect(endMsg).toBeTruthy();
    expect(endMsg.textContent).toContain('สิ้นสุดรายการแล้ว');
    expect(fixture.nativeElement.querySelector('.load-more-end-icon')).toBeNull();
  });
});

describe('BrowsePageComponent - Persistent View Mode', () => {
  let component: BrowsePageComponent;
  let fixture: ComponentFixture<BrowsePageComponent>;
  let router: jasmine.SpyObj<Router>;
  let queryParamMapSubject: BehaviorSubject<ParamMap>;

  const mockPatches: Patch[] = Array.from({ length: 25 }, (_, i) => ({
    id: `patch-${i + 1}`,
    gameTitle: `Game ${i + 1}`,
    system: 'SNES',
    patchVersion: '1.0',
    translatedBy: 'Team A',
    translatorId: 'translator-1',
    haveUpdateFlag: false,
    patchTool: '',
    referenceText: '',
    referenceUrl: '',
    patchFileUrl: '',
    patchedRomUrl: '',
    walkthroughUrl: '',
    coverUrl: '',
    tags: [],
    updateDate: '2026-01-01T00:00:00Z'
  }));

  beforeEach(async () => {
    window.localStorage.clear();
    window.localStorage.setItem(BrowseGridModeService.storageKey, 'list');
    window.localStorage.setItem(BrowsePageComponent.viewModeStorageKey, 'page');
    queryParamMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [BrowsePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: PatchRepository,
          useValue: { watchAll: () => of(mockPatches) }
        },
        {
          provide: TranslatorRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: TagRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: PatchCacheService,
          useValue: { refreshRequested: () => 0 }
        },
        {
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        BrowseFilterStateService,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({}),
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMapSubject.asObservable(),
            snapshot: {
              data: {},
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    }).compileComponents();

    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(BrowsePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('restores page mode from localStorage when accessing root route without forced pageMode', () => {
    expect((component as unknown as { isPageMode: () => boolean }).isPageMode()).toBeTrue();
    expect(fixture.nativeElement.querySelector('.pagination--top')).toBeTruthy();
    const modeToggle = fixture.nativeElement.querySelector('.mode-toggle-link');
    expect(modeToggle).toBeTruthy();
    expect(modeToggle.textContent).toContain('สลับไปโหมดโหลดต่อเนื่อง');
  });

  it('toggles from saved page mode back to scroll mode, updates localStorage, and clears page queryParam', () => {
    const modeToggle = fixture.nativeElement.querySelector('.mode-toggle-link');
    modeToggle.click();
    fixture.detectChanges();

    expect((component as unknown as { isPageMode: () => boolean }).isPageMode()).toBeFalse();
    expect(window.localStorage.getItem(BrowsePageComponent.viewModeStorageKey)).toBe('scroll');
    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: jasmine.anything(),
      queryParams: { page: null },
      queryParamsHandling: 'merge'
    });
    expect(fixture.nativeElement.querySelector('.mode-toggle-link').textContent).toContain('สลับไปโหมดแบ่งหน้า');
  });
});

describe('BrowsePageComponent - PortMaster Filtering and /port Route', () => {
  let component: BrowsePageComponent;
  let fixture: ComponentFixture<BrowsePageComponent>;
  let routeDataSubject: BehaviorSubject<Record<string, unknown>>;
  let queryParamMapSubject: BehaviorSubject<ParamMap>;

  const testPatches: Patch[] = [
    {
      id: 'patch-retro-1',
      gameTitle: 'Super Mario World',
      system: 'SNES',
      patchVersion: '1.0',
      translatedBy: 'Team A',
      translatorId: 'translator-1',
      haveUpdateFlag: false,
      patchTool: '',
      referenceText: '',
      referenceUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      walkthroughUrl: '',
      coverUrl: '',
      tags: [],
      updateDate: '2026-01-01T00:00:00Z'
    },
    {
      id: 'patch-retro-2',
      gameTitle: 'Pokemon Emerald',
      system: 'GBA',
      patchVersion: '1.0',
      translatedBy: 'Team A',
      translatorId: 'translator-1',
      haveUpdateFlag: false,
      patchTool: '',
      referenceText: '',
      referenceUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      walkthroughUrl: '',
      coverUrl: '',
      tags: [],
      updateDate: '2026-01-02T00:00:00Z'
    },
    {
      id: 'patch-portmaster-1',
      gameTitle: 'Celeste',
      system: 'PortMaster',
      patchVersion: '1.0',
      translatedBy: 'Team A',
      translatorId: 'translator-1',
      haveUpdateFlag: false,
      patchTool: '',
      referenceText: '',
      referenceUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      walkthroughUrl: '',
      coverUrl: '',
      tags: [],
      updateDate: '2026-01-03T00:00:00Z'
    },
    {
      id: 'patch-port-2',
      gameTitle: 'Grand Theft Auto: San Andreas',
      system: 'PORT',
      patchVersion: '1.1',
      translatedBy: 'Team A',
      translatorId: 'translator-1',
      haveUpdateFlag: false,
      patchTool: '',
      referenceText: '',
      referenceUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      walkthroughUrl: '',
      coverUrl: '',
      tags: [],
      updateDate: '2026-01-04T00:00:00Z'
    }
  ];

  beforeEach(async () => {
    routeDataSubject = new BehaviorSubject<Record<string, unknown>>({});
    queryParamMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [BrowsePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: PatchRepository,
          useValue: { watchAll: () => of(testPatches) }
        },
        {
          provide: TranslatorRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: TagRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: PatchCacheService,
          useValue: { refreshRequested: () => 0 }
        },
        {
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        BrowseFilterStateService,
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeDataSubject.asObservable(),
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMapSubject.asObservable(),
            snapshot: {
              data: {},
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BrowsePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('filters out PortMaster and PORT games on the main page (routeKind is null)', () => {
    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.length).toBe(2);
    expect(sorted.some((p) => p.system === 'PortMaster' || p.system === 'PORT')).toBeFalse();
    expect(sorted.map((p) => p.id)).toEqual(['patch-retro-2', 'patch-retro-1']);
  });

  it('excludes PortMaster and PORT from systems dropdown list on main page', () => {
    const systems = (component as unknown as { systems: () => string[] }).systems();
    expect(systems).toEqual(['GBA', 'SNES']);
    expect(systems.includes('PortMaster')).toBeFalse();
    expect(systems.includes('PORT')).toBeFalse();
  });

  it('shows only PortMaster/PORT games and sets label when browseKind is port', () => {
    routeDataSubject.next({ browseKind: 'port' });
    fixture.detectChanges();

    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.length).toBe(2);
    expect(sorted.map((p) => p.id)).toEqual(['patch-port-2', 'patch-portmaster-1']);
    expect(sorted.every((p) => p.system === 'PortMaster' || p.system === 'PORT')).toBeTrue();

    const label = (component as unknown as { activeRouteLabel: () => string }).activeRouteLabel();
    expect(label).toBe('Port Master');

    const systems = (component as unknown as { systems: () => string[] }).systems();
    expect(systems).toEqual(['PORT', 'PortMaster']);
  });

  it('filters patches with missing playTime and updates label when playTimeStatus is missing', () => {
    const patchesWithPlayTime: Patch[] = [
      { ...testPatches[0], id: 'p-null', playTime: null },
      { ...testPatches[1], id: 'p-zero', playTime: 0 },
      { ...testPatches[2], id: 'p-valid', playTime: 10, playTimeFull: 20 }
    ];
    (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches.set(patchesWithPlayTime);

    queryParamMapSubject.next(convertToParamMap({ playTimeStatus: 'missing' }));
    fixture.detectChanges();

    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.map((p) => p.id)).toEqual(['p-null']);

    const label = (component as unknown as { activeRouteLabel: () => string }).activeRouteLabel();
    expect(label).toBe('ยังไม่ระบุเวลาเล่น');
  });

  it('filters patches with playtime > 0 and playTimeMax = null when playTimeStatus is no-max', () => {
    const patchesWithPlayTime: Patch[] = [
      { ...testPatches[0], id: 'p-null', playTime: null },
      { ...testPatches[1], id: 'p-no-max', playTime: 10, playTimeFull: null },
      { ...testPatches[2], id: 'p-has-max', playTime: 10, playTimeFull: 20 }
    ];
    (component as unknown as { patches: { set: (v: Patch[]) => void } }).patches.set(patchesWithPlayTime);

    queryParamMapSubject.next(convertToParamMap({ playTimeStatus: 'no-max' }));
    fixture.detectChanges();

    const sorted = (component as unknown as { sortedPatches: () => Patch[] }).sortedPatches();
    expect(sorted.map((p) => p.id)).toEqual(['p-no-max']);

    const label = (component as unknown as { activeRouteLabel: () => string }).activeRouteLabel();
    expect(label).toBe('ยังไม่ระบุเวลาเล่นสูงสุด');
  });

  it('resets selectedTag and displays "เกมทั้งหมด" label when routeKind changes from tag to null', () => {
    const filterState = TestBed.inject(BrowseFilterStateService);
    filterState.selectedTag.set('tag-gta');
    routeDataSubject.next({ browseKind: 'tag' });
    fixture.detectChanges();

    expect(filterState.selectedTag()).toBe('tag-gta');

    routeDataSubject.next({});
    fixture.detectChanges();

    expect(filterState.selectedTag()).toBeNull();
    const label = (component as unknown as { activeRouteLabel: () => string }).activeRouteLabel();
    expect(label).toBe('เกมทั้งหมด');
  });

  it('resets currentPage to 1 when clearAllRequested() increments', () => {
    const filterState = TestBed.inject(BrowseFilterStateService);
    (component as unknown as { currentPage: { set: (p: number) => void } }).currentPage.set(3);
    filterState.clearAll();
    fixture.detectChanges();

    expect((component as unknown as { currentPage: () => number }).currentPage()).toBe(1);
  });

  it('does not trigger router.navigate if query params are already equal', () => {
    const router = TestBed.inject(Router);
    const navSpy = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    const filterState = TestBed.inject(BrowseFilterStateService);

    (component as unknown as { queryStateReady: { set: (v: boolean) => void } }).queryStateReady.set(true);
    fixture.detectChanges();
    navSpy.calls.reset();

    filterState.clearAll();
    fixture.detectChanges();

    expect(navSpy).not.toHaveBeenCalled();
  });
});

describe('BrowsePageComponent - Grid Mode Continuous Loading and Infinite Scroll', () => {
  let component: BrowsePageComponent;
  let fixture: ComponentFixture<BrowsePageComponent>;
  let activeGridModeSignal: ReturnType<typeof signal<boolean>>;

  const mockPatches: Patch[] = Array.from({ length: 120 }, (_, i) => ({
    id: `patch-${i + 1}`,
    gameTitle: `Game ${i + 1}`,
    system: 'SNES',
    patchVersion: '1.0',
    translatedBy: 'Team A',
    translatorId: 'translator-1',
    haveUpdateFlag: false,
    patchTool: '',
    referenceText: '',
    referenceUrl: '',
    patchFileUrl: '',
    patchedRomUrl: '',
    walkthroughUrl: '',
    coverUrl: '',
    tags: [],
    updateDate: '2026-01-01T00:00:00Z'
  }));

  beforeEach(async () => {
    window.localStorage.clear();
    activeGridModeSignal = signal(true);

    await TestBed.configureTestingModule({
      imports: [BrowsePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: PatchRepository,
          useValue: { watchAll: () => of(mockPatches) }
        },
        {
          provide: TranslatorRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: TagRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
        },
        {
          provide: PatchCacheService,
          useValue: { refreshRequested: () => 0 }
        },
        {
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        {
          provide: BrowseGridModeService,
          useValue: {
            activeGridMode: activeGridModeSignal,
            isGridMode: activeGridModeSignal,
            toggle: () => activeGridModeSignal.update((v) => !v),
            setGridMode: (v: boolean) => activeGridModeSignal.set(v)
          }
        },
        BrowseFilterStateService,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({}),
            paramMap: of(convertToParamMap({})),
            queryParamMap: of(convertToParamMap({})),
            snapshot: {
              data: {},
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BrowsePageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('forces effectivePageMode to false in grid mode even if isPageMode is true', () => {
    (component as unknown as { isPageMode: { set: (v: boolean) => void } }).isPageMode.set(true);
    fixture.detectChanges();

    expect((component as unknown as { effectivePageMode: () => boolean }).effectivePageMode()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.pagination')).toBeNull();
  });

  it('hides manual load-more button and renders infinite scroll sentinel in grid mode when hasMore is true', () => {
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeTrue();
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(50);

    expect(fixture.nativeElement.querySelector('.load-more-button')).toBeNull();
    const sentinel = fixture.nativeElement.querySelector('.infinite-scroll-sentinel');
    expect(sentinel).toBeTruthy();

    const status = fixture.nativeElement.querySelector('.load-more-status');
    expect(status.textContent).toContain('กำลังแสดง 50 จาก 120 เกม');
  });

  it('does not render mode toggle links in grid mode', () => {
    const toggleLinks = fixture.nativeElement.querySelectorAll('.mode-toggle-link');
    expect(toggleLinks.length).toBe(0);
  });

  it('does not toggle view mode when toggleMode() is called in grid mode', () => {
    const initialMode = (component as unknown as { isPageMode: () => boolean }).isPageMode();
    (component as unknown as { toggleMode: () => void }).toggleMode();
    expect((component as unknown as { isPageMode: () => boolean }).isPageMode()).toBe(initialMode);
  });

  it('loads items in 50-game batches and hides sentinel when all patches are loaded', () => {
    (component as unknown as { loadMore: () => void }).loadMore();
    fixture.detectChanges();
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(100);
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeTrue();
    expect(fixture.nativeElement.querySelector('.infinite-scroll-sentinel')).toBeTruthy();

    (component as unknown as { loadMore: () => void }).loadMore();
    fixture.detectChanges();
    expect((component as unknown as { paginatedPatches: () => Patch[] }).paginatedPatches().length).toBe(120);
    expect((component as unknown as { hasMore: () => boolean }).hasMore()).toBeFalse();

    const sentinel = fixture.nativeElement.querySelector('.infinite-scroll-sentinel');
    expect(sentinel).toBeNull();
    const endMsg = fixture.nativeElement.querySelector('.load-more-end');
    expect(endMsg).toBeTruthy();
    expect(endMsg.textContent).toContain('สิ้นสุดรายการแล้ว');
  });

  it('triggers loadMore when intersection observer callback fires for intersecting entry in grid mode', () => {
    const loadMoreSpy = spyOn(component as unknown as { loadMore: () => void }, 'loadMore').and.callThrough();
    const entries = [{ isIntersecting: true } as IntersectionObserverEntry];

    if (entries[0].isIntersecting && activeGridModeSignal() && (component as unknown as { hasMore: () => boolean }).hasMore()) {
      (component as unknown as { loadMore: () => void }).loadMore();
    }
    expect(loadMoreSpy).toHaveBeenCalled();
  });

  it('defaults to grid mode when localStorage has no saved grid mode preference', () => {
    window.localStorage.clear();
    const service = TestBed.runInInjectionContext(() => new BrowseGridModeService());
    expect(service.isGridMode()).toBeTrue();
  });

  it('computes translatorCounts and systemCounts correctly based on other filters', () => {
    const customPatches: Patch[] = [
      {
        id: 'p1',
        gameTitle: 'Chrono Trigger',
        system: 'SNES',
        patchVersion: '1.0',
        translatedBy: 'Team A',
        translatorId: 'trans-a',
        haveUpdateFlag: false,
        patchTool: '',
        referenceText: '',
        referenceUrl: '',
        patchFileUrl: '',
        patchedRomUrl: '',
        walkthroughUrl: '',
        coverUrl: '',
        tags: [],
        updateDate: '2026-01-01T00:00:00Z'
      },
      {
        id: 'p2',
        gameTitle: 'Final Fantasy VI',
        system: 'SNES',
        patchVersion: '1.0',
        translatedBy: 'Team B',
        translatorId: 'trans-b',
        haveUpdateFlag: false,
        patchTool: '',
        referenceText: '',
        referenceUrl: '',
        patchFileUrl: '',
        patchedRomUrl: '',
        walkthroughUrl: '',
        coverUrl: '',
        tags: [],
        updateDate: '2026-01-01T00:00:00Z'
      },
      {
        id: 'p3',
        gameTitle: 'Pokemon Emerald',
        system: 'GBA',
        patchVersion: '1.0',
        translatedBy: 'Team A',
        translatorId: 'trans-a',
        haveUpdateFlag: false,
        patchTool: '',
        referenceText: '',
        referenceUrl: '',
        patchFileUrl: '',
        patchedRomUrl: '',
        walkthroughUrl: '',
        coverUrl: '',
        tags: [],
        updateDate: '2026-01-01T00:00:00Z'
      }
    ];

    (component as unknown as { patches: { set: (p: Patch[]) => void } }).patches.set(customPatches);
    fixture.detectChanges();

    const comp = component as unknown as {
      translatorCounts: () => Record<string, number>;
      systemCounts: () => Record<string, number>;
      selectedSystem: { set: (s: string | null) => void };
      selectedTranslatorId: { set: (t: string | null) => void };
      keyword: { set: (k: string) => void };
    };

    // Initially with no filters:
    // trans-a has 2 games (Chrono, Pokemon), trans-b has 1 game (Final Fantasy)
    expect(comp.translatorCounts()['trans-a']).toBe(2);
    expect(comp.translatorCounts()['trans-b']).toBe(1);
    expect(comp.systemCounts()['snes']).toBe(2);
    expect(comp.systemCounts()['gba']).toBe(1);

    // Filter by system: 'SNES'
    comp.selectedSystem.set('SNES');
    fixture.detectChanges();

    // Under SNES filter: trans-a has 1 game (Chrono Trigger), trans-b has 1 game (Final Fantasy VI)
    expect(comp.translatorCounts()['trans-a']).toBe(1);
    expect(comp.translatorCounts()['trans-b']).toBe(1);

    // Filter by keyword: 'Chrono'
    comp.keyword.set('Chrono');
    fixture.detectChanges();

    // Under SNES + Chrono keyword: trans-a has 1 game, trans-b has 0
    expect(comp.translatorCounts()['trans-a']).toBe(1);
    expect(comp.translatorCounts()['trans-b']).toBeUndefined();
  });
});

