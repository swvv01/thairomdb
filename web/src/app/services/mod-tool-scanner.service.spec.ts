import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Auth } from '@angular/fire/auth';
import {
  ModToolScannerError,
  ModToolScannerService,
  diffScannedGames,
  normalizeGameTitleKey,
  normalizeVersionLine
} from './mod-tool-scanner.service';
import { Patch, Translator } from '../models/patch.models';
import { environment } from '../../environments/environment';

describe('ModToolScannerService', () => {
  let service: ModToolScannerService;
  let httpMock: HttpTestingController;
  const mockAuth = {
    currentUser: {
      getIdToken: jasmine.createSpy('getIdToken').and.resolveTo('fake-jwt-token')
    }
  };

  beforeEach(() => {
    window.localStorage.clear();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        ModToolScannerService,
        { provide: Auth, useValue: mockAuth }
      ]
    });
    service = TestBed.inject(ModToolScannerService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    window.localStorage.clear();
  });

  it('normalizes version lines consistently', () => {
    expect(normalizeVersionLine('v1.2\n- แก้บั๊ก')).toBe('1.2');
    expect(normalizeVersionLine('V 1.2')).toBe('1.2');
    expect(normalizeVersionLine('Ver. 1.2.0')).toBe('1.2.0');
    expect(normalizeVersionLine('')).toBe('');
  });

  it('normalizes game titles for matching', () => {
    expect(normalizeGameTitleKey('The Legend of Zelda: Minish Cap')).toBe('the legend of zelda minish cap');
    expect(normalizeGameTitleKey('  Mother   3  ')).toBe('mother 3');
    expect(normalizeGameTitleKey('Pokémon: Wishes of Tomorrow')).toBe('pokemon wishes of tomorrow');
    expect(normalizeGameTitleKey('เกมแปลไทย')).toBe('เกมแปลไทย');
  });

  it('diffs new games and version updates only when both versions are non-empty and different', () => {
    const translator: Translator = { id: 'tr-1', shortName: 'TeamA', name: 'Team A' };
    const existing: Patch[] = [
      {
        id: 'p1',
        updateDate: '2026-01-01T00:00:00.000Z',
        haveUpdateFlag: false,
        patchVersion: 'v1.0\n- แปลจบ',
        gameTitle: 'Chrono Trigger',
        system: 'SNES',
        translatorId: 'tr-1',
        translatedBy: 'Team A',
        patchTool: '',
        tags: [],
        coverUrl: 'https://example.com/old.webp',
        patchFileUrl: '',
        patchedRomUrl: '',
        referenceText: '',
        referenceUrl: '',
        walkthroughUrl: ''
      },
      {
        id: 'p2',
        updateDate: '2026-01-01T00:00:00.000Z',
        haveUpdateFlag: false,
        patchVersion: '',
        gameTitle: 'Final Fantasy VI',
        system: 'SNES',
        translatorId: 'tr-1',
        translatedBy: 'Team A',
        patchTool: '',
        tags: [],
        coverUrl: '',
        patchFileUrl: '',
        patchedRomUrl: '',
        referenceText: '',
        referenceUrl: '',
        walkthroughUrl: ''
      },
      {
        id: 'p3',
        updateDate: '2026-01-01T00:00:00.000Z',
        haveUpdateFlag: false,
        patchVersion: 'V1.5',
        gameTitle: 'Secret of Mana',
        system: 'SNES',
        translatorId: 'tr-1',
        translatedBy: 'Team A',
        patchTool: '',
        tags: [],
        coverUrl: '',
        patchFileUrl: '',
        patchedRomUrl: '',
        referenceText: '',
        referenceUrl: '',
        walkthroughUrl: ''
      }
    ];

    const scanned = [
      { gameTitle: 'Chrono Trigger', system: 'SNES', patchVersion: 'v1.1\n- แก้คำผิด', coverUrl: 'https://a.test/ct.jpg' },
      { gameTitle: 'Final Fantasy VI', system: 'SNES', patchVersion: 'v1.0', coverUrl: '' },
      { gameTitle: 'Secret of Mana', system: 'SNES', patchVersion: 'v1.5\n- เพิ่มรายละเอียด', coverUrl: '' },
      { gameTitle: 'Terranigma', system: 'SNES', patchVersion: 'v1.0\n- ปล่อยแพตช์แรก', coverUrl: 'https://a.test/ter.jpg' }
    ];

    const cards = diffScannedGames(translator, scanned, existing);
    expect(cards.length).toBe(2);
    expect(cards[0].kind).toBe('update');
    expect(cards[0].existingPatchId).toBe('p1');
    expect(cards[0].existingVersionLine).toBe('v1.0');
    expect(cards[1].kind).toBe('new');
    expect(cards[1].gameTitle).toBe('Terranigma');
  });

  it('sends X-Gemini-Api-Key header and maps 429 to quota error', async () => {
    const workerUrl = environment.r2?.workerUrl ?? '';
    const promise = service.scanTranslatorModTool(
      {
        url: 'https://example.com',
        translatorName: 'TeamA',
        systems: ['SNES'],
        model: 'gemini-3.8-flash'
      },
      'custom-key-123'
    );

    await Promise.resolve();
    const req = httpMock.expectOne(`${workerUrl}/api/admin/scan-mod-tool`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer fake-jwt-token');
    expect(req.request.headers.get('X-Gemini-Api-Key')).toBe('custom-key-123');

    req.flush(
      { error: 'โควต้า Gemini API เต็ม (429)', code: 'QUOTA_EXCEEDED' },
      { status: 429, statusText: 'Too Many Requests' }
    );

    await expectAsync(promise).toBeRejectedWith(
      jasmine.objectContaining({ isQuotaExceeded: true, name: 'ModToolScannerError' })
    );
  });

  it('calls /api/admin/parse-fb-post and returns trimmed gameTitle and system', async () => {
    const workerUrl = environment.r2?.workerUrl ?? '';
    const promise = service.parseFacebookPost('ปล่อยแพตช์ Final Fantasy VII (PS1)', ['PS1', 'SFC']);

    await new Promise((resolve) => setTimeout(resolve, 0));
    const req = httpMock.expectOne(`${workerUrl}/api/admin/parse-fb-post`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer fake-jwt-token');
    expect(req.request.body).toEqual({
      text: 'ปล่อยแพตช์ Final Fantasy VII (PS1)',
      systems: ['PS1', 'SFC'],
      model: 'gemini-3.8-flash'
    });

    req.flush({
      gameTitle: '  Final Fantasy VII  ',
      system: ' PS1 ',
      model: 'gemini-3.8-flash'
    });

    const result = await promise;
    expect(result).toEqual({
      gameTitle: 'Final Fantasy VII',
      system: 'PS1',
      model: 'gemini-3.8-flash'
    });
  });

  it('uses custom fallback model in getSelectedModel when nothing is saved', () => {
    expect(service.getSelectedModel()).toBe('gemini-3.8-flash');
    expect(service.getSelectedModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    service.saveSelectedModel('gemini-3.6-flash');
    expect(service.getSelectedModel('gemini-3.5-flash-lite')).toBe('gemini-3.6-flash');
  });
});
