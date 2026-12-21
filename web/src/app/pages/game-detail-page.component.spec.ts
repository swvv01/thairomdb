import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { GameDetailPageComponent } from './game-detail-page.component';
import { PatchRepository } from '../repositories/patch.repository';
import { SystemRepository } from '../repositories/system.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import { TagRepository } from '../repositories/tag.repository';
import { AuthService } from '../services/auth.service';
import { GameLibraryService } from '../services/game-library.service';
import { BrowseGridModeService } from '../services/browse-grid-mode.service';
import { Patch } from '../models/patch.models';

describe('GameDetailPageComponent', () => {
  let fixture: ComponentFixture<GameDetailPageComponent>;
  let paramMapSubject: BehaviorSubject<ParamMap>;
  let getByIdSpy: jasmine.Spy;

  const samplePatch: Patch = {
    id: 'game-123',
    gameTitle: 'Chrono Trigger',
    system: 'SFC',
    patchVersion: 'v1.0',
    translatedBy: 'Team Thai',
    translatorId: 'tr-1',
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
  };

  beforeEach(async () => {
    paramMapSubject = new BehaviorSubject<ParamMap>(convertToParamMap({ gameid: 'game-123' }));
    getByIdSpy = jasmine.createSpy('getById').and.resolveTo(samplePatch);

    await TestBed.configureTestingModule({
      imports: [GameDetailPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMapSubject.asObservable() }
        },
        {
          provide: PatchRepository,
          useValue: { getById: getByIdSpy }
        },
        {
          provide: SystemRepository,
          useValue: { watchAll: () => of([]) }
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
          provide: AuthService,
          useValue: { isAdmin: () => false }
        },
        {
          provide: GameLibraryService,
          useValue: {
            isInLibrary: () => false,
            toggleLibrary: () => Promise.resolve(true),
            libraryPatchIds: () => new Set<string>()
          }
        }
      ]
    }).compileComponents();

    const gridModeService = TestBed.inject(BrowseGridModeService);
    gridModeService.isDesktopOrTablet.set(true);
    gridModeService.isGameListRoute.set(true);
    gridModeService.setGridMode(true);

    fixture = TestBed.createComponent(GameDetailPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads and displays the game card in standard mode with a back button', () => {
    expect(getByIdSpy).toHaveBeenCalledWith('game-123');

    const backBtn = fixture.nativeElement.querySelector('.game-detail-page__back-btn') as HTMLButtonElement | null;
    expect(backBtn).not.toBeNull();
    expect(backBtn?.textContent).toContain('Back');

    expect(fixture.nativeElement.querySelector('.patch-card')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.pinterest-masonry-container')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Chrono Trigger');
  });

  it('navigates back via location.back() when in-app history exists, or falls back to /', () => {
    const location = TestBed.inject(Location);
    const router = TestBed.inject(Router);
    const backSpy = spyOn(location, 'back');
    const navSpy = spyOn(router, 'navigateByUrl').and.resolveTo(true);

    const originalState = window.history.state;
    window.history.replaceState({ navigationId: 2 }, '');
    const backBtn = fixture.nativeElement.querySelector('.game-detail-page__back-btn') as HTMLButtonElement;
    backBtn.click();
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(navSpy).not.toHaveBeenCalled();

    window.history.replaceState({ navigationId: 1 }, '');
    backBtn.click();
    expect(navSpy).toHaveBeenCalledWith('/');

    window.history.replaceState(originalState, '');
  });

  it('shows not-found state when game does not exist', async () => {
    getByIdSpy.and.resolveTo(undefined);
    paramMapSubject.next(convertToParamMap({ gameid: 'missing-id' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.game-detail-page__empty')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('ไม่พบข้อมูลเกมที่ต้องการ');
  });

  it('sets document title to game title with system and restores on not-found or destroy', async () => {
    const titleService = TestBed.inject(Title);
    expect(titleService.getTitle()).toBe('Chrono Trigger [SFC] - THAI ROM DB');

    getByIdSpy.and.resolveTo({ ...samplePatch, system: '' });
    paramMapSubject.next(convertToParamMap({ gameid: 'game-no-sys' }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(titleService.getTitle()).toBe('Chrono Trigger - THAI ROM DB');

    fixture.destroy();
    expect(titleService.getTitle()).not.toContain('Chrono Trigger');
  });
});
