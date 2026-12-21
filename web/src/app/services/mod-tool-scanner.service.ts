import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Auth } from '@angular/fire/auth';
import { Database, get, ref, update } from '@angular/fire/database';
import { firstValueFrom, fromEvent, takeUntil } from 'rxjs';
import { environment } from '../../environments/environment';
import { Patch, Translator } from '../models/patch.models';

export interface GeminiModelOption {
  id: string;
  displayName: string;
}

export const DEFAULT_GEMINI_MODELS: readonly GeminiModelOption[] = [
  { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash (แนะนำ)' },
  { id: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash' },
  { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite' }
];

export interface ModToolScanSource {
  /** URL ของไฟล์ JSON / catalog */
  url: string;
  /** ชื่อแสดงผลเพิ่มเติม (ถ้าไม่ระบุจะแสดง relative path จาก URL) */
  label?: string;
  /** กำหนดจำนวนเกมสูงสุดเฉพาะไฟล์นี้ */
  maxGames?: number;
  /** ชื่อฟิลด์ใน JSON สำหรับเรียงลำดับก่อนตัด maxGames */
  sortBy?: string;
  /** ทิศทางการเรียงลำดับ (default: 'desc') */
  sortDirection?: 'asc' | 'desc';
  /** ระบุรายชื่อฟิลด์ใน JSON ที่ต้องการเก็บไว้เท่านั้น */
  includeFields?: string[];
  /** ตารางแปลงชื่อเครื่องเกมเฉพาะไฟล์นี้ */
  platformMap?: Record<string, string>;
  /** เทมเพลตลิงก์ Patch Tool เฉพาะไฟล์นี้ */
  patchToolUrlTemplate?: string;
  /** ตัดวงเล็บชื่อเครื่องเกมและแท็กเวอร์ชันท้ายชื่อเกมออก */
  stripTitlePlatformSuffix?: boolean;
  /** ตัดคำอธิบายภาษาไทยหลัง " — " ท้ายชื่อเกมออก */
  stripTitleThaiSubtitle?: boolean;
  /** แยกเฉพาะเลขเวอร์ชัน vX.Y.Z จากฟิลด์ version */
  extractVersionOnly?: boolean;
  /** แทนที่ prefix URL ของรูปปกเฉพาะไฟล์นี้ */
  coverUrlReplace?: { from: string; to: string };
  /** กรองรายการ JSON ที่ Worker ก่อนเรียง/ตัด maxGames */
  filterEquals?: Record<string, string | boolean>;
  /** ตัดรายการ JSON ที่ตรงกับเงื่อนไขออกก่อนเรียง/ตัด maxGames */
  filterNotEquals?: Record<string, string | boolean>;
  /** ตัดเอาเฉพาะรายละเอียดแพตช์ที่อยู่หลังหัวข้อแรกที่พบใน description */
  descriptionMarkers?: string[];
  /** ตัดคำนำหน้าเวอร์ชันใน note */
  stripNoteVersionPrefix?: boolean;
  /** ตัดบรรทัดแรก (และบรรทัดว่างถัดจากบรรทัดแรก) ออกจาก description */
  stripDescriptionFirstLine?: boolean;
}

export interface ModToolTranslatorProfile {
  /** ชื่อ shortName ของทีมแปลในระบบ (เทียบแบบไม่สนตัวพิมพ์เล็ก-ใหญ่) */
  shortName: string;
  /** เปิดใช้งานสแกนเป็นค่าเริ่มต้นหรือไม่ (default: true) */
  enabled?: boolean;
  /** URL เฉพาะสำหรับสแกน หากต้องการใช้แทน translator.modTool */
  scanUrl?: string;
  /** รายการไฟล์ JSON / catalog กรณีทีมแปลมีหลายไฟล์ */
  scanSources?: readonly ModToolScanSource[];
  /** กำหนดขนาดเนื้อหาเว็บสูงสุดเฉพาะทีมนี้ (หากไม่ระบุ จะใช้ค่าจากหน้าเว็บ) */
  maxContentChars?: number;
  /** กำหนดจำนวนเกมสูงสุดเฉพาะทีมนี้ (หากไม่ระบุ จะใช้ค่าจากหน้าเว็บ) */
  maxGames?: number;
  /** ชื่อฟิลด์ใน JSON สำหรับเรียงลำดับก่อนตัด maxGames */
  sortBy?: string;
  /** ทิศทางการเรียงลำดับ (default: 'desc') */
  sortDirection?: 'asc' | 'desc';
  /** ระบุรายชื่อฟิลด์ใน JSON ที่ต้องการเก็บไว้เท่านั้น (หากระบุจะตัดฟิลด์อื่นออกทั้งหมด) */
  includeFields?: string[];
  /** ดึงและแปลงจาก JSON โดยตรง ไม่ต้องส่งให้ Gemini AI */
  directJson?: boolean;
  /** ตารางแปลงชื่อเครื่องเกม (key: ตัวพิมพ์เล็กจาก JSON, value: system shortName ใน DB) */
  platformMap?: Record<string, string>;
  /** เทมเพลตลิงก์ Patch Tool เฉพาะเกม โดยแทนที่ {id} หรือ {slug} ด้วยค่าจาก JSON */
  patchToolUrlTemplate?: string;
  /** ตัดวงเล็บชื่อเครื่องเกมและแท็กเวอร์ชันท้ายชื่อเกมออก (เช่น "Game (GBA) V1.2" -> "Game") */
  stripTitlePlatformSuffix?: boolean;
  /** ตัดคำอธิบายภาษาไทยหลัง " — " ท้ายชื่อเกมออก (เช่น "Game — ชื่อไทย" -> "Game") */
  stripTitleThaiSubtitle?: boolean;
  /** แยกเฉพาะเลขเวอร์ชัน vX.Y.Z จากฟิลด์ version (เช่น "ภาษาไทย v1.1" -> "v1.1") */
  extractVersionOnly?: boolean;
  /** แทนที่ prefix URL ของรูปปก (เช่น โดเมนเก่า -> โดเมนใหม่) */
  coverUrlReplace?: { from: string; to: string };
  /** กรองรายการ JSON ที่ Worker ก่อนเรียง/ตัด maxGames (เช่น { status: 'published' }) */
  filterEquals?: Record<string, string | boolean>;
  /** ตัดรายการ JSON ที่ตรงกับเงื่อนไขออกก่อนเรียง/ตัด maxGames (เช่น { platform: 'switch' }) */
  filterNotEquals?: Record<string, string | boolean>;
  /** ตัดเอาเฉพาะรายละเอียดแพตช์ที่อยู่หลังหัวข้อแรกที่พบใน description (เช่น ['รายละเอียดการแปล', 'Note :']) */
  descriptionMarkers?: string[];
  /** ตัดคำนำหน้าเวอร์ชันใน note เช่น "อัปเดตแพตช์ v1.0.4:" หรือ "เพิ่มเข้าคลังม็อดภาษาไทย v1.0.0" */
  stripNoteVersionPrefix?: boolean;
  /** ตัดบรรทัดแรก (และบรรทัดว่างถัดจากบรรทัดแรก) ออกจาก description */
  stripDescriptionFirstLine?: boolean;
}

export const MONSTER_PLAE_PLATFORM_MAP: Record<string, string> = {
  'android': 'PORT',
  'game boy': 'GB',
  'game boy advance': 'GBA',
  'game boy color': 'GBC',
  'game gear': 'GG',
  'gamecube': 'GC',
  'nintendo 3ds': '3DS',
  'nintendo 64': 'N64',
  'nintendo ds': 'NDS',
  'pc': 'PORT',
  'pc (windows)': 'PORT',
  'pc (windows) / android': 'PORT',
  'pc-fx': 'PCFX',
  'playstation': 'PSX',
  'playstation 2': 'PS2',
  'playstation 3': 'PS3',
  'ps vita': 'PSV',
  'psp': 'PSP',
  'sega genesis': 'MD',
  'sega master system': 'MS',
  'sega saturn': 'SS',
  'super nintendo': 'SFC',
  'wii': 'Wii',
  'wii u': 'WiiU',
  'wonderswan color': 'WSC'
};

export const NONPLAE_PLATFORM_MAP: Record<string, string> = {
  '3ds': '3DS',
  'game boy': 'GB',
  'gb': 'GB',
  'game boy advance': 'GBA',
  'gba': 'GBA',
  'game boy color': 'GBC',
  'gbc': 'GBC',
  'movie': 'PSP',
  'n64': 'N64',
  'nds': 'NDS',
  'nes': 'FC',
  'pc - unreal engine': 'PORT',
  'playstation': 'PSX',
  'ps1': 'PSX',
  'ps2': 'PS2',
  'ps vita': 'PSV',
  'psp': 'PSP',
  'snes': 'SFC',
  'super famicom': 'SFC',
  'super nintendo': 'SFC',
  'wii': 'Wii'
};

export const HAPPY2YOU_PLATFORM_MAP: Record<string, string> = {
  'gb': 'GB',
  'gba': 'GBA',
  'gbc': 'GBC',
  'gg': 'GG',
  'md': 'MD',
  'nds': 'NDS',
  'nes': 'FC',
  'ps': 'PSX',
  'psp': 'PSP',
  'snes': 'SFC',
  'wii': 'Wii'
};

export const TALUBGAMETHAI_PLATFORM_MAP: Record<string, string> = {
  '3ds': '3DS',
  'gba': 'GBA',
  'gc': 'GC',
  'nds': 'NDS',
  'ps1': 'PSX',
  'ps2': 'PS2',
  'psp': 'PSP',
  'psv': 'PSV',
  'nes': 'FC',
  'snes': 'SFC'
};

export const MURPHY_TH_PLATFORM_MAP: Record<string, string> = {
  'game boy': 'GB',
  'game boy advance': 'GBA',
  'game boy color': 'GBC',
  'nes': 'FC',
  'nintendo ds': 'NDS',
  'nintendo gamecube': 'GC',
  'playstation 1': 'PSX',
  'playstation 2': 'PS2',
  'playstation 3': 'PS3',
  'ps3': 'PS3',
  'rpcs3': 'PS3',
  'psp': 'PSP',
  'snes': 'SFC'
};

export const TABPLAE_PLATFORM_MAP: Record<string, string> = {
  'gb': 'GB',
  'gba': 'GBA',
  'gbc': 'GBC',
  'nds': 'NDS',
  'ps1': 'PSX'
};

export const MEMORYCARDTH_PLATFORM_MAP: Record<string, string> = {
  '3ds': '3DS',
  'gb': 'GB',
  'gba': 'GBA',
  'gbc': 'GBC',
  'gc': 'GC',
  'nds': 'NDS',
  'pc': 'PORT',
  'ps1': 'PSX',
  'ps2': 'PS2',
  'psp': 'PSP',
  'saturn': 'SS',
  'sfc': 'SFC',
  'snes': 'SFC'
};

export const SUPPORTED_MOD_TOOL_PROFILES: readonly ModToolTranslatorProfile[] = [
  {
    shortName: 'monster-plae',
    scanUrl: 'https://monster-plae.pages.dev/api/catalog',
    sortBy: 'updatedAt',
    sortDirection: 'desc',
    includeFields: ['id', 'game', 'name', 'description', 'platform', 'image', 'updatedAt'],
    directJson: true,
    platformMap: MONSTER_PLAE_PLATFORM_MAP,
    patchToolUrlTemplate: 'https://monster-plae.pages.dev/?game={id}'
  },
  {
    shortName: 'nonplae',
    scanUrl: 'https://www.nonplae.com/api/patch-games',
    sortBy: 'patchUpdatedAt',
    sortDirection: 'desc',
    includeFields: ['slug', 'title', 'versionTag', 'description', 'platformTag', 'coverImageUrl', 'patchUpdatedAt'],
    directJson: true,
    stripTitlePlatformSuffix: true,
    stripDescriptionFirstLine: true,
    platformMap: NONPLAE_PLATFORM_MAP,
    patchToolUrlTemplate: 'https://www.nonplae.com/?game={slug}'
  },
  {
    shortName: 'happy2you.net',
    scanUrl: 'https://happy2you.net/api/games',
    filterEquals: { status: 'published' },
    sortBy: 'updated_at',
    sortDirection: 'desc',
    includeFields: ['slug', 'title', 'current_version', 'description', 'platform', 'cover', 'updated_at'],
    directJson: true,
    platformMap: HAPPY2YOU_PLATFORM_MAP,
    patchToolUrlTemplate: 'https://happy2you.net/games/{slug}',
    descriptionMarkers: ['รายละเอียดการแปล', 'Note :']
  },
  {
    shortName: 'TaLubGameThai',
    scanUrl: 'https://talub-game-thai.pages.dev/catalog-index.js',
    filterNotEquals: { platform: 'switch' },
    sortBy: 'effectiveUpdatedAt',
    sortDirection: 'desc',
    includeFields: ['slug', 'title', 'platform', 'version', 'description', 'cover', 'effectiveUpdatedAt'],
    directJson: true,
    platformMap: TALUBGAMETHAI_PLATFORM_MAP,
    patchToolUrlTemplate: 'https://talub-game-thai.pages.dev/game.html?game={slug}',
    stripNoteVersionPrefix: true
  },
  {
    shortName: 'PlaeGameKao',
    scanUrl: 'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs',
    scanSources: [
      {
        url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs',
        coverUrlReplace: {
          from: 'https://thiwazar.github.io/Plaegamekao/',
          to: 'https://thai-patch-library.windswitchnsp.chatgpt.site/library/'
        }
      },
      {
        url: 'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/games.mjs',
        coverUrlReplace: {
          from: './gba/',
          to: 'https://thai-patch-library.windswitchnsp.chatgpt.site/gba/'
        }
      }
    ],
    sortBy: 'date',
    sortDirection: 'desc',
    includeFields: ['id', 'name', 'platform', 'version', 'cover', 'date'],
    directJson: true,
    platformMap: {
      'game boy': 'GB',
      'game boy color': 'GBC',
      'game gear': 'GG',
      'gba': 'GBA',
      'nintendo 3ds': '3DS',
      'nintendo ds': 'NDS',
      'nintendo dsi / 3ds': 'NDS',
      'ps vita': 'PSV',
      'ps1': 'PSX',
      'ps2': 'PS2',
      'psp': 'PSP',
      'nes': 'FC',
      'snes': 'SFC'
    },
    stripTitleThaiSubtitle: true,
    extractVersionOnly: true
  },
  {
    shortName: 'murphy-th',
    scanUrl: 'https://www.murphy-th.com/',
    includeFields: ['id', 'title', 'platform', 'version', 'description', 'cover', 'effectiveUpdatedAt'],
    directJson: true,
    platformMap: MURPHY_TH_PLATFORM_MAP
  },
  {
    shortName: 'TabPlae',
    scanUrl: 'https://tabplae.pages.dev/data/games.json',
    filterEquals: { has_patch: true },
    includeFields: ['id', 'title_en', 'title_th', 'platform', 'version', 'cover'],
    directJson: true,
    platformMap: TABPLAE_PLATFORM_MAP,
    patchToolUrlTemplate: 'https://tabplae.pages.dev/game/{id}/'
  },
  {
    shortName: 'MemoryCardTH',
    scanUrl: 'https://memorycardth.com/dl/_patch/site.json',
    sortBy: 'updated_at',
    sortDirection: 'desc',
    includeFields: ['name', 'platform', 'version', 'milestone', 'cover', 'updated_at'],
    directJson: true,
    platformMap: MEMORYCARDTH_PLATFORM_MAP,
    coverUrlReplace: {
      from: 'covers/',
      to: 'https://memorycardth.com/dl/covers/'
    },
    patchToolUrlTemplate: 'https://memorycardth.com/index.html#/{name}/0'
  }
];

export interface ScannedModGame {
  gameTitle: string;
  system: string;
  patchVersion: string;
  coverUrl: string;
  patchTool?: string;
  updatedAtText?: string;
  updatedAtIso?: string;
}

export interface ScanModToolResponse {
  unchanged: boolean;
  hash: string;
  finalUrl: string;
  model: string;
  games: ScannedModGame[];
  prompt?: string;
  rawCatalog?: Record<string, unknown>[];
}

export interface ModToolDiffCard {
  key: string;
  kind: 'new' | 'update' | 'existing';
  translatorId: string;
  translatorName: string;
  translatorShortName: string;
  gameTitle: string;
  system: string;
  patchVersion: string;
  coverUrl: string;
  existingPatchId?: string;
  existingVersionLine?: string;
  existingCoverUrl?: string;
  existingPatchTool?: string;
  editablePatchVersion?: string;
  patchTool?: string;
  updatedAtText?: string;
  updatedAtIso?: string;
}

export type ScanUpdateDateMode = 'auto' | 'source' | 'now' | 'yesterday' | 'tomorrow';

export interface TranslatorScanLog {
  translatorId: string;
  translatorName: string;
  status: 'ok' | 'error' | 'quota';
  message: string;
  gameCount: number;
  newCount: number;
  updateCount: number;
  scannedAt: string;
}

export interface AcknowledgedGameVersion {
  version: string;
  updatedAt: number;
}

export const MAX_ACKNOWLEDGED_GAMES = 200;

export interface PersistedModScanState {
  cards: ModToolDiffCard[];
  translatorLogs: Record<string, TranslatorScanLog>;
  acknowledgedVersions: Record<string, AcknowledgedGameVersion>;
  hiddenKeys: string[];
  openedKeys: string[];
  completedKeys: string[];
  lastScannedAt: string | null;
}

export interface PatchPrefillPayload {
  cardKey: string;
  translatorId: string;
  gameTitle: string;
  system: string;
  patchVersion: string;
  patchTool?: string;
  coverUrl?: string;
  haveUpdateFlag?: boolean;
  updateDate?: string;
}

export interface ParsedFbPostResult {
  gameTitle: string;
  system: string;
  model: string;
}

export class ModToolScannerError extends Error {
  constructor(
    message: string,
    readonly isQuotaExceeded = false,
    readonly prompt?: string
  ) {
    super(message);
    this.name = 'ModToolScannerError';
  }
}

const API_KEY_STORAGE_KEY = 'thairomdb_mod_scanner_api_key';
const MODEL_STORAGE_KEY = 'thairomdb_mod_scanner_model';
const MODELS_LIST_STORAGE_KEY = 'thairomdb_mod_scanner_models';
const MAX_CONTENT_CHARS_STORAGE_KEY = 'thairomdb_mod_scanner_max_chars';
const MAX_GAMES_STORAGE_KEY = 'thairomdb_mod_scanner_max_games';
const UPDATE_DATE_MODE_STORAGE_KEY = 'thairomdb_mod_scanner_update_date_mode';
const SELECTED_TRANSLATOR_STORAGE_KEY = 'thairomdb_mod_scanner_selected_translator';
const SELECTED_SCAN_URLS_STORAGE_KEY = 'thairomdb_mod_scanner_selected_urls';
const DISABLED_TEAMS_STORAGE_KEY = 'thairomdb_mod_scanner_disabled_teams';
const SCAN_STATE_STORAGE_KEY = 'thairomdb_mod_scanner_state';
const PREFILL_KEY_PREFIX = 'thairomdb_patch_prefill_';
export const PREFILL_DONE_STORAGE_KEY = 'thairomdb_patch_prefill_done';
const SCANNER_ACKNOWLEDGED_DB_PATH = 'scannerAcknowledged';

export function normalizeVersionLine(patchVersion: string): string {
  const firstLine = String(patchVersion ?? '').trim().split(/\r?\n/)[0] ?? '';
  return firstLine
    .trim()
    .toLowerCase()
    .replace(/^(?:version|ver|v)[\s.:_-]*/i, '')
    .replace(/\s+/g, '')
    .trim();
}

export function extractVersionLineFromText(nameText: string, descriptionText: string): string {
  const versionPattern = /\b(?:v|ver\.?|version)\s*(\d+(?:\.\d+)*(?:\s*(?:beta|alpha|rc\d*|fix\d*))?)/i;
  for (const source of [nameText, descriptionText.slice(0, 200)]) {
    const match = source.match(versionPattern);
    if (match?.[1]) {
      return `v${match[1].replace(/\s+/g, ' ').trim()}`;
    }
  }
  return '';
}

export function resolveDirectCoverUrl(rawImage: string, baseUrl: string): string {
  const trimmed = rawImage.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  try {
    const origin = new URL(baseUrl).origin;
    const withoutLeadingDot = trimmed.replace(/^\.+/, '').replace(/^\/+/, '');
    if (!withoutLeadingDot) return '';
    return `${origin}/${withoutLeadingDot}`;
  } catch {
    return '';
  }
}

export function cleanDirectGameTitle(
  title: string,
  stripPlatformSuffix = false,
  stripThaiSubtitle = false
): string {
  let result = String(title ?? '').trim().replace(/\s+/g, ' ');
  if (stripThaiSubtitle) {
    result = result.replace(/\s+[—–-]\s+[\u0E00-\u0E7F].*$/, '').trim();
  }
  if (stripPlatformSuffix) {
    result = result.replace(/\s*\([^)]+\)\s*(?:v\d+(?:\.\d+)*)?\s*$/i, '').trim();
  }
  return result.replace(/\s+/g, ' ').trim();
}

export function extractDescriptionAfterMarkers(descText: string, markers?: readonly string[]): string {
  const trimmed = descText.trim();
  if (!trimmed || !markers || markers.length === 0) return trimmed;
  const lower = trimmed.toLowerCase();
  for (const marker of markers) {
    const cleanMarker = marker.trim().toLowerCase();
    if (!cleanMarker) continue;
    const idx = lower.indexOf(cleanMarker);
    if (idx !== -1) {
      return trimmed.slice(idx + cleanMarker.length).replace(/^[\s:：]+/, '').trim();
    }
  }
  return trimmed;
}

export function stripNoteVersionPrefixText(descText: string): string {
  const trimmed = descText.trim();
  if (!trimmed) return '';
  const withoutLead = trimmed.replace(
    /^(?:อัปเดตแพตช์|เปิดตัวม็อดภาษาไทย|เพิ่มเข้าคลังม็อดภาษาไทย)\s*(?:v\d+(?:\.\d+)*)?/i,
    ''
  );
  if (withoutLead === trimmed) return trimmed;
  return withoutLead
    .replace(/^\s*\([^)]*\)\s*[:：]\s*/, '')
    .replace(/^\s*[:：]\s*/, '')
    .trim();
}

export function parseCardDate(raw: unknown): Date | null {
  if (raw === undefined || raw === null || raw === '') return null;
  let date: Date;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    date = new Date(raw);
  } else {
    const str = String(raw).trim();
    if (!str) return null;
    const num = Number(str);
    if (Number.isFinite(num) && /^\d{10,13}$/.test(str)) {
      date = new Date(str.length === 10 ? num * 1000 : num);
    } else {
      date = new Date(str);
    }
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatCardDateTime(raw: unknown): string {
  const date = parseCardDate(raw);
  if (!date) return '';
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function isSameLocalDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function resolveScanUpdateDateIso(
  mode: ScanUpdateDateMode,
  sourceIso?: string,
  now = new Date(),
  cardKind?: ModToolDiffCard['kind']
): string {
  switch (mode) {
    case 'auto': {
      const parsed = parseCardDate(sourceIso);
      if (!parsed) return now.toISOString();
      if (cardKind === 'new' && !isSameLocalDate(parsed, now)) {
        return now.toISOString();
      }
      return parsed.toISOString();
    }
    case 'source': {
      const parsed = parseCardDate(sourceIso);
      return (parsed ?? now).toISOString();
    }
    case 'yesterday':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 0, 0).toISOString();
    case 'tomorrow':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).toISOString();
    case 'now':
    default:
      return now.toISOString();
  }
}

export function resolveTranslatorScanSources(
  translator: Translator,
  profile?: ModToolTranslatorProfile
): ModToolScanSource[] {
  if (profile?.scanSources && profile.scanSources.length > 0) {
    return profile.scanSources
      .map((source) => ({ ...source, url: source.url.trim() }))
      .filter((source) => Boolean(source.url));
  }
  const fallbackUrl = (profile?.scanUrl ?? translator.modTool ?? '').trim();
  return fallbackUrl ? [{ url: fallbackUrl }] : [];
}

export function formatSourceRelativePath(url: string): string {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return trimmed;
  }
}

export function mergeScannedGames(games: readonly ScannedModGame[], maxGames: number): ScannedModGame[] {
  const sorted = [...games].sort((a, b) => {
    const timeA = a.updatedAtIso ? Date.parse(a.updatedAtIso) : Number.NaN;
    const timeB = b.updatedAtIso ? Date.parse(b.updatedAtIso) : Number.NaN;
    const validA = Number.isFinite(timeA);
    const validB = Number.isFinite(timeB);
    if (validA && validB) return timeB - timeA;
    if (validA) return -1;
    if (validB) return 1;
    return 0;
  });
  return maxGames > 0 ? sorted.slice(0, maxGames) : sorted;
}

export function stripDescriptionFirstLineText(description: string): string {
  const trimmed = String(description ?? '').trim();
  if (!trimmed) return '';
  const lines = trimmed.split(/\r?\n/);
  if (lines.length <= 1) return '';
  return lines.slice(1).join('\n').trim();
}

export function mapDirectCatalogItems(
  items: readonly Record<string, unknown>[],
  baseUrl: string,
  platformMap?: Record<string, string>,
  patchToolUrlTemplate?: string,
  options?: {
    stripTitlePlatformSuffix?: boolean;
    stripTitleThaiSubtitle?: boolean;
    descriptionMarkers?: readonly string[];
    stripNoteVersionPrefix?: boolean;
    stripDescriptionFirstLine?: boolean;
    extractVersionOnly?: boolean;
    coverUrlReplace?: { from: string; to: string };
  }
): ScannedModGame[] {
  return items
    .map((item) => {
      const rawTitle = String(
        item['game'] ?? item['title'] ?? item['gameTitle'] ?? item['title_en'] ?? item['title_th'] ?? item['name'] ?? ''
      );
      const gameTitle = cleanDirectGameTitle(
        rawTitle,
        options?.stripTitlePlatformSuffix,
        options?.stripTitleThaiSubtitle
      );
      if (!gameTitle) return null;

      const rawPlatform = String(item['platform'] ?? item['platformTag'] ?? item['system'] ?? '').trim();
      const mappedSystem = platformMap?.[rawPlatform.toLowerCase()] ?? rawPlatform;

      const nameText = String(item['name'] ?? '').replace(/\u00b7/g, '-').trim();
      const rawDescText = String(item['description'] ?? item['milestone'] ?? '').replace(/\u00b7/g, '-').trim();
      const baseDescText = options?.stripDescriptionFirstLine
        ? stripDescriptionFirstLineText(rawDescText)
        : rawDescText;
      const markedDescText = extractDescriptionAfterMarkers(baseDescText, options?.descriptionMarkers);
      const descText = options?.stripNoteVersionPrefix
        ? stripNoteVersionPrefixText(markedDescText)
        : markedDescText;
      const rawVersionTag = String(item['versionTag'] ?? item['current_version'] ?? item['version'] ?? '').replace(/\u00b7/g, '-').trim();
      const extractedVersion = options?.extractVersionOnly
        ? extractVersionLineFromText(rawVersionTag, '')
        : '';
      const formattedVersionTag = rawVersionTag
        ? (/^\d/.test(rawVersionTag) ? `v${rawVersionTag}` : rawVersionTag)
        : '';
      const versionLine = extractedVersion || formattedVersionTag || extractVersionLineFromText(nameText, rawDescText);
      const patchVersion = versionLine
        ? (descText ? `${versionLine}\n${descText}` : versionLine)
        : '';

      const rawCover = String(item['image'] ?? item['coverImageUrl'] ?? item['coverUrl'] ?? item['cover'] ?? '').trim();
      const replacedCover = options?.coverUrlReplace && rawCover
        ? rawCover.replace(options.coverUrlReplace.from, options.coverUrlReplace.to)
        : rawCover;
      const coverUrl = resolveDirectCoverUrl(replacedCover, baseUrl);
      const itemId = String(item['id'] ?? '').trim();
      const itemSlug = String(item['slug'] ?? '').trim();
      const itemName = String(item['name'] ?? '').trim();
      let patchTool: string | undefined;
      if (patchToolUrlTemplate) {
        let resolvedUrl = patchToolUrlTemplate;
        if (resolvedUrl.includes('{id}') && itemId) {
          resolvedUrl = resolvedUrl.replaceAll('{id}', encodeURIComponent(itemId));
        }
        if (resolvedUrl.includes('{slug}') && itemSlug) {
          resolvedUrl = resolvedUrl.replaceAll('{slug}', encodeURIComponent(itemSlug));
        }
        if (resolvedUrl.includes('{name}') && itemName) {
          resolvedUrl = resolvedUrl.replaceAll('{name}', encodeURIComponent(itemName));
        }
        if (!resolvedUrl.includes('{id}') && !resolvedUrl.includes('{slug}') && !resolvedUrl.includes('{name}')) {
          patchTool = resolvedUrl;
        }
      }
      const rawDate = item['effectiveUpdatedAt'] ?? item['updatedAt'] ?? item['patchUpdatedAt'] ?? item['updated_at'] ?? item['date'];
      const parsedDate = parseCardDate(rawDate);
      const updatedAtText = formatCardDateTime(rawDate);
      const updatedAtIso = parsedDate ? parsedDate.toISOString() : '';
      return {
        gameTitle,
        system: mappedSystem,
        patchVersion,
        coverUrl,
        ...(patchTool ? { patchTool } : {}),
        ...(updatedAtText ? { updatedAtText } : {}),
        ...(updatedAtIso ? { updatedAtIso } : {})
      };
    })
    .filter((g): g is ScannedModGame => g !== null);
}

export function normalizeGameTitleKey(title: string): string {
  return String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
    .trim();
}

export function sanitizeRtdbKeySegment(segment: string): string {
  return String(segment ?? '').trim().replace(/[.#$\[\]/]/g, '_');
}

export function buildAcknowledgedGameKey(translatorId: string, gameTitle: string): string {
  return `${sanitizeRtdbKeySegment(translatorId)}:${normalizeGameTitleKey(gameTitle)}`;
}

export function sanitizeAcknowledgedVersions(raw: unknown): Record<string, AcknowledgedGameVersion> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, AcknowledgedGameVersion> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const entry = val as { version?: unknown; updatedAt?: unknown };
    if (
      typeof entry.version === 'string' &&
      typeof entry.updatedAt === 'number' &&
      Number.isFinite(entry.updatedAt) &&
      entry.updatedAt >= 0
    ) {
      clean[key] = { version: entry.version, updatedAt: entry.updatedAt };
    }
  }
  return pruneAcknowledgedVersions(clean);
}

export function pruneAcknowledgedVersions(
  map: Record<string, AcknowledgedGameVersion>,
  maxEntries = MAX_ACKNOWLEDGED_GAMES
): Record<string, AcknowledgedGameVersion> {
  const entries = Object.entries(map);
  if (entries.length <= maxEntries) return { ...map };
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

export function hasPatchToolMismatch(
  card: Pick<ModToolDiffCard, 'existingPatchId' | 'patchTool' | 'existingPatchTool'>
): boolean {
  if (!card.existingPatchId) return false;
  const nextTool = (card.patchTool ?? '').trim();
  if (!nextTool) return false;
  const currentTool = (card.existingPatchTool ?? '').trim();
  return nextTool !== currentTool;
}

export function diffScannedGames(
  translator: Translator,
  scanned: readonly ScannedModGame[],
  existingPatches: readonly Patch[],
  acknowledgedVersions?: Record<string, AcknowledgedGameVersion>
): ModToolDiffCard[] {
  const translatorPatches = existingPatches.filter((p) => p.translatorId === translator.id);
  const patchByTitle = new Map<string, Patch>();
  for (const patch of translatorPatches) {
    const key = normalizeGameTitleKey(patch.gameTitle);
    if (key && !patchByTitle.has(key)) {
      patchByTitle.set(key, patch);
    }
  }

  const cards: ModToolDiffCard[] = [];
  const seenKeys = new Set<string>();

  for (const item of scanned) {
    const gameTitle = String(item.gameTitle ?? '').trim().replace(/\s+/g, ' ');
    if (!gameTitle) continue;

    const titleKey = normalizeGameTitleKey(gameTitle);
    if (!titleKey) continue;

    const system = String(item.system ?? '').trim();
    const patchVersion = String(item.patchVersion ?? '').trim();
    const coverUrl = String(item.coverUrl ?? '').trim();
    const existing = patchByTitle.get(titleKey);
    const scannedVer = normalizeVersionLine(patchVersion);
    const ack = acknowledgedVersions?.[buildAcknowledgedGameKey(translator.id, gameTitle)];

    const updatedAtText = String(item.updatedAtText ?? '').trim();
    const updatedAtIso = String(item.updatedAtIso ?? '').trim();
    const sharedMeta = {
      ...(item.patchTool ? { patchTool: item.patchTool } : {}),
      ...(updatedAtText ? { updatedAtText } : {}),
      ...(updatedAtIso ? { updatedAtIso } : {})
    };

    if (!existing) {
      if (ack && scannedVer && ack.version !== scannedVer) {
        const key = `update:${translator.id}:${titleKey}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        cards.push({
          key,
          kind: 'update',
          translatorId: translator.id,
          translatorName: translator.name,
          translatorShortName: translator.shortName,
          gameTitle,
          system,
          patchVersion,
          coverUrl,
          existingVersionLine: ack.version ? `v${ack.version} (Up-to-date เดิม)` : '',
          editablePatchVersion: patchVersion,
          ...sharedMeta
        });
        continue;
      }

      const key = `new:${translator.id}:${titleKey}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      cards.push({
        key,
        kind: 'new',
        translatorId: translator.id,
        translatorName: translator.name,
        translatorShortName: translator.shortName,
        gameTitle,
        system,
        patchVersion,
        coverUrl,
        editablePatchVersion: patchVersion,
        ...sharedMeta
      });
      continue;
    }

    const existingVer = normalizeVersionLine(existing.patchVersion);
    const existingFirstLine = String(existing.patchVersion ?? '').trim().split(/\r?\n/)[0]?.trim() || '';

    if (scannedVer && existingVer !== scannedVer) {
      const key = `update:${existing.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      cards.push({
        key,
        kind: 'update',
        translatorId: translator.id,
        translatorName: translator.name,
        translatorShortName: translator.shortName,
        gameTitle: existing.gameTitle,
        system: existing.system || system,
        patchVersion,
        coverUrl: coverUrl || existing.coverUrl || '',
        existingPatchId: existing.id,
        existingVersionLine: existingFirstLine,
        existingCoverUrl: existing.coverUrl || '',
        existingPatchTool: (existing.patchTool ?? '').trim(),
        editablePatchVersion: patchVersion,
        ...sharedMeta
      });
      continue;
    }

    const key = `existing:${existing.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    cards.push({
      key,
      kind: 'existing',
      translatorId: translator.id,
      translatorName: translator.name,
      translatorShortName: translator.shortName,
      gameTitle: existing.gameTitle,
      system: existing.system || system,
      patchVersion,
      coverUrl: coverUrl || existing.coverUrl || '',
      existingPatchId: existing.id,
      existingVersionLine: existingFirstLine,
      existingCoverUrl: existing.coverUrl || '',
      existingPatchTool: (existing.patchTool ?? '').trim(),
      editablePatchVersion: patchVersion || existing.patchVersion || '',
      ...sharedMeta
    });
  }

  return cards;
}

@Injectable({ providedIn: 'root' })
export class ModToolScannerService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly database = inject(Database, { optional: true });
  private readonly workerUrl = environment.r2?.workerUrl;

  getSavedApiKey(): string {
    return this.readLocalStorage(API_KEY_STORAGE_KEY) ?? '';
  }

  saveApiKey(apiKey: string): void {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      this.removeLocalStorage(API_KEY_STORAGE_KEY);
      return;
    }
    this.writeLocalStorage(API_KEY_STORAGE_KEY, trimmed);
  }

  getSelectedModel(fallbackModelId = DEFAULT_GEMINI_MODELS[0].id): string {
    return this.readLocalStorage(MODEL_STORAGE_KEY) || fallbackModelId;
  }

  saveSelectedModel(model: string): void {
    this.writeLocalStorage(MODEL_STORAGE_KEY, model.trim() || DEFAULT_GEMINI_MODELS[0].id);
  }

  getSavedModels(): GeminiModelOption[] {
    const raw = this.readLocalStorage(MODELS_LIST_STORAGE_KEY);
    if (!raw) return [...DEFAULT_GEMINI_MODELS];
    try {
      const parsed = JSON.parse(raw) as GeminiModelOption[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // ignore invalid JSON
    }
    return [...DEFAULT_GEMINI_MODELS];
  }

  saveModels(models: GeminiModelOption[]): void {
    this.writeLocalStorage(MODELS_LIST_STORAGE_KEY, JSON.stringify(models));
  }

  getMaxContentChars(): number {
    const raw = this.readLocalStorage(MAX_CONTENT_CHARS_STORAGE_KEY);
    if (raw === null) return 25_000;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 25_000;
  }

  saveMaxContentChars(value: number): void {
    this.writeLocalStorage(MAX_CONTENT_CHARS_STORAGE_KEY, String(value));
  }

  getMaxGames(): number {
    const raw = this.readLocalStorage(MAX_GAMES_STORAGE_KEY);
    if (raw === null) return 5;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 5;
  }

  saveMaxGames(value: number): void {
    this.writeLocalStorage(MAX_GAMES_STORAGE_KEY, String(value));
  }

  getUpdateDateMode(): ScanUpdateDateMode {
    const raw = this.readLocalStorage(UPDATE_DATE_MODE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'source' || raw === 'now' || raw === 'yesterday' || raw === 'tomorrow') {
      return raw;
    }
    return 'auto';
  }

  saveUpdateDateMode(mode: ScanUpdateDateMode): void {
    this.writeLocalStorage(UPDATE_DATE_MODE_STORAGE_KEY, mode);
  }

  getSelectedTranslatorId(): string {
    return this.readLocalStorage(SELECTED_TRANSLATOR_STORAGE_KEY) ?? '';
  }

  saveSelectedTranslatorId(translatorId: string): void {
    const trimmed = translatorId.trim();
    if (!trimmed) {
      this.removeLocalStorage(SELECTED_TRANSLATOR_STORAGE_KEY);
      return;
    }
    this.writeLocalStorage(SELECTED_TRANSLATOR_STORAGE_KEY, trimmed);
  }

  getSelectedScanUrls(translatorId: string, availableUrls: readonly string[]): string[] {
    const normalizedAvailable = availableUrls.map((u) => u.trim()).filter(Boolean);
    if (normalizedAvailable.length === 0) return [];
    const key = translatorId.trim();
    if (!key) return normalizedAvailable;
    const raw = this.readLocalStorage(SELECTED_SCAN_URLS_STORAGE_KEY);
    if (!raw) return normalizedAvailable;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const saved = parsed?.[key];
      if (!Array.isArray(saved)) return normalizedAvailable;
      const availableSet = new Set(normalizedAvailable);
      return saved.map((u) => String(u).trim()).filter((u) => availableSet.has(u));
    } catch {
      return normalizedAvailable;
    }
  }

  saveSelectedScanUrls(translatorId: string, urls: readonly string[]): void {
    const key = translatorId.trim();
    if (!key) return;
    let map: Record<string, string[]> = {};
    const raw = this.readLocalStorage(SELECTED_SCAN_URLS_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          map = parsed as Record<string, string[]>;
        }
      } catch {
        map = {};
      }
    }
    map[key] = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
    this.writeLocalStorage(SELECTED_SCAN_URLS_STORAGE_KEY, JSON.stringify(map));
  }

  findTranslatorProfile(translator: Translator): ModToolTranslatorProfile | undefined {
    const key = translator.shortName.trim().toLowerCase();
    return SUPPORTED_MOD_TOOL_PROFILES.find((p) => p.shortName.trim().toLowerCase() === key);
  }

  getDisabledTeamShortNames(): string[] {
    const raw = this.readLocalStorage(DISABLED_TEAMS_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((s) => String(s).trim().toLowerCase()).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  saveDisabledTeamShortNames(shortNames: string[]): void {
    this.writeLocalStorage(
      DISABLED_TEAMS_STORAGE_KEY,
      JSON.stringify([...new Set(shortNames.map((s) => s.trim().toLowerCase()).filter(Boolean))])
    );
  }

  loadScanState(): PersistedModScanState {
    const empty: PersistedModScanState = {
      cards: [],
      translatorLogs: {},
      acknowledgedVersions: {},
      hiddenKeys: [],
      openedKeys: [],
      completedKeys: [],
      lastScannedAt: null
    };
    const raw = this.readLocalStorage(SCAN_STATE_STORAGE_KEY);
    if (!raw) return empty;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedModScanState>;
      const rawAck = parsed.acknowledgedVersions && typeof parsed.acknowledgedVersions === 'object'
        ? parsed.acknowledgedVersions
        : {};
      const cleanAck: Record<string, AcknowledgedGameVersion> = {};
      for (const [k, v] of Object.entries(rawAck)) {
        if (v && typeof v === 'object' && typeof v.version === 'string' && typeof v.updatedAt === 'number') {
          cleanAck[k] = { version: v.version, updatedAt: v.updatedAt };
        }
      }
      return {
        cards: Array.isArray(parsed.cards) ? parsed.cards : [],
        translatorLogs: parsed.translatorLogs && typeof parsed.translatorLogs === 'object' ? parsed.translatorLogs : {},
        acknowledgedVersions: pruneAcknowledgedVersions(cleanAck),
        hiddenKeys: Array.isArray(parsed.hiddenKeys) ? parsed.hiddenKeys : [],
        openedKeys: Array.isArray(parsed.openedKeys) ? parsed.openedKeys : [],
        completedKeys: Array.isArray(parsed.completedKeys) ? parsed.completedKeys : [],
        lastScannedAt: typeof parsed.lastScannedAt === 'string' ? parsed.lastScannedAt : null
      };
    } catch {
      return empty;
    }
  }

  saveScanState(state: PersistedModScanState): void {
    this.writeLocalStorage(SCAN_STATE_STORAGE_KEY, JSON.stringify(state));
  }

  async loadAcknowledgedVersions(): Promise<Record<string, AcknowledgedGameVersion>> {
    return await this.readRemoteAcknowledged();
  }

  async saveAcknowledgedDelta(
    currentMap: Record<string, AcknowledgedGameVersion>,
    upserts: Record<string, AcknowledgedGameVersion>,
    removals: readonly string[] = []
  ): Promise<Record<string, AcknowledgedGameVersion>> {
    const merged: Record<string, AcknowledgedGameVersion> = { ...currentMap };
    for (const key of removals) {
      delete merged[key];
    }
    for (const [key, entry] of Object.entries(upserts)) {
      merged[key] = {
        version: String(entry.version ?? ''),
        updatedAt: entry.updatedAt
      };
    }

    const pruned = pruneAcknowledgedVersions(merged);
    const delta: Record<string, AcknowledgedGameVersion | null> = {};

    for (const key of removals) {
      if (key in currentMap && !(key in pruned)) {
        delta[key] = null;
      }
    }
    for (const key of Object.keys(currentMap)) {
      if (!(key in pruned)) {
        delta[key] = null;
      }
    }
    for (const key of Object.keys(upserts)) {
      if (key in pruned) {
        delta[key] = pruned[key];
      }
    }

    if (Object.keys(delta).length > 0) {
      await this.patchRemoteAcknowledged(delta);
    }
    return pruned;
  }

  protected async readRemoteAcknowledged(): Promise<Record<string, AcknowledgedGameVersion>> {
    if (!this.database) return {};
    const snapshot = await get(ref(this.database, SCANNER_ACKNOWLEDGED_DB_PATH));
    return sanitizeAcknowledgedVersions(snapshot.val());
  }

  protected async patchRemoteAcknowledged(updates: Record<string, AcknowledgedGameVersion | null>): Promise<void> {
    if (!this.database || Object.keys(updates).length === 0) return;
    await update(ref(this.database, SCANNER_ACKNOWLEDGED_DB_PATH), updates);
  }

  savePrefill(payload: PatchPrefillPayload): string {
    const token = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    this.writeLocalStorage(`${PREFILL_KEY_PREFIX}${token}`, JSON.stringify(payload));
    return token;
  }

  readPrefill(token: string): PatchPrefillPayload | null {
    if (!token) return null;
    const raw = this.readLocalStorage(`${PREFILL_KEY_PREFIX}${token}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PatchPrefillPayload;
    } catch {
      return null;
    }
  }

  clearPrefill(token: string): void {
    if (!token) return;
    this.removeLocalStorage(`${PREFILL_KEY_PREFIX}${token}`);
  }

  markPrefillCompleted(cardKey: string): void {
    if (!cardKey) return;
    this.writeLocalStorage(
      PREFILL_DONE_STORAGE_KEY,
      JSON.stringify({ cardKey, completedAt: Date.now() })
    );
  }

  async fetchGeminiModels(customApiKey?: string): Promise<GeminiModelOption[]> {
    const headers = await this.buildAuthHeaders(customApiKey);
    try {
      const res = await firstValueFrom(
        this.http.post<{ models?: GeminiModelOption[] }>(
          `${this.requireWorkerUrl()}/api/admin/gemini-models`,
          {},
          { headers }
        )
      );
      return Array.isArray(res?.models) ? res.models : [];
    } catch (error) {
      throw this.toScannerError(error, 'ไม่สามารถดึงรายชื่อโมเดล Gemini ได้');
    }
  }

  async scanTranslatorModTool(
    params: {
      url: string;
      translatorName: string;
      systems: string[];
      model: string;
      maxContentChars?: number;
      maxGames?: number;
      sortBy?: string;
      sortDirection?: 'asc' | 'desc';
      includeFields?: string[];
      filterEquals?: Record<string, string | boolean>;
      filterNotEquals?: Record<string, string | boolean>;
      directJson?: boolean;
    },
    customApiKey?: string,
    signal?: AbortSignal
  ): Promise<ScanModToolResponse> {
    const headers = await this.buildAuthHeaders(customApiKey);
    try {
      let req$ = this.http.post<ScanModToolResponse>(
        `${this.requireWorkerUrl()}/api/admin/scan-mod-tool`,
        params,
        { headers }
      );
      if (signal) {
        if (signal.aborted) {
          throw new DOMException('Scan aborted', 'AbortError');
        }
        req$ = req$.pipe(takeUntil(fromEvent(signal, 'abort')));
      }
      return await firstValueFrom(req$);
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        throw new DOMException('Scan aborted', 'AbortError');
      }
      throw this.toScannerError(error, 'ไม่สามารถสแกนเว็บ Mod Tool ได้');
    }
  }

  async parseFacebookPost(
    text: string,
    systems: string[],
    customApiKey?: string,
    model = DEFAULT_GEMINI_MODELS[0].id
  ): Promise<ParsedFbPostResult> {
    const headers = await this.buildAuthHeaders(customApiKey);
    try {
      const res = await firstValueFrom(
        this.http.post<Partial<ParsedFbPostResult>>(
          `${this.requireWorkerUrl()}/api/admin/parse-fb-post`,
          { text, systems, model },
          { headers }
        )
      );
      return {
        gameTitle: String(res?.gameTitle ?? '').trim(),
        system: String(res?.system ?? '').trim(),
        model: String(res?.model ?? model).trim()
      };
    } catch (error) {
      throw this.toScannerError(error, 'ไม่สามารถวิเคราะห์ข้อความจาก Facebook Post ได้');
    }
  }

  async fetchProxiedImage(url: string): Promise<Blob> {
    const headers = await this.buildAuthHeaders();
    try {
      return await firstValueFrom(
        this.http.post(
          `${this.requireWorkerUrl()}/api/admin/proxy-image`,
          { url },
          { headers, responseType: 'blob' }
        )
      );
    } catch (error) {
      throw this.toScannerError(error, 'ไม่สามารถโหลดรูปปกจากเว็บ Mod Tool ได้');
    }
  }

  private requireWorkerUrl(): string {
    if (!this.workerUrl) {
      throw new ModToolScannerError('ยังไม่ได้ตั้งค่า Worker URL');
    }
    return this.workerUrl;
  }

  private async buildAuthHeaders(customApiKey?: string): Promise<HttpHeaders> {
    const authMaybeReady = this.auth as Auth & { authStateReady?: () => Promise<void> };
    if (typeof authMaybeReady.authStateReady === 'function') {
      await authMaybeReady.authStateReady();
    }
    const user = this.auth.currentUser;
    if (!user) {
      throw new ModToolScannerError('กรุณาเข้าสู่ระบบผู้ดูแลก่อนใช้งาน');
    }
    const token = await user.getIdToken();
    let headers = new HttpHeaders().set('Authorization', `Bearer ${token}`);
    const key = customApiKey?.trim();
    if (key) {
      headers = headers.set('X-Gemini-Api-Key', key);
    }
    return headers;
  }

  private toScannerError(error: unknown, fallback: string): ModToolScannerError {
    if (error instanceof ModToolScannerError) return error;
    if (error instanceof HttpErrorResponse) {
      const payload = error.error as { error?: string; code?: string; prompt?: string } | null;
      const isQuota = error.status === 429 || payload?.code === 'QUOTA_EXCEEDED';
      const msg = payload?.error || (isQuota ? 'โควต้า Gemini API เต็ม (429) กรุณาสลับโมเดลหรือเปลี่ยน API Key' : fallback);
      return new ModToolScannerError(msg, isQuota, payload?.prompt);
    }
    if (error instanceof Error) {
      return new ModToolScannerError(error.message || fallback);
    }
    return new ModToolScannerError(fallback);
  }

  private readLocalStorage(key: string): string | null {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  private writeLocalStorage(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // ignore storage quota errors
    }
  }

  private removeLocalStorage(key: string): void {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
  }
}
