import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminModToolScannerPageComponent } from './admin-mod-tool-scanner-page.component';
import { ModToolScannerService, pruneAcknowledgedVersions } from '../services/mod-tool-scanner.service';
import { TranslatorRepository } from '../repositories/translator.repository';
import { PatchRepository } from '../repositories/patch.repository';
import { StatusMessageService } from '../shared/status-message.service';

describe('AdminModToolScannerPageComponent', () => {
  let fixture: ComponentFixture<AdminModToolScannerPageComponent>;
  let component: AdminModToolScannerPageComponent;

  const mockScanner = {
    getSavedApiKey: jasmine.createSpy('getSavedApiKey').and.returnValue(''),
    saveApiKey: jasmine.createSpy('saveApiKey'),
    getSelectedModel: jasmine.createSpy('getSelectedModel').and.returnValue('gemini-3.8-flash'),
    saveSelectedModel: jasmine.createSpy('saveSelectedModel'),
    getSavedModels: jasmine.createSpy('getSavedModels').and.returnValue([
      { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash (แนะนำ)' }
    ]),
    saveModels: jasmine.createSpy('saveModels'),
    getMaxContentChars: jasmine.createSpy('getMaxContentChars').and.returnValue(25000),
    saveMaxContentChars: jasmine.createSpy('saveMaxContentChars'),
    getMaxGames: jasmine.createSpy('getMaxGames').and.returnValue(10),
    saveMaxGames: jasmine.createSpy('saveMaxGames'),
    getUpdateDateMode: jasmine.createSpy('getUpdateDateMode').and.returnValue('auto'),
    saveUpdateDateMode: jasmine.createSpy('saveUpdateDateMode'),
    getSelectedTranslatorId: jasmine.createSpy('getSelectedTranslatorId').and.returnValue(''),
    saveSelectedTranslatorId: jasmine.createSpy('saveSelectedTranslatorId'),
    getSelectedScanUrls: jasmine.createSpy('getSelectedScanUrls').and.callFake((_id: string, urls: string[]) => [...urls]),
    saveSelectedScanUrls: jasmine.createSpy('saveSelectedScanUrls'),
    findTranslatorProfile: jasmine.createSpy('findTranslatorProfile').and.callFake((t: { shortName: string }) =>
      t.shortName.toLowerCase() === 'monster-plae' ? { shortName: 'monster-plae' } : undefined
    ),
    getDisabledTeamShortNames: jasmine.createSpy('getDisabledTeamShortNames').and.returnValue([]),
    saveDisabledTeamShortNames: jasmine.createSpy('saveDisabledTeamShortNames'),
    loadScanState: jasmine.createSpy('loadScanState').and.returnValue({
      cards: [],
      translatorLogs: {},
      acknowledgedVersions: {},
      hiddenKeys: [],
      openedKeys: [],
      completedKeys: [],
      lastScannedAt: null
    }),
    saveScanState: jasmine.createSpy('saveScanState'),
    loadAcknowledgedVersions: jasmine.createSpy('loadAcknowledgedVersions').and.resolveTo({}),
    saveAcknowledgedDelta: jasmine.createSpy('saveAcknowledgedDelta').and.callFake(
      async (
        currentMap: Record<string, { version: string; updatedAt: number }>,
        upserts: Record<string, { version: string; updatedAt: number }>,
        removals: readonly string[] = []
      ) => {
        const merged = { ...currentMap };
        for (const k of removals) delete merged[k];
        Object.assign(merged, upserts);
        return pruneAcknowledgedVersions(merged);
      }
    ),
    savePrefill: jasmine.createSpy('savePrefill').and.returnValue('tok-1'),
    fetchGeminiModels: jasmine.createSpy('fetchGeminiModels').and.resolveTo([]),
    scanTranslatorModTool: jasmine.createSpy('scanTranslatorModTool'),
    fetchProxiedImage: jasmine.createSpy('fetchProxiedImage')
  };

  const mockPatchRepo = {
    watchAll: jasmine.createSpy('watchAll').and.returnValue(of([])),
    quickUpdateVersion: jasmine.createSpy('quickUpdateVersion').and.resolveTo(undefined),
    batchSilentUpdate: jasmine.createSpy('batchSilentUpdate').and.resolveTo(1)
  };

  const mockStatus = {
    show: jasmine.createSpy('show')
  };

  beforeEach(async () => {
    mockScanner.loadAcknowledgedVersions.calls.reset();
    mockScanner.loadAcknowledgedVersions.and.resolveTo({});
    mockScanner.findTranslatorProfile.calls.reset();
    mockScanner.findTranslatorProfile.and.callFake((t: { shortName: string }) =>
      t.shortName.toLowerCase() === 'monster-plae' ? { shortName: 'monster-plae' } : undefined
    );
    mockScanner.getSelectedScanUrls.calls.reset();
    mockScanner.getSelectedScanUrls.and.callFake((_id: string, urls: string[]) => [...urls]);
    mockScanner.saveSelectedScanUrls.calls.reset();
    mockScanner.scanTranslatorModTool.calls.reset();
    mockScanner.saveAcknowledgedDelta.calls.reset();
    mockScanner.saveAcknowledgedDelta.and.callFake(
      async (
        currentMap: Record<string, { version: string; updatedAt: number }>,
        upserts: Record<string, { version: string; updatedAt: number }>,
        removals: readonly string[] = []
      ) => {
        const merged = { ...currentMap };
        for (const k of removals) delete merged[k];
        Object.assign(merged, upserts);
        return pruneAcknowledgedVersions(merged);
      }
    );
    mockStatus.show.calls.reset();

    await TestBed.configureTestingModule({
      imports: [AdminModToolScannerPageComponent],
      providers: [
        { provide: ModToolScannerService, useValue: mockScanner },
        {
          provide: TranslatorRepository,
          useValue: {
            watchAll: () => of([
              { id: 't1', shortName: 'monster-plae', name: 'Monster แปล', modTool: 'https://monster-plae.pages.dev/' },
              { id: 't2', shortName: 'other-team', name: 'Other Team', modTool: 'https://other.example.com/' }
            ])
          }
        },
        { provide: PatchRepository, useValue: mockPatchRepo },
        { provide: StatusMessageService, useValue: mockStatus }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminModToolScannerPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates the scanner page', () => {
    expect(component).toBeTruthy();
  });

  it('filters translators to only supported profiles and defaults to the first one', () => {
    const internals = component as unknown as {
      modToolTranslators: () => Array<{ id: string; shortName: string }>;
      selectedTranslatorId: () => string;
    };
    expect(internals.modToolTranslators().map((t) => t.shortName)).toEqual(['monster-plae']);
    expect(internals.selectedTranslatorId()).toBe('t1');
  });

  it('calls quickUpdateVersion without edge sync and moves card to Up-to-date on quickUpdate', async () => {
    const card = {
      key: 'update:p1',
      kind: 'update' as const,
      translatorId: 't1',
      translatorName: 'Team A',
      translatorShortName: 'TeamA',
      gameTitle: 'Chrono Trigger',
      system: 'SNES',
      patchVersion: 'v1.1\n- แก้คำผิด',
      editablePatchVersion: 'v1.2\n- แก้บั๊ก',
      coverUrl: '',
      existingPatchId: 'p1'
    };
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void };
      isCardUpToDate: (c: unknown) => boolean;
      quickUpdate: (c: unknown, silent?: boolean) => Promise<void>;
      onStorageEvent: (e: StorageEvent) => void;
      completedKeys: () => string[];
    };
    internals.cards.set([card]);

    await internals.quickUpdate(card);

    expect(mockPatchRepo.quickUpdateVersion).toHaveBeenCalledWith(
      'p1',
      'v1.2\n- แก้บั๊ก',
      jasmine.any(String),
      true
    );
    expect(internals.isCardUpToDate(card)).toBeTrue();
    expect(mockStatus.show).toHaveBeenCalledWith('อัปเดตเวอร์ชันสำเร็จ', 'success');

    mockPatchRepo.quickUpdateVersion.calls.reset();
    await internals.quickUpdate(card, true);
    expect(mockPatchRepo.quickUpdateVersion).toHaveBeenCalledWith(
      'p1',
      'v1.2\n- แก้บั๊ก',
      null,
      false
    );
    expect(mockStatus.show).toHaveBeenCalledWith('อัปเดตเงียบสำเร็จ', 'success');

    const newCard = {
      key: 'new:t1:finalfantasy',
      kind: 'new' as const,
      translatorId: 't1',
      translatorName: 'Team A',
      translatorShortName: 'TeamA',
      gameTitle: 'Final Fantasy',
      system: 'FC',
      patchVersion: 'v1.0',
      coverUrl: ''
    };
    internals.cards.set([card, newCard]);
    internals.onStorageEvent({
      key: 'thairomdb_patch_prefill_done',
      newValue: JSON.stringify({ cardKey: 'new:t1:finalfantasy', completedAt: 123 })
    } as StorageEvent);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(internals.completedKeys()).toContain('new:t1:finalfantasy');
    expect(internals.isCardUpToDate(newCard)).toBeTrue();
  });

  it('clears previous cards before starting a new scan while keeping acknowledgedVersions/completed and focuses actionable tab', async () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void; (): unknown[] };
      activeTab: { set: (v: string) => void; (): string };
      acknowledgedVersions: { set: (v: Record<string, { version: string; updatedAt: number }>) => void; (): Record<string, { version: string; updatedAt: number }> };
      completedKeys: { set: (v: string[]) => void; (): string[] };
      startScan: () => Promise<void>;
    };

    internals.cards.set([{ key: 'old:1', kind: 'new', translatorId: 't_old', gameTitle: 'Old Game' }]);
    internals.activeTab.set('uptodate');
    internals.acknowledgedVersions.set({ 't1:oldgame': { version: '1.0', updatedAt: 10 } });
    internals.completedKeys.set(['new:t1:done']);

    mockScanner.loadAcknowledgedVersions.and.resolveTo({
      't1:oldgame': { version: '1.0', updatedAt: 10 }
    });
    mockScanner.scanTranslatorModTool.and.resolveTo({
      unchanged: false,
      hash: '',
      finalUrl: 'https://monster-plae.pages.dev/',
      model: 'direct-json',
      games: []
    });

    await internals.startScan();

    expect(internals.cards()).toEqual([]);
    expect(internals.activeTab()).toBe('actionable');
    expect(internals.acknowledgedVersions()).toEqual({ 't1:oldgame': { version: '1.0', updatedAt: 10 } });
    expect(internals.completedKeys()).toEqual(['new:t1:done']);
  });

  it('splits version line and description and clears description only on clearCardDescription', () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void; (): Array<{ key: string; editablePatchVersion?: string }> };
      getCardVersionLine: (c: unknown) => string;
      getCardDescription: (c: unknown) => string;
      onEditableVersionLineInput: (key: string, val: string) => void;
      onEditableDescriptionInput: (key: string, val: string) => void;
      clearCardDescription: (key: string) => void;
    };

    const card = {
      key: 'new:t1:7thdragon',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Happy2You.net',
      translatorShortName: 'happy2you.net',
      gameTitle: '7th Dragon',
      system: 'NDS',
      patchVersion: 'v1.0\n- แปลเนื้อเรื่อง',
      editablePatchVersion: 'v1.0\n- แปลเนื้อเรื่อง',
      coverUrl: ''
    };
    internals.cards.set([card]);

    expect(internals.getCardVersionLine(card)).toBe('v1.0');
    expect(internals.getCardDescription(card)).toBe('- แปลเนื้อเรื่อง');

    internals.onEditableVersionLineInput(card.key, 'v1.1');
    expect(internals.cards()[0].editablePatchVersion).toBe('v1.1\n- แปลเนื้อเรื่อง');

    internals.onEditableDescriptionInput(card.key, '- แก้บั๊ก\n- แปลเมนู');
    expect(internals.cards()[0].editablePatchVersion).toBe('v1.1\n- แก้บั๊ก\n- แปลเมนู');

    internals.clearCardDescription(card.key);
    expect(internals.cards()[0].editablePatchVersion).toBe('v1.1');
  });

  it('supports new/update/uptodate tabs, markCardUpToDate, unmarkCardUpToDate, and markAllTabUpToDate', async () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void };
      activeTab: { set: (v: string) => void };
      counts: () => { actionable: number; new: number; update: number; uptodate: number; all: number };
      filteredCards: () => Array<{ key: string }>;
      markCardUpToDate: (c: unknown) => Promise<boolean>;
      unmarkCardUpToDate: (c: unknown) => Promise<void>;
      markAllTabUpToDate: () => Promise<void>;
    };

    const newCard = {
      key: 'new:t1:gamea',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game A',
      system: 'NDS',
      patchVersion: 'v1.0',
      coverUrl: ''
    };
    const updateCard = {
      key: 'update:p2',
      kind: 'update',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game B',
      system: 'PSX',
      patchVersion: 'v1.2',
      coverUrl: ''
    };
    const existingCard = {
      key: 'existing:p3',
      kind: 'existing',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game C',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: ''
    };

    internals.cards.set([newCard, updateCard, existingCard]);
    expect(internals.counts()).toEqual({ actionable: 2, new: 1, update: 1, uptodate: 1, all: 3 });

    internals.activeTab.set('new');
    expect(internals.filteredCards().map((c) => c.key)).toEqual(['new:t1:gamea']);

    await internals.markCardUpToDate(newCard);
    expect(mockScanner.saveAcknowledgedDelta).toHaveBeenCalledWith(
      {},
      jasmine.objectContaining({
        't1:gamea': jasmine.objectContaining({ version: '1.0' })
      })
    );
    expect(internals.counts()).toEqual({ actionable: 1, new: 0, update: 1, uptodate: 2, all: 3 });

    internals.activeTab.set('uptodate');
    expect(internals.filteredCards().map((c) => c.key)).toEqual(['new:t1:gamea', 'existing:p3']);

    await internals.unmarkCardUpToDate(newCard);
    expect(mockScanner.saveAcknowledgedDelta).toHaveBeenCalledWith(
      jasmine.any(Object),
      {},
      ['t1:gamea']
    );
    expect(internals.counts()).toEqual({ actionable: 2, new: 1, update: 1, uptodate: 1, all: 3 });

    internals.activeTab.set('actionable');
    await internals.markAllTabUpToDate();
    expect(internals.counts()).toEqual({ actionable: 0, new: 0, update: 0, uptodate: 3, all: 3 });
  });

  it('renders diff-card in 2-column patch-card layout with editable version and description inputs', () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void; (): Array<{ key: string; editablePatchVersion?: string }> };
      activeTab: { set: (v: string) => void };
    };

    internals.cards.set([
      {
        key: 'new:t1:chrono',
        kind: 'new',
        translatorId: 't1',
        translatorName: 'Monster แปล',
        translatorShortName: 'monster-plae',
        gameTitle: 'Chrono Trigger',
        system: 'SNES',
        patchVersion: 'v1.0\n- แปลเมนู',
        coverUrl: ''
      }
    ]);
    internals.activeTab.set('actionable');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const cardEl = host.querySelector('.diff-card');
    expect(cardEl).toBeTruthy();
    expect(cardEl?.querySelector('.diff-card__cover-col')).toBeTruthy();
    expect(cardEl?.querySelector('.diff-card__title')?.textContent?.trim()).toBe('Chrono Trigger');
    expect(cardEl?.querySelector('.diff-card__description')?.textContent).toContain('โดย:');
    expect(cardEl?.querySelector('.diff-card__description')?.textContent).toContain('SNES');

    const versionInput = cardEl?.querySelector('#ver-line-new\\:t1\\:chrono') as HTMLInputElement | null;
    const descTextarea = cardEl?.querySelector('#ver-desc-new\\:t1\\:chrono') as HTMLTextAreaElement | null;
    expect(versionInput?.value).toBe('v1.0');
    expect(descTextarea?.value).toBe('- แปลเมนู');

    if (versionInput) {
      versionInput.value = 'v1.2';
      versionInput.dispatchEvent(new Event('input'));
    }
    if (descTextarea) {
      descTextarea.value = '- แก้ไขคำผิด';
      descTextarea.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();

    expect(internals.cards()[0].editablePatchVersion).toBe('v1.2\n- แก้ไขคำผิด');
  });

  it('loads acknowledgedVersions from RTDB on init and supports forceSyncAcknowledged', async () => {
    const internals = component as unknown as {
      acknowledgedVersions: () => Record<string, { version: string; updatedAt: number }>;
      acknowledgedSyncedAt: () => string | null;
      forceSyncAcknowledged: () => Promise<void>;
    };

    expect(mockScanner.loadAcknowledgedVersions).toHaveBeenCalled();

    mockScanner.loadAcknowledgedVersions.and.resolveTo({
      't1:syncedgame': { version: '1.5', updatedAt: 2000 }
    });
    await internals.forceSyncAcknowledged();

    expect(internals.acknowledgedVersions()).toEqual({
      't1:syncedgame': { version: '1.5', updatedAt: 2000 }
    });
    expect(internals.acknowledgedSyncedAt()).toBeTruthy();
    expect(mockStatus.show).toHaveBeenCalledWith('กำลังซิงค์รายการ Up-to-date…');
    expect(mockStatus.show).toHaveBeenCalledWith('ซิงค์รายการ Up-to-date สำเร็จ', 'success');
  });

  it('keeps acknowledgedVersions unchanged and shows error toast when saveAcknowledgedDelta fails', async () => {
    const internals = component as unknown as {
      acknowledgedVersions: () => Record<string, { version: string; updatedAt: number }>;
      markCardUpToDate: (c: unknown) => Promise<boolean>;
    };

    mockScanner.saveAcknowledgedDelta.and.rejectWith(new Error('Permission denied'));
    const ok = await internals.markCardUpToDate({
      key: 'new:t1:failgame',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Fail Game',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: ''
    });

    expect(ok).toBeFalse();
    expect(internals.acknowledgedVersions()).toEqual({});
    expect(mockStatus.show).toHaveBeenCalledWith('Permission denied', 'error');
  });

  it('displays relative path without checkbox for 1-file translator and checkboxes for multi-file translator', () => {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.source-checkbox').length).toBe(0);
    expect(host.querySelector('.source-path-text')?.textContent?.trim()).toBe('/');

    const pgkProfile = {
      shortName: 'PlaeGameKao',
      directJson: true,
      scanSources: [
        { url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs' },
        { url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs' }
      ]
    };
    mockScanner.findTranslatorProfile.and.callFake((t: { shortName: string }) =>
      t.shortName === 'PlaeGameKao' ? pgkProfile : { shortName: 'monster-plae' }
    );

    const internals = component as unknown as {
      translators: { set: (v: unknown[]) => void };
      selectedTranslatorId: { set: (v: string) => void };
      canStartScan: () => boolean;
    };
    internals.translators.set([
      { id: 'pgk', shortName: 'PlaeGameKao', name: 'แปลเกมเก่า', modTool: 'https://thai-patch-library.windswitchnsp.chatgpt.site/' }
    ]);
    internals.selectedTranslatorId.set('pgk');
    fixture.detectChanges();

    const checkboxes = Array.from(host.querySelectorAll<HTMLInputElement>('.source-checkbox'));
    expect(checkboxes.length).toBe(2);
    expect(checkboxes.every((c) => c.checked)).toBeTrue();
    const labels = Array.from(host.querySelectorAll('.source-path-text')).map((el) => el.textContent?.trim());
    expect(labels).toEqual(['/plaegamekao/catalog.mjs', '/gba/games.mjs']);

    checkboxes[0].checked = false;
    checkboxes[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(mockScanner.saveSelectedScanUrls).toHaveBeenCalledWith('pgk', [
      'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs'
    ]);
    expect(internals.canStartScan()).toBeTrue();

    checkboxes[1].checked = false;
    checkboxes[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(internals.canStartScan()).toBeFalse();
  });

  it('scans multiple checked files, merges newest-first, and caps to maxGames', async () => {
    const pgkProfile = {
      shortName: 'PlaeGameKao',
      directJson: true,
      scanSources: [
        { url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs' },
        {
          url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs',
          coverUrlReplace: {
            from: './gba/',
            to: 'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/'
          }
        }
      ]
    };
    mockScanner.findTranslatorProfile.and.callFake((t: { shortName: string }) =>
      t.shortName === 'PlaeGameKao' ? pgkProfile : undefined
    );
    mockScanner.scanTranslatorModTool.and.callFake(async (req: { url: string }) => {
      if (req.url.endsWith('catalog.mjs')) {
        return {
          unchanged: false,
          hash: 'h1',
          finalUrl: req.url,
          model: 'direct-json',
          games: [],
          rawCatalog: [
            { name: 'Older Catalog Game', platform: 'NDS', version: 'v1.0', cover: '', date: '2026-12-01T00:00:00.000Z' },
            { name: 'Newest Catalog Game', platform: 'NDS', version: 'v1.2', cover: '', date: '2026-12-14T00:00:00.000Z' }
          ]
        };
      }
      return {
        unchanged: false,
        hash: 'h2',
        finalUrl: req.url,
        model: 'direct-json',
        games: [],
        rawCatalog: [
          {
            name: 'GBA Ghost Grey',
            platform: 'GBA',
            version: 'v1.0',
            cover: './gba/pokemon-ghost-grey.png',
            date: '2026-12-13T00:00:00.000Z'
          }
        ]
      };
    });

    const internals = component as unknown as {
      translators: { set: (v: unknown[]) => void };
      selectedTranslatorId: { set: (v: string) => void };
      maxGames: { set: (v: number) => void };
      startScan: () => Promise<void>;
      cards: () => Array<{ gameTitle: string; coverUrl: string }>;
    };
    internals.translators.set([
      { id: 'pgk', shortName: 'PlaeGameKao', name: 'แปลเกมเก่า', modTool: 'https://thai-patch-library.windswitchnsp.chatgpt.site/' }
    ]);
    internals.selectedTranslatorId.set('pgk');
    internals.maxGames.set(2);
    fixture.detectChanges();

    await internals.startScan();

    expect(mockScanner.scanTranslatorModTool).toHaveBeenCalledTimes(2);
    expect(internals.cards().map((c) => c.gameTitle)).toEqual(['Newest Catalog Game', 'GBA Ghost Grey']);
    expect(internals.cards()[1].coverUrl).toBe(
      'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/pokemon-ghost-grey.png'
    );
  });

  it('steps translators with Previous/Next buttons without looping and scrolls to translator section without focus', () => {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const prevBtn = host.querySelector<HTMLButtonElement>('button[aria-label="ทีมแปลก่อนหน้า"]');
    const nextBtn = host.querySelector<HTMLButtonElement>('button[aria-label="ทีมแปลถัดไป"]');
    const targetInput = host.querySelector<HTMLInputElement>('#translator-target-input');
    const targetSection = targetInput?.closest('div')?.parentElement as HTMLElement | null;
    const scrollSpy = targetSection ? spyOn(targetSection, 'scrollIntoView') : null;

    expect(prevBtn?.disabled).toBeTrue();
    expect(nextBtn?.disabled).toBeTrue();

    mockScanner.findTranslatorProfile.and.callFake((t: { shortName: string }) => ({ shortName: t.shortName }));
    const internals = component as unknown as {
      translators: { set: (v: unknown[]) => void };
      selectedTranslatorId: { set: (v: string) => void; (): string };
    };
    internals.translators.set([
      { id: 't1', shortName: 'alpha', name: 'Alpha', modTool: 'https://alpha.example/' },
      { id: 't2', shortName: 'beta', name: 'Beta', modTool: 'https://beta.example/' },
      { id: 't3', shortName: 'gamma', name: 'Gamma', modTool: 'https://gamma.example/' }
    ]);
    internals.selectedTranslatorId.set('t1');
    fixture.detectChanges();

    expect(prevBtn?.disabled).toBeTrue();
    expect(nextBtn?.disabled).toBeFalse();

    nextBtn?.click();
    fixture.detectChanges();
    expect(internals.selectedTranslatorId()).toBe('t2');
    expect(prevBtn?.disabled).toBeFalse();
    expect(nextBtn?.disabled).toBeFalse();
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(document.activeElement).not.toBe(targetInput);

    nextBtn?.click();
    fixture.detectChanges();
    expect(internals.selectedTranslatorId()).toBe('t3');
    expect(nextBtn?.disabled).toBeTrue();

    // Does not loop past last
    nextBtn?.click();
    fixture.detectChanges();
    expect(internals.selectedTranslatorId()).toBe('t3');

    prevBtn?.click();
    fixture.detectChanges();
    expect(internals.selectedTranslatorId()).toBe('t2');
    expect(mockScanner.saveSelectedTranslatorId).toHaveBeenCalledWith('t2');
  });

  it('renders icon+count tabs in tablist and shows active tab title inside tabpanel', () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void };
      activeTab: { set: (v: string) => void };
    };
    internals.cards.set([
      {
        key: 'new:t1:a',
        kind: 'new',
        translatorId: 't1',
        translatorName: 'Team',
        translatorShortName: 'team',
        gameTitle: 'Game A',
        system: 'GBA',
        patchVersion: 'v1.0',
        coverUrl: ''
      }
    ]);
    internals.activeTab.set('actionable');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]'));
    expect(tabs.length).toBe(5);
    expect(tabs[0].getAttribute('aria-label')).toBe('ใหม่ + อัปเดต');
    expect(tabs[0].textContent?.trim()).toBe('1');
    expect(tabs[0].querySelector('i.fa-solid')).toBeTruthy();

    const panelHeading = host.querySelector('h2.scanner-title');
    expect(panelHeading?.textContent?.trim()).toBe('ใหม่ + อัปเดต');

    tabs[3].click();
    fixture.detectChanges();
    expect(panelHeading?.textContent?.trim()).toBe('Up-to-date');
  });

  it('returns card.coverUrl directly for preview images without calling fetchProxiedImage', () => {
    mockScanner.fetchProxiedImage.calls.reset();
    const internals = component as unknown as {
      getPreviewImageSrc: (card: unknown) => string | null;
      onPreviewImageError: (key: string) => void;
    };

    expect(
      internals.getPreviewImageSrc({
        key: 'new:t1:a',
        kind: 'new',
        coverUrl: 'https://example.com/cover.png'
      })
    ).toBe('https://example.com/cover.png');
    expect(mockScanner.fetchProxiedImage).not.toHaveBeenCalled();

    internals.onPreviewImageError('new:t1:a');
    expect(
      internals.getPreviewImageSrc({
        key: 'new:t1:a',
        kind: 'new',
        coverUrl: 'https://example.com/cover.png'
      })
    ).toBeNull();
  });

  it('scrolls to the next remaining card without focusing when a card is marked up-to-date', async () => {
    const internals = component as unknown as {
      cards: { set: (v: unknown[]) => void };
      activeTab: { set: (v: string) => void };
      markCardUpToDate: (c: unknown) => Promise<boolean>;
    };
    const cardA = {
      key: 'new:t1:a',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game A',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: ''
    };
    const cardB = {
      key: 'new:t1:b',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game B',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: ''
    };
    internals.cards.set([cardA, cardB]);
    internals.activeTab.set('actionable');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const cardBEl = host.querySelector<HTMLElement>('[data-card-key="new:t1:b"]');
    expect(cardBEl).toBeTruthy();
    const scrollSpy = cardBEl ? spyOn(cardBEl, 'scrollIntoView') : null;
    const focusSpy = cardBEl ? spyOn(cardBEl, 'focus') : null;

    await internals.markCardUpToDate(cardA);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('includes existing cards with patchTool mismatch in actionable tab and updates via silent quickUpdate without per-card patchTool button', async () => {
    mockPatchRepo.quickUpdateVersion.calls.reset();
    const internals = component as unknown as {
      cards: { (): Array<{ key: string; existingPatchTool?: string }>; set: (v: unknown[]) => void };
      activeTab: { set: (v: string) => void };
      counts: () => { actionable: number };
      silentUpdateAllInCurrentTabCount: () => number;
      quickUpdate: (c: unknown, silent?: boolean) => Promise<void>;
    };
    const card = {
      key: 'existing:p1',
      kind: 'existing',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game A',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: '',
      existingPatchId: 'p1',
      existingVersionLine: 'v1.0',
      existingPatchTool: 'https://example.com/',
      patchTool: 'https://example.com/?game=a'
    };

    internals.cards.set([card]);
    internals.activeTab.set('actionable');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).not.toContain('อัปเดต Patch Tool');
    expect(internals.counts().actionable).toBe(1);
    expect(internals.silentUpdateAllInCurrentTabCount()).toBe(1);

    await internals.quickUpdate(card, true);
    fixture.detectChanges();

    expect(mockPatchRepo.quickUpdateVersion).toHaveBeenCalledWith(
      'p1',
      'v1.0',
      null,
      false,
      'https://example.com/?game=a'
    );
    expect(internals.cards()[0].existingPatchTool).toBe('https://example.com/?game=a');
    expect(internals.counts().actionable).toBe(0);
    expect(mockStatus.show).toHaveBeenCalledWith('อัปเดตเงียบสำเร็จ', 'success');
  });

  it('batch silent updates actionable existing and update cards in current tab without touching new cards', async () => {
    mockPatchRepo.batchSilentUpdate.calls.reset();
    mockPatchRepo.batchSilentUpdate.and.resolveTo(2);

    const internals = component as unknown as {
      cards: { (): Array<{ key: string; existingPatchTool?: string }>; set: (v: unknown[]) => void };
      activeTab: { set: (v: string) => void };
      silentUpdateAllInCurrentTabCount: () => number;
      batchSilentUpdateAll: () => Promise<void>;
    };

    const card1 = {
      key: 'existing:p1',
      kind: 'existing',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game A',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: '',
      existingPatchId: 'p1',
      existingPatchTool: 'https://example.com/',
      patchTool: 'https://example.com/?game=a'
    };
    const card2 = {
      key: 'update:p2',
      kind: 'update',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game B',
      system: 'GBA',
      patchVersion: 'v2.0',
      coverUrl: '',
      existingPatchId: 'p2',
      existingPatchTool: 'https://example.com/',
      patchTool: 'https://example.com/?game=b'
    };
    const cardNew = {
      key: 'new:t1:c',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Game C',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: '',
      patchTool: 'https://example.com/?game=c'
    };

    internals.cards.set([card1, card2, cardNew]);
    internals.activeTab.set('actionable');
    fixture.detectChanges();

    expect(internals.silentUpdateAllInCurrentTabCount()).toBe(2);

    await internals.batchSilentUpdateAll();
    expect(mockPatchRepo.batchSilentUpdate).toHaveBeenCalledWith([
      { id: 'p1', patchVersion: 'v1.0', patchTool: 'https://example.com/?game=a' },
      { id: 'p2', patchVersion: 'v2.0', patchTool: 'https://example.com/?game=b' }
    ]);
    expect(internals.cards()[0].existingPatchTool).toBe('https://example.com/?game=a');
    expect(internals.cards()[1].existingPatchTool).toBe('https://example.com/?game=b');
    expect(mockStatus.show).toHaveBeenCalledWith('อัปเดตเงียบแล้ว 2 รายการ', 'success');
  });

  it('supports auto update date mode when adding new vs updating existing cards', () => {
    const internals = component as unknown as {
      updateDateMode: { (): string };
      onUpdateDateModeChange: (value: string) => void;
      openAddTab: (card: Record<string, unknown>) => void;
    };
    const openSpy = spyOn(window, 'open');
    mockScanner.savePrefill.calls.reset();
    mockScanner.saveUpdateDateMode.calls.reset();

    internals.onUpdateDateModeChange('auto');
    expect(internals.updateDateMode()).toBe('auto');
    expect(mockScanner.saveUpdateDateMode).toHaveBeenCalledWith('auto');

    const oldIso = '2025-01-02T03:04:05.000Z';
    internals.openAddTab({
      key: 'new:t1:old-game',
      kind: 'new',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Old New Game',
      system: 'GBA',
      patchVersion: 'v1.0',
      coverUrl: '',
      updatedAtIso: oldIso
    });

    const newCardPayload = mockScanner.savePrefill.calls.mostRecent().args[0] as { updateDate?: string };
    expect(newCardPayload.updateDate).toBeDefined();
    expect(newCardPayload.updateDate).not.toBe(oldIso);

    internals.openAddTab({
      key: 'update:t1:existing-game',
      kind: 'update',
      translatorId: 't1',
      translatorName: 'Team',
      translatorShortName: 'team',
      gameTitle: 'Existing Game',
      system: 'GBA',
      patchVersion: 'v1.1',
      coverUrl: '',
      existingPatchId: 'p1',
      updatedAtIso: oldIso
    });

    const updateCardPayload = mockScanner.savePrefill.calls.mostRecent().args[0] as { updateDate?: string };
    expect(updateCardPayload.updateDate).toBe(oldIso);
    expect(openSpy).toHaveBeenCalledTimes(2);
  });
});
