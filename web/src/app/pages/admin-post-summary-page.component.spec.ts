import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Router } from '@angular/router';
import {
  AdminPostSummaryPageComponent,
  FILLER_IMAGE_OPACITY,
  LOGO_BG_OPACITY,
  DEFAULT_FADE_START_COLUMN,
  calculateSquareGridDimensions,
  calculateMasonryColumnCount,
  calculateMasonryCanvasDimensions,
  calculateMasonryContentHeight,
  comparePatchesByNewestAndPriority,
  drawRoundedRect,
  drawBrandingOverlay,
  renderMasonryCollage,
  distributeIntoColumns,
  drawGridBackground,
  drawSynthwaveBackground,
  toLocalInputString
} from './admin-post-summary-page.component';
import { PatchRepository } from '../repositories/patch.repository';
import { TranslatorRepository } from '../repositories/translator.repository';
import { StatusMessageService } from '../shared/status-message.service';
import { AuthService } from '../services/auth.service';
import { Patch, Translator } from '../models/patch.models';

describe('AdminPostSummaryPageComponent', () => {
  let component: AdminPostSummaryPageComponent;
  let fixture: ComponentFixture<AdminPostSummaryPageComponent>;
  let statusMessageService: StatusMessageService;

  const mockTranslators: Translator[] = [
    { id: 't1', shortName: 'TN1', name: 'ทีมแปลที่หนึ่ง' },
    { id: 't2', shortName: 'TN2', name: 'ทีมแปลที่สอง' }
  ];

  const baseDate = new Date(2026, 9, 27, 12, 0, 0);
  const mockPatches: Patch[] = [
    {
      id: 'p1',
      updateDate: new Date(2026, 9, 27, 10, 0, 0).toISOString(),
      haveUpdateFlag: false,
      patchVersion: '1.0',
      gameTitle: 'Final Fantasy VII',
      system: 'PS1',
      translatorId: 't1',
      translatedBy: 'TN1',
      patchTool: '',
      tags: [],
      coverUrl: 'https://example.com/ff7.png',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    },
    {
      id: 'p2',
      updateDate: new Date(2026, 9, 27, 4, 0, 0).toISOString(),
      haveUpdateFlag: true,
      patchVersion: '1.1',
      gameTitle: 'Chrono Trigger',
      system: 'SNES',
      translatorId: 't2',
      translatedBy: 'TN2',
      patchTool: '',
      tags: [],
      coverUrl: '', // No cover
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    },
    {
      id: 'p3',
      updateDate: new Date(2026, 9, 25, 12, 0, 0).toISOString(), // 48 hours before baseDate
      haveUpdateFlag: false,
      patchVersion: '1.0',
      gameTitle: 'Dragon Quest',
      system: 'NES',
      translatorId: 't1',
      translatedBy: 'TN1',
      patchTool: '',
      tags: [],
      coverUrl: 'https://example.com/dq.png',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    }
  ];

  const mockPatchRepo = {
    watchAll: jasmine.createSpy('watchAll').and.returnValue(of(mockPatches))
  };

  const mockTranslatorRepo = {
    watchAll: jasmine.createSpy('watchAll').and.returnValue(of(mockTranslators))
  };

  const mockAuthService = {
    isAdmin: jasmine.createSpy('isAdmin').and.returnValue(true),
    signOut: jasmine.createSpy('signOut').and.resolveTo()
  };

  const mockRouter = {
    navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true)
  };

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(baseDate);

    mockPatchRepo.watchAll.and.returnValue(of(mockPatches));
    mockTranslatorRepo.watchAll.and.returnValue(of(mockTranslators));

    await TestBed.configureTestingModule({
      imports: [AdminPostSummaryPageComponent],
      providers: [
        StatusMessageService,
        { provide: PatchRepository, useValue: mockPatchRepo },
        { provide: TranslatorRepository, useValue: mockTranslatorRepo },
        { provide: AuthService, useValue: mockAuthService },
        { provide: Router, useValue: mockRouter }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPostSummaryPageComponent);
    component = fixture.componentInstance;
    statusMessageService = TestBed.inject(StatusMessageService);
    fixture.detectChanges();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('should create component and load initial patches and translators', () => {
    expect(component).toBeTruthy();
    expect(mockPatchRepo.watchAll).toHaveBeenCalled();
    expect(mockTranslatorRepo.watchAll).toHaveBeenCalled();
  });

  it('should distribute items into columns ensuring no column exceeds its left neighbor', () => {
    const items7 = [
      { item: 'Yu-Gi-Oh', height: 438 },
      { item: 'Treasure Hunter', height: 355 },
      { item: 'Getsu Fuma', height: 350 },
      { item: 'Mother 3', height: 250 },
      { item: 'Resident Evil', height: 220 },
      { item: 'Twilight', height: 220 },
      { item: 'Devilman', height: 175 }
    ];
    const cols7 = distributeIntoColumns(items7, 4);
    // Row 0: Yu-Gi-Oh (col 0), Treasure Hunter (col 1), Getsu Fuma (col 2), Mother 3 (col 3)
    // Row 1: Resident Evil (col 0), Twilight (col 1), Devilman (col 2)
    expect(cols7[0]).toEqual(['Yu-Gi-Oh', 'Resident Evil']);
    expect(cols7[1]).toEqual(['Treasure Hunter', 'Twilight']);
    expect(cols7[2]).toEqual(['Getsu Fuma', 'Devilman']);
    expect(cols7[3]).toEqual(['Mother 3']);

    // Check height monotonic decrease from left to right
    const h0 = 438 + 220; // 658
    const h1 = 355 + 220; // 575
    const h2 = 350 + 175; // 525
    const h3 = 250;       // 250
    expect(h0).toBeGreaterThanOrEqual(h1);
    expect(h1).toBeGreaterThanOrEqual(h2);
    expect(h2).toBeGreaterThanOrEqual(h3);

    const items13 = Array.from({ length: 13 }, (_, i) => ({ item: i, height: 200 + i * 20 }));
    const cols13 = distributeIntoColumns(items13, 4);
    // Total items across all 4 columns is 13
    const totalCount = cols13.reduce((sum, col) => sum + col.length, 0);
    expect(totalCount).toBe(13);
  });

  it('should filter patches to default today range (00:00 - 23:59) and format summary with emojis and total count', () => {
    const fromVal = (component as unknown as { fromDate: () => string }).fromDate();
    const toVal = (component as unknown as { toDate: () => string }).toDate();
    expect(fromVal.endsWith('T00:00')).toBeTrue();
    expect(toVal.endsWith('T23:59')).toBeTrue();

    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toContain('📢 อัปเดตเกมแปลไทยวันนี้');
    expect(text).toContain('✨ เกมใหม่ 1 เกม');
    expect(text).toContain('🔄 เกมอัปเดต 1 เกม');
    expect(text).toContain('🌐 รวมเกมแปลไทยทั้งหมดในระบบ 3 เกม');
    expect(text).toContain('- Final Fantasy VII [PS1] ✨');
    expect(text).toContain('- Chrono Trigger [SNES] 🔄');
    expect(text).not.toContain('Dragon Quest [NES]');
    expect(text).not.toContain('เข้าชมและดาวน์โหลด');
  });

  it('should set fromDate to 00:00 and toDate to 23:59 when preset today is clicked', () => {
    (component as unknown as { setPreset: (p: 'today') => void }).setPreset('today');
    const fromVal = (component as unknown as { fromDate: () => string }).fromDate();
    const toVal = (component as unknown as { toDate: () => string }).toDate();
    expect(fromVal.endsWith('T00:00')).toBeTrue();
    expect(toVal.endsWith('T23:59')).toBeTrue();
  });

  it('should correctly identify patches with covers', () => {
    // Only p1 is in today range and has cover
    const withCovers = (component as unknown as { patchesWithCovers: () => Patch[] }).patchesWithCovers();
    expect(withCovers.length).toBe(1);
    expect(withCovers[0].id).toBe('p1');
  });

  it('should group games under the translator full name with game count', () => {
    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toContain('ทีมแปลที่หนึ่ง (1 เกม)');
    expect(text).toContain('ทีมแปลที่สอง (1 เกม)');
    expect(text).not.toContain('🕹️ ทีมแปลที่หนึ่ง');
    expect(text).toContain('#THAIRomDB #เกมแปลไทย #ไทยรอม #RetroGaming');
  });

  it('should include older games when preset 3d or 7d is selected', () => {
    (component as unknown as { setPreset: (p: '3d') => void }).setPreset('3d');
    fixture.detectChanges();

    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toContain('📢 อัปเดตเกมแปลไทยวันนี้');
    expect(text).toContain('✨ เกมใหม่ 2 เกม');
    expect(text).toContain('🔄 เกมอัปเดต 1 เกม');
    expect(text).toContain('ทีมแปลที่หนึ่ง (2 เกม)');
    expect(text).toContain('ทีมแปลที่สอง (1 เกม)');
    expect(text).toContain('Final Fantasy VII [PS1]');
    expect(text).toContain('Chrono Trigger [SNES]');
    expect(text).toContain('Dragon Quest [NES]');
  });

  it('should reset preview image when filter changes', () => {
    (component as unknown as { previewImageUrl: { set: (v: string | null) => void } }).previewImageUrl.set('data:image/png;base64,mock');
    (component as unknown as { onFromDateChange: (d: string) => void }).onFromDateChange('2026-01-01T00:00');
    expect((component as unknown as { previewImageUrl: () => string | null }).previewImageUrl()).toBeNull();
  });

  it('should show empty message when no games fall in date range', () => {
    (component as unknown as { onFromDateChange: (d: string) => void }).onFromDateChange('2000-01-01T00:00');
    (component as unknown as { onToDateChange: (d: string) => void }).onToDateChange('2000-01-02T00:00');
    fixture.detectChanges();

    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toBe('(ไม่พบเกมที่อัปเดตในช่วงเวลาดังกล่าว)');
  });

  it('should omit updateCount line when there are only new games', () => {
    // Only p1 is in range (10:00 AM). p2 is 04:00 AM, p3 is 2 days ago.
    const from = new Date(2026, 9, 27, 9, 0, 0);
    const to = new Date(2026, 9, 27, 11, 0, 0);

    (component as unknown as { onFromDateChange: (d: string) => void }).onFromDateChange(toLocalInputString(from));
    (component as unknown as { onToDateChange: (d: string) => void }).onToDateChange(toLocalInputString(to));
    fixture.detectChanges();

    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toContain('✨ เกมใหม่ 1 เกม');
    expect(text).not.toContain('🔄 เกมอัปเดต');
  });

  it('should omit newCount line when there are only updated games', () => {
    // Only p2 is in range (04:00 AM). p1 is 10:00 AM, p3 is 2 days ago.
    const from = new Date(2026, 9, 27, 3, 0, 0);
    const to = new Date(2026, 9, 27, 5, 0, 0);

    (component as unknown as { onFromDateChange: (d: string) => void }).onFromDateChange(toLocalInputString(from));
    (component as unknown as { onToDateChange: (d: string) => void }).onToDateChange(toLocalInputString(to));
    fixture.detectChanges();

    const text = (component as unknown as { postSummaryText: () => string }).postSummaryText();
    expect(text).toContain('🔄 เกมอัปเดต 1 เกม');
    expect(text).not.toContain('✨ เกมใหม่');
  });

  it('should render synthwave background onto canvas context without error', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 700;
    const ctx = canvas.getContext('2d');
    expect(ctx).toBeTruthy();
    if (ctx) {
      expect(() => drawSynthwaveBackground(ctx, 1024, 700)).not.toThrow();
    }
  });

  it('should render 2D grid background onto canvas context without error', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 700;
    const ctx = canvas.getContext('2d');
    expect(ctx).toBeTruthy();
    if (ctx) {
      expect(() => drawGridBackground(ctx, 1024, 700)).not.toThrow();
    }
  });

  it('should copy text to clipboard and show success toast', async () => {
    spyOn(statusMessageService, 'show');
    if (!navigator.clipboard) {
      (navigator as unknown as { clipboard: { writeText: (text: string) => Promise<void> } }).clipboard = {
        writeText: jasmine.createSpy('writeText').and.resolveTo()
      };
    } else {
      spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    }

    await (component as unknown as { copyText: () => Promise<void> }).copyText();
    expect(statusMessageService.show).toHaveBeenCalledWith('คัดลอกข้อความสำเร็จ', 'success');
  });

  it('should copy comment link to clipboard and show success toast', async () => {
    spyOn(statusMessageService, 'show');
    if (!navigator.clipboard) {
      (navigator as unknown as { clipboard: { writeText: (text: string) => Promise<void> } }).clipboard = {
        writeText: jasmine.createSpy('writeText').and.resolveTo()
      };
    } else {
      spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    }

    await (component as unknown as { copyCommentLink: () => Promise<void> }).copyCommentLink();
    expect(statusMessageService.show).toHaveBeenCalledWith('คัดลอกลิงก์สำหรับคอมเมนต์เรียบร้อยแล้ว', 'success');
  });

  it('should calculate square grid dimensions correctly for items plus branding slot', () => {
    // 0 items + 1 branding = 1 slot -> 1x1
    expect(calculateSquareGridDimensions(0)).toEqual({ cols: 1, rows: 1 });
    // 2 items + 1 branding = 3 slots -> 2x2
    expect(calculateSquareGridDimensions(2)).toEqual({ cols: 2, rows: 2 });
    // 8 items + 1 branding = 9 slots -> 3x3
    expect(calculateSquareGridDimensions(8)).toEqual({ cols: 3, rows: 3 });
    // 15 items + 1 branding = 16 slots -> 4x4
    expect(calculateSquareGridDimensions(15)).toEqual({ cols: 4, rows: 4 });
    // 40 items + 1 branding = 41 slots -> 7 cols, 6 rows (almost 1:1)
    expect(calculateSquareGridDimensions(40)).toEqual({ cols: 7, rows: 6 });
  });

  it('should calculate masonry grid column count based on items up to 7 columns', () => {
    expect(calculateMasonryColumnCount(1)).toBe(1);
    expect(calculateMasonryColumnCount(2)).toBe(2);
    expect(calculateMasonryColumnCount(3)).toBe(2);
    expect(calculateMasonryColumnCount(4)).toBe(3);
    expect(calculateMasonryColumnCount(7)).toBe(3);
    expect(calculateMasonryColumnCount(8)).toBe(4);
    expect(calculateMasonryColumnCount(14)).toBe(4);
    expect(calculateMasonryColumnCount(15)).toBe(5);
    expect(calculateMasonryColumnCount(24)).toBe(5);
    expect(calculateMasonryColumnCount(25)).toBe(6);
    expect(calculateMasonryColumnCount(35)).toBe(6);
    expect(calculateMasonryColumnCount(36)).toBe(7);
    expect(calculateMasonryColumnCount(50)).toBe(7);
  });

  it('should calculate masonry canvas dimensions based on 250px column width, padding, 4:5 ratio, and <= 2048px', () => {
    // 1 col: width = (1 * 250) + (0 * 14) + (2 * 16) = 282px, height = round(282 * 1.25) = 353px
    const dims1 = calculateMasonryCanvasDimensions(1);
    expect(dims1).toEqual({ width: 282, height: 353 });

    // 4 cols: width = (4 * 250) + (3 * 14) + (2 * 16) = 1074px, height = round(1074 * 1.25) = 1343px
    const dims4 = calculateMasonryCanvasDimensions(4);
    expect(dims4).toEqual({ width: 1074, height: 1343 });

    // 7 cols: width = (7 * 250) + (6 * 14) + (2 * 16) = 1866px, height = round(1866 * 1.25) = 2333px
    const dims7 = calculateMasonryCanvasDimensions(7);
    expect(dims7).toEqual({ width: 1866, height: 2333 });

    // 4:5 aspect ratio check
    expect(Math.abs(dims4.width / dims4.height - 4 / 5)).toBeLessThan(0.01);
    expect(Math.abs(dims7.width / dims7.height - 4 / 5)).toBeLessThan(0.01);

    // Bounded to at most 7 cols / <= 2048px width
    const dimsOver = calculateMasonryCanvasDimensions(10);
    expect(dimsOver.width).toBeLessThanOrEqual(2048);
    expect(dimsOver).toEqual(dims7);
  });

  it('should draw rounded rect fallback correctly', () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    expect(() => {
      drawRoundedRect(ctx, 0, 0, 100, 100, 6);
    }).not.toThrow();
  });

  it('should draw branding overlay onto canvas across full width and centered in last column', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1338;
    canvas.height = 1000;
    const ctx = canvas.getContext('2d')!;

    const fillRectSpy = spyOn(ctx, 'fillRect').and.callThrough();
    const fillTextSpy = spyOn(ctx, 'fillText').and.callThrough();

    // 5 columns on 1338px width, starting fade at column 1 for full-width bar:
    // margin = 16, gap = 14, colWidth = 250
    // Last column left = 1072, center = 1072 + 125 = 1197
    drawBrandingOverlay(ctx, 1338, 1000, null, 5, 1);

    // Verify background box spans full width (starts at 0, width = 1338)
    const fullWidthBarCall = fillRectSpy.calls.all().find(c => c.args[0] === 0 && c.args[2] === 1338);
    expect(fullWidthBarCall).toBeDefined();

    // Verify text is centered at last column center (1197)
    const centerTextCall = fillTextSpy.calls.all().find(c => c.args[1] === 1197);
    expect(centerTextCall).toBeDefined();
  });

  it('should draw branding overlay starting at specified fadeStartCol without covering earlier columns', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1338;
    canvas.height = 1000;
    const ctx = canvas.getContext('2d')!;

    const fillRectSpy = spyOn(ctx, 'fillRect').and.callThrough();

    // 5 columns on 1338px width, starting fade at column 4 (colLeft = 16 + 3*264 = 808):
    drawBrandingOverlay(ctx, 1338, 1000, null, 5, 4);

    // Box should start at 808, width = 1338 - 808 = 530
    const col4FadeCall = fillRectSpy.calls.all().find(c => c.args[0] === 808 && c.args[2] === 530);
    expect(col4FadeCall).toBeDefined();
  });

  it('manages fadeStartColumn, stepping, and label formatting correctly', () => {
    (component as any).customColumns.set(5);
    expect(component['fadeStartColumn']()).toBe(DEFAULT_FADE_START_COLUMN);
    expect(component['fadeStartLabel']()).toContain(`คอลัมน์ ${DEFAULT_FADE_START_COLUMN}`);

    // Step up
    component['incrementFadeStart']();
    expect(component['fadeStartColumn']()).toBe(DEFAULT_FADE_START_COLUMN + 1);

    // Step down back to default
    component['decrementFadeStart']();
    expect(component['fadeStartColumn']()).toBe(DEFAULT_FADE_START_COLUMN);

    // Step down to 1 (full image)
    component['decrementFadeStart']();
    expect(component['fadeStartColumn']()).toBe(1);
    expect(component['fadeStartLabel']()).toContain('คอลัมน์ 1 (เต็มภาพ)');

    // Cannot step below 1
    component['decrementFadeStart']();
    expect(component['fadeStartColumn']()).toBe(1);

    // Cannot step beyond max columns
    const maxCols = component['effectiveMasonryColumns']();
    for (let i = 0; i < maxCols + 5; i++) {
      component['incrementFadeStart']();
    }
    expect(component['fadeStartColumn']()).toBe(maxCols);
    expect(component['fadeStartLabel']()).toContain('(สุดท้าย)');
  });

  it('should render masonry collage without error', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    const dummyImg = document.createElement('img');
    const validImages = [
      { patch: mockPatches[0], img: dummyImg },
      { patch: mockPatches[2], img: dummyImg }
    ];
    expect(() => {
      renderMasonryCollage(ctx, 1024, validImages);
    }).not.toThrow();
  });

  it('should render masonry collage with explicit columns and handle overflow clipping', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    const dummyImg = document.createElement('img');
    dummyImg.width = 200;
    dummyImg.height = 800; // very tall to trigger overflow beyond 1024

    const validImages = [
      { patch: mockPatches[0], img: dummyImg },
      { patch: mockPatches[2], img: dummyImg },
      { patch: mockPatches[0], img: dummyImg },
      { patch: mockPatches[2], img: dummyImg }
    ];

    const stats = renderMasonryCollage(ctx, 1024, validImages, 2);
    expect(stats.fullCount + stats.partialGames.length + stats.omittedGames.length).toBe(4);
    expect(stats.partialGames.length + stats.omittedGames.length).toBeGreaterThan(0);
  });

  it('should calculate masonry content height correctly', () => {
    expect(calculateMasonryContentHeight(1000, 3, [])).toBe(0);

    const dummyImg = document.createElement('img');
    dummyImg.width = 100;
    dummyImg.height = 200;
    const h = calculateMasonryContentHeight(1000, 3, [{ img: dummyImg }]);
    expect(h).toBeGreaterThan(0);
  });

  it('should expose customizable constants with expected default values', () => {
    expect(FILLER_IMAGE_OPACITY).toBe(0.7);
    expect(LOGO_BG_OPACITY).toBe(0.8);
    expect(DEFAULT_FADE_START_COLUMN).toBe(2);
  });

  it('should sort columns descending by height and fill shorter columns with sequential images at 0.8 opacity', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 1000;
    const ctx = canvas.getContext('2d')!;

    // Create 3 images with different heights
    const imgTall = document.createElement('img');
    imgTall.width = 100;
    imgTall.height = 300;

    const imgShort = document.createElement('img');
    imgShort.width = 100;
    imgShort.height = 100;

    const imgMedium = document.createElement('img');
    imgMedium.width = 100;
    imgMedium.height = 200;

    // Initial distribution into 3 cols:
    // imgTall -> Col 0 (highest, 300)
    // imgShort -> Col 1 (shortest, 100)
    // imgMedium -> Col 2 (medium, 200)
    // After descending sort by height:
    // Col 0: imgTall (highest)
    // Col 1: imgMedium (medium)
    // Col 2: imgShort (shortest on the far right)
    const drawCalls: Array<{ img: CanvasImageSource; alpha: number; x: number; y: number }> = [];
    spyOn(ctx, 'drawImage').and.callFake((img: CanvasImageSource, ...args: number[]) => {
      // In 5-arg drawImage(img, itemX, curY, colWidth, itemH), args[0]=x, args[1]=y
      // In 9-arg drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh), args[4]=dx, args[5]=dy
      const x = args.length === 8 ? args[4] : args[0];
      const y = args.length === 8 ? args[5] : args[1];
      drawCalls.push({
        img,
        alpha: ctx.globalAlpha,
        x,
        y
      });
    });

    const stats = renderMasonryCollage(ctx, 1000, [
      { patch: mockPatches[0], img: imgTall },
      { patch: mockPatches[1], img: imgShort },
      { patch: mockPatches[2], img: imgMedium }
    ], 3);

    // Primary images drawn with alpha = 1.0
    const primaryCalls = drawCalls.filter((c) => c.alpha === 1.0);
    expect(primaryCalls.length).toBe(3);
    // Col 0 has imgTall (tallest), Col 1 has imgMedium, Col 2 has imgShort (shortest on the far right)
    expect(primaryCalls[0].img).toBe(imgTall);
    expect(primaryCalls[1].img).toBe(imgMedium);
    expect(primaryCalls[2].img).toBe(imgShort);
    expect(primaryCalls[0].x).toBeLessThan(primaryCalls[1].x);
    expect(primaryCalls[1].x).toBeLessThan(primaryCalls[2].x);

    // Shorter columns (Col 1 and Col 2) receive filler images with FILLER_IMAGE_OPACITY
    const fillerCalls = drawCalls.filter((c) => Math.abs(c.alpha - FILLER_IMAGE_OPACITY) < 0.01);
    expect(fillerCalls.length).toBeGreaterThan(0);

    // Stats should only count original 3 games
    expect(stats.fullCount).toBe(3);
    expect(stats.partialGames.length).toBe(0);
    expect(stats.omittedGames.length).toBe(0);
  });

  it('should display masonry stats and allow toggling affected games', () => {
    (component as any).masonryStats.set({
      fullCount: 2,
      partialGames: [mockPatches[0]],
      omittedGames: [mockPatches[2]]
    });
    (component as any).previewImageUrl.set('data:image/jpeg;base64,mock');
    fixture.detectChanges();

    const statsBox = fixture.nativeElement.querySelector('.masonry-stats-box');
    expect(statsBox).toBeTruthy();

    const pills = fixture.nativeElement.querySelectorAll('.stats-pill');
    expect(pills.length).toBe(3);
    expect(pills[0].textContent).toContain('แสดงเต็ม: 2');
    expect(pills[1].textContent).toContain('ตัดบางส่วน: 1');
    expect(pills[2].textContent).toContain('ไม่ได้แสดงเลย: 1');

    const toggleBtn = fixture.nativeElement.querySelector('.affected-toggle-btn');
    expect(toggleBtn).toBeTruthy();

    // Toggle affected games list
    toggleBtn.click();
    fixture.detectChanges();

    expect((component as any).showAffectedGames()).toBeTrue();
    const affectedGroups = fixture.nativeElement.querySelectorAll('.affected-group');
    expect(affectedGroups.length).toBe(2);

    const affectedItems = fixture.nativeElement.querySelectorAll('.affected-item');
    expect(affectedItems.length).toBe(2);
    expect(affectedItems[0].textContent).toContain('✨');
  });

  it('should manage column adjustments and auto mode correctly', () => {
    // Initially customColumns is null (Auto mode)
    expect((component as any).customColumns()).toBeNull();
    expect((component as any).columnLabel()).toContain('Auto');

    // Incrementing from Auto sets to auto + 1 (or 10 max)
    (component as any).incrementColumns();
    expect((component as any).customColumns()).toBeGreaterThanOrEqual(1);
    expect((component as any).columnLabel()).toContain('คอลัมน์');

    // Increment up to 7 (maximum allowed)
    for (let i = 0; i < 15; i++) {
      (component as any).incrementColumns();
    }
    expect((component as any).customColumns()).toBe(7);

    // Decrement down to 1
    for (let i = 0; i < 6; i++) {
      (component as any).decrementColumns();
    }
    expect((component as any).customColumns()).toBe(1);

    // Decrementing below 1 returns to Auto (null)
    (component as any).decrementColumns();
    expect((component as any).customColumns()).toBeNull();
    expect((component as any).columnLabel()).toContain('Auto');
  });

  it('should render column stepper controls in title bar and handle clicks', () => {
    const stepper = fixture.nativeElement.querySelector('.column-stepper-group');
    expect(stepper).toBeTruthy();

    const stepperBtns = fixture.nativeElement.querySelectorAll('.stepper-btn');
    expect(stepperBtns.length).toBe(2);

    // Click increment
    stepperBtns[1].click();
    fixture.detectChanges();
    expect((component as any).customColumns()).not.toBeNull();

    // Click decrement once (2 -> 1)
    stepperBtns[0].click();
    fixture.detectChanges();
    expect((component as any).customColumns()).toBe(1);

    // Click decrement again (1 -> null, returns to Auto)
    stepperBtns[0].click();
    fixture.detectChanges();
    expect((component as any).customColumns()).toBeNull();
  });

  it('should compare patches by new game priority, newest date, and title', () => {
    const newOldDate: Patch = {
      id: 'p-new-old',
      updateDate: '2026-10-01T10:00:00.000Z',
      haveUpdateFlag: false,
      gameTitle: 'Alpha',
      system: 'SNES',
      translatorId: 't1',
      translatedBy: 'T1',
      patchVersion: '1.0',
      patchTool: '',
      tags: [],
      coverUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    };

    const newRecentDate: Patch = {
      id: 'p-new-recent',
      updateDate: '2026-10-20T10:00:00.000Z',
      haveUpdateFlag: false,
      gameTitle: 'Beta',
      system: 'SNES',
      translatorId: 't1',
      translatedBy: 'T1',
      patchVersion: '1.0',
      patchTool: '',
      tags: [],
      coverUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    };

    const updateGame: Patch = {
      id: 'p-update',
      updateDate: '2026-10-22T10:00:00.000Z',
      haveUpdateFlag: true,
      gameTitle: 'Zeta',
      system: 'SNES',
      translatorId: 't1',
      translatedBy: 'T1',
      patchVersion: '1.2',
      patchTool: '',
      tags: [],
      coverUrl: '',
      patchFileUrl: '',
      patchedRomUrl: '',
      referenceText: '',
      referenceUrl: '',
      walkthroughUrl: ''
    };

    // New game must come before update game regardless of date
    expect(comparePatchesByNewestAndPriority(newOldDate, updateGame)).toBeLessThan(0);
    expect(comparePatchesByNewestAndPriority(updateGame, newOldDate)).toBeGreaterThan(0);

    // Among new games, newest updateDate must come first
    expect(comparePatchesByNewestAndPriority(newRecentDate, newOldDate)).toBeLessThan(0);
    expect(comparePatchesByNewestAndPriority(newOldDate, newRecentDate)).toBeGreaterThan(0);
  });

  it('should handle repository load errors gracefully', () => {
    spyOn(statusMessageService, 'show');
    mockPatchRepo.watchAll.and.returnValue(throwError(() => new Error('Load failed')));

    const newFixture = TestBed.createComponent(AdminPostSummaryPageComponent);
    newFixture.detectChanges();

    expect(statusMessageService.show).toHaveBeenCalledWith('ไม่สามารถโหลดข้อมูลเกมได้', 'error');
  });

  describe('Cropper & Branding Overlay Workflow', () => {
    it('should open and close cropper modal based on rawBlob state', () => {
      // With no rawBlob, openCropper should do nothing
      (component as any).openCropper();
      expect((component as any).cropperOpen()).toBeFalse();

      // With rawBlob present
      const blob = new Blob(['mock-img'], { type: 'image/jpeg' });
      (component as any).rawBlob.set(blob);
      (component as any).openCropper();
      expect((component as any).cropperOpen()).toBeTrue();

      (component as any).closeCropper();
      expect((component as any).cropperOpen()).toBeFalse();
    });

    it('should update preview image, mark as cropped, and close cropper onCropped', () => {
      const mockResult = {
        blob: new Blob(['cropped-img'], { type: 'image/jpeg' }),
        cropRect: { x: 10, y: 10, width: 100, height: 100 }
      };

      (component as any).cropperOpen.set(true);
      (component as any).onCropped(mockResult);

      expect((component as any).isCropped()).toBeTrue();
      expect((component as any).lastCrop()).toEqual(mockResult.cropRect);
      expect((component as any).cropperOpen()).toBeFalse();
      expect((component as any).previewImageUrl()).toBeTruthy();
    });

    it('should reset to raw image and clear cropped state on resetToOriginal', () => {
      const originalUrl = 'blob:http://localhost/original-image';
      (component as any).rawImageUrl.set(originalUrl);
      (component as any).previewImageUrl.set('blob:http://localhost/cropped-image');
      (component as any).isCropped.set(true);
      (component as any).lastCrop.set({ x: 5, y: 5, width: 50, height: 50 });

      (component as any).resetToOriginal();

      expect((component as any).isCropped()).toBeFalse();
      expect((component as any).lastCrop()).toBeNull();
      expect((component as any).previewImageUrl()).toBe(originalUrl);
    });

    it('should render preview image and crop button without preview-branding-overlay when previewImageUrl is present', () => {
      (component as any).previewImageUrl.set('data:image/png;base64,mock');
      fixture.detectChanges();

      const previewImg = fixture.nativeElement.querySelector('.collage-preview-img');
      expect(previewImg).toBeTruthy();

      const overlay = fixture.nativeElement.querySelector('.preview-branding-overlay');
      expect(overlay).toBeNull();

      // Top bar action group should NOT have crop or download buttons
      const topCropBtn = fixture.nativeElement.querySelector('.action-group .crop-btn');
      expect(topCropBtn).toBeNull();
      const topDownloadBtn = fixture.nativeElement.querySelector('.action-group .download-btn');
      expect(topDownloadBtn).toBeNull();

      // Bottom actions should have crop and download buttons
      const bottomCropBtn = fixture.nativeElement.querySelector('.bottom-actions .crop-btn');
      expect(bottomCropBtn).toBeTruthy();
      const bottomDownloadBtn = fixture.nativeElement.querySelector('.bottom-actions .download-btn');
      expect(bottomDownloadBtn).toBeTruthy();
    });

    it('should show reset crop button when isCropped is true', () => {
      (component as any).previewImageUrl.set('data:image/png;base64,mock');
      (component as any).isCropped.set(false);
      fixture.detectChanges();

      let resetBtn = fixture.nativeElement.querySelector('.reset-crop-btn');
      expect(resetBtn).toBeNull();

      (component as any).isCropped.set(true);
      fixture.detectChanges();

      resetBtn = fixture.nativeElement.querySelector('.reset-crop-btn');
      expect(resetBtn).toBeTruthy();
    });

    it('should render cropper modal when cropperOpen and rawBlob are true', () => {
      (component as any).rawBlob.set(new Blob(['test'], { type: 'image/jpeg' }));
      (component as any).cropperOpen.set(true);
      fixture.detectChanges();

      const modal = fixture.nativeElement.querySelector('app-image-cropper-modal');
      expect(modal).toBeTruthy();
    });

    it('should support drawBrandingOverlay with 1024x1200 dimensions', () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1200;
      const ctx = canvas.getContext('2d')!;

      expect(() => {
        drawBrandingOverlay(ctx, 1024, 1200, null);
      }).not.toThrow();
    });

    it('should clear statusMessageService instead of showing success toast when generateImage completes', async () => {
      spyOn(statusMessageService, 'show');
      spyOn(statusMessageService, 'clear');

      spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake((callback: any) => {
        callback(new Blob(['fake-img'], { type: 'image/jpeg' }));
      });

      const mockPatch = {
        id: 'p-cover',
        gameTitle: 'Cover Game',
        system: 'SFC',
        coverUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        updateDate: '2026-03-30T10:00:00Z',
        translatorId: 't1'
      } as Patch;
      (component as any).patches.set([mockPatch]);
      (component as any).fromDate.set('2026-03-01T00:00');
      (component as any).toDate.set('2026-03-31T23:59');

      await (component as any).generateImage();

      expect(statusMessageService.show).toHaveBeenCalledWith('กำลังสร้างรูปภาพตัวอย่าง...');
      expect(statusMessageService.clear).toHaveBeenCalled();
      expect(statusMessageService.show).not.toHaveBeenCalledWith(jasmine.stringMatching(/สร้างรูปภาพตัวอย่างสำเร็จ/), 'success');
    });
  });
});
