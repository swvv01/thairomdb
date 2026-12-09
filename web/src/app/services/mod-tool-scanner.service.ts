import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Auth } from '@angular/fire/auth';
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

export interface ModToolTranslatorProfile {
  /** ชื่อ shortName ของทีมแปลในระบบ (เทียบแบบไม่สนตัวพิมพ์เล็ก-ใหญ่) */
  shortName: string;
  /** เปิดใช้งานสแกนเป็นค่าเริ่มต้นหรือไม่ (default: true) */
  enabled?: boolean;
  /** URL เฉพาะสำหรับสแกน หากต้องการใช้แทน translator.modTool */
  scanUrl?: string;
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
}

export const SUPPORTED_MOD_TOOL_PROFILES: readonly ModToolTranslatorProfile[] = [
  {
    shortName: 'monster-plae',
    scanUrl: 'https://monster-plae.pages.dev/patches/patches.json',
    sortBy: 'newUntil',
    sortDirection: 'desc',
    includeFields: ['game', 'platform', 'newUntil']
  }
];

export interface ScannedModGame {
  gameTitle: string;
  system: string;
  patchVersion: string;
  coverUrl: string;
}

export interface ScanModToolResponse {
  unchanged: boolean;
  hash: string;
  finalUrl: string;
  model: string;
  games: ScannedModGame[];
  prompt?: string;
}

export interface ModToolDiffCard {
  key: string;
  kind: 'new' | 'update';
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
  editablePatchVersion?: string;
}

export interface TranslatorScanLog {
  translatorId: string;
  translatorName: string;
  status: 'ok' | 'unchanged' | 'error' | 'quota';
  message: string;
  gameCount: number;
  newCount: number;
  updateCount: number;
  scannedAt: string;
}

export interface PersistedModScanState {
  cards: ModToolDiffCard[];
  translatorHashes: Record<string, string>;
  translatorLogs: Record<string, TranslatorScanLog>;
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
  coverUrl?: string;
  haveUpdateFlag?: boolean;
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
const DISABLED_TEAMS_STORAGE_KEY = 'thairomdb_mod_scanner_disabled_teams';
const SCAN_STATE_STORAGE_KEY = 'thairomdb_mod_scanner_state';
const PREFILL_KEY_PREFIX = 'thairomdb_patch_prefill_';
export const PREFILL_DONE_STORAGE_KEY = 'thairomdb_patch_prefill_done';

export function normalizeVersionLine(patchVersion: string): string {
  const firstLine = String(patchVersion ?? '').trim().split(/\r?\n/)[0] ?? '';
  return firstLine
    .trim()
    .toLowerCase()
    .replace(/^(?:version|ver|v)[\s.:_-]*/i, '')
    .replace(/\s+/g, '')
    .trim();
}

export function normalizeGameTitleKey(title: string): string {
  return String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function diffScannedGames(
  translator: Translator,
  scanned: readonly ScannedModGame[],
  existingPatches: readonly Patch[]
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

    if (!existing) {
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
        coverUrl
      });
      continue;
    }

    const existingVer = normalizeVersionLine(existing.patchVersion);
    const scannedVer = normalizeVersionLine(patchVersion);
    if (existingVer && scannedVer && existingVer !== scannedVer) {
      const key = `update:${existing.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const existingFirstLine = String(existing.patchVersion ?? '').trim().split(/\r?\n/)[0]?.trim() || existingVer;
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
        editablePatchVersion: patchVersion
      });
    }
  }

  return cards;
}

@Injectable({ providedIn: 'root' })
export class ModToolScannerService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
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
    if (raw === null) return 10;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 10;
  }

  saveMaxGames(value: number): void {
    this.writeLocalStorage(MAX_GAMES_STORAGE_KEY, String(value));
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
      translatorHashes: {},
      translatorLogs: {},
      hiddenKeys: [],
      openedKeys: [],
      completedKeys: [],
      lastScannedAt: null
    };
    const raw = this.readLocalStorage(SCAN_STATE_STORAGE_KEY);
    if (!raw) return empty;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedModScanState>;
      return {
        cards: Array.isArray(parsed.cards) ? parsed.cards : [],
        translatorHashes: parsed.translatorHashes && typeof parsed.translatorHashes === 'object' ? parsed.translatorHashes : {},
        translatorLogs: parsed.translatorLogs && typeof parsed.translatorLogs === 'object' ? parsed.translatorLogs : {},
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
      previousHash?: string;
      model: string;
      maxContentChars?: number;
      maxGames?: number;
      sortBy?: string;
      sortDirection?: 'asc' | 'desc';
      includeFields?: string[];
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
