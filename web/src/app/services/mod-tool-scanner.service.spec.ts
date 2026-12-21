import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Auth } from '@angular/fire/auth';
import {
  HAPPY2YOU_PLATFORM_MAP,
  MAX_ACKNOWLEDGED_GAMES,
  MONSTER_PLAE_PLATFORM_MAP,
  MURPHY_TH_PLATFORM_MAP,
  NONPLAE_PLATFORM_MAP,
  TALUBGAMETHAI_PLATFORM_MAP,
  ModToolScannerError,
  ModToolScannerService,
  buildAcknowledgedGameKey,
  cleanDirectGameTitle,
  diffScannedGames,
  extractDescriptionAfterMarkers,
  formatCardDateTime,
  formatSourceRelativePath,
  hasPatchToolMismatch,
  mapDirectCatalogItems,
  mergeScannedGames,
  normalizeGameTitleKey,
  normalizeVersionLine,
  pruneAcknowledgedVersions,
  resolveDirectCoverUrl,
  resolveScanUpdateDateIso,
  resolveTranslatorScanSources,
  stripDescriptionFirstLineText,
  stripNoteVersionPrefixText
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

  it('maps direct catalog JSON items with platformMap, version line, and cover URL', () => {
    expect(resolveDirectCoverUrl('./api/download/cover-a.jpg', 'https://monster-plae.pages.dev/api/catalog'))
      .toBe('https://monster-plae.pages.dev/api/download/cover-a.jpg');

    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'threads-of-fate',
          game: 'Threads of Fate',
          name: 'MOD ไทย v1.1',
          description: 'แปลครบแล้ว',
          platform: 'PlayStation',
          image: './api/download/cover-threads.jpg'
        },
        {
          game: 'Danball Senki Boost',
          name: '',
          description: 'ไม่มีเลขเวอร์ชัน',
          platform: 'PSP',
          image: './api/download/cover-danball.jpg'
        }
      ],
      'https://monster-plae.pages.dev/api/catalog',
      MONSTER_PLAE_PLATFORM_MAP,
      'https://monster-plae.pages.dev/?game={id}'
    );

    expect(mapped.length).toBe(2);
    expect(mapped[0]).toEqual({
      gameTitle: 'Threads of Fate',
      system: 'PSX',
      patchVersion: 'v1.1\nแปลครบแล้ว',
      coverUrl: 'https://monster-plae.pages.dev/api/download/cover-threads.jpg',
      patchTool: 'https://monster-plae.pages.dev/?game=threads-of-fate'
    });
    expect(mapped[1].patchVersion).toBe('');
    expect(mapped[1].system).toBe('PSP');
  });

  it('normalizes game titles for matching', () => {
    expect(normalizeGameTitleKey('The Legend of Zelda: Minish Cap')).toBe('thelegendofzeldaminishcap');
    expect(normalizeGameTitleKey('  Mother   3  ')).toBe('mother3');
    expect(normalizeGameTitleKey('Pokémon: Wishes of Tomorrow')).toBe('pokemonwishesoftomorrow');
    expect(normalizeGameTitleKey('J-Stars Victory VS+')).toBe(normalizeGameTitleKey('J Stars Victory VS'));
    expect(normalizeGameTitleKey('เกมแปลไทย - ภาค 1')).toBe('เกมแปลไทยภาค1');
  });

  it('diffs new games, version updates (including empty DB version), and existing games', () => {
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
    expect(cards.length).toBe(4);
    expect(cards[0].kind).toBe('update');
    expect(cards[0].existingPatchId).toBe('p1');
    expect(cards[0].existingVersionLine).toBe('v1.0');
    expect(cards[1].kind).toBe('update');
    expect(cards[1].existingPatchId).toBe('p2');
    expect(cards[1].existingVersionLine).toBe('');
    expect(cards[2].kind).toBe('existing');
    expect(cards[2].existingPatchId).toBe('p3');
    expect(cards[2].editablePatchVersion).toBe('v1.5\n- เพิ่มรายละเอียด');
    expect(cards[3].kind).toBe('new');
    expect(cards[3].editablePatchVersion).toBe('v1.0\n- ปล่อยแพตช์แรก');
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

    await new Promise((resolve) => setTimeout(resolve, 0));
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

  it('waits for authStateReady before calling fetchProxiedImage', async () => {
    const workerUrl = environment.r2?.workerUrl ?? '';
    const originalUser = mockAuth.currentUser;
    let resolveReady!: () => void;
    (mockAuth as unknown as { authStateReady?: () => Promise<void> }).authStateReady = () =>
      new Promise<void>((resolve) => {
        resolveReady = resolve;
      });
    (mockAuth as unknown as { currentUser: unknown }).currentUser = null;

    const promise = service.fetchProxiedImage('https://monster-plae.pages.dev/api/download/cover-test.jpg');
    await Promise.resolve();
    httpMock.expectNone(`${workerUrl}/api/admin/proxy-image`);

    (mockAuth as unknown as { currentUser: unknown }).currentUser = originalUser;
    resolveReady();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const req = httpMock.expectOne(`${workerUrl}/api/admin/proxy-image`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer fake-jwt-token');
    expect(req.request.body).toEqual({ url: 'https://monster-plae.pages.dev/api/download/cover-test.jpg' });

    const fakeBlob = new Blob(['img'], { type: 'image/jpeg' });
    req.flush(fakeBlob);
    const result = await promise;
    expect(result.size).toBe(3);

    delete (mockAuth as unknown as { authStateReady?: () => Promise<void> }).authStateReady;
  });

  it('maps Nonplae direct JSON items with title suffix stripping, first-line description stripping, versionTag, Movie->PSP, and slug patchTool', () => {
    expect(cleanDirectGameTitle('Dragon Quest VI (SNES) V1.2', true)).toBe('Dragon Quest VI');
    expect(cleanDirectGameTitle('Pokemon Moemon Quetzal (GBA)', true)).toBe('Pokemon Moemon Quetzal');
    expect(stripDescriptionFirstLineText('Title\n\nรายละเอียดแปล\n- ข้อความ')).toBe('รายละเอียดแปล\n- ข้อความ');
    expect(stripDescriptionFirstLineText('บรรทัดเดียว')).toBe('');

    const mapped = mapDirectCatalogItems(
      [
        {
          slug: 'moemon-quetzal',
          title: 'Pokemon Moemon Quetzal (GBA)',
          versionTag: '1.0',
          description: 'Moemon Quetzal 0.9.1\n\n- เนื้อเรื่องและบทสนทนา',
          platformTag: 'GAME BOY ADVANCE',
          coverImageUrl: '/api/media/patch-9fcfbefd.png'
        },
        {
          slug: 'akira',
          title: 'AKIRA (PSP)',
          versionTag: '1.0',
          description: 'ภาพยนตร์แปลไทย',
          platformTag: 'Movie',
          coverImageUrl: '/api/media/patch-akira.png'
        },
        {
          slug: 'unreal-test',
          title: 'Unreal Sample (PC)',
          versionTag: '1.2',
          description: '',
          platformTag: 'PC - UNREAL ENGINE',
          coverImageUrl: '/api/media/patch-pc.png'
        }
      ],
      'https://www.nonplae.com/api/patch-games',
      NONPLAE_PLATFORM_MAP,
      'https://www.nonplae.com/?game={slug}',
      { stripTitlePlatformSuffix: true, stripDescriptionFirstLine: true }
    );

    expect(mapped).toEqual([
      {
        gameTitle: 'Pokemon Moemon Quetzal',
        system: 'GBA',
        patchVersion: 'v1.0\n- เนื้อเรื่องและบทสนทนา',
        coverUrl: 'https://www.nonplae.com/api/media/patch-9fcfbefd.png',
        patchTool: 'https://www.nonplae.com/?game=moemon-quetzal'
      },
      {
        gameTitle: 'AKIRA',
        system: 'PSP',
        patchVersion: 'v1.0',
        coverUrl: 'https://www.nonplae.com/api/media/patch-akira.png',
        patchTool: 'https://www.nonplae.com/?game=akira'
      },
      {
        gameTitle: 'Unreal Sample',
        system: 'PORT',
        patchVersion: 'v1.2',
        coverUrl: 'https://www.nonplae.com/api/media/patch-pc.png',
        patchTool: 'https://www.nonplae.com/?game=unreal-test'
      }
    ]);
  });

  it('maps Happy2You direct JSON items with current_version, descriptionMarkers, platformMap, cover, and slug patchTool', () => {
    expect(
      extractDescriptionAfterMarkers(
        'เกมส์ : 7th Dragon\n\nรายละเอียดการแปล\n- แปลเนื้อเรื่อง\n- แปลเมนู',
        ['รายละเอียดการแปล', 'Note :']
      )
    ).toBe('- แปลเนื้อเรื่อง\n- แปลเมนู');

    expect(
      extractDescriptionAfterMarkers(
        'เกมส์ : Yu Yu Hakusho\n\nNote :\n- แก้ฉาก Title',
        ['รายละเอียดการแปล', 'Note :']
      )
    ).toBe('- แก้ฉาก Title');

    const mapped = mapDirectCatalogItems(
      [
        {
          slug: '7th-dragon-nds',
          title: '7th Dragon',
          current_version: '1.0',
          description: 'เกมส์ : 7th Dragon\n\nรายละเอียดการแปล\n- แปลเนื้อเรื่อง',
          platform: 'NDS',
          cover: '/api/files/images/new-game/7th.jpg'
        },
        {
          slug: 'rockman-8',
          title: 'Rockman 8 - Metal Heroes',
          current_version: '1.2',
          description: 'Note :\n- แปลบทสนทนา',
          platform: 'PS',
          cover: '/api/files/images/new-game/rm8.jpg'
        }
      ],
      'https://happy2you.net/api/games',
      HAPPY2YOU_PLATFORM_MAP,
      'https://happy2you.net/games/{slug}',
      { descriptionMarkers: ['รายละเอียดการแปล', 'Note :'] }
    );

    expect(mapped).toEqual([
      {
        gameTitle: '7th Dragon',
        system: 'NDS',
        patchVersion: 'v1.0\n- แปลเนื้อเรื่อง',
        coverUrl: 'https://happy2you.net/api/files/images/new-game/7th.jpg',
        patchTool: 'https://happy2you.net/games/7th-dragon-nds'
      },
      {
        gameTitle: 'Rockman 8 - Metal Heroes',
        system: 'PSX',
        patchVersion: 'v1.2\n- แปลบทสนทนา',
        coverUrl: 'https://happy2you.net/api/files/images/new-game/rm8.jpg',
        patchTool: 'https://happy2you.net/games/rockman-8'
      }
    ]);
  });

  it('maps TaLubGameThai catalog items with stripNoteVersionPrefix, platformMap, cover, and game.html?game={slug} patchTool', () => {
    expect(stripNoteVersionPrefixText('เพิ่มเข้าคลังม็อดภาษาไทย v1.0.0')).toBe('');
    expect(stripNoteVersionPrefixText('อัปเดตแพตช์ v1.0.4: แก้ไขข้อความภาษาญี่ปุ่น')).toBe('แก้ไขข้อความภาษาญี่ปุ่น');
    expect(stripNoteVersionPrefixText('เปิดตัวม็อดภาษาไทย v1.0.0 (PSV): แปลครบ 100%')).toBe('แปลครบ 100%');
    expect(stripNoteVersionPrefixText('อัปเดตแพตช์ v1.0.1 (เนื้อเรื่องหลักครบ)')).toBe('(เนื้อเรื่องหลักครบ)');

    const mapped = mapDirectCatalogItems(
      [
        {
          slug: 'torneko-no-daibouken-3',
          title: 'Dragon Quest Characters: Torneko no Daibouken 3',
          platform: 'ps2',
          version: 'v1.0.4',
          description: 'อัปเดตแพตช์ v1.0.4: แก้ไขข้อความภาษาญี่ปุ่นค้าง',
          cover: './assets/covers/web/torneko-3.jpg'
        },
        {
          slug: 'bs-koi-ha-balance',
          title: 'BS Koi ha Balance: Battle of Lovers',
          platform: 'snes',
          version: 'v1.0.0',
          description: 'เพิ่มเข้าคลังม็อดภาษาไทย v1.0.0',
          cover: './assets/covers/web/bs-koi-ha-balance.jpg'
        },
        {
          slug: 'hikaru-no-go-ps1',
          title: 'Hikaru no Go: Insei Choujou Kessen',
          platform: 'ps1',
          version: 'v1.0.1',
          description: 'อัปเดตแพตช์ v1.0.1: ปรับโฉมฟอนต์ไทย',
          cover: './assets/covers/web/hikaru.jpg'
        }
      ],
      'https://talub-game-thai.pages.dev/catalog-index.js',
      TALUBGAMETHAI_PLATFORM_MAP,
      'https://talub-game-thai.pages.dev/game.html?game={slug}',
      { stripNoteVersionPrefix: true }
    );

    expect(mapped).toEqual([
      {
        gameTitle: 'Dragon Quest Characters: Torneko no Daibouken 3',
        system: 'PS2',
        patchVersion: 'v1.0.4\nแก้ไขข้อความภาษาญี่ปุ่นค้าง',
        coverUrl: 'https://talub-game-thai.pages.dev/assets/covers/web/torneko-3.jpg',
        patchTool: 'https://talub-game-thai.pages.dev/game.html?game=torneko-no-daibouken-3'
      },
      {
        gameTitle: 'BS Koi ha Balance: Battle of Lovers',
        system: 'SFC',
        patchVersion: 'v1.0.0',
        coverUrl: 'https://talub-game-thai.pages.dev/assets/covers/web/bs-koi-ha-balance.jpg',
        patchTool: 'https://talub-game-thai.pages.dev/game.html?game=bs-koi-ha-balance'
      },
      {
        gameTitle: 'Hikaru no Go: Insei Choujou Kessen',
        system: 'PSX',
        patchVersion: 'v1.0.1\nปรับโฉมฟอนต์ไทย',
        coverUrl: 'https://talub-game-thai.pages.dev/assets/covers/web/hikaru.jpg',
        patchTool: 'https://talub-game-thai.pages.dev/game.html?game=hikaru-no-go-ps1'
      }
    ]);
  });

  it('prunes acknowledgedVersions to 200 newest entries and surfaces acknowledged new games as update when version changes', () => {
    const oversized: Record<string, { version: string; updatedAt: number }> = {};
    for (let i = 0; i < 205; i++) {
      oversized[`t1:game${i}`] = { version: '1.0', updatedAt: i };
    }
    const pruned = pruneAcknowledgedVersions(oversized);
    expect(Object.keys(pruned).length).toBe(MAX_ACKNOWLEDGED_GAMES);
    expect(pruned['t1:game0']).toBeUndefined();
    expect(pruned['t1:game4']).toBeUndefined();
    expect(pruned['t1:game5']).toBeDefined();
    expect(pruned['t1:game204']).toBeDefined();

    const translator = { id: 't1', name: 'Happy2You', shortName: 'happy2you.net' } as Translator;
    const ackKey = buildAcknowledgedGameKey('t1', '7th Dragon');
    const ackMap = { [ackKey]: { version: '1.0', updatedAt: 1000 } };

    const sameVerCards = diffScannedGames(
      translator,
      [{ gameTitle: '7th Dragon', system: 'NDS', patchVersion: 'v1.0', coverUrl: '' }],
      [],
      ackMap
    );
    expect(sameVerCards[0].kind).toBe('new');

    const updatedCards = diffScannedGames(
      translator,
      [{ gameTitle: '7th Dragon', system: 'NDS', patchVersion: 'v1.1', coverUrl: '' }],
      [],
      ackMap
    );
    expect(updatedCards[0].kind).toBe('update');
    expect(updatedCards[0].existingVersionLine).toBe('v1.0 (Up-to-date เดิม)');
  });

  it('formats updatedAt timestamps to yyyy-MM-dd HH:mm and preserves updatedAtText on diff cards', () => {
    const localDate = new Date(2026, 11, 9, 21, 5, 0);
    expect(formatCardDateTime(localDate.getTime())).toBe('2026-12-09 21:05');
    expect(formatCardDateTime(0)).toBe('');
    expect(formatCardDateTime('invalid-date')).toBe('');

    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'g1',
          game: 'Chrono Trigger',
          platform: 'Super Nintendo',
          name: 'Chrono Trigger v1.0',
          updatedAt: localDate.getTime()
        }
      ],
      'https://monster-plae.pages.dev/api/catalog',
      MONSTER_PLAE_PLATFORM_MAP
    );
    expect(mapped[0].updatedAtText).toBe('2026-12-09 21:05');

    const translator = { id: 't1', name: 'Monster แปล', shortName: 'monster-plae' } as Translator;
    const cards = diffScannedGames(translator, mapped, []);
    expect(cards[0].updatedAtText).toBe('2026-12-09 21:05');
  });

  it('maps PlaeGameKao catalog items with Thai subtitle stripping, version extraction, coverUrlReplace, no patchTool, and date', () => {
    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'trauma-center-under-the-knife-2-thai-v1',
          name: 'Trauma Center: Under the Knife 2 — ศูนย์ศัลยกรรมฉุกเฉิน ภาค 2',
          platform: 'Nintendo DS',
          version: 'ภาษาไทย v1.1',
          cover: 'https://thiwazar.github.io/Plaegamekao/trauma-center-under-the-knife-2/cover.png',
          date: '2026-12-04T19:29:17+07:00'
        },
        {
          id: 'catherine-full-body',
          name: 'Catherine: Full Body',
          platform: 'PS Vita',
          version: 'ไทย v1.0 · เบต้า',
          cover: 'https://thiwazar.github.io/Plaegamekao/catherine-full-body/cover.png',
          date: '2026-12-04T12:36:19+07:00'
        },
        {
          id: 'dsi-test',
          name: 'Build Test Game',
          platform: 'Nintendo DSi / 3DS',
          version: 'Build068',
          cover: 'https://thiwazar.github.io/Plaegamekao/dsi-test/cover.png'
        }
      ],
      'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs',
      {
        'nintendo ds': 'NDS',
        'ps vita': 'PSV',
        'nintendo dsi / 3ds': 'NDS'
      },
      undefined,
      {
        stripTitleThaiSubtitle: true,
        extractVersionOnly: true,
        coverUrlReplace: {
          from: 'https://thiwazar.github.io/Plaegamekao/',
          to: 'https://thai-patch-library.windswitchnsp.chatgpt.site/library/'
        }
      }
    );

    expect(mapped).toEqual([
      {
        gameTitle: 'Trauma Center: Under the Knife 2',
        system: 'NDS',
        patchVersion: 'v1.1',
        coverUrl: 'https://thai-patch-library.windswitchnsp.chatgpt.site/library/trauma-center-under-the-knife-2/cover.png',
        updatedAtText: '2026-12-04 19:29',
        updatedAtIso: new Date('2026-12-04T19:29:17+07:00').toISOString()
      },
      {
        gameTitle: 'Catherine: Full Body',
        system: 'PSV',
        patchVersion: 'v1.0',
        coverUrl: 'https://thai-patch-library.windswitchnsp.chatgpt.site/library/catherine-full-body/cover.png',
        updatedAtText: '2026-12-04 12:36',
        updatedAtIso: new Date('2026-12-04T12:36:19+07:00').toISOString()
      },
      {
        gameTitle: 'Build Test Game',
        system: 'NDS',
        patchVersion: 'Build068',
        coverUrl: 'https://thai-patch-library.windswitchnsp.chatgpt.site/library/dsi-test/cover.png'
      }
    ]);
  });

  it('resolves update date ISO for auto, source, now, yesterday 23:59, and tomorrow 00:00', () => {
    const now = new Date(2026, 11, 10, 14, 30, 0, 0);
    const sourceIso = '2026-12-04T12:29:17.000Z';
    const sameDayIso = new Date(2026, 11, 10, 8, 15, 0, 0).toISOString();
    const futureDayIso = new Date(2026, 11, 11, 9, 0, 0, 0).toISOString();

    expect(resolveScanUpdateDateIso('auto', sourceIso, now, 'new')).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('auto', futureDayIso, now, 'new')).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('auto', undefined, now, 'new')).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('auto', sameDayIso, now, 'new')).toBe(sameDayIso);
    expect(resolveScanUpdateDateIso('auto', sourceIso, now, 'update')).toBe(sourceIso);
    expect(resolveScanUpdateDateIso('auto', undefined, now, 'update')).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('source', sourceIso, now)).toBe(sourceIso);
    expect(resolveScanUpdateDateIso('source', undefined, now)).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('now', sourceIso, now)).toBe(now.toISOString());
    expect(resolveScanUpdateDateIso('yesterday', sourceIso, now)).toBe(
      new Date(2026, 11, 9, 23, 59, 0, 0).toISOString()
    );
    expect(resolveScanUpdateDateIso('tomorrow', sourceIso, now)).toBe(
      new Date(2026, 11, 11, 0, 0, 0, 0).toISOString()
    );
  });

  it('maps murphy-th normalized catalog items with platformMap, description, relative/absolute cover, no patchTool, and effectiveUpdatedAt', () => {
    const localDate = new Date(2026, 11, 10, 0, 0, 0, 0);
    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'metal-slader-glory-director-s-cut',
          title: "Metal Slader Glory: Director's Cut",
          platform: 'SNES',
          version: 'v1.0',
          description: 'แพตช์ภาษาไทย Metal Slader Glory\n- แปลเนื้อเรื่องครบ 100%',
          cover: 'https://cdn.imgchest.com/files/sample.png',
          effectiveUpdatedAt: localDate.getTime()
        },
        {
          id: 'silent-hill-downpour',
          title: 'Silent Hill: Downpour',
          platform: 'RPCS3',
          version: 'v1.0 Beta',
          description: 'รองรับ BLUS30565',
          cover: 'assets/guides/silent-hill-downpour/downpour-cover-thumb.jpg',
          effectiveUpdatedAt: localDate.getTime()
        }
      ],
      'https://www.murphy-th.com/',
      MURPHY_TH_PLATFORM_MAP
    );

    expect(mapped).toEqual([
      {
        gameTitle: "Metal Slader Glory: Director's Cut",
        system: 'SFC',
        patchVersion: 'v1.0\nแพตช์ภาษาไทย Metal Slader Glory\n- แปลเนื้อเรื่องครบ 100%',
        coverUrl: 'https://cdn.imgchest.com/files/sample.png',
        updatedAtText: '2026-12-10 00:00',
        updatedAtIso: localDate.toISOString()
      },
      {
        gameTitle: 'Silent Hill: Downpour',
        system: 'PS3',
        patchVersion: 'v1.0 Beta\nรองรับ BLUS30565',
        coverUrl: 'https://www.murphy-th.com/assets/guides/silent-hill-downpour/downpour-cover-thumb.jpg',
        updatedAtText: '2026-12-10 00:00',
        updatedAtIso: localDate.toISOString()
      }
    ]);
  });

  it('sanitizes RTDB forbidden characters in buildAcknowledgedGameKey', () => {
    expect(buildAcknowledgedGameKey('team.1/#$[]', 'Chrono Trigger')).toBe('team_1_____:chronotrigger');
    expect(buildAcknowledgedGameKey('t1', '7th Dragon')).toBe('t1:7thdragon');
  });

  it('loads acknowledgedVersions from readRemoteAcknowledged', async () => {
    const remote = { 't1:gamea': { version: '1.0', updatedAt: 1000 } };
    const readSpy = spyOn(service as unknown as { readRemoteAcknowledged: () => Promise<typeof remote> }, 'readRemoteAcknowledged')
      .and.resolveTo(remote);

    const result = await service.loadAcknowledgedVersions();

    expect(readSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual(remote);
  });

  it('saveAcknowledgedDelta sends only changed keys, removals as null, and evicted keys beyond 200', async () => {
    const patchSpy = spyOn(
      service as unknown as { patchRemoteAcknowledged: (u: Record<string, unknown>) => Promise<void> },
      'patchRemoteAcknowledged'
    ).and.resolveTo(undefined);

    const existing = {
      't1:keep': { version: '1.0', updatedAt: 500 },
      't1:remove': { version: '1.1', updatedAt: 600 }
    };

    const afterUpsert = await service.saveAcknowledgedDelta(
      existing,
      { 't1:added': { version: '2.0', updatedAt: 700 } }
    );
    expect(patchSpy).toHaveBeenCalledWith({
      't1:added': { version: '2.0', updatedAt: 700 }
    });
    expect(afterUpsert['t1:keep']).toEqual({ version: '1.0', updatedAt: 500 });
    expect(afterUpsert['t1:added']).toEqual({ version: '2.0', updatedAt: 700 });

    patchSpy.calls.reset();
    const afterRemove = await service.saveAcknowledgedDelta(afterUpsert, {}, ['t1:remove']);
    expect(patchSpy).toHaveBeenCalledWith({ 't1:remove': null });
    expect(afterRemove['t1:remove']).toBeUndefined();

    // Eviction beyond MAX_ACKNOWLEDGED_GAMES (200)
    patchSpy.calls.reset();
    const fullMap: Record<string, { version: string; updatedAt: number }> = {};
    for (let i = 0; i < MAX_ACKNOWLEDGED_GAMES; i++) {
      fullMap[`t1:g${i}`] = { version: '1.0', updatedAt: i + 1 };
    }
    const afterEvict = await service.saveAcknowledgedDelta(
      fullMap,
      { 't1:newest': { version: '3.0', updatedAt: 9999 } }
    );
    expect(Object.keys(afterEvict).length).toBe(MAX_ACKNOWLEDGED_GAMES);
    expect(afterEvict['t1:g0']).toBeUndefined();
    expect(patchSpy).toHaveBeenCalledWith({
      't1:g0': null,
      't1:newest': { version: '3.0', updatedAt: 9999 }
    });
  });

  it('saveAcknowledgedDelta skips patchRemoteAcknowledged when delta is empty and propagates errors', async () => {
    const patchSpy = spyOn(
      service as unknown as { patchRemoteAcknowledged: (u: Record<string, unknown>) => Promise<void> },
      'patchRemoteAcknowledged'
    ).and.resolveTo(undefined);

    const unchanged = await service.saveAcknowledgedDelta(
      { 't1:a': { version: '1.0', updatedAt: 100 } },
      {},
      ['t1:nonexistent']
    );
    expect(patchSpy).not.toHaveBeenCalled();
    expect(unchanged).toEqual({ 't1:a': { version: '1.0', updatedAt: 100 } });

    patchSpy.and.rejectWith(new Error('RTDB error'));
    await expectAsync(
      service.saveAcknowledgedDelta({}, { 't1:b': { version: '1.0', updatedAt: 200 } })
    ).toBeRejectedWithError('RTDB error');
  });

  it('resolves multi-source profiles for PlaeGameKao and formats relative paths', () => {
    const translator: Translator = {
      id: 'pgk',
      name: 'แปลเกมเก่า',
      shortName: 'PlaeGameKao',
      modTool: 'https://thai-patch-library.windswitchnsp.chatgpt.site/'
    };
    const profile = service.findTranslatorProfile(translator);
    const sources = resolveTranslatorScanSources(translator, profile);

    expect(sources.map((s) => s.url)).toEqual([
      'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs',
      'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs'
    ]);
    expect(sources.map((s) => formatSourceRelativePath(s.url))).toEqual([
      '/plaegamekao/catalog.mjs',
      '/gba/games.mjs'
    ]);

    const fallbackSources = resolveTranslatorScanSources({
      id: 'custom',
      name: 'Custom',
      shortName: 'custom',
      modTool: 'https://example.com/api/games?v=2'
    });
    expect(fallbackSources).toEqual([{ url: 'https://example.com/api/games?v=2' }]);
    expect(formatSourceRelativePath(fallbackSources[0].url)).toBe('/api/games?v=2');
  });

  it('maps PlaeGameKao gba/games.mjs items with ./gba/ coverUrlReplace', () => {
    const translator: Translator = { id: 'pgk', name: 'แปลเกมเก่า', shortName: 'PlaeGameKao' };
    const profile = service.findTranslatorProfile(translator);
    const gbaSource = resolveTranslatorScanSources(translator, profile)[1];

    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'pokemon-ghost-grey',
          name: 'Pokémon Ghost Grey',
          platform: 'GBA',
          version: 'แพตช์ไทย v1.0',
          cover: './gba/pokemon-ghost-grey.png',
          date: '2026-12-13T12:20:27.508Z'
        }
      ],
      gbaSource.url,
      profile?.platformMap,
      undefined,
      {
        stripTitleThaiSubtitle: profile?.stripTitleThaiSubtitle,
        extractVersionOnly: profile?.extractVersionOnly,
        coverUrlReplace: gbaSource.coverUrlReplace
      }
    );

    expect(mapped[0].coverUrl).toBe(
      'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/pokemon-ghost-grey.png'
    );
    expect(mapped[0].system).toBe('GBA');
    expect(mapped[0].patchVersion).toBe('v1.0');
  });

  it('merges scanned games sorted newest-first and caps at maxGames', () => {
    const games = [
      { gameTitle: 'Old', system: 'GBA', patchVersion: 'v1.0', coverUrl: '', updatedAtIso: '2026-12-01T00:00:00.000Z' },
      { gameTitle: 'NoDate', system: 'GBA', patchVersion: 'v1.0', coverUrl: '' },
      { gameTitle: 'Newest', system: 'NDS', patchVersion: 'v1.1', coverUrl: '', updatedAtIso: '2026-12-13T12:00:00.000Z' },
      { gameTitle: 'Middle', system: 'PSP', patchVersion: 'v1.0', coverUrl: '', updatedAtIso: '2026-12-10T00:00:00.000Z' }
    ];

    expect(mergeScannedGames(games, 2).map((g) => g.gameTitle)).toEqual(['Newest', 'Middle']);
    expect(mergeScannedGames(games, 0).map((g) => g.gameTitle)).toEqual(['Newest', 'Middle', 'Old', 'NoDate']);
  });

  it('persists selected scan URLs per translator in localStorage and defaults to all', () => {
    localStorage.clear();
    const urls = [
      'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs',
      'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs'
    ];
    expect(service.getSelectedScanUrls('pgk', urls)).toEqual(urls);

    service.saveSelectedScanUrls('pgk', [urls[1]]);
    expect(service.getSelectedScanUrls('pgk', urls)).toEqual([urls[1]]);
    expect(service.getSelectedScanUrls('other', ['https://example.com/a.json'])).toEqual([
      'https://example.com/a.json'
    ]);
  });

  it('maps TabPlae games.json items with title_en, title_th fallback, PS1->PSX, relative cover, and game URL', () => {
    const translator: Translator = { id: 'tp', name: 'แท็บแปล', shortName: 'TabPlae' };
    const profile = service.findTranslatorProfile(translator);

    expect(profile?.scanUrl).toBe('https://tabplae.pages.dev/data/games.json');
    expect(profile?.filterEquals).toEqual({ has_patch: true });

    const mapped = mapDirectCatalogItems(
      [
        {
          id: 'ps1-digimon-world',
          title_en: 'Digimon World',
          title_th: 'ดิจิมอน เวิลด์',
          platform: 'PS1',
          version: 'v1.2',
          cover: '/assets/games/ps1-digimon-world/cover.png'
        },
        {
          id: 'gbc-custom-th',
          title_th: 'เกมไทยล้วน',
          platform: 'GBC',
          version: 'v1.0',
          cover: '/assets/games/gbc-custom-th/cover.png'
        }
      ],
      profile!.scanUrl!,
      profile?.platformMap,
      profile?.patchToolUrlTemplate
    );

    expect(mapped).toEqual([
      {
        gameTitle: 'Digimon World',
        system: 'PSX',
        patchVersion: 'v1.2',
        coverUrl: 'https://tabplae.pages.dev/assets/games/ps1-digimon-world/cover.png',
        patchTool: 'https://tabplae.pages.dev/game/ps1-digimon-world/'
      },
      {
        gameTitle: 'เกมไทยล้วน',
        system: 'GBC',
        patchVersion: 'v1.0',
        coverUrl: 'https://tabplae.pages.dev/assets/games/gbc-custom-th/cover.png',
        patchTool: 'https://tabplae.pages.dev/game/gbc-custom-th/'
      }
    ]);
  });

  it('maps MemoryCardTH site.json items with milestone description, coverUrlReplace, platformMap, and {name} patchTool URL', () => {
    const translator: Translator = { id: 'mcth', name: 'MemoryCardTH', shortName: 'memorycardth' };
    const profile = service.findTranslatorProfile(translator);

    expect(profile?.scanUrl).toBe('https://memorycardth.com/dl/_patch/site.json');
    expect(profile?.sortBy).toBe('updated_at');
    expect(profile?.sortDirection).toBe('desc');

    const mapped = mapDirectCatalogItems(
      [
        {
          name: 'Shaman King Card Game: Chou Senjiryakketsu 3',
          platform: 'PS1',
          version: 'V1.2',
          milestone: '🃏 V1.2 (14 ธ.ค. 2026) คู่แข่งครบ 1,646 คนพูดไทยแล้ว · ถ้วยรางวัล 21 ถ้วย',
          cover: 'covers/shamanking_csr3_gba.jpg',
          updated_at: '2026-12-14 23:53'
        },
        {
          name: 'Tokimeki Memorial',
          platform: 'SNES',
          version: '',
          milestone: '',
          cover: 'covers/tokimeki_snes.jpg'
        },
        {
          name: 'Sakura Wars',
          platform: 'Saturn',
          version: 'V1.0',
          milestone: '',
          cover: 'covers/sakura_ss.jpg'
        },
        {
          name: 'PC Port Game',
          platform: 'PC',
          version: 'V0.9 BETA',
          milestone: 'เบต้าทดสอบ',
          cover: 'covers/pc_port.jpg'
        }
      ],
      profile!.scanUrl!,
      profile?.platformMap,
      profile?.patchToolUrlTemplate,
      {
        coverUrlReplace: profile?.coverUrlReplace
      }
    );

    expect(mapped).toEqual([
      {
        gameTitle: 'Shaman King Card Game: Chou Senjiryakketsu 3',
        system: 'PSX',
        patchVersion: 'V1.2\n🃏 V1.2 (14 ธ.ค. 2026) คู่แข่งครบ 1,646 คนพูดไทยแล้ว - ถ้วยรางวัล 21 ถ้วย',
        coverUrl: 'https://memorycardth.com/dl/covers/shamanking_csr3_gba.jpg',
        patchTool: 'https://memorycardth.com/index.html#/Shaman%20King%20Card%20Game%3A%20Chou%20Senjiryakketsu%203/0',
        updatedAtText: '2026-12-14 23:53',
        updatedAtIso: new Date('2026-12-14 23:53').toISOString()
      },
      {
        gameTitle: 'Tokimeki Memorial',
        system: 'SFC',
        patchVersion: '',
        coverUrl: 'https://memorycardth.com/dl/covers/tokimeki_snes.jpg',
        patchTool: 'https://memorycardth.com/index.html#/Tokimeki%20Memorial/0'
      },
      {
        gameTitle: 'Sakura Wars',
        system: 'SS',
        patchVersion: 'V1.0',
        coverUrl: 'https://memorycardth.com/dl/covers/sakura_ss.jpg',
        patchTool: 'https://memorycardth.com/index.html#/Sakura%20Wars/0'
      },
      {
        gameTitle: 'PC Port Game',
        system: 'PORT',
        patchVersion: 'V0.9 BETA\nเบต้าทดสอบ',
        coverUrl: 'https://memorycardth.com/dl/covers/pc_port.jpg',
        patchTool: 'https://memorycardth.com/index.html#/PC%20Port%20Game/0'
      }
    ]);
  });

  it('detects patchTool mismatch for existing and update cards via hasPatchToolMismatch', () => {
    const cards = diffScannedGames(
      { id: 't1', shortName: 'monster-plae', name: 'Monster Plae' },
      [
        {
          gameTitle: 'Game A',
          system: 'GBA',
          patchVersion: 'v1.0',
          coverUrl: '',
          patchTool: 'https://monster-plae.pages.dev/?game=a'
        },
        {
          gameTitle: 'Game B',
          system: 'GBA',
          patchVersion: 'v2.0',
          coverUrl: '',
          patchTool: 'https://monster-plae.pages.dev/?game=b'
        }
      ],
      [
        {
          id: 'p1',
          updateDate: '2026-01-01T00:00:00.000Z',
          haveUpdateFlag: false,
          patchVersion: 'v1.0',
          playTime: null,
          playTimeFull: null,
          gameTitle: 'Game A',
          system: 'GBA',
          translatorId: 't1',
          translatedBy: 'Monster Plae',
          patchTool: 'https://monster-plae.pages.dev/',
          tags: [],
          coverUrl: '',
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
          patchVersion: 'v1.0',
          playTime: null,
          playTimeFull: null,
          gameTitle: 'Game B',
          system: 'GBA',
          translatorId: 't1',
          translatedBy: 'Monster Plae',
          patchTool: 'https://monster-plae.pages.dev/?game=b',
          tags: [],
          coverUrl: '',
          patchFileUrl: '',
          patchedRomUrl: '',
          referenceText: '',
          referenceUrl: '',
          walkthroughUrl: ''
        }
      ]
    );

    expect(cards[0].kind).toBe('existing');
    expect(cards[0].existingPatchTool).toBe('https://monster-plae.pages.dev/');
    expect(hasPatchToolMismatch(cards[0])).toBeTrue();

    expect(cards[1].kind).toBe('update');
    expect(cards[1].existingPatchTool).toBe('https://monster-plae.pages.dev/?game=b');
    expect(hasPatchToolMismatch(cards[1])).toBeFalse();
  });
});
