import { signal } from '@angular/core';
import { ModToolScannerService } from '../services/mod-tool-scanner.service';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AdminPatchPageComponent } from './admin-patch-page.component';
import { TranslatorRepository } from '../repositories/translator.repository';
import { TagRepository } from '../repositories/tag.repository';
import { SystemRepository } from '../repositories/system.repository';
import { PatchRepository } from '../repositories/patch.repository';
import { CoverStorageService } from '../services/cover-storage.service';
import { StatusMessageService } from '../shared/status-message.service';
import { AuthService } from '../services/auth.service';
import { ParamMap, convertToParamMap } from '@angular/router';

/**
 * Bug Condition Exploration Test - Property 1
 *
 * Validates: Requirements 1.1, 1.2
 *
 * EXPECTED: This test FAILS on unfixed code.
 * Failure confirms the bug exists: save() in edit mode does not call
 * router.navigate(['/add-patch'], { replaceUrl: true }) and does not clear editId.
 *
 * Bug condition (isBugCondition):
 *   editId IS NOT NULL AND saveJustCompleted = true
 */
describe('AdminPatchPageComponent - Bug Condition Exploration', () => {
  let component: AdminPatchPageComponent;
  let routerNavigateSpy: jasmine.Spy;
  let routerNavigateByUrlSpy: jasmine.Spy;
  let paramMapSubject: Subject<ParamMap>;

  // Minimal stub for PatchRepository - update() resolves successfully to simulate a successful save
  const patchRepositoryStub = {
    watchAll: () => of([]),
    getById: jasmine.createSpy('getById').and.returnValue(Promise.resolve(undefined)),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve('new-id')),
    update: jasmine.createSpy('update').and.returnValue(Promise.resolve()),
  };

  const translatorRepositoryStub = {
    watchAll: () => of([]),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve({ data: { id: 'trans-1', shortName: 'T1', name: 'Team 1' }, edgeSynced: true })),
  };

  const tagRepositoryStub = {
    watchAll: () => of([]),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve({ data: { id: 'tag-1', name: 'Action', slug: 'action' }, edgeSynced: true })),
  };

  const systemRepositoryStub = {
    watchAll: () => of([]),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve({ data: { id: 'sys-1', shortName: 'SFC', name: 'Super Famicom' }, edgeSynced: true })),
  };

  const coverStorageStub = {
    upload: jasmine.createSpy('upload').and.returnValue(Promise.resolve('http://cover-url')),
    remove: jasmine.createSpy('remove').and.returnValue(Promise.resolve()),
  };

  const statusMessageStub = {
    show: jasmine.createSpy('show'),
    clear: jasmine.createSpy('clear'),
  };

  beforeEach(async () => {
    // Reset spies between tests
    patchRepositoryStub.update.calls.reset();
    patchRepositoryStub.create.calls.reset();
    statusMessageStub.show.calls.reset();
    statusMessageStub.clear.calls.reset();

    paramMapSubject = new Subject<ParamMap>();

    await TestBed.configureTestingModule({
      imports: [AdminPatchPageComponent, ReactiveFormsModule],
      providers: [
        {
          provide: ModToolScannerService,
          useValue: {
            markPrefillCompleted: jasmine.createSpy('markPrefillCompleted'),
            clearPrefill: jasmine.createSpy('clearPrefill'),
            readPrefill: jasmine.createSpy('readPrefill').and.returnValue(null),
            fetchProxiedImage: jasmine.createSpy('fetchProxiedImage').and.resolveTo(null),
            parseFacebookPost: jasmine.createSpy('parseFacebookPost').and.resolveTo({
              gameTitle: '',
              system: '',
              model: 'gemini-3.8-flash'
            }),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMapSubject.asObservable(),
            queryParamMap: of(convertToParamMap({})),
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)),
            navigateByUrl: jasmine.createSpy('navigateByUrl').and.returnValue(Promise.resolve(true)),
          },
        },
        { provide: TranslatorRepository, useValue: translatorRepositoryStub },
        { provide: TagRepository, useValue: tagRepositoryStub },
        { provide: SystemRepository, useValue: systemRepositoryStub },
        { provide: PatchRepository, useValue: patchRepositoryStub },
        { provide: CoverStorageService, useValue: coverStorageStub },
        { provide: StatusMessageService, useValue: statusMessageStub },
        {
          provide: AuthService,
          useValue: {
            isAdmin: () => true,
            waitForAdminCheck: () => Promise.resolve(true),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AdminPatchPageComponent);
    component = fixture.componentInstance;

    // Grab the router spy after TestBed is created
    routerNavigateSpy = TestBed.inject(Router).navigate as jasmine.Spy;
    routerNavigateByUrlSpy = TestBed.inject(Router).navigateByUrl as jasmine.Spy;

    // Emit an initial null paramMap so constructor subscription doesn't hang
    paramMapSubject.next(convertToParamMap({}));
    fixture.detectChanges();
  });

  /**
   * Property 1: Bug Condition - URL Not Reset After Save in Edit Mode
   *
   * Validates: Requirements 1.1, 1.2
   *
   * For any non-null patch ID (editId != null) when save() completes successfully,
   * the component SHALL call router.navigateByUrl('/add', { replaceUrl: true })
   * and editId SHALL be null after save completes.
   *
   * EXPECTED TO FAIL on unfixed code - this failure IS the success criterion for Task 1.
   * Counterexamples: router.navigateByUrl not called; editId still 'patch-abc123' after save.
   */
  it('Property 1 (Bug Condition): save() in edit mode should navigate to /add and clear editId', async () => {
    // Use type cast to access protected members from outside the class in tests.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const comp = component as any;

    // Arrange: simulate edit mode by setting editId to a non-null patch ID
    comp.editId = 'patch-abc123';

    // Fill the form with valid values required to pass the form.invalid guard
    comp.form.controls.updateDate.setValue('2024-01-15T10:00');
    comp.form.controls.gameTitle.setValue('Test Game');
    comp.form.controls.system.setValue('SNES');
    comp.form.controls.translatorId.setValue('translator-001');
    comp.form.controls.playTime.setValue(10);
    comp.form.controls.playTimeFull.setValue(20);
    comp.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

    // Act: call save() - it should succeed because patchRepository.update resolves
    await comp.save();

    // Assert 1: router.navigateByUrl('/add', { replaceUrl: true }) must have been called
    expect(routerNavigateByUrlSpy).toHaveBeenCalledWith('/add', { replaceUrl: true });

    // Assert 2: editId must be null after save completes
    expect(comp.editId).toBeNull();
  });
});

/**
 * Preservation Property Tests - Property 2
 *
 * Validates: Requirements 2.3, 3.1, 3.2, 3.3
 *
 * These tests MUST PASS on unfixed code — they establish baseline behavior for all
 * non-buggy inputs (cases where isBugCondition returns false).
 *
 * Covered preservation requirements:
 *  2.3 - save() in add-new mode (editId = null) does NOT navigate — URL stays at /add
 *  3.1 - save() in add-new mode resets form, clears cover, scrolls to top, shows success toast
 *  3.2 - confirmDelete() closes window or navigates to '/add' via router.navigateByUrl('/add', { replaceUrl: true })
 *  3.3 - loadEditRecord(id) with preserveFormOnNextLoad=false populates the form from Firestore
 */
describe('AdminPatchPageComponent - Preservation Properties', () => {
  // -------------------------------------------------------------------------
  // Shared test infrastructure (mirrors the Bug Condition describe block above)
  // -------------------------------------------------------------------------

  let component: AdminPatchPageComponent;
  let routerNavigateSpy: jasmine.Spy;
  let routerNavigateByUrlSpy: jasmine.Spy;
  let paramMapSubject: Subject<ParamMap>;

  const patchRepositoryStub = {
    watchAll: () => of([]),
    getById: jasmine.createSpy('getById').and.returnValue(Promise.resolve(undefined)),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve('new-id')),
    update: jasmine.createSpy('update').and.returnValue(Promise.resolve()),
    delete: jasmine.createSpy('delete').and.returnValue(Promise.resolve()),
  };

  const translatorRepositoryStub = { watchAll: () => of([]) };
  const tagRepositoryStub = { watchAll: () => of([]) };
  const systemRepositoryStub = { watchAll: () => of([]) };

  const coverInputSpy = { clear: jasmine.createSpy('clear') };

  const coverStorageStub = {
    upload: jasmine.createSpy('upload').and.returnValue(Promise.resolve('http://cover-url')),
    remove: jasmine.createSpy('remove').and.returnValue(Promise.resolve()),
  };

  const statusMessageStub = { show: jasmine.createSpy('show'), clear: jasmine.createSpy('clear') };

  /** Helper: create a fresh TestBed and return the component instance. */
  async function buildComponent(): Promise<AdminPatchPageComponent> {
    patchRepositoryStub.update.calls.reset();
    patchRepositoryStub.create.calls.reset();
    patchRepositoryStub.delete.calls.reset();
    patchRepositoryStub.getById.calls.reset();
    statusMessageStub.show.calls.reset();
    statusMessageStub.clear.calls.reset();
    coverInputSpy.clear.calls.reset();

    paramMapSubject = new Subject<ParamMap>();

    await TestBed.configureTestingModule({
      imports: [AdminPatchPageComponent, ReactiveFormsModule],
      providers: [
        {
          provide: ModToolScannerService,
          useValue: {
            markPrefillCompleted: jasmine.createSpy('markPrefillCompleted'),
            clearPrefill: jasmine.createSpy('clearPrefill'),
            readPrefill: jasmine.createSpy('readPrefill').and.returnValue(null),
            fetchProxiedImage: jasmine.createSpy('fetchProxiedImage').and.resolveTo(null),
            parseFacebookPost: jasmine.createSpy('parseFacebookPost').and.resolveTo({
              gameTitle: '',
              system: '',
              model: 'gemini-3.8-flash'
            }),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMapSubject.asObservable(), queryParamMap: of(convertToParamMap({})) },
        },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate').and.returnValue(Promise.resolve(true)),
            navigateByUrl: jasmine.createSpy('navigateByUrl').and.returnValue(Promise.resolve(true)),
          },
        },
        { provide: TranslatorRepository, useValue: translatorRepositoryStub },
        { provide: TagRepository, useValue: tagRepositoryStub },
        { provide: SystemRepository, useValue: systemRepositoryStub },
        { provide: PatchRepository, useValue: patchRepositoryStub },
        { provide: CoverStorageService, useValue: coverStorageStub },
        { provide: StatusMessageService, useValue: statusMessageStub },
        {
          provide: AuthService,
          useValue: {
            isAdmin: () => true,
            waitForAdminCheck: () => Promise.resolve(true),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AdminPatchPageComponent);
    const comp = fixture.componentInstance;

    routerNavigateSpy = TestBed.inject(Router).navigate as jasmine.Spy;
    routerNavigateByUrlSpy = TestBed.inject(Router).navigateByUrl as jasmine.Spy;

    // Inject the CoverInput spy so clear() calls are trackable
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (comp as any).coverInput = coverInputSpy;

    // Emit an initial null paramMap so the constructor subscription doesn't hang
    paramMapSubject.next(convertToParamMap({}));
    fixture.detectChanges();

    return comp;
  }

  /** Generator: produce diverse but valid patch IDs (alphanumeric, hyphens, length 1-36). */
  function generatePatchIds(count: number): string[] {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789-';
    const ids: string[] = [];
    // Deterministic seed so tests are repeatable
    let seed = 0xdeadbeef;
    const rand = () => { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed >>> 0) / 0xffffffff; };
    for (let i = 0; i < count; i++) {
      const len = 4 + Math.floor(rand() * 33); // 4..36
      let id = '';
      for (let j = 0; j < len; j++) id += chars[Math.floor(rand() * chars.length)];
      // Ensure it does not start/end with a hyphen (realistic constraint)
      ids.push(id.replace(/^-+|-+$/g, 'x') || 'patch-id-' + i);
    }
    return ids;
  }

  // -------------------------------------------------------------------------
  // Requirement 2.3 + 3.1 — save() in ADD-NEW mode (editId = null)
  // -------------------------------------------------------------------------

  /**
   * Property 2a (Preservation 2.3): For all valid patch IDs used as form content,
   * save() in add-new mode (editId = null) NEVER calls router.navigate.
   *
   * Validates: Requirement 2.3
   */
  it('Property 2a: save() in add-new mode never calls router.navigate for any form input', async () => {
    // Property-based approach: run the assertion over many distinct form states.
    // The component is fresh each iteration via TestBed.resetTestingModule().
    const sampleGameTitles = [
      'Final Fantasy VI', 'Dragon Quest III', 'Chrono Trigger', 'Zelda', 'Metroid',
      'Super Mario RPG', 'Contra III', 'Mega Man X', 'Street Fighter II', 'Kirby',
    ];

    for (const gameTitle of sampleGameTitles) {
      TestBed.resetTestingModule();
      const comp = await buildComponent();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = comp as any;

      // Add-new mode: editId is null (default)
      expect(c.editId).toBeNull();

      c.form.controls.updateDate.setValue('2024-01-15T10:00');
      c.form.controls.gameTitle.setValue(gameTitle);
      c.form.controls.system.setValue('SNES');
      c.form.controls.translatorId.setValue('translator-001');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      await c.save();

      expect(routerNavigateSpy).not.toHaveBeenCalled();
    }
  });

  /**
   * Property 2b (Preservation 3.1): save() in add-new mode resets the form,
   * clears cover, scrolls to top, and shows success toast.
   *
   * Validates: Requirement 3.1
   */
  it('Property 2b: save() in add-new mode resets form, clears cover, scrolls to top, shows success toast', async () => {
    const comp = await buildComponent();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = comp as any;

    // Arrange
    c.form.controls.updateDate.setValue('2024-01-15T10:00');
    c.form.controls.gameTitle.setValue('Test Game');
    c.form.controls.system.setValue('SNES');
    c.form.controls.translatorId.setValue('translator-001');
    c.form.controls.playTime.setValue(10);
    c.form.controls.playTimeFull.setValue(20);
    c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

    // Spy on window.scrollTo to verify scroll call
    let scrollCalled = false;
    let scrollOptions: ScrollToOptions | undefined;
    spyOn(window, 'scrollTo').and.callFake((optionsOrX?: ScrollToOptions | number) => {
      scrollCalled = true;
      if (typeof optionsOrX === 'object') scrollOptions = optionsOrX;
    });

    await c.save();

    // Form should be reset: gameTitle cleared
    expect(c.form.controls.gameTitle.value).toBe('');

    // Cover input should be cleared
    expect(coverInputSpy.clear).toHaveBeenCalled();

    // scroll to top called
    expect(scrollCalled).toBeTrue();
    expect(scrollOptions).toEqual({ top: 0, behavior: 'smooth' });

    // Success toast shown
    expect(statusMessageStub.show).toHaveBeenCalledWith('บันทึกแพตช์สำเร็จ', 'success');
  });

  // -------------------------------------------------------------------------
  // Requirement 3.2 — confirmDelete() tries window.close() and navigates to '/add'
  // -------------------------------------------------------------------------

  /**
   * Property 2c (Preservation 3.2): For all valid patch IDs,
   * confirmDelete() sets skipDeactivateConfirm to true, clears editId, tries window.close(),
   * and navigates to '/add' via router.navigateByUrl('/add', { replaceUrl: true }).
   *
   * Validates: Requirement 3.2
   */
  it('Property 2c: confirmDelete() closes window and navigates to "/add" for any non-null editId', async () => {
    const patchIds = generatePatchIds(20);
    const closeSpy = spyOn(window, 'close');

    for (const patchId of patchIds) {
      closeSpy.calls.reset();
      TestBed.resetTestingModule();
      const comp = await buildComponent();
      routerNavigateByUrlSpy.calls.reset();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = comp as any;

      // Arrange: edit mode with this patch ID
      c.editId = patchId;
      c.deleteConfirmOpen = true; // pre-open the confirm dialog

      await c.confirmDelete();

      expect(c.editId).toBeNull();
      expect(c.skipDeactivateConfirm).toBeTrue();
      expect(closeSpy).toHaveBeenCalled();
      expect(routerNavigateByUrlSpy).toHaveBeenCalledWith('/add', { replaceUrl: true });
    }
  });

  // -------------------------------------------------------------------------
  // Requirement 3.3 — loadEditRecord populates form when preserveFormOnNextLoad is false
  // -------------------------------------------------------------------------

  /**
   * Property 2d (Preservation 3.3): loadEditRecord(id) with preserveFormOnNextLoad=false
   * and a valid ID fetches the patch from Firestore and populates the form correctly.
   *
   * Validates: Requirement 3.3
   */
  it('Property 2d: loadEditRecord with a valid ID and preserveFormOnNextLoad=false populates the form', async () => {
    const testPatchId = 'patch-edit-001';
    const mockPatch = {
      gameTitle: 'Chrono Trigger TH',
      system: 'SNES',
      translatorId: 'trans-001',
      patchTool: 'Lunar IPS',
      updateDate: '2023-06-15T00:00:00.000Z',
      haveUpdateFlag: false,
      patchVersion: 'v1.0',
      patchFileUrl: 'https://example.com/patch.ips',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: '',
      coverUrl: '',
      tags: [],
    };

    patchRepositoryStub.getById.and.returnValue(Promise.resolve(mockPatch));

    const comp = await buildComponent();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = comp as any;

    // Confirm preserveFormOnNextLoad is false (either field exists and is false,
    // or field doesn't exist yet on unfixed code — both mean "don't skip load")
    expect(c.preserveFormOnNextLoad ?? false).toBeFalsy();

    // Trigger loadEditRecord via paramMap emission (simulating /add-patch/:id navigation)
    paramMapSubject.next(convertToParamMap({ id: testPatchId }));
    // Wait for the async loadEditRecord to complete
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    // Form should be populated with patch data
    expect(c.form.controls.gameTitle.value).toBe('Chrono Trigger TH');
    expect(c.form.controls.system.value).toBe('SNES');
    expect(c.form.controls.translatorId.value).toBe('trans-001');
    expect(c.editId).toBe(testPatchId);
  });
});

describe('AdminPatchPageComponent - Clipboard Paste', () => {
  let component: AdminPatchPageComponent;
  let fixture: ComponentFixture<AdminPatchPageComponent>;
  let paramMapSubject: Subject<ParamMap>;

  const patchRepositoryStub = {
    watchAll: () => of([]),
    getById: jasmine.createSpy('getById').and.returnValue(Promise.resolve(undefined)),
    create: jasmine.createSpy('create').and.returnValue(Promise.resolve('new-id')),
    update: jasmine.createSpy('update').and.returnValue(Promise.resolve()),
  };

  const translatorRepositoryStub = { watchAll: () => of([]) };
  const tagRepositoryStub = { watchAll: () => of([]) };
  const systemRepositoryStub = { watchAll: () => of([]) };
  const coverStorageStub = { upload: jasmine.createSpy('upload'), remove: jasmine.createSpy('remove') };
  const statusMessageStub = {
    show: jasmine.createSpy('show'),
    clear: jasmine.createSpy('clear'),
    message: signal<{ text: string; tone: string } | null>(null),
  };

  beforeEach(async () => {
    coverStorageStub.upload.calls.reset();
    coverStorageStub.remove.calls.reset();
    patchRepositoryStub.create.calls.reset();
    patchRepositoryStub.update.calls.reset();
    statusMessageStub.show.calls.reset();
    statusMessageStub.clear.calls.reset();
    statusMessageStub.message.set(null);
    paramMapSubject = new Subject<ParamMap>();

    await TestBed.configureTestingModule({
      imports: [AdminPatchPageComponent, ReactiveFormsModule],
      providers: [
        {
          provide: ModToolScannerService,
          useValue: {
            markPrefillCompleted: jasmine.createSpy('markPrefillCompleted'),
            clearPrefill: jasmine.createSpy('clearPrefill'),
            readPrefill: jasmine.createSpy('readPrefill').and.returnValue(null),
            fetchProxiedImage: jasmine.createSpy('fetchProxiedImage').and.resolveTo(null),
            parseFacebookPost: jasmine.createSpy('parseFacebookPost').and.resolveTo({
              gameTitle: '',
              system: '',
              model: 'gemini-3.8-flash'
            }),
          },
        },
        { provide: ActivatedRoute, useValue: { paramMap: paramMapSubject.asObservable(), queryParamMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate'), navigateByUrl: jasmine.createSpy('navigateByUrl') } },
        { provide: TranslatorRepository, useValue: translatorRepositoryStub },
        { provide: TagRepository, useValue: tagRepositoryStub },
        { provide: SystemRepository, useValue: systemRepositoryStub },
        { provide: PatchRepository, useValue: patchRepositoryStub },
        { provide: CoverStorageService, useValue: coverStorageStub },
        { provide: StatusMessageService, useValue: statusMessageStub },
        {
          provide: AuthService,
          useValue: {
            isAdmin: () => true,
            waitForAdminCheck: () => Promise.resolve(true),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPatchPageComponent);
    component = fixture.componentInstance;
    paramMapSubject.next(convertToParamMap({}));
    fixture.detectChanges();
  });

  it('pastes text from clipboard into patchFileUrl, patchedRomUrl, referenceUrl, walkthroughUrl, and patchVersion', async () => {
    const c = component as any;
    spyOn(navigator.clipboard, 'readText').and.resolveTo('  https://example.com/file.zip  ');

    await c.pasteTo('patchFileUrl');
    expect(c.form.controls.patchFileUrl.value).toBe('https://example.com/file.zip');

    (navigator.clipboard.readText as jasmine.Spy).and.resolveTo('https://example.com/rom.bin');
    await c.pasteTo('patchedRomUrl');
    expect(c.form.controls.patchedRomUrl.value).toBe('https://example.com/rom.bin');

    (navigator.clipboard.readText as jasmine.Spy).and.resolveTo('https://example.com/ref');
    await c.pasteTo('referenceUrl');
    expect(c.form.controls.referenceUrl.value).toBe('https://example.com/ref');

    (navigator.clipboard.readText as jasmine.Spy).and.resolveTo('https://example.com/guide');
    await c.pasteTo('walkthroughUrl');
    expect(c.form.controls.walkthroughUrl.value).toBe('https://example.com/guide');

    (navigator.clipboard.readText as jasmine.Spy).and.resolveTo('v1.0.1');
    await c.pasteTo('patchVersion');
    expect(c.form.controls.patchVersion.value).toBe('v1.0.1');
  });

  it('opens howlongtobeat with query when gameTitle is set', () => {
    const c = component as any;
    spyOn(window, 'open');
    c.form.controls.gameTitle.setValue('gta sa');
    c.openHowLongToBeat();
    expect(window.open).toHaveBeenCalledWith('https://howlongtobeat.com/?q=gta%2520sa', '_blank', 'noopener,noreferrer');
  });

  it('strips colons and hyphens and collapses spaces in howlongtobeat query without mutating form value', () => {
    const c = component as any;
    spyOn(window, 'open');
    c.form.controls.gameTitle.setValue('Final Fantasy VII: Crisis Core - Reunion');
    c.openHowLongToBeat();
    expect(window.open).toHaveBeenCalledWith('https://howlongtobeat.com/?q=Final%2520Fantasy%2520VII%2520Crisis%2520Core%2520Reunion', '_blank', 'noopener,noreferrer');
    expect(c.form.controls.gameTitle.value).toBe('Final Fantasy VII: Crisis Core - Reunion');
  });

  it('opens howlongtobeat home when gameTitle consists only of colons and hyphens', () => {
    const c = component as any;
    spyOn(window, 'open');
    c.form.controls.gameTitle.setValue(':-: - :');
    c.openHowLongToBeat();
    expect(window.open).toHaveBeenCalledWith('https://howlongtobeat.com', '_blank', 'noopener,noreferrer');
  });

  it('opens howlongtobeat home when gameTitle is empty', () => {
    const c = component as any;
    spyOn(window, 'open');
    c.form.controls.gameTitle.setValue('');
    c.openHowLongToBeat();
    expect(window.open).toHaveBeenCalledWith('https://howlongtobeat.com', '_blank', 'noopener,noreferrer');
  });

  it('focuses playTimeInput before opening HLTB without registering return-focus listeners', () => {
    fixture.detectChanges();
    const c = component as any;
    const callOrder: string[] = [];
    spyOn(window, 'open').and.callFake(() => {
      callOrder.push('open');
      return null;
    });
    const playTimeEl = fixture.nativeElement.querySelector('input[formControlName="playTime"]') as HTMLInputElement;
    const focusSpy = spyOn(playTimeEl, 'focus').and.callFake(() => {
      callOrder.push('focus');
    });

    c.openHowLongToBeat();
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['focus', 'open']);

    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects save when user is not admin', async () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(false);
    spyOn(authService, 'waitForAdminCheck').and.resolveTo(false);

    const c = component as any;
    c.form.patchValue({
      gameTitle: 'Test Game',
      system: 'SFC',
      translatorId: 'trans-1',
      playTime: 10,
      playTimeFull: 20,
      patchFileUrl: 'https://example.com/patch.ips'
    });

    await c.save();

    expect(statusMessageStub.show).toHaveBeenCalledWith(
      'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถบันทึกแพตช์ได้',
      'error'
    );
    expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    expect(patchRepositoryStub.update).not.toHaveBeenCalled();
    expect(coverStorageStub.upload).not.toHaveBeenCalled();
  });

  it('rejects delete when user is not admin', async () => {
    const authService = TestBed.inject(AuthService);
    spyOn(authService, 'isAdmin').and.returnValue(false);
    spyOn(authService, 'waitForAdminCheck').and.resolveTo(false);

    const c = component as any;
    c.editId = 'patch-123';
    await c.deletePatch();

    expect(statusMessageStub.show).toHaveBeenCalledWith(
      'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถลบแพตช์ได้',
      'error'
    );
    expect(c.deleteConfirmOpen).toBeFalse();
  });

  it('renders patchVersion as a textarea element', () => {
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('textarea[formControlName="patchVersion"]');
    expect(textarea).toBeTruthy();
    expect(textarea.tagName.toLowerCase()).toBe('textarea');
    expect(textarea.classList.contains('admin-input')).toBeTrue();
  });

  it('renders floating save button by default without scroll dependency', () => {
    fixture.detectChanges();
    const floatingBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.floating-action');
    expect(floatingBtn).toBeTruthy();
  });

  it('renders floating save button and calls save on click', () => {
    fixture.detectChanges();

    const floatingBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.floating-action');
    expect(floatingBtn).toBeTruthy();
    expect(floatingBtn?.disabled).toBeFalse(); // Enabled even when form is blank so click triggers validation & focus

    spyOn(component as any, 'save');
    floatingBtn?.click();
    expect((component as any).save).toHaveBeenCalled();
  });

  it('scrolls to and focuses playTime when playTime is missing in edit mode', async () => {
    fixture.detectChanges();
    const c = component as any;
    spyOn(c, 'scrollToPlayTime');
    patchRepositoryStub.getById.and.returnValue(Promise.resolve({
      id: 'patch-1',
      gameTitle: 'Dragon Quest',
      system: 'SFC',
      translatorId: 'trans-1',
      updateDate: '2026-01-01T00:00:00.000Z',
      tags: [],
      playTime: null,
      coverUrl: '',
      patchTool: '',
      patchFileUrl: ''
    }));

    await c.loadEditRecord('patch-1');
    expect(c.scrollToPlayTime).toHaveBeenCalled();
  });

  it('does not scroll to playTime when playTime is present in edit mode', async () => {
    fixture.detectChanges();
    const c = component as any;
    spyOn(c, 'scrollToPlayTime');
    patchRepositoryStub.getById.and.returnValue(Promise.resolve({
      id: 'patch-1',
      gameTitle: 'Dragon Quest',
      system: 'SFC',
      translatorId: 'trans-1',
      updateDate: '2026-01-01T00:00:00.000Z',
      tags: [],
      playTime: 25,
      coverUrl: '',
      patchTool: '',
      patchFileUrl: ''
    }));

    await c.loadEditRecord('patch-1');
    expect(c.scrollToPlayTime).not.toHaveBeenCalled();
  });

  it('copies playTime value to playTimeFull when syncPlayTimeFullFromPlayTime is called', () => {
    fixture.detectChanges();
    const c = component as any;
    c.form.controls.playTime.setValue(35.5);
    c.syncPlayTimeFullFromPlayTime();
    expect(c.form.controls.playTimeFull.value).toBe(35.5);

    c.form.controls.playTime.setValue(null);
    c.syncPlayTimeFullFromPlayTime();
    expect(c.form.controls.playTimeFull.value).toBeNull();
  });

  it('sets playTime and playTimeFull to 0 when setNoPlayTime is called', () => {
    fixture.detectChanges();
    const c = component as any;
    c.form.controls.playTime.setValue(20);
    c.form.controls.playTimeFull.setValue(40);
    c.setNoPlayTime();
    expect(c.form.controls.playTime.value).toBe(0);
    expect(c.form.controls.playTimeFull.value).toBe(0);
    expect(c.form.controls.playTime.dirty).toBeTrue();
    expect(c.form.controls.playTimeFull.dirty).toBeTrue();
  });

  it('sets playTime and playTimeFull to 0 when clicking No data button in template', () => {
    fixture.detectChanges();
    const c = component as any;
    c.form.controls.playTime.setValue(15);
    c.form.controls.playTimeFull.setValue(25);
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    const noDataButton = buttons.find((btn) => btn.textContent?.includes('No data'));
    expect(noDataButton).toBeTruthy();
    noDataButton?.click();
    expect(c.form.controls.playTime.value).toBe(0);
    expect(c.form.controls.playTimeFull.value).toBe(0);
  });

  it('loads playTimeFull when present in edit mode', async () => {
    fixture.detectChanges();
    const c = component as any;
    patchRepositoryStub.getById.and.returnValue(Promise.resolve({
      id: 'patch-2',
      gameTitle: 'Final Fantasy VI',
      system: 'SFC',
      translatorId: 'trans-1',
      updateDate: '2026-01-01T00:00:00.000Z',
      tags: [],
      playTime: 30,
      playTimeFull: 60,
      coverUrl: '',
      patchTool: '',
      patchFileUrl: ''
    }));

    await c.loadEditRecord('patch-2');
    expect(c.form.controls.playTimeFull.value).toBe(60);
  });

  it('selects all text when playTimeFull input is focused', () => {
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');
    spyOn(input, 'select');
    input.dispatchEvent(new Event('focus'));
    expect(input.select).toHaveBeenCalled();
  });

  describe('playTime dot autocomplete', () => {
    it('sets 0.5 when typing dot on empty playTime and playTimeFull', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(null);
      const event1 = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      spyOn(event1, 'preventDefault');
      c.onPlayTimeKeyDown(event1, 'playTime');
      expect(event1.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(0.5);
      expect(c.form.controls.playTime.dirty).toBeTrue();

      c.form.controls.playTimeFull.setValue(null);
      const event2 = new KeyboardEvent('keydown', { key: 'Decimal', cancelable: true });
      spyOn(event2, 'preventDefault');
      c.onPlayTimeKeyDown(event2, 'playTimeFull');
      expect(event2.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTimeFull.value).toBe(0.5);
      expect(c.form.controls.playTimeFull.dirty).toBeTrue();
    });

    it('appends .5 when typing dot after whole number', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6);
      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeKeyDown(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6.5);
    });

    it('ignores dot when decimal already exists in playTime', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6.5);
      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeKeyDown(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6.5);
    });

    it('does not prevent default for non-dot keys', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6);
      const event = new KeyboardEvent('keydown', { key: '5', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeKeyDown(event, 'playTime');
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6);
    });

    it('replaces all selected text with 0.5 when typing dot', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(15);
      const fakeInput = {
        value: '15',
        selectionStart: 0,
        selectionEnd: 2
      };
      const event = {
        key: '.',
        target: fakeInput,
        preventDefault: jasmine.createSpy('preventDefault')
      } as unknown as KeyboardEvent;
      c.onPlayTimeKeyDown(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(0.5);
    });

    it('triggers onPlayTimeKeyDown from template input elements', () => {
      fixture.detectChanges();
      const c = component as any;
      spyOn(c, 'onPlayTimeKeyDown');
      const input: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTime"]');
      const event = new KeyboardEvent('keydown', { key: '.' });
      input.dispatchEvent(event);
      expect(c.onPlayTimeKeyDown).toHaveBeenCalledWith(jasmine.any(KeyboardEvent), 'playTime');
    });

    it('appends .5 when typing dot on mobile beforeinput after whole number', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6);
      const event = new InputEvent('beforeinput', { data: '.', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeBeforeInput(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6.5);
    });

    it('sets 0.5 on mobile beforeinput when input is empty', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(null);
      const event = new InputEvent('beforeinput', { data: '.', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeBeforeInput(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(0.5);
    });

    it('ignores dot on mobile beforeinput when decimal already exists in playTime', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6.5);
      const event = new InputEvent('beforeinput', { data: '.', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeBeforeInput(event, 'playTime');
      expect(event.preventDefault).toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6.5);
    });

    it('does not prevent default on mobile beforeinput for non-dot data', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(6);
      const event = new InputEvent('beforeinput', { data: '5', cancelable: true });
      spyOn(event, 'preventDefault');
      c.onPlayTimeBeforeInput(event, 'playTime');
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(c.form.controls.playTime.value).toBe(6);
    });

    it('appends .5 on onPlayTimeInput fallback when inputEvent data is dot', () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.playTime.setValue(10);
      const fakeInput = { value: '10' };
      const event = { data: '.', target: fakeInput } as unknown as InputEvent;
      c.onPlayTimeInput(event, 'playTime');
      expect(c.form.controls.playTime.value).toBe(10.5);
    });

    it('triggers onPlayTimeBeforeInput, onPlayTimeInput and has inputmode="decimal" on playtime inputs', () => {
      fixture.detectChanges();
      const c = component as any;
      spyOn(c, 'onPlayTimeBeforeInput');
      spyOn(c, 'onPlayTimeInput');

      const playTimeInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTime"]');
      const playTimeFullInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');

      expect(playTimeInput.getAttribute('inputmode')).toBe('decimal');
      expect(playTimeFullInput.getAttribute('inputmode')).toBe('decimal');

      const beforeInputEvent = new InputEvent('beforeinput', { data: '.' });
      playTimeInput.dispatchEvent(beforeInputEvent);
      expect(c.onPlayTimeBeforeInput).toHaveBeenCalledWith(jasmine.any(InputEvent), 'playTime');

      const inputEvent = new Event('input');
      playTimeInput.dispatchEvent(inputEvent);
      expect(c.onPlayTimeInput).toHaveBeenCalledWith(jasmine.any(Event), 'playTime');
    });

    it('focuses and selects playTimeFull when typing dot in playTime', fakeAsync(() => {
      fixture.detectChanges();
      const c = component as any;
      const playTimeFullInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');
      spyOn(playTimeFullInput, 'focus');
      spyOn(playTimeFullInput, 'select');

      c.form.controls.playTime.setValue(null);
      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      c.onPlayTimeKeyDown(event, 'playTime');
      tick();

      expect(playTimeFullInput.focus).toHaveBeenCalled();
      expect(playTimeFullInput.select).toHaveBeenCalled();
    }));

    it('does not focus playTimeFull when typing dot in playTimeFull', fakeAsync(() => {
      fixture.detectChanges();
      const c = component as any;
      const playTimeFullInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');
      spyOn(playTimeFullInput, 'focus');
      spyOn(playTimeFullInput, 'select');

      c.form.controls.playTimeFull.setValue(null);
      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      c.onPlayTimeKeyDown(event, 'playTimeFull');
      tick();

      expect(playTimeFullInput.focus).not.toHaveBeenCalled();
      expect(playTimeFullInput.select).not.toHaveBeenCalled();
    }));

    it('does not focus playTimeFull when playTime already contains a decimal', fakeAsync(() => {
      fixture.detectChanges();
      const c = component as any;
      const playTimeFullInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');
      spyOn(playTimeFullInput, 'focus');
      spyOn(playTimeFullInput, 'select');

      c.form.controls.playTime.setValue(6.5);
      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true });
      c.onPlayTimeKeyDown(event, 'playTime');
      tick();

      expect(playTimeFullInput.focus).not.toHaveBeenCalled();
      expect(playTimeFullInput.select).not.toHaveBeenCalled();
    }));

    it('blurs target element on playTime wheel event', () => {
      fixture.detectChanges();
      const c = component as any;
      const fakeInput = jasmine.createSpyObj<HTMLInputElement>('HTMLInputElement', ['blur']);
      const wheelEvent = new WheelEvent('wheel');
      Object.defineProperty(wheelEvent, 'target', { value: fakeInput });

      c.onPlayTimeWheel(wheelEvent);

      expect(fakeInput.blur).toHaveBeenCalled();
    });

    it('triggers onPlayTimeWheel when wheel event is dispatched from playTime and playTimeFull inputs', () => {
      fixture.detectChanges();
      const c = component as any;
      spyOn(c, 'onPlayTimeWheel');

      const playTimeInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTime"]');
      const playTimeFullInput: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="playTimeFull"]');

      const wheelEvent1 = new WheelEvent('wheel');
      playTimeInput.dispatchEvent(wheelEvent1);
      expect(c.onPlayTimeWheel).toHaveBeenCalledWith(jasmine.any(WheelEvent));

      const wheelEvent2 = new WheelEvent('wheel');
      playTimeFullInput.dispatchEvent(wheelEvent2);
      expect(c.onPlayTimeWheel).toHaveBeenCalledWith(jasmine.any(WheelEvent));
    });
  });

  it('cancelSave resets saving state and clears status toast', () => {
    fixture.detectChanges();
    const c = component as any;
    c.saving = true;
    c.cancelSave();
    expect(c.saving).toBeFalse();
    expect(statusMessageStub.clear).toHaveBeenCalled();
  });

  it('cancelSave ignores completion of in-flight save operation', async () => {
    fixture.detectChanges();
    const c = component as any;

    let resolveCreate!: (id: string) => void;
    patchRepositoryStub.create.and.returnValue(new Promise<string>((res) => {
      resolveCreate = res;
    }));

    c.form.controls.updateDate.setValue('2026-01-01T00:00');
    c.form.controls.gameTitle.setValue('Test Game');
    c.form.controls.system.setValue('SFC');
    c.form.controls.translatorId.setValue('trans-1');
    c.form.controls.playTime.setValue(10);
    c.form.controls.playTimeFull.setValue(20);
    c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

    const savePromise = c.save();
    expect(c.saving).toBeTrue();

    c.cancelSave();
    expect(c.saving).toBeFalse();
    expect(statusMessageStub.clear).toHaveBeenCalled();

    // Now resolve late in background
    resolveCreate('new-id');
    await savePromise;

    // Must not show success message because save was cancelled
    expect(statusMessageStub.show).not.toHaveBeenCalledWith('บันทึกแพตช์สำเร็จ', 'success');
    expect(c.saving).toBeFalse();
  });

  it('passes abortSignal to coverStorage.upload and aborts on cancelSave', async () => {
    fixture.detectChanges();
    const c = component as any;

    let capturedSignal: AbortSignal | undefined;
    coverStorageStub.upload.and.callFake((_id: string, _blob: any, _name: string, signal?: AbortSignal) => {
      capturedSignal = signal;
      return new Promise<string>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Upload aborted', 'AbortError')));
      });
    });

    c.form.controls.updateDate.setValue('2026-01-01T00:00');
    c.form.controls.gameTitle.setValue('Test Game');
    c.form.controls.system.setValue('SFC');
    c.form.controls.translatorId.setValue('trans-1');
    c.form.controls.playTime.setValue(10);
    c.form.controls.playTimeFull.setValue(20);
    c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');
    c.cover = new Blob(['test'], { type: 'image/png' });

    const savePromise = c.save();
    await Promise.resolve();
    expect(c.saving).toBeTrue();
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBeFalse();

    c.cancelSave();
    expect(c.saving).toBeFalse();
    expect(capturedSignal?.aborted).toBeTrue();
    await savePromise;
  });

  it('applies floating-actions--elevated when hasBottomBanner is true', () => {
    fixture.detectChanges();
    const floatingStack: HTMLElement = fixture.nativeElement.querySelector('.floating-actions');
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeFalse();

    statusMessageStub.message.set({ text: 'กำลังบันทึกแพตช์…', tone: 'info' });
    fixture.detectChanges();
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeTrue();

    statusMessageStub.message.set(null);
    fixture.detectChanges();
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeFalse();
  });

  it('applies floating-actions--elevated when offline', () => {
    fixture.detectChanges();
    const floatingStack: HTMLElement = fixture.nativeElement.querySelector('.floating-actions');
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeFalse();

    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeTrue();

    window.dispatchEvent(new Event('online'));
    fixture.detectChanges();
    expect(floatingStack.classList.contains('floating-actions--elevated')).toBeFalse();
  });

  describe('Android Back Button & Exit Confirmation', () => {
    it('pushes exit guard state into history on ngOnInit', () => {
      spyOn(window.history, 'pushState');
      component.ngOnInit();
      expect(window.history.pushState).toHaveBeenCalledWith(
        { appExitGuard: true },
        '',
        window.location.href
      );
    });

    it('opens exit confirm dialog on popstate when form is dirty', () => {
      const comp = component as any;
      comp.form.markAsDirty();
      comp.exitConfirmOpen = false;
      comp.skipDeactivateConfirm = false;

      window.dispatchEvent(new PopStateEvent('popstate'));
      fixture.detectChanges();

      expect(comp.exitConfirmOpen).toBeTrue();
      const dialog = fixture.nativeElement.querySelector('app-confirm-dialog');
      expect(dialog).toBeTruthy();
    });

    it('exits smoothly on popstate without opening dialog when form is pristine', () => {
      const comp = component as any;
      comp.form.markAsPristine();
      comp.exitConfirmOpen = false;
      comp.skipDeactivateConfirm = false;
      spyOn(window, 'close');

      window.dispatchEvent(new PopStateEvent('popstate'));
      fixture.detectChanges();

      expect(comp.exitConfirmOpen).toBeFalse();
      expect(comp.skipDeactivateConfirm).toBeTrue();
      expect(window.close).toHaveBeenCalled();
      expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
    });

    it('cancels exit and closes dialog on popstate when dialog is already open', () => {
      const comp = component as any;
      comp.form.markAsDirty();
      comp.exitConfirmOpen = true;
      spyOn(window.history, 'pushState');

      window.dispatchEvent(new PopStateEvent('popstate'));
      fixture.detectChanges();

      expect(comp.exitConfirmOpen).toBeFalse();
      expect(window.history.pushState).toHaveBeenCalled();
    });

    it('does not open exit confirm dialog on popstate if skipDeactivateConfirm is true', () => {
      const comp = component as any;
      comp.form.markAsDirty();
      comp.exitConfirmOpen = false;
      comp.skipDeactivateConfirm = true;

      window.dispatchEvent(new PopStateEvent('popstate'));
      fixture.detectChanges();

      expect(comp.exitConfirmOpen).toBeFalse();
    });

    it('cancelExit closes the dialog and re-pushes exit guard history state', () => {
      const comp = component as any;
      comp.exitConfirmOpen = true;
      spyOn(window.history, 'pushState');

      comp.cancelExit();
      expect(comp.exitConfirmOpen).toBeFalse();
      expect(window.history.pushState).toHaveBeenCalledWith(
        { appExitGuard: true },
        '',
        window.location.href
      );
    });

    it('confirmExit sets skipDeactivateConfirm, tries window.close, and navigates to / if window remains open', () => {
      const comp = component as any;
      comp.exitConfirmOpen = true;
      spyOn(window, 'close');

      comp.confirmExit();

      expect(comp.exitConfirmOpen).toBeFalse();
      expect(comp.skipDeactivateConfirm).toBeTrue();
      expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
    });

    it('prevents unload on beforeunload event when form is dirty', () => {
      const comp = component as any;
      comp.form.markAsDirty();
      comp.skipDeactivateConfirm = false;

      const event = { preventDefault: jasmine.createSpy('preventDefault'), returnValue: '' } as unknown as BeforeUnloadEvent;
      comp.onBeforeUnload(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.returnValue).toBe('');
    });

    it('does not prevent unload on beforeunload event when form is pristine', () => {
      const comp = component as any;
      comp.form.markAsPristine();
      comp.skipDeactivateConfirm = false;

      const event = { preventDefault: jasmine.createSpy('preventDefault'), returnValue: '' } as unknown as BeforeUnloadEvent;
      comp.onBeforeUnload(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('does not prevent unload on beforeunload event when skipDeactivateConfirm is true even if dirty', () => {
      const comp = component as any;
      comp.form.markAsDirty();
      comp.skipDeactivateConfirm = true;

      const event = { preventDefault: jasmine.createSpy('preventDefault'), returnValue: '' } as unknown as BeforeUnloadEvent;
      comp.onBeforeUnload(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe('Save Validation and Field Focus Order', () => {
    it('validates translatorId first and focuses translatorInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      const translatorInput = c.translatorInput?.nativeElement;
      if (translatorInput) spyOn(translatorInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณาเลือกทีมแปล', 'error');
      if (translatorInput) expect(translatorInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates system second and focuses systemInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      const systemInput = c.systemInput?.nativeElement;
      if (systemInput) spyOn(systemInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณาเลือกเครื่องเกม', 'error');
      if (systemInput) expect(systemInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates gameTitle third and focuses gameTitleInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('   ');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      const gameTitleInput = c.gameTitleInput?.nativeElement;
      if (gameTitleInput) spyOn(gameTitleInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณากรอกชื่อเกม', 'error');
      if (gameTitleInput) expect(gameTitleInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates playTime fourth and focuses playTimeInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(null);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      const playTimeInput = c.playTimeInput?.nativeElement;
      if (playTimeInput) spyOn(playTimeInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณาระบุเวลาในการเล่น', 'error');
      if (playTimeInput) expect(playTimeInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates playTimeFull fifth and focuses playTimeFullInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(null);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      const playTimeFullInput = c.playTimeFullInput?.nativeElement;
      if (playTimeFullInput) spyOn(playTimeFullInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณาระบุเวลาในการเล่น', 'error');
      if (playTimeFullInput) expect(playTimeFullInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates patch / patchTool sixth and focuses patchFileUrlInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('   ');
      c.form.controls.patchTool.setValue('   ');

      const patchFileUrlInput = c.patchFileUrlInput?.nativeElement;
      if (patchFileUrlInput) spyOn(patchFileUrlInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณากรอก Patch หรือ Patch Tool ก่อนบันทึก', 'error');
      if (patchFileUrlInput) expect(patchFileUrlInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('focuses patchToolInput instead of patchFileUrlInput when selected translator has modTool', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.translatorOptions = [{ id: 'trans-tool', name: 'Tool Team', modTool: 'https://example.com/tool', autoPatchTool: false }];
      c.form.controls.translatorId.setValue('trans-tool');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('   ');
      c.form.controls.patchTool.setValue('   ');

      const patchToolInput = c.patchToolInput?.nativeElement;
      const patchFileUrlInput = c.patchFileUrlInput?.nativeElement;
      expect(patchToolInput).toBeTruthy();
      expect(patchFileUrlInput).toBeTruthy();
      const toolFocusSpy = spyOn(patchToolInput, 'focus');
      const fileFocusSpy = spyOn(patchFileUrlInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณากรอก Patch หรือ Patch Tool ก่อนบันทึก', 'error');
      expect(toolFocusSpy).toHaveBeenCalled();
      expect(fileFocusSpy).not.toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('validates updateDate seventh and focuses updateDateInput', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');
      c.form.controls.updateDate.setValue('');

      const updateDateInput = c.updateDateInput?.nativeElement;
      if (updateDateInput) spyOn(updateDateInput, 'focus');

      await c.save();

      expect(statusMessageStub.show).toHaveBeenCalledWith('กรุณาระบุวันที่และเวลาอัปเดต', 'error');
      if (updateDateInput) expect(updateDateInput.focus).toHaveBeenCalled();
      expect(patchRepositoryStub.create).not.toHaveBeenCalled();
    });

    it('allows save when playTime and playTimeFull are 0 (e.g. No data)', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.setNoPlayTime();
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');

      await c.save();

      expect(patchRepositoryStub.create).toHaveBeenCalled();
      expect(statusMessageStub.show).toHaveBeenCalledWith('บันทึกแพตช์สำเร็จ', 'success');
    });

    it('allows save when only patchTool is provided', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('');
      c.form.controls.patchTool.setValue('IPS Patcher');

      await c.save();

      expect(patchRepositoryStub.create).toHaveBeenCalled();
      expect(statusMessageStub.show).toHaveBeenCalledWith('บันทึกแพตช์สำเร็จ', 'success');
    });

    it('allows save when only patchFileUrl is provided', async () => {
      fixture.detectChanges();
      const c = component as any;
      c.form.controls.translatorId.setValue('trans-1');
      c.form.controls.system.setValue('SFC');
      c.form.controls.gameTitle.setValue('Chrono Trigger');
      c.form.controls.playTime.setValue(10);
      c.form.controls.playTimeFull.setValue(20);
      c.form.controls.patchFileUrl.setValue('https://example.com/patch.ips');
      c.form.controls.patchTool.setValue('');

      await c.save();

      expect(patchRepositoryStub.create).toHaveBeenCalled();
      expect(statusMessageStub.show).toHaveBeenCalledWith('บันทึกแพตช์สำเร็จ', 'success');
    });

    it('renders required indicator on playtime group label', () => {
      fixture.detectChanges();
      const label = fixture.nativeElement.querySelector('#playtime-group-label');
      expect(label).toBeTruthy();
      expect(label.classList.contains('required')).toBeTrue();
    });

    it('renders Patch section before Patch Tool in the template DOM', () => {
      fixture.detectChanges();
      const patchSection = fixture.nativeElement.querySelector('#section-patch');
      const patchToolInput = fixture.nativeElement.querySelector('input[formControlName="patchTool"]');
      const patchToolContainer = patchToolInput?.closest('div.admin-input-group')?.parentElement;

      expect(patchSection).toBeTruthy();
      expect(patchToolContainer).toBeTruthy();
      // Compare document position: patchSection should precede patchToolContainer
      const position = patchSection.compareDocumentPosition(patchToolContainer);
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('keeps submit button enabled when form has missing fields', () => {
      fixture.detectChanges();
      const submitBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button[type="submit"]');
      expect(submitBtn).toBeTruthy();
      expect(submitBtn?.disabled).toBeFalse();
    });
  });
});

describe('AdminPatchPageComponent - Quick Tags', () => {
  let fixture: ComponentFixture<AdminPatchPageComponent>;
  let comp: any;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    const tagRepoSpy = jasmine.createSpyObj('TagRepository', ['watchAll', 'create']);
    tagRepoSpy.watchAll.and.returnValue(of([
      { id: 'tag-1', name: 'romhack', slug: 'romhack' },
      { id: 'tag-2', name: 'พากย์ไทย', slug: 'thai-dub' },
    ]));
    tagRepoSpy.create.and.returnValue(Promise.resolve({ data: { id: 'tag-3', name: 'action', slug: 'action' }, edgeSynced: true }));

    await TestBed.configureTestingModule({
      imports: [AdminPatchPageComponent, ReactiveFormsModule],
      providers: [
        {
          provide: ModToolScannerService,
          useValue: {
            markPrefillCompleted: jasmine.createSpy('markPrefillCompleted'),
            clearPrefill: jasmine.createSpy('clearPrefill'),
            readPrefill: jasmine.createSpy('readPrefill').and.returnValue(null),
            fetchProxiedImage: jasmine.createSpy('fetchProxiedImage').and.resolveTo(null),
            parseFacebookPost: jasmine.createSpy('parseFacebookPost').and.resolveTo({
              gameTitle: '',
              system: '',
              model: 'gemini-3.8-flash'
            }),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({})) },
        },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate'),
            navigateByUrl: jasmine.createSpy('navigateByUrl'),
          },
        },
        {
          provide: TranslatorRepository,
          useValue: {
            watchAll: () => of([]),
            create: jasmine.createSpy('create').and.returnValue(Promise.resolve({ data: { id: 't-1' }, edgeSynced: true })),
          },
        },
        { provide: TagRepository, useValue: tagRepoSpy },
        {
          provide: SystemRepository,
          useValue: {
            watchAll: () => of([]),
            create: jasmine.createSpy('create').and.returnValue(Promise.resolve({ data: { shortName: 'PS1' }, edgeSynced: true })),
          },
        },
        { provide: PatchRepository, useValue: { watchAll: () => of([]), getById: () => Promise.resolve(undefined) } },
        { provide: CoverStorageService, useValue: { upload: () => Promise.resolve(''), remove: () => Promise.resolve() } },
        { provide: StatusMessageService, useValue: { show: jasmine.createSpy('show'), clear: jasmine.createSpy('clear') } },
        {
          provide: AuthService,
          useValue: {
            isAdmin: () => true,
            waitForAdminCheck: () => Promise.resolve(true),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPatchPageComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders quick tag chips for unselected tags', () => {
    const buttons = fixture.nativeElement.querySelectorAll('.quick-tag-chip');
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent).toContain('romhack');
    expect(buttons[1].textContent).toContain('พากย์ไทย');
  });

  it('hides quick tag chip when the tag is selected', () => {
    comp.selectedTags = ['tag-1'];
    fixture.detectChanges();

    const buttons = fixture.nativeElement.querySelectorAll('.quick-tag-chip');
    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent).toContain('พากย์ไทย');
    expect(buttons[0].textContent).not.toContain('romhack');
  });

  it('clicking quick tag chip adds existing tag to selectedTags and hides chip', async () => {
    const buttons = fixture.nativeElement.querySelectorAll('.quick-tag-chip');
    buttons[0].click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.selectedTags).toContain('tag-1');
    const updatedButtons = fixture.nativeElement.querySelectorAll('.quick-tag-chip');
    expect(updatedButtons.length).toBe(1);
    expect(updatedButtons[0].textContent).toContain('พากย์ไทย');
  });

  it('reappears when tag is removed from selectedTags', () => {
    comp.selectedTags = ['tag-1'];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.quick-tag-chip').length).toBe(1);

    comp.removeTag('tag-1');
    fixture.detectChanges();
    const updatedButtons = fixture.nativeElement.querySelectorAll('.quick-tag-chip');
    expect(updatedButtons.length).toBe(2);
  });

  it('creates tag in repository if tag does not exist in suggestions', async () => {
    const tagRepo = TestBed.inject(TagRepository) as any;
    tagRepo.create.and.returnValue(Promise.resolve({ data: { id: 'tag-new', name: 'custom', slug: 'custom' }, edgeSynced: true }));
    await comp.addQuickTag('custom');

    expect(tagRepo.create).toHaveBeenCalledWith('custom');
    expect(comp.selectedTags).toContain('tag-new');
  });

  it('sets updateDate to now when setUpdateDateNow is called', () => {
    comp.form.controls.updateDate.setValue('');
    comp.setUpdateDateNow();

    const val = comp.form.controls.updateDate.value;
    expect(val).toBeTruthy();
    expect(val).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('sets updateDate to tomorrow 00:00 when setUpdateDateTomorrow is called', () => {
    comp.form.controls.updateDate.setValue('');
    comp.setUpdateDateTomorrow();

    const val = comp.form.controls.updateDate.value;
    expect(val).toBeTruthy();
    expect(val.endsWith('T00:00')).toBeTrue();

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    const expectedDate = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T00:00`;
    expect(val).toBe(expectedDate);
  });

  it('sets updateDate to yesterday 23:59 when setUpdateDateYesterday is called', () => {
    comp.form.controls.updateDate.setValue('');
    comp.setUpdateDateYesterday();

    const val = comp.form.controls.updateDate.value;
    expect(val).toBeTruthy();
    expect(val.endsWith('T23:59')).toBeTrue();

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    const expectedDate = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}T23:59`;
    expect(val).toBe(expectedDate);
  });

  it('creates quick translator and triggers edge sync feedback', async () => {
    const translatorRepo = TestBed.inject(TranslatorRepository) as any;
    const statusMsg = TestBed.inject(StatusMessageService) as any;
    (comp as any).newTranslatorName = 'Siam Translators';
    (comp as any).newTranslatorShortName = 'Siam';
    (comp as any).newTranslatorLink = 'https://siam.org';
    (comp as any).newTranslatorModTool = 'SiamTool';

    await (comp as any).createTranslator();

    expect(translatorRepo.create).toHaveBeenCalledWith('Siam', 'Siam Translators', 'https://siam.org', 'SiamTool', true);
    expect(statusMsg.show).toHaveBeenCalledWith('เพิ่มทีมแปลสำเร็จ', 'success');
  });

  it('auto-fills or clears patchTool based on translator autoPatchTool setting', async () => {
    (comp as any).translatorOptions = [
      { id: 't-auto', shortName: 'Auto', name: 'Auto Team', modTool: 'IPS Tool', autoPatchTool: true },
      { id: 't-manual', shortName: 'Man', name: 'Manual Team', modTool: 'xdelta', autoPatchTool: false }
    ];

    (comp as any).selectTranslator((comp as any).translatorOptions[0]);
    expect(comp.form.controls.patchTool.value).toBe('IPS Tool');

    (comp as any).selectTranslator((comp as any).translatorOptions[1]);
    expect(comp.form.controls.patchTool.value).toBe('');

    (comp as any).setDefaultPatchTool();
    expect(comp.form.controls.patchTool.value).toBe('xdelta');

    const translatorRepo = TestBed.inject(TranslatorRepository) as any;
    translatorRepo.create.and.resolveTo({
      data: { id: 't-new', shortName: 'New', name: 'New Team', modTool: 'Flips', autoPatchTool: false },
      edgeSynced: true
    });
    comp.form.controls.patchTool.setValue('Existing');
    (comp as any).newTranslatorShortName = 'New';
    (comp as any).newTranslatorName = 'New Team';
    (comp as any).newTranslatorModTool = 'Flips';
    (comp as any).newTranslatorAutoPatchTool = false;

    await (comp as any).createTranslator();
    expect(translatorRepo.create).toHaveBeenCalledWith('New', 'New Team', '', 'Flips', false);
    expect(comp.form.controls.patchTool.value).toBe('');
  });

  it('creates quick tag and triggers edge sync feedback', async () => {
    const tagRepo = TestBed.inject(TagRepository) as any;
    const statusMsg = TestBed.inject(StatusMessageService) as any;
    (comp as any).newTagName = 'Adventure';
    await (comp as any).createTag();

    expect(tagRepo.create).toHaveBeenCalledWith('Adventure');
    expect(statusMsg.show).toHaveBeenCalledWith('เพิ่มหมวดหมู่สำเร็จ', 'success');
  });

  it('creates quick system and triggers edge sync feedback', async () => {
    const systemRepo = TestBed.inject(SystemRepository) as any;
    const statusMsg = TestBed.inject(StatusMessageService) as any;
    (comp as any).newSystemShortName = 'PS1';
    (comp as any).newSystemName = 'PlayStation';
    await (comp as any).createSystem();

    expect(systemRepo.create).toHaveBeenCalledWith('PS1', 'PlayStation');
    expect(statusMsg.show).toHaveBeenCalledWith('เพิ่มเครื่องเกมสำเร็จ', 'success');
  });

  describe('Quick Nav Rail', () => {
    afterEach(() => {
      try {
        window.localStorage.removeItem(AdminPatchPageComponent.navRailStorageKey);
      } catch {
        // ignore
      }
    });

    it('toggles navRailCollapsed state and persists to localStorage', () => {
      expect(comp.navRailCollapsed()).toBeFalse();
      comp.toggleNavRail();
      expect(comp.navRailCollapsed()).toBeTrue();
      expect(window.localStorage.getItem(AdminPatchPageComponent.navRailStorageKey)).toBe('true');

      comp.toggleNavRail();
      expect(comp.navRailCollapsed()).toBeFalse();
      expect(window.localStorage.getItem(AdminPatchPageComponent.navRailStorageKey)).toBe('false');
    });

    it('restores collapsed state from localStorage on readInitialNavRailCollapsed on desktop', () => {
      spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);

      window.localStorage.setItem(AdminPatchPageComponent.navRailStorageKey, 'true');
      expect((AdminPatchPageComponent as any).readInitialNavRailCollapsed()).toBeTrue();

      window.localStorage.setItem(AdminPatchPageComponent.navRailStorageKey, 'false');
      expect((AdminPatchPageComponent as any).readInitialNavRailCollapsed()).toBeFalse();

      window.localStorage.removeItem(AdminPatchPageComponent.navRailStorageKey);
      expect((AdminPatchPageComponent as any).readInitialNavRailCollapsed()).toBeFalse();
    });

    it('defaults navRailCollapsed to true on mobile regardless of localStorage and does not overwrite localStorage when toggled', () => {
      spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);

      window.localStorage.setItem(AdminPatchPageComponent.navRailStorageKey, 'false');
      expect((AdminPatchPageComponent as any).readInitialNavRailCollapsed()).toBeTrue();

      const mobileFixture = TestBed.createComponent(AdminPatchPageComponent);
      const mobileComp = mobileFixture.componentInstance as any;
      expect(mobileComp.navRailCollapsed()).toBeTrue();

      mobileComp.toggleNavRail();
      expect(mobileComp.navRailCollapsed()).toBeFalse();
      expect(window.localStorage.getItem(AdminPatchPageComponent.navRailStorageKey)).toBe('false');
    });

    it('has 7 configured navigation sections with correct mappings', () => {
      expect(comp.navSections.length).toBe(7);
      expect(comp.navSections[0].id).toBe('game-info');
      expect(comp.navSections[0].icon).toBe('fa-solid fa-gamepad');
      expect(comp.navSections[1].id).toBe('cover');
      expect(comp.navSections[1].icon).toBe('fa-solid fa-image');
      expect(comp.navSections[2].id).toBe('tags');
      expect(comp.navSections[2].icon).toBe('fa-solid fa-tags');
      expect(comp.navSections[3].id).toBe('playtime');
      expect(comp.navSections[3].icon).toBe('fa-solid fa-clock');
      expect(comp.navSections[4].id).toBe('patch');
      expect(comp.navSections[4].icon).toBe('fa-solid fa-screwdriver-wrench');
      expect(comp.navSections[5].id).toBe('walkthrough');
      expect(comp.navSections[5].icon).toBe('fa-solid fa-link');
      expect(comp.navSections[6].id).toBe('version');
      expect(comp.navSections[6].icon).toBe('fa-solid fa-code-branch');
    });

    it('renders #section-tags right after #section-cover and before #section-playtime', () => {
      fixture.detectChanges();
      const formEl = fixture.nativeElement.querySelector('form');
      const sectionIds = Array.from(formEl.querySelectorAll('[id^="section-"]')).map((el: any) => el.id);
      const coverIdx = sectionIds.indexOf('section-cover');
      const tagsIdx = sectionIds.indexOf('section-tags');
      const playtimeIdx = sectionIds.indexOf('section-playtime');

      expect(coverIdx).toBeGreaterThan(-1);
      expect(tagsIdx).toBe(coverIdx + 1);
      expect(playtimeIdx).toBe(tagsIdx + 1);
    });

    it('scrolls and focuses input when jumpToSection is called', (done) => {
      fixture.detectChanges();
      const fakeTarget = document.createElement('div');
      fakeTarget.id = 'section-game-info';
      spyOn(fakeTarget, 'scrollIntoView');
      spyOn(document, 'getElementById').and.returnValue(fakeTarget);

      const fakeInput = document.createElement('input');
      spyOn(fakeInput, 'focus');
      spyOn(document, 'querySelector').and.callFake((selector: string) => {
        if (selector === 'input[formControlName="gameTitle"]') {
          return fakeInput;
        }
        return null;
      });

      comp.jumpToSection(comp.navSections[0]);
      expect(fakeTarget.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

      setTimeout(() => {
        expect(fakeInput.focus).toHaveBeenCalled();
        done();
      }, 300);
    });

    it('renders quick nav rail buttons in template and handles collapse toggle at the bottom', () => {
      fixture.detectChanges();
      spyOn(comp, 'jumpToSection');

      const buttons = fixture.nativeElement.querySelectorAll('.quick-nav-btn');
      expect(buttons.length).toBe(7);

      buttons[0].click();
      expect(comp.jumpToSection).toHaveBeenCalledWith(comp.navSections[0]);

      const toggleBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.quick-nav-toggle');
      const railChildren = fixture.nativeElement.querySelector('.quick-nav-rail').children;
      expect(railChildren[railChildren.length - 1]).toBe(toggleBtn);

      toggleBtn.click();
      fixture.detectChanges();

      expect(comp.navRailCollapsed()).toBeTrue();
      expect(fixture.nativeElement.querySelectorAll('.quick-nav-btn').length).toBe(0);
      expect(window.localStorage.getItem(AdminPatchPageComponent.navRailStorageKey)).toBe('true');
    });
  });

  describe('Clear Field Buttons', () => {
    it('clears control value, marks as dirty, and focuses element when clearField is called', () => {
      comp.form.controls.gameTitle.setValue('Final Fantasy VII');
      expect(comp.form.controls.gameTitle.value).toBe('Final Fantasy VII');

      const fakeInput = document.createElement('input');
      spyOn(fakeInput, 'focus');

      comp.clearField('gameTitle', fakeInput);
      expect(comp.form.controls.gameTitle.value).toBe('');
      expect(comp.form.controls.gameTitle.dirty).toBeTrue();
      expect(fakeInput.focus).toHaveBeenCalled();
    });

    it('shows clear buttons in template when text exists and clears on click', () => {
      fixture.detectChanges();
      comp.form.controls.gameTitle.setValue('Dragon Quest');
      comp.form.controls.patchVersion.setValue('1.0.0');
      fixture.detectChanges();

      const clearBtns = fixture.nativeElement.querySelectorAll('.admin-input-clear-btn');
      expect(clearBtns.length).toBeGreaterThan(0);

      spyOn(comp, 'clearField').and.callThrough();
      clearBtns[0].click();
      expect(comp.clearField).toHaveBeenCalled();
      expect(comp.form.controls.gameTitle.value).toBe('');

      const versionSection = fixture.nativeElement.querySelector('#section-version');
      const versionClearBtn = Array.from(versionSection.querySelectorAll('button')).find((b: any) => b.textContent.includes('Clear')) as HTMLButtonElement;
      expect(versionClearBtn).toBeTruthy();
      versionClearBtn.click();
      expect(comp.form.controls.patchVersion.value).toBe('');
    });
  });

  describe('Facebook Post Quick-Fill Popup', () => {
    it('renders floating FB post button above save button and opens popup on click', () => {
      fixture.detectChanges();
      const fbBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button.floating-action--fb-post');
      expect(fbBtn).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.fb-post-dialog')).toBeNull();

      fbBtn?.click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.fb-post-dialog')).toBeTruthy();
    });

    it('pastes clipboard text into fbPostText when clipboard button is clicked', async () => {
      fixture.detectChanges();
      comp.openFbPostDialog();
      fixture.detectChanges();

      const clipboardSpy = spyOn(navigator.clipboard, 'readText').and.resolveTo('ปล่อยแพตช์ Chrono Trigger (SFC)');
      await comp.pasteFbPostFromClipboard();
      fixture.detectChanges();

      expect(clipboardSpy).toHaveBeenCalled();
      expect(comp.fbPostText).toBe('ปล่อยแพตช์ Chrono Trigger (SFC)');
    });

    it('analyzes pasted Facebook post, fills gameTitle and system, closes popup, and shows success status', async () => {
      fixture.detectChanges();
      const scanner = TestBed.inject(ModToolScannerService) as unknown as {
        parseFacebookPost: jasmine.Spy;
      };
      const statusService = TestBed.inject(StatusMessageService);
      scanner.parseFacebookPost.and.resolveTo({
        gameTitle: 'Pokémon Emerald',
        system: 'GBA',
        model: 'gemini-3.8-flash'
      });

      comp.systemOptions = [
        { id: 'sys-1', shortName: 'GBA', name: 'Game Boy Advance' },
        { id: 'sys-2', shortName: 'SFC', name: 'Super Famicom' }
      ];
      comp.openFbPostDialog();
      comp.fbPostText = 'แจกแพตช์ภาษาไทยเกม Pokémon Emerald เครื่อง GBA ครับ';

      await comp.analyzeFbPost();
      fixture.detectChanges();

      expect(scanner.parseFacebookPost).toHaveBeenCalledWith(
        'แจกแพตช์ภาษาไทยเกม Pokémon Emerald เครื่อง GBA ครับ',
        ['GBA', 'SFC'],
        '',
        'gemini-3.5-flash-lite'
      );
      expect(comp.form.controls.gameTitle.value).toBe('Pokemon Emerald');
      expect(comp.form.controls.system.value).toBe('GBA');
      expect(comp.systemSearchText).toBe('GBA — Game Boy Advance');
      expect(comp.fbPostDialogOpen).toBeFalse();
      expect(statusService.show).toHaveBeenCalledWith('กรอกชื่อเกมและเครื่องเกมเรียบร้อยแล้ว', 'success');
    });

    it('keeps popup open and shows error status when analysis fails', async () => {
      fixture.detectChanges();
      const scanner = TestBed.inject(ModToolScannerService) as unknown as {
        parseFacebookPost: jasmine.Spy;
      };
      const statusService = TestBed.inject(StatusMessageService);
      scanner.parseFacebookPost.and.rejectWith(new Error('โควต้า Gemini API เต็ม'));

      comp.openFbPostDialog();
      comp.fbPostText = 'โพสต์ทดสอบ';

      await comp.analyzeFbPost();

      expect(comp.fbPostDialogOpen).toBeTrue();
      expect(comp.parsingFbPost).toBeFalse();
      expect(statusService.show).toHaveBeenCalledWith('โควต้า Gemini API เต็ม', 'error');
    });

    it('defaults model to gemini-3.5-flash-lite and renders API key input and model select in popup', () => {
      fixture.detectChanges();
      comp.openFbPostDialog();
      fixture.detectChanges();

      const apiKeyInput: HTMLInputElement | null = fixture.nativeElement.querySelector('#fb-post-api-key-input');
      const modelSelect: HTMLSelectElement | null = fixture.nativeElement.querySelector('#fb-post-model-select');
      expect(apiKeyInput).toBeTruthy();
      expect(modelSelect).toBeTruthy();
      expect(comp.fbPostModel).toBe('gemini-3.5-flash-lite');
      expect(modelSelect?.value).toBe('gemini-3.5-flash-lite');
    });

    it('orders textarea before model select before API key input and focuses textarea on open', () => {
      fixture.detectChanges();
      comp.openFbPostDialog();
      fixture.detectChanges();

      const dialog: HTMLElement | null = fixture.nativeElement.querySelector('.fb-post-dialog');
      const textarea: HTMLTextAreaElement | null = fixture.nativeElement.querySelector('#fb-post-textarea');
      const modelSelect: HTMLSelectElement | null = fixture.nativeElement.querySelector('#fb-post-model-select');
      const apiKeyInput: HTMLInputElement | null = fixture.nativeElement.querySelector('#fb-post-api-key-input');

      expect(dialog).toBeTruthy();
      expect(textarea).toBeTruthy();
      expect(modelSelect).toBeTruthy();
      expect(apiKeyInput).toBeTruthy();
      expect(document.activeElement).toBe(textarea);

      const html = dialog?.innerHTML ?? '';
      const textareaPos = html.indexOf('id="fb-post-textarea"');
      const modelPos = html.indexOf('id="fb-post-model-select"');
      const apiKeyPos = html.indexOf('id="fb-post-api-key-input"');
      expect(textareaPos).toBeLessThan(modelPos);
      expect(modelPos).toBeLessThan(apiKeyPos);
    });

    it('renders top-right close button in FB post popup and closes dialog on click', () => {
      fixture.detectChanges();
      comp.openFbPostDialog();
      fixture.detectChanges();

      const closeBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.fb-post-dialog-close');
      expect(closeBtn).toBeTruthy();

      closeBtn?.click();
      fixture.detectChanges();

      expect(comp.fbPostDialogOpen).toBeFalse();
      expect(fixture.nativeElement.querySelector('.fb-post-dialog')).toBeNull();
    });
  });
});
