import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PatchCardListComponent } from './patch-card-list.component';
import { StatusMessageService } from '../shared/status-message.service';
import { GameLibraryService } from '../services/game-library.service';
import { BrowseGridModeService } from '../services/browse-grid-mode.service';
import { ImageProcessorService } from '../services/image-processor.service';
import { Patch } from '../models/patch.models';

describe('PatchCardListComponent', () => {
  let component: PatchCardListComponent;
  let fixture: ComponentFixture<PatchCardListComponent>;
  let gridModeService: BrowseGridModeService;

  const basePatch: Patch = {
    id: 'patch-1',
    gameTitle: 'Dragon Quest V',
    system: 'SFC',
    patchVersion: '',
    translatedBy: 'Team Thai',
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
  };

  beforeEach(async () => {
    window.localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [PatchCardListComponent],
      providers: [
        provideRouter([]),
        {
          provide: StatusMessageService,
          useValue: { show: jasmine.createSpy('show') }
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

    fixture = TestBed.createComponent(PatchCardListComponent);
    component = fixture.componentInstance;
    gridModeService = TestBed.inject(BrowseGridModeService);
    gridModeService.setGridMode(false);
  });

  afterEach(() => {
    window.localStorage.clear();
    gridModeService.setGridMode(false);
  });

  it('renders single line patch version as plain text without link', () => {
    component.patches = [{ ...basePatch, patchVersion: 'v1.0' }];
    fixture.detectChanges();

    const versionEl = fixture.nativeElement.querySelector('.patch-card__version');
    const linkEl = fixture.nativeElement.querySelector('.patch-card__version-link');
    const textEl = fixture.nativeElement.querySelector('.patch-card__version-text');

    expect(versionEl).not.toBeNull();
    expect(linkEl).toBeNull();
    expect(textEl?.textContent?.trim()).toBe('v1.0');
    expect(versionEl?.textContent?.trim()).toBe('เวอร์ชัน: v1.0');
  });

  it('renders only the first row as a link when patch version is multiline, and opens modal on click', () => {
    const multilineVersion = 'v1.05\n- แก้แปลผิดบริบทใน true pacifist route\n- แก้ softlock\n- แก้การตั้งค่าจอย';
    component.patches = [{ ...basePatch, patchVersion: multilineVersion }];
    fixture.detectChanges();

    const versionEl = fixture.nativeElement.querySelector('.patch-card__version');
    const linkEl = fixture.nativeElement.querySelector('.patch-card__version-link') as HTMLButtonElement | null;
    expect(versionEl).not.toBeNull();
    expect(linkEl).not.toBeNull();
    expect(linkEl?.textContent?.trim()).toBe('v1.05');

    // Subsequent lines should NOT be rendered in the card
    expect(versionEl.textContent).not.toContain('- แก้แปลผิดบริบท');

    // Modal is initially not rendered
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();

    // Click link to open modal
    linkEl?.click();
    fixture.detectChanges();

    const modal = fixture.nativeElement.querySelector('.patch-version-dialog');
    expect(modal).not.toBeNull();
    const titleEl = modal.querySelector('.patch-version-dialog__title');
    expect(titleEl?.textContent?.trim()).toBe('Dragon Quest V');
    const labelEl = modal.querySelector('.patch-version-dialog__label');
    expect(labelEl?.textContent?.trim()).toBe('รายละเอียดเวอร์ชัน:');

    const contentEl = modal.querySelector('.patch-version-dialog__text');
    expect(contentEl?.textContent).toContain('v1.05');
    expect(contentEl?.textContent).toContain('- แก้แปลผิดบริบทใน true pacifist route');

    // Close modal via close button
    const closeBtn = modal.querySelector('.patch-version-dialog__footer button') as HTMLButtonElement | null;
    closeBtn?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();
  });

  it('closes version modal on backdrop click and on escape key', () => {
    const multilineVersion = 'v1.05\n- update note';
    component.patches = [{ ...basePatch, patchVersion: multilineVersion }];
    fixture.detectChanges();

    const linkEl = fixture.nativeElement.querySelector('.patch-card__version-link') as HTMLButtonElement | null;
    linkEl?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).not.toBeNull();

    // Close on backdrop click
    const backdrop = fixture.nativeElement.querySelector('.patch-version-backdrop') as HTMLElement | null;
    backdrop?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();

    // Reopen and close via escape key
    linkEl?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();
  });

  it('does not render patch-card__version when patchVersion is empty', () => {
    component.patches = [{ ...basePatch, patchVersion: '' }];
    fixture.detectChanges();

    const versionEl = fixture.nativeElement.querySelector('.patch-card__version');
    expect(versionEl).toBeNull();
  });

  it('renders playTime when specified and greater than 0', () => {
    component.patches = [{ ...basePatch, playTime: 0.5 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: 0.5 ชั่วโมง');
  });

  it('renders playTime and playTimeFull range when both are specified and greater than 0', () => {
    component.patches = [{ ...basePatch, playTime: 15, playTimeFull: 25.5 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: 15 - 25.5 ชั่วโมง');
  });

  it('renders single value when playTime and playTimeFull are equal', () => {
    component.patches = [{ ...basePatch, playTime: 11, playTimeFull: 11 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: 11 ชั่วโมง');
    expect(descEl?.textContent).not.toContain('11 - 11');
  });

  it('renders only playTimeFull when playTime is null', () => {
    component.patches = [{ ...basePatch, playTime: null, playTimeFull: 30 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: 30 ชั่วโมง');
  });

  it('renders "ไม่มีข้อมูล" when playTime is 0', () => {
    component.patches = [{ ...basePatch, playTime: 0 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: ไม่มีข้อมูล');
  });

  it('renders "ไม่มีข้อมูล" when playTime is 0 even if playTimeFull is specified', () => {
    component.patches = [{ ...basePatch, playTime: 0, playTimeFull: 20 }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).toContain('เวลาเล่นจบ: ไม่มีข้อมูล');
  });

  it('does not render playTime when playTime and playTimeFull are null', () => {
    component.patches = [{ ...basePatch, playTime: null, playTimeFull: null }];
    fixture.detectChanges();

    const descEl = fixture.nativeElement.querySelector('.patch-card__description');
    expect(descEl?.textContent).not.toContain('เวลาเล่นจบ:');
  });

  it('renders card labels with patch-card__label class', () => {
    component.patches = [{ ...basePatch, patchVersion: 'v1.0', playTime: 10 }];
    fixture.detectChanges();

    const labels = Array.from(fixture.nativeElement.querySelectorAll('.patch-card__label'))
      .map((el: any) => el.textContent?.trim());
    expect(labels).toContain('โดย:');
    expect(labels).toContain('ระบบ:');
    expect(labels).toContain('เวอร์ชัน:');
    expect(labels).toContain('เวลาเล่นจบ:');
    expect(labels).toContain('เพิ่มเมื่อ:');
  });

  it('renders download links with label and download-list structure', () => {
    component.patches = [{
      ...basePatch,
      coverUrl: 'http://example.com/cover.png',
      patchFileUrl: 'http://example.com/patch.zip',
      referenceUrl: 'http://example.com/source'
    }];
    fixture.detectChanges();

    const linksContainer = fixture.nativeElement.querySelector('.patch-card__links');
    expect(linksContainer).not.toBeNull();

    const label = linksContainer.querySelector('.patch-card__links-label');
    expect(label).not.toBeNull();
    expect(label.textContent.trim()).toBe('ลิ้ง:');

    const downloadList = linksContainer.querySelector('.patch-card__download-list');
    expect(downloadList).not.toBeNull();

    const anchors = downloadList.querySelectorAll('a');
    expect(anchors.length).toBe(3);
    const linkTexts = Array.from(anchors).map((a: any) => a.textContent.trim());
    expect(linkTexts).toContain('ภาพปก');
    expect(linkTexts).toContain('Patch');
    expect(linkTexts).toContain('ที่มา');
  });

  it('converts webp cover to png on downloadCover', async () => {
    const imageProcessor = TestBed.inject(ImageProcessorService);
    const mockWebpBlob = new Blob(['fake-webp'], { type: 'image/webp' });
    const mockPngBlob = new Blob(['fake-png'], { type: 'image/png' });
    spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response(mockWebpBlob)));
    spyOn(imageProcessor, 'convertToPng').and.returnValue(Promise.resolve(mockPngBlob));
    const createUrlSpy = spyOn(URL, 'createObjectURL').and.returnValue('blob:http://example.com/mock-blob');
    const revokeUrlSpy = spyOn(URL, 'revokeObjectURL');

    const patch: Patch = {
      ...basePatch,
      coverUrl: 'http://example.com/cover.webp'
    };
    const event = new MouseEvent('click');
    spyOn(event, 'preventDefault');

    await (component as any).downloadCover(event, patch);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(window.fetch).toHaveBeenCalledWith('http://example.com/cover.webp?download=1');
    expect(imageProcessor.convertToPng).toHaveBeenCalledWith(mockWebpBlob);
    expect(createUrlSpy).toHaveBeenCalledWith(mockPngBlob);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:http://example.com/mock-blob');
  });

  it('does not transcode if cover is already png on downloadCover', async () => {
    const imageProcessor = TestBed.inject(ImageProcessorService);
    const mockPngBlob = new Blob(['fake-png'], { type: 'image/png' });
    spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response(mockPngBlob)));
    spyOn(imageProcessor, 'convertToPng');
    spyOn(URL, 'createObjectURL').and.returnValue('blob:http://example.com/mock-blob');
    spyOn(URL, 'revokeObjectURL');

    const patch: Patch = {
      ...basePatch,
      coverUrl: 'http://example.com/cover.png'
    };
    const event = new MouseEvent('click');

    await (component as any).downloadCover(event, patch);

    expect(imageProcessor.convertToPng).not.toHaveBeenCalled();
  });

  it('falls back to window.open if downloadCover fetch fails', async () => {
    spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('Network error')));
    const openSpy = spyOn(window, 'open');

    const patch: Patch = {
      ...basePatch,
      coverUrl: 'http://example.com/cover.webp'
    };
    const event = new MouseEvent('click');

    await (component as any).downloadCover(event, patch);

    expect(openSpy).toHaveBeenCalledWith('http://example.com/cover.webp', '_blank', 'noopener,noreferrer');
  });

  it('renders tags row inside patch-card__description', () => {
    component.tags = [{ id: 'tag-1', name: 'RPG', slug: 'rpg' }];
    component.patches = [{
      ...basePatch,
      tags: ['tag-1']
    }];
    fixture.detectChanges();

    const desc = fixture.nativeElement.querySelector('.patch-card__description');
    expect(desc).not.toBeNull();

    const tagsRow = desc.querySelector('.patch-card__tags-row');
    expect(tagsRow).not.toBeNull();

    const tagLabel = tagsRow.querySelector('.patch-card__tags-label');
    expect(tagLabel?.textContent?.trim()).toBe('แท็ก:');

    const tagLinks = tagsRow.querySelectorAll('a');
    expect(tagLinks.length).toBe(1);
    expect(tagLinks[0].textContent.trim()).toBe('RPG');
  });

  it('renders actions row as overlay inside patch-cover-wrap at top of cover image', () => {
    component.canEdit = true;
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: true
    }];
    fixture.detectChanges();

    const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap');
    expect(coverWrap).not.toBeNull();

    const coverImage = coverWrap.querySelector('.patch-cover-image');
    expect(coverImage).not.toBeNull();

    const actionsRow = coverWrap.querySelector('.patch-card__actions-row');
    expect(actionsRow).not.toBeNull();
    expect(actionsRow.parentElement).toBe(coverWrap);

    const editBtn = actionsRow.querySelector('a.btn-primary');
    expect(editBtn).not.toBeNull();

    const libraryBtn = actionsRow.querySelector('button.button');
    expect(libraryBtn).not.toBeNull();

    const heading = fixture.nativeElement.querySelector('.patch-card__title');
    expect(heading).not.toBeNull();
    expect(heading.querySelector('.patch-card__actions-row')).toBeNull();
  });

  it('renders badge after game title in heading as inline flow', () => {
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: true
    }];
    fixture.detectChanges();

    const heading = fixture.nativeElement.querySelector('.patch-card__title');
    expect(heading).not.toBeNull();

    const badge = heading.querySelector('.game-badge');
    const title = heading.querySelector('.patch-card__title-text');
    expect(badge).not.toBeNull();
    expect(title).not.toBeNull();
    expect(title.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders update cover badge inside patch-cover-frame when haveUpdateFlag is true', () => {
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: true
    }];
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('.patch-cover-frame');
    expect(frame).not.toBeNull();
    const coverBadge = frame.querySelector('.patch-card__cover-badge.update-game-badge');
    expect(coverBadge).not.toBeNull();
    expect(coverBadge.querySelector('img[src="assets/images/update.gif"]')).not.toBeNull();
  });

  it('renders new cover badge inside patch-cover-frame when isNewGame is true', () => {
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: false,
      updateDate: new Date().toISOString()
    }];
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('.patch-cover-frame');
    expect(frame).not.toBeNull();
    const coverBadge = frame.querySelector('.patch-card__cover-badge.new-game-badge');
    expect(coverBadge).not.toBeNull();
    expect(coverBadge.querySelector('img[src="assets/images/new.gif"]')).not.toBeNull();
  });

  it('does not render cover badge when game is neither updated nor new', () => {
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: false,
      updateDate: '2020-01-01T00:00:00.000Z'
    }];
    fixture.detectChanges();

    const frame = fixture.nativeElement.querySelector('.patch-cover-frame');
    expect(frame).not.toBeNull();
    const coverBadge = frame.querySelector('.patch-card__cover-badge');
    expect(coverBadge).toBeNull();
  });

  it('opens and closes detail modal via openDetailModal and closeDetailModal', () => {
    component.patches = [basePatch];
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).toBeNull();

    component.openDetailModal(basePatch);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('.patch-card__title-text')?.textContent).toContain(basePatch.gameTitle);
    expect(dialog.querySelector('.patch-detail-dialog__close-btn')).not.toBeNull();

    // Escape closes detail modal
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).toBeNull();
  });

  it('renders description and download links inside detail modal', () => {
    component.patches = [{
      ...basePatch,
      coverUrl: 'http://example.com/cover.png'
    }];
    component.openDetailModal(component.patches[0]);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();

    const modalDesc = dialog.querySelector('.patch-card__description');
    expect(modalDesc).not.toBeNull();

    const modalLinks = dialog.querySelector('.patch-card__links');
    expect(modalLinks).not.toBeNull();
    expect(modalLinks.querySelector('.patch-card__links-label')).not.toBeNull();
    expect(modalLinks.querySelector('.patch-card__download-list')).not.toBeNull();
  });

  it('does not render mobile-by line inside detail modal', () => {
    component.patches = [{
      ...basePatch,
      translatedBy: 'Happy2You'
    }];
    component.openDetailModal(component.patches[0]);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('.patch-card__mobile-by')).toBeNull();
    expect(dialog.querySelector('.patch-card__cover-system-badge')).toBeNull();
  });

  it('does not render game-badge inside detail modal even when patch has update or is new', () => {
    component.patches = [{
      ...basePatch,
      haveUpdateFlag: true,
      updateDate: new Date().toISOString()
    }];
    component.openDetailModal(component.patches[0]);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('.game-badge')).toBeNull();
  });

  it('renders actions under cover column and topbar close button inside detail modal', () => {
    component.patches = [basePatch];
    component.canEdit = true;
    component.openDetailModal(basePatch);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();

    // Actions under cover column for desktop mode
    const coverActions = dialog.querySelector('.patch-cover-col .patch-card__desktop-actions');
    expect(coverActions).not.toBeNull();

    const coverEditBtn = coverActions.querySelector('a.button.btn-primary.patch-card__action-btn');
    expect(coverEditBtn).not.toBeNull();
    expect(coverEditBtn.getAttribute('title')).toBe('แก้ไข');

    const coverLibraryBtn = coverActions.querySelector('button.button.patch-card__action-btn');
    expect(coverLibraryBtn).not.toBeNull();
    expect(coverLibraryBtn.getAttribute('title')).toBe('เก็บเข้าคลัง');

    // Topbar actions for mobile fallback and close button
    const topbar = dialog.querySelector('.patch-detail-dialog__topbar');
    expect(topbar).not.toBeNull();

    const topbarActions = topbar.querySelector('.patch-detail-dialog__actions');
    expect(topbarActions).not.toBeNull();

    const closeBtn = topbar.querySelector('.patch-detail-dialog__close-btn');
    expect(closeBtn).not.toBeNull();
  });

  it('renders only library button in dialog topbar actions when canEdit is false', () => {
    component.patches = [basePatch];
    component.canEdit = false;
    component.openDetailModal(basePatch);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    const actions = dialog.querySelector('.patch-detail-dialog__actions');
    expect(actions).not.toBeNull();

    const editBtn = actions.querySelector('a.button.btn-primary.patch-card__action-btn');
    expect(editBtn).toBeNull();

    const libraryBtn = actions.querySelector('button.button.patch-card__action-btn');
    expect(libraryBtn).not.toBeNull();
  });

  it('renders actions under cover column for desktop mode', () => {
    component.patches = [basePatch];
    component.canEdit = true;
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.patch-card');
    expect(card).not.toBeNull();

    const actions = card.querySelector('.patch-cover-col .patch-card__desktop-actions');
    expect(actions).not.toBeNull();

    const editBtn = actions.querySelector('a.patch-card__action-btn--edit');
    expect(editBtn).not.toBeNull();

    const libraryBtn = actions.querySelector('button.patch-card__action-btn--bookmark');
    expect(libraryBtn).not.toBeNull();

    // Verify no actions rendered in card body
    expect(card.querySelector('.patch-card__body .patch-card__dialog-actions')).toBeNull();
  });

  it('stacks version modal on top of detail modal when opened from inside detail modal', () => {
    const multiPatch = {
      ...basePatch,
      patchVersion: 'v1.0\nv1.1'
    };
    component.patches = [multiPatch];
    component.openDetailModal(multiPatch);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();

    // Click version link inside detail modal to open version modal
    const versionLink = fixture.nativeElement.querySelector('.patch-detail-dialog .patch-card__version-link') as HTMLButtonElement | null;
    versionLink?.click();
    fixture.detectChanges();

    // Both modals in DOM, version modal rendered
    const detailDialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    const versionDialog = fixture.nativeElement.querySelector('.patch-version-dialog');
    expect(detailDialog).not.toBeNull();
    expect(versionDialog).not.toBeNull();

    // Escape closes version modal first
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.patch-version-dialog')).toBeNull();
    expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).not.toBeNull();
  });

  it('renders mobile by translator line inside heading next to game title', () => {
    component.patches = [{
      ...basePatch,
      translatedBy: 'Happy2You'
    }];
    fixture.detectChanges();

    const mobileHeading = fixture.nativeElement.querySelector('.patch-card__title--mobile');
    expect(mobileHeading).not.toBeNull();

    const mobileBy = mobileHeading.querySelector('.patch-card__mobile-by');
    expect(mobileBy).not.toBeNull();
    expect(mobileBy.textContent).toContain('by');
    expect(mobileBy.textContent).toContain('Happy2You');

    const link = mobileBy.querySelector('a');
    expect(link).not.toBeNull();
    expect(link.textContent.trim()).toBe('Happy2You');

    const desktopHeading = fixture.nativeElement.querySelector('.patch-card__title--desktop');
    expect(desktopHeading).not.toBeNull();
    expect(desktopHeading.querySelector('.patch-card__mobile-by')).toBeNull();
  });

  it('renders cover system badge link inside actions row', () => {
    component.patches = [{
      ...basePatch,
      system: 'SFC'
    }];
    fixture.detectChanges();

    const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap');
    expect(coverWrap).not.toBeNull();

    const systemBadge = coverWrap.querySelector('.patch-card__cover-system-badge');
    expect(systemBadge).not.toBeNull();
    expect(systemBadge.textContent.trim()).toBe('SFC');
    expect(systemBadge.getAttribute('href')).toContain('/system?system=SFC');
  });

  it('does not render cover system badge when system is empty or whitespace', () => {
    component.patches = [{
      ...basePatch,
      system: '   '
    }];
    fixture.detectChanges();

    const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap');
    expect(coverWrap).not.toBeNull();
    expect(coverWrap.querySelector('.patch-card__cover-system-badge')).toBeNull();
  });

  it('renders actions row under cover with bookmark and edit on left, and system on right', () => {
    component.canEdit = true;
    component.patches = [{
      ...basePatch,
      system: 'SFC'
    }];
    fixture.detectChanges();

    const actionsRow = fixture.nativeElement.querySelector('.patch-card__actions-row');
    expect(actionsRow).not.toBeNull();

    const bookmark = actionsRow.querySelector('.patch-card__actions-left .patch-card__action-btn--bookmark');
    expect(bookmark).not.toBeNull();

    const edit = actionsRow.querySelector('.patch-card__actions-left .patch-card__action-btn--edit');
    expect(edit).not.toBeNull();

    // Verify bookmark is before edit
    expect(bookmark.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const right = actionsRow.querySelector('.patch-card__actions-right .patch-card__cover-system-badge');
    expect(right).not.toBeNull();
    expect(right.textContent.trim()).toBe('SFC');
  });

  it('renders single-line version before system separated by | in patch-card__actions-right', () => {
    component.patches = [{
      ...basePatch,
      patchVersion: 'v1.0',
      system: 'GBA'
    }];
    fixture.detectChanges();

    const actionsRight = fixture.nativeElement.querySelector('.patch-card__actions-right');
    expect(actionsRight).not.toBeNull();

    const versionText = actionsRight.querySelector('.patch-card__cover-version-text');
    expect(versionText).not.toBeNull();
    expect(versionText.textContent.trim()).toBe('v1.0');

    const divider = actionsRight.querySelector('.patch-card__cover-divider');
    expect(divider).not.toBeNull();
    expect(divider.textContent.trim()).toBe('|');

    const systemBadge = actionsRight.querySelector('.patch-card__cover-system-badge');
    expect(systemBadge).not.toBeNull();
    expect(systemBadge.textContent.trim()).toBe('GBA');

    // Order: version -> divider -> system
    expect(versionText.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(systemBadge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders clickable button for multiline version and opens version modal on click', () => {
    spyOn(component as any, 'openVersionModal');
    component.patches = [{
      ...basePatch,
      patchVersion: 'v1.0\nv1.1 changelog',
      system: 'GBA'
    }];
    fixture.detectChanges();

    const actionsRight = fixture.nativeElement.querySelector('.patch-card__actions-right');
    const versionBtn = actionsRight.querySelector('.patch-card__cover-version-btn');
    expect(versionBtn).not.toBeNull();
    expect(versionBtn.textContent.trim()).toBe('v1.0');

    versionBtn.click();
    expect((component as any).openVersionModal).toHaveBeenCalledWith(component.patches[0]);
  });

  it('does not render divider when only version or only system exists', () => {
    // Only version
    component.patches = [{
      ...basePatch,
      patchVersion: 'v1.0',
      system: ''
    }];
    fixture.detectChanges();

    let actionsRight = fixture.nativeElement.querySelector('.patch-card__actions-right');
    expect(actionsRight.querySelector('.patch-card__cover-version-text')).not.toBeNull();
    expect(actionsRight.querySelector('.patch-card__cover-divider')).toBeNull();
    expect(actionsRight.querySelector('.patch-card__cover-system-badge')).toBeNull();

    // Only system
    component.patches = [{
      ...basePatch,
      patchVersion: '',
      system: 'GBA'
    }];
    fixture.detectChanges();

    actionsRight = fixture.nativeElement.querySelector('.patch-card__actions-right');
    expect(actionsRight.querySelector('.patch-card__cover-version-text')).toBeNull();
    expect(actionsRight.querySelector('.patch-card__cover-divider')).toBeNull();
    expect(actionsRight.querySelector('.patch-card__cover-system-badge')).not.toBeNull();
  });

  it('does not render cover version or divider inside detail modal', () => {
    component.patches = [{
      ...basePatch,
      patchVersion: 'v1.0\nv1.1',
      system: 'GBA'
    }];
    component.openDetailModal(component.patches[0]);
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('.patch-detail-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('.patch-card__cover-version-btn')).toBeNull();
    expect(dialog.querySelector('.patch-card__cover-version-text')).toBeNull();
    expect(dialog.querySelector('.patch-card__cover-divider')).toBeNull();
  });

  describe('Pinterest Masonry Grid Mode', () => {
    it('renders pinterest masonry grid when activeGridMode is true', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [
        { ...basePatch, id: 'patch-1', gameTitle: 'Game 1' },
        { ...basePatch, id: 'patch-2', gameTitle: 'Game 2' }
      ];
      fixture.detectChanges();

      const masonryContainer = fixture.nativeElement.querySelector('.pinterest-masonry-container');
      const listContainer = fixture.nativeElement.querySelector('.patch-card-container');
      expect(masonryContainer).not.toBeNull();
      expect(listContainer).toBeNull();

      const cards = fixture.nativeElement.querySelectorAll('.pinterest-card');
      expect(cards.length).toBe(2);
    });

    it('opens detail modal when clicking a pinterest card in grid mode', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{ ...basePatch, id: 'patch-1', gameTitle: 'Game 1' }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card') as HTMLElement;
      card.click();
      fixture.detectChanges();

      const modal = fixture.nativeElement.querySelector('.patch-detail-dialog');
      expect(modal).not.toBeNull();
      expect(modal.textContent).toContain('Game 1');
    });

    it('correctly partitions items left-to-right across columns', () => {
      component['columnCount'].set(3);
      component.patches = [
        { ...basePatch, id: 'patch-1' },
        { ...basePatch, id: 'patch-2' },
        { ...basePatch, id: 'patch-3' },
        { ...basePatch, id: 'patch-4' }
      ];

      const cols = component['masonryColumns']();
      expect(cols.length).toBe(3);
      expect(cols[0].map(p => p.id)).toEqual(['patch-1', 'patch-4']);
      expect(cols[1].map(p => p.id)).toEqual(['patch-2']);
      expect(cols[2].map(p => p.id)).toEqual(['patch-3']);
    });

    it('renders system abbreviation and translator in overlay', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{
        ...basePatch,
        id: 'patch-1',
        gameTitle: 'Dragon Quest V',
        system: 'SFC',
        translatedBy: 'Happy2You'
      }];
      fixture.detectChanges();

      const overlay = fixture.nativeElement.querySelector('.pinterest-card__overlay');
      expect(overlay).not.toBeNull();

      const titleLine = overlay.querySelector('.pinterest-card__title-line');
      expect(titleLine).not.toBeNull();
      expect(titleLine.textContent.trim()).toBe('[SFC] Dragon Quest V');

      const systemEl = overlay.querySelector('.pinterest-card__system');
      expect(systemEl).not.toBeNull();
      expect(systemEl.textContent).toContain('[SFC]');

      const titleEl = overlay.querySelector('.pinterest-card__title');
      expect(titleEl).not.toBeNull();
      expect(titleEl.textContent).toContain('Dragon Quest V');

      const byEl = overlay.querySelector('.pinterest-card__by');
      expect(byEl).not.toBeNull();
      expect(byEl.textContent).toContain('by Happy2You');
    });

    it('renders update badge on top-right of cover image in grid mode when haveUpdateFlag is true', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{
        ...basePatch,
        id: 'patch-update-1',
        haveUpdateFlag: true
      }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card');
      expect(card).not.toBeNull();
      const badge = card.querySelector('.pinterest-card__badge.update-game-badge');
      expect(badge).not.toBeNull();
      expect(badge.querySelector('img[src="assets/images/update.gif"]')).not.toBeNull();
    });

    it('renders new badge on top-right of cover image in grid mode when game is new', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{
        ...basePatch,
        id: 'patch-new-1',
        updateDate: new Date().toISOString()
      }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card');
      expect(card).not.toBeNull();
      const badge = card.querySelector('.pinterest-card__badge.new-game-badge');
      expect(badge).not.toBeNull();
      expect(badge.querySelector('img[src="assets/images/new.gif"]')).not.toBeNull();
    });

    it('does not render badge in grid mode when game is neither updated nor new', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{
        ...basePatch,
        id: 'patch-normal-1',
        haveUpdateFlag: false,
        updateDate: '2020-01-01T00:00:00.000Z'
      }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card');
      expect(card).not.toBeNull();
      const badge = card.querySelector('.pinterest-card__badge');
      expect(badge).toBeNull();
    });

    it('renders skeleton placeholder in grid mode card while image is loading, and hides it after onImageLoad', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{ ...basePatch, id: 'patch-load-1' }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card');
      expect(card).not.toBeNull();

      const placeholder = card.querySelector('.pinterest-card__placeholder');
      expect(placeholder).not.toBeNull();
      expect(placeholder.classList.contains('pinterest-card__placeholder--hidden')).toBeFalse();

      const placeholderIcon = placeholder.querySelector('.pinterest-card__placeholder-icon');
      expect(placeholderIcon).not.toBeNull();
      expect(placeholderIcon.classList.contains('fa-image')).toBeTrue();

      const img = card.querySelector('.pinterest-card__cover-image');
      expect(img).not.toBeNull();
      expect(img.classList.contains('pinterest-card__cover-image--loaded')).toBeFalse();

      // Trigger image load
      (component as any).onImageLoad('patch-load-1');
      fixture.detectChanges();

      expect(placeholder.classList.contains('pinterest-card__placeholder--hidden')).toBeTrue();
      expect(img.classList.contains('pinterest-card__cover-image--loaded')).toBeTrue();
    });

    it('renders skeleton placeholder in card mode while image is loading, and hides it after onImageLoad', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(false);
      component.patches = [{ ...basePatch, id: 'patch-card-load-1' }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.patch-card');
      expect(card).not.toBeNull();

      const frame = card.querySelector('.patch-cover-frame');
      expect(frame).not.toBeNull();

      const placeholder = card.querySelector('.patch-cover-placeholder');
      expect(placeholder).not.toBeNull();
      expect(placeholder.classList.contains('patch-cover-placeholder--hidden')).toBeFalse();

      const placeholderIcon = placeholder.querySelector('.patch-cover-placeholder-icon');
      expect(placeholderIcon).not.toBeNull();
      expect(placeholderIcon.classList.contains('fa-image')).toBeTrue();

      const img = card.querySelector('.patch-cover-image');
      expect(img).not.toBeNull();
      expect(img.classList.contains('patch-cover-image--loaded')).toBeFalse();

      // Trigger image load
      (component as any).onImageLoad('patch-card-load-1');
      fixture.detectChanges();

      expect(placeholder.classList.contains('patch-cover-placeholder--hidden')).toBeTrue();
      expect(img.classList.contains('patch-cover-image--loaded')).toBeTrue();
    });

    it('keeps overlay and badge present during placeholder loading state', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.patches = [{
        ...basePatch,
        id: 'patch-overlay-loading',
        haveUpdateFlag: true
      }];
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.pinterest-card');
      expect(card).not.toBeNull();

      // Placeholder is active
      const placeholder = card.querySelector('.pinterest-card__placeholder:not(.pinterest-card__placeholder--hidden)');
      expect(placeholder).not.toBeNull();

      // Overlay and badge are present in DOM
      const overlay = card.querySelector('.pinterest-card__overlay');
      expect(overlay).not.toBeNull();
      expect(overlay.textContent).toContain('Dragon Quest V');

      const badge = card.querySelector('.pinterest-card__badge.update-game-badge');
      expect(badge).not.toBeNull();
    });

    it('calculates at least 2 columns when width is >= 440px', () => {
      const calculateCols = (width: number) => Math.max(1, width >= 440 ? Math.max(2, Math.floor((width + 12) / (250 + 12))) : 1);
      expect(calculateCols(440)).toBe(2);
      expect(calculateCols(448)).toBe(2);
      expect(calculateCols(512)).toBe(2);
      expect(calculateCols(780)).toBe(3);
      expect(calculateCols(400)).toBe(1);
    });
  });

  describe('Game Sharing & Title Link', () => {
    it('renders game title as a router link to /game/:gameid', () => {
      component.patches = [basePatch];
      fixture.detectChanges();

      const desktopLink = fixture.nativeElement.querySelector('.patch-card__title--desktop .patch-card__title-link') as HTMLAnchorElement | null;
      const mobileLink = fixture.nativeElement.querySelector('.patch-card__title--mobile .patch-card__title-link') as HTMLAnchorElement | null;
      expect(desktopLink).not.toBeNull();
      expect(mobileLink).not.toBeNull();
      expect(desktopLink?.getAttribute('href')).toContain('/game/patch-1');
    });

    it('renders share buttons on card and in detail modal topbar', () => {
      component.patches = [basePatch];
      fixture.detectChanges();

      const shareButtons = fixture.nativeElement.querySelectorAll('.patch-card__action-btn--share');
      expect(shareButtons.length).toBe(2); // mobile actions-left + desktop-actions

      component.openDetailModal(basePatch);
      fixture.detectChanges();

      const modalShareBtn = fixture.nativeElement.querySelector('.patch-detail-dialog__actions .patch-card__action-btn--share');
      expect(modalShareBtn).not.toBeNull();
    });

    it('builds share URL with translator shortName and game id', () => {
      component.translators = [
        { id: 'translator-1', shortName: 'TT', name: 'Team Thai' }
      ];
      const comp = component as unknown as { buildShareUrl: (p: Patch) => string };
      const urlWithShortName = comp.buildShareUrl(basePatch);
      expect(urlWithShortName).toContain('/translator?translator=TT&game=patch-1');

      component.translators = [];
      const urlWithFallback = comp.buildShareUrl(basePatch);
      expect(urlWithFallback).toContain('/translator?translator=Team%20Thai&game=patch-1');

      const urlWithoutTranslator = comp.buildShareUrl({ ...basePatch, translatedBy: '', translatorId: '' });
      expect(urlWithoutTranslator).toContain('/?game=patch-1');
      expect(urlWithoutTranslator).not.toContain('translator=');
    });

    it('uses navigator.share when available and ignores AbortError without clipboard fallback', async () => {
      const status = TestBed.inject(StatusMessageService) as unknown as { show: jasmine.Spy };
      const originalShare = navigator.share;
      const shareSpy = jasmine.createSpy('share').and.rejectWith(new DOMException('Cancelled', 'AbortError'));
      Object.defineProperty(navigator, 'share', { value: shareSpy, configurable: true });

      if (!navigator.clipboard) {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: jasmine.createSpy('writeText').and.resolveTo() },
          configurable: true
        });
      }
      const writeSpy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

      try {
        component.patches = [basePatch];
        fixture.detectChanges();

        const shareBtn = fixture.nativeElement.querySelector('.patch-card__desktop-actions .patch-card__action-btn--share') as HTMLButtonElement;
        shareBtn.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(shareSpy).toHaveBeenCalled();
        expect(writeSpy).not.toHaveBeenCalled();
        expect(status.show).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
      }
    });

    it('falls back to clipboard and shows success toast when navigator.share is unavailable', async () => {
      const status = TestBed.inject(StatusMessageService) as unknown as { show: jasmine.Spy };
      const originalShare = navigator.share;
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });

      if (!navigator.clipboard) {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: jasmine.createSpy('writeText').and.resolveTo() },
          configurable: true
        });
      }
      const writeSpy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

      try {
        component.patches = [basePatch];
        fixture.detectChanges();

        const shareBtn = fixture.nativeElement.querySelector('.patch-card__desktop-actions .patch-card__action-btn--share') as HTMLButtonElement;
        shareBtn.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(writeSpy).toHaveBeenCalledWith(jasmine.stringMatching(/\/translator\?translator=Team%20Thai&game=patch-1$/));
        expect(status.show).toHaveBeenCalledWith('คัดลอกลิงก์เกมแล้ว', 'success');
      } finally {
        Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
      }
    });

    it('opens detail modal via externalDetailPatch and emits detailModalClosed on close', () => {
      const closedSpy = spyOn(component.detailModalClosed, 'emit');
      component.patches = [basePatch];
      component.externalDetailPatch = basePatch;
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).not.toBeNull();

      component.closeDetailModal();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).toBeNull();
      expect(closedSpy).toHaveBeenCalledTimes(1);
    });

    it('forces standard card mode when forceCardMode is true even if grid mode is active', () => {
      gridModeService.isDesktopOrTablet.set(true);
      gridModeService.isGameListRoute.set(true);
      gridModeService.setGridMode(true);
      component.forceCardMode = true;
      component.patches = [basePatch];
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.pinterest-masonry-container')).toBeNull();
      expect(fixture.nativeElement.querySelector('.patch-card-container')).not.toBeNull();
    });
  });

  describe('Cover patch link and mobile patch button', () => {
    it('opens patchTool before patchFileUrl when clicking cover on desktop', () => {
      spyOn(component as any, 'isMobile').and.returnValue(false);
      const openSpy = spyOn(window, 'open');
      component.patches = [{
        ...basePatch,
        patchTool: 'https://example.com/tool',
        patchFileUrl: 'https://example.com/patch'
      }];
      fixture.detectChanges();

      const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap') as HTMLElement;
      expect(coverWrap.classList.contains('patch-cover-wrap--link')).toBeTrue();
      expect(coverWrap.getAttribute('role')).toBe('link');
      expect(coverWrap.getAttribute('title')).toBe('เปิด Patch Tool');
      expect(coverWrap.getAttribute('aria-label')).toBe('เปิด Patch Tool');

      coverWrap.click();
      expect(openSpy).toHaveBeenCalledWith('https://example.com/tool', '_blank', 'noopener,noreferrer');
    });

    it('falls back to patchFileUrl when patchTool is empty or whitespace on desktop', () => {
      spyOn(component as any, 'isMobile').and.returnValue(false);
      const openSpy = spyOn(window, 'open');
      component.patches = [{
        ...basePatch,
        patchTool: '   ',
        patchFileUrl: 'https://example.com/patch'
      }];
      fixture.detectChanges();

      const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap') as HTMLElement;
      expect(coverWrap.classList.contains('patch-cover-wrap--link')).toBeTrue();
      expect(coverWrap.getAttribute('title')).toBe('เปิด Patch');
      expect(coverWrap.getAttribute('aria-label')).toBe('เปิด Patch');

      coverWrap.click();
      expect(openSpy).toHaveBeenCalledWith('https://example.com/patch', '_blank', 'noopener,noreferrer');
    });

    it('does nothing and omits link attributes when neither patchTool nor patchFileUrl exists on desktop', () => {
      spyOn(component as any, 'isMobile').and.returnValue(false);
      const openSpy = spyOn(window, 'open');
      component.patches = [{
        ...basePatch,
        patchTool: '',
        patchFileUrl: '   '
      }];
      fixture.detectChanges();

      const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap') as HTMLElement;
      expect(coverWrap.classList.contains('patch-cover-wrap--link')).toBeFalse();
      expect(coverWrap.getAttribute('role')).toBeNull();
      expect(coverWrap.getAttribute('title')).toBeNull();
      expect(coverWrap.getAttribute('aria-label')).toBeNull();

      coverWrap.click();
      expect(openSpy).not.toHaveBeenCalled();
    });

    it('keeps opening detail modal on mobile cover click instead of window.open', () => {
      spyOn(component as any, 'isMobile').and.returnValue(true);
      const openSpy = spyOn(window, 'open');
      component.patches = [{
        ...basePatch,
        patchTool: 'https://example.com/tool'
      }];
      fixture.detectChanges();

      const coverWrap = fixture.nativeElement.querySelector('.patch-cover-wrap') as HTMLElement;
      expect(coverWrap.classList.contains('patch-cover-wrap--link')).toBeFalse();
      expect(coverWrap.getAttribute('role')).toBe('button');

      coverWrap.click();
      fixture.detectChanges();

      expect(openSpy).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.patch-detail-dialog')).not.toBeNull();
    });

    it('renders mobile patch link button after bookmark and before share when patchTool or patchFileUrl exists', () => {
      component.canEdit = true;
      component.patches = [{
        ...basePatch,
        patchTool: 'https://example.com/tool',
        patchFileUrl: 'https://example.com/patch'
      }];
      fixture.detectChanges();

      const leftActions = fixture.nativeElement.querySelector('.patch-card__actions-left') as HTMLElement;
      const bookmarkBtn = leftActions.querySelector('.patch-card__action-btn--bookmark') as HTMLElement;
      const patchBtn = leftActions.querySelector('.patch-card__action-btn--patch') as HTMLAnchorElement;
      const shareBtn = leftActions.querySelector('.patch-card__action-btn--share') as HTMLElement;
      const editBtn = leftActions.querySelector('.patch-card__action-btn--edit') as HTMLElement;

      expect(patchBtn).not.toBeNull();
      expect(patchBtn.getAttribute('href')).toBe('https://example.com/tool');
      expect(patchBtn.getAttribute('target')).toBe('_blank');
      expect(patchBtn.getAttribute('rel')).toBe('noopener noreferrer');
      expect(patchBtn.getAttribute('title')).toBe('เปิด Patch Tool');
      expect(patchBtn.getAttribute('aria-label')).toBe('เปิด Patch Tool');
      expect(patchBtn.querySelector('i.fa-up-right-from-square')).not.toBeNull();

      expect(bookmarkBtn.compareDocumentPosition(patchBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(patchBtn.compareDocumentPosition(shareBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(shareBtn.compareDocumentPosition(editBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('does not render mobile patch link button when neither patchTool nor patchFileUrl exists', () => {
      component.canEdit = true;
      component.patches = [{
        ...basePatch,
        patchTool: '',
        patchFileUrl: ''
      }];
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.patch-card__action-btn--patch')).toBeNull();
    });
  });
});