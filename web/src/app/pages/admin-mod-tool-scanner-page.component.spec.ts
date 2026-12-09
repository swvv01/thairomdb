import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminModToolScannerPageComponent } from './admin-mod-tool-scanner-page.component';
import { ModToolScannerService } from '../services/mod-tool-scanner.service';
import { TranslatorRepository } from '../repositories/translator.repository';
import { SystemRepository } from '../repositories/system.repository';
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
    findTranslatorProfile: jasmine.createSpy('findTranslatorProfile').and.callFake((t: { shortName: string }) =>
      t.shortName.toLowerCase() === 'monster-plae' ? { shortName: 'monster-plae' } : undefined
    ),
    getDisabledTeamShortNames: jasmine.createSpy('getDisabledTeamShortNames').and.returnValue([]),
    saveDisabledTeamShortNames: jasmine.createSpy('saveDisabledTeamShortNames'),
    loadScanState: jasmine.createSpy('loadScanState').and.returnValue({
      cards: [],
      translatorHashes: {},
      translatorLogs: {},
      hiddenKeys: [],
      openedKeys: [],
      completedKeys: [],
      lastScannedAt: null
    }),
    saveScanState: jasmine.createSpy('saveScanState'),
    savePrefill: jasmine.createSpy('savePrefill').and.returnValue('tok-1'),
    fetchGeminiModels: jasmine.createSpy('fetchGeminiModels').and.resolveTo([]),
    scanTranslatorModTool: jasmine.createSpy('scanTranslatorModTool'),
    fetchProxiedImage: jasmine.createSpy('fetchProxiedImage')
  };

  const mockPatchRepo = {
    watchAll: jasmine.createSpy('watchAll').and.returnValue(of([])),
    quickUpdateVersion: jasmine.createSpy('quickUpdateVersion').and.resolveTo(undefined)
  };

  const mockStatus = {
    show: jasmine.createSpy('show')
  };

  beforeEach(async () => {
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
        { provide: SystemRepository, useValue: { watchAll: () => of([{ id: 's1', shortName: 'SNES', name: 'Super Nintendo' }]) } },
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

  it('filters translators to only supported profiles', () => {
    const supported = (component as unknown as { modToolTranslators: () => Array<{ shortName: string }> }).modToolTranslators();
    expect(supported.map((t) => t.shortName)).toEqual(['monster-plae']);
  });

  it('calls quickUpdateVersion without edge sync on quickUpdate', async () => {
    await (component as unknown as { quickUpdate: (c: unknown) => Promise<void> }).quickUpdate({
      key: 'update:p1',
      kind: 'update',
      translatorId: 't1',
      translatorName: 'Team A',
      translatorShortName: 'TeamA',
      gameTitle: 'Chrono Trigger',
      system: 'SNES',
      patchVersion: 'v1.1\n- แก้คำผิด',
      editablePatchVersion: 'v1.2\n- แก้บั๊ก',
      coverUrl: '',
      existingPatchId: 'p1'
    });

    expect(mockPatchRepo.quickUpdateVersion).toHaveBeenCalledWith(
      'p1',
      'v1.2\n- แก้บั๊ก',
      jasmine.any(String),
      true
    );
    expect(mockStatus.show).toHaveBeenCalledWith('อัปเดตเวอร์ชันสำเร็จ', 'success');
  });
});
