import { Injectable, inject } from '@angular/core';
import { Database, get, ref, remove, set, update } from '@angular/fire/database';
import { Observable, catchError, firstValueFrom, from, map, throwError } from 'rxjs';
import { Patch, PatchDraft, Translator, Tag } from '../models/patch.models';
import { RepositoryError } from './repository-error';
import { PatchCacheService } from '../services/patch-cache.service';
import { FirestoreCacheService } from '../services/firestore-cache.service';
import { EdgeDataService } from '../services/edge-data.service';
import { removeFacebookReference } from '../shared/url.util';

type PatchDocument = Omit<Patch, 'id'>;

const clean = (value: string): string => value.trim().replace(/\s+/g, ' ');

@Injectable({ providedIn: 'root' })
export class PatchRepository {
  private readonly database = inject(Database);
  private readonly patchCache = inject(PatchCacheService);
  private readonly cache = inject(FirestoreCacheService);
  private readonly edgeData = inject(EdgeDataService);
  private readonly patches = 'patches';

  private async fetchPatches(isForced?: boolean, localSavedAt?: number | null): Promise<{ data: Record<string, unknown>; isSameAsLocal?: boolean }> {
    return this.edgeData.fetchRaw<Record<string, unknown>>(
      'patches',
      isForced,
      localSavedAt,
      async () => {
        throw new RepositoryError('ไม่สามารถโหลดข้อมูลแพตช์จาก Edge Worker ได้ กรุณาตรวจสอบการเชื่อมต่อ', 'read');
      }
    );
  }

  watchAll(): Observable<Patch[]> {
    return this.patchCache.get((isForced, localSavedAt) => from(this.fetchPatches(isForced, localSavedAt)).pipe(
      map((result) => {
        if (result.isSameAsLocal) {
          return { data: [] as Patch[], isSameAsLocal: true };
        }
        const rows = Object.entries(result.data ?? {}).map(([id, data]) => ({ id, ...(data as Record<string, unknown>) } as Record<string, unknown>));
        const patches: Patch[] = rows.map((row) => ({
          id: String(row['id']),
          updateDate: String(row['updateDate'] ?? ''),
          haveUpdateFlag: row['haveUpdateFlag'] === true,
          patchVersion: String(row['patchVersion'] ?? ''),
          playTime: typeof row['playTime'] === 'number' ? row['playTime'] : null,
          playTimeFull: typeof row['playTimeFull'] === 'number' ? row['playTimeFull'] : null,
          gameTitle: String(row['gameTitle'] ?? ''),
          system: String(row['system'] ?? ''),
          translatorId: String(row['translatorId'] ?? ''),
          translatedBy: String(row['translatedBy'] ?? ''),
          patchTool: String(row['patchTool'] ?? ''),
          tags: Array.isArray(row['tags']) ? row['tags'].map(String) : [],
          coverUrl: String(row['coverUrl'] ?? ''),
          patchFileUrl: String(row['patchFileUrl'] ?? ''),
          patchedRomUrl: String(row['patchedRomUrl'] ?? ''),
          referenceText: String(row['referenceText'] ?? ''),
          referenceUrl: String(row['referenceUrl'] ?? ''),
          walkthroughUrl: String(row['walkthroughUrl'] ?? '')
        }));
        return { data: patches, isSameAsLocal: false };
      })
    )).pipe(
      map((rows) => rows.map((row) => this.normalizePatchRow(row, String(row['id'])))),
      catchError(() => throwError(() => new RepositoryError('ไม่สามารถโหลดรายการแพตช์ได้', 'read')))
    );
  }

  private normalizePatchRow(row: Patch | Record<string, unknown>, id: string): Patch {
    const r = row as Record<string, unknown>;
    return {
      id,
      updateDate: String(r['updateDate'] ?? ''),
      haveUpdateFlag: r['haveUpdateFlag'] === true,
      patchVersion: String(r['patchVersion'] ?? ''),
      playTime: typeof r['playTime'] === 'number' ? r['playTime'] : null,
      playTimeFull: typeof r['playTimeFull'] === 'number' ? r['playTimeFull'] : null,
      gameTitle: String(r['gameTitle'] ?? ''),
      system: String(r['system'] ?? ''),
      translatorId: String(r['translatorId'] ?? ''),
      translatedBy: String(r['translatedBy'] ?? ''),
      patchTool: String(r['patchTool'] ?? ''),
      tags: Array.isArray(r['tags']) ? r['tags'].map(String) : [],
      coverUrl: String(r['coverUrl'] ?? ''),
      patchFileUrl: String(r['patchFileUrl'] ?? ''),
      patchedRomUrl: String(r['patchedRomUrl'] ?? ''),
      referenceText: String(r['referenceText'] ?? ''),
      referenceUrl: String(r['referenceUrl'] ?? ''),
      walkthroughUrl: String(r['walkthroughUrl'] ?? '')
    };
  }

  clearCache(): void { this.patchCache.clear(); }

  async getById(id: string): Promise<Patch | undefined> {
    try {
      const snapshot = await get(ref(this.database, `${this.patches}/${id}`));
      if (!snapshot.exists()) return undefined;
      const row = snapshot.val() as Record<string, unknown>;
      return this.normalizePatchRow(row, id);
    } catch {
      // Offline fallback: check from cached list
      const cached = await new Promise<Patch | undefined>((resolve) => {
        this.watchAll().subscribe({
          next: (patches) => resolve(patches.find((p) => p.id === id)),
          error: () => resolve(undefined)
        });
      });
      if (cached) return cached;
      throw new RepositoryError('ไม่สามารถโหลดข้อมูลแพตช์ได้', 'read');
    }
  }

  async create(draft: PatchDraft, coverUrl: string, id?: string): Promise<string> {
    const patchId = id ?? crypto.randomUUID();
    const data = await this.buildDocument(draft, coverUrl, draft.updateDate);
    try {
      await set(ref(this.database, `${this.patches}/${patchId}`), data);
      return patchId;
    } catch (error) {
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError('ไม่มีสิทธิ์บันทึกแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว', 'create');
      }
      throw new RepositoryError('ไม่สามารถบันทึกแพตช์ได้', 'create');
    }
  }

  private isPermissionDenied(error: unknown): boolean {
    return typeof error === 'object' && error !== null &&
      String((error as { code?: unknown }).code ?? '').toLowerCase().includes('permission-denied');
  }

  async update(id: string, draft: PatchDraft, coverUrl?: string): Promise<void> {
    try {
      const existing = await this.getById(id);
      if (!existing) throw new RepositoryError('ไม่พบแพตช์ที่ต้องการแก้ไข', 'update');
      const data = await this.buildDocument(draft, coverUrl ?? existing.coverUrl, draft.updateDate || existing.updateDate);
      await set(ref(this.database, `${this.patches}/${id}`), data);
    } catch (error) {
      if (error instanceof RepositoryError) throw error;
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError('ไม่มีสิทธิ์แก้ไขแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว', 'update');
      }
      throw new RepositoryError('ไม่สามารถแก้ไขแพตช์ได้', 'update');
    }
  }

  async quickUpdateVersion(
    id: string,
    patchVersion: string,
    updateDate: string | null,
    haveUpdateFlag: boolean,
    patchTool?: string
  ): Promise<void> {
    try {
      const updates: Record<string, unknown> = {
        [`${this.patches}/${id}/patchVersion`]: patchVersion.trim(),
        [`${this.patches}/${id}/haveUpdateFlag`]: haveUpdateFlag === true
      };
      if (updateDate) {
        updates[`${this.patches}/${id}/updateDate`] = updateDate;
      }
      const cleanTool = clean(removeFacebookReference(patchTool ?? ''));
      if (cleanTool) {
        updates[`${this.patches}/${id}/patchTool`] = cleanTool;
      }
      await update(ref(this.database), updates);
    } catch (error) {
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError('ไม่มีสิทธิ์แก้ไขแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว', 'update');
      }
      throw new RepositoryError('ไม่สามารถอัปเดตเวอร์ชันแพตช์ได้', 'update');
    }
  }

  async batchSilentUpdate(
    items: ReadonlyArray<{ id: string; patchVersion: string; patchTool?: string }>
  ): Promise<number> {
    try {
      const updates: Record<string, unknown> = {};
      let count = 0;
      for (const item of items) {
        const version = item.patchVersion.trim();
        if (!item.id || !version) continue;
        updates[`${this.patches}/${item.id}/patchVersion`] = version;
        updates[`${this.patches}/${item.id}/haveUpdateFlag`] = false;
        const cleanTool = clean(removeFacebookReference(item.patchTool ?? ''));
        if (cleanTool) {
          updates[`${this.patches}/${item.id}/patchTool`] = cleanTool;
        }
        count += 1;
      }
      if (count === 0) return 0;
      await update(ref(this.database), updates);
      return count;
    } catch (error) {
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError('ไม่มีสิทธิ์แก้ไขแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว', 'update');
      }
      throw new RepositoryError('ไม่สามารถอัปเดตแพตช์แบบเงียบได้', 'update');
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await remove(ref(this.database, `${this.patches}/${id}`));
    } catch (error) {
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError('ไม่มีสิทธิ์ลบแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว', 'delete');
      }
      throw new RepositoryError('ไม่สามารถลบแพตช์ได้', 'delete');
    }
  }

  async batchUpdatePatchToolByTranslator(
    translatorId: string,
    newPatchTool: string
  ): Promise<{ count: number; edgeSynced: boolean }> {
    try {
      const patches = await firstValueFrom(this.watchAll());
      const matching = patches.filter((p) => p.translatorId === translatorId);
      if (matching.length === 0) {
        return { count: 0, edgeSynced: true };
      }

      const cleanTool = clean(removeFacebookReference(newPatchTool));
      const updates: Record<string, string> = {};
      for (const patch of matching) {
        updates[`${this.patches}/${patch.id}/patchTool`] = cleanTool;
      }

      await update(ref(this.database), updates);

      this.clearCache();
      this.cache.clear('patches');

      const edgeSynced = await this.edgeData.syncEdge('patches');
      return { count: matching.length, edgeSynced };
    } catch (error) {
      if (error instanceof RepositoryError) throw error;
      if (this.isPermissionDenied(error)) {
        throw new RepositoryError(
          'ไม่มีสิทธิ์แก้ไขแพตช์: ตรวจสอบว่า UID นี้อยู่ใน admins และ deploy Firestore Rules แล้ว',
          'update'
        );
      }
      throw new RepositoryError('ไม่สามารถอัปเดต Patch Tool ได้', 'update');
    }
  }

  private async buildDocument(draft: PatchDraft, coverUrl: string, updateDate: string): Promise<PatchDocument> {
    const translator = await this.getTranslator(draft.translatorId);
    const system = await this.getSystem(draft.system);
    const tags = await this.getMasterTags(draft.tags);
    const fields = [draft.gameTitle, draft.system];
    if (fields.some((field) => !clean(field))) throw new RepositoryError('ข้อมูลแพตช์ไม่ครบถ้วน', 'create');
    return {
      updateDate, haveUpdateFlag: draft.haveUpdateFlag === true, patchVersion: draft.patchVersion.trim(),
      playTime: typeof draft.playTime === 'number' && draft.playTime >= 0 ? draft.playTime : null,
      playTimeFull: typeof draft.playTimeFull === 'number' && draft.playTimeFull >= 0 ? draft.playTimeFull : null,
      gameTitle: clean(draft.gameTitle), system: system.shortName,
      translatorId: translator.id, translatedBy: translator.name, patchTool: clean(draft.patchTool),
      tags, coverUrl: coverUrl.trim(), patchFileUrl: draft.patchFileUrl.trim(),
      patchedRomUrl: draft.patchedRomUrl.trim(), referenceText: clean(draft.referenceText), referenceUrl: draft.referenceUrl.trim(),
      walkthroughUrl: draft.walkthroughUrl.trim()
    };
  }

  private getSystem(name: string): Promise<{ shortName: string }> {
    const normalized = clean(name);
    return new Promise((resolve, reject) => {
      this.cache.get('systems', () => from(get(ref(this.database, 'systems'))).pipe(map((snapshot) => Object.entries((snapshot.val() ?? {}) as Record<string, unknown>).map(([id, data]) => ({ id, ...(data as Record<string, unknown>) } as Record<string, unknown>))))).subscribe({
        next: (rows) => {
          const row = rows.find((item) => {
            const shortName = clean(String(item['shortName'] ?? '')).toLocaleLowerCase('th');
            const fullName = clean(String(item['name'] ?? '')).toLocaleLowerCase('th');
            return shortName === normalized.toLocaleLowerCase('th') || fullName === normalized.toLocaleLowerCase('th');
          });
          row ? resolve({ shortName: clean(String(row['shortName'])) }) : reject(new RepositoryError('ไม่พบเครื่องเกมที่เลือก', 'create'));
        },
        error: () => reject(new RepositoryError('ไม่สามารถตรวจสอบเครื่องเกมได้', 'create'))
      });
    });
  }

  private getTranslator(id: string): Promise<Translator> {
    return new Promise((resolve, reject) => {
      this.cache.get('translators', () => from(get(ref(this.database, 'translators'))).pipe(map((snapshot) => Object.entries((snapshot.val() ?? {}) as Record<string, unknown>).map(([id, data]) => ({ id, ...(data as Record<string, unknown>) } as Record<string, unknown>))))).subscribe({
        next: (rows) => { const row = rows.find((item) => String(item['id']) === id) as Record<string, unknown> | undefined; row ? resolve({ id, shortName: clean(String(row['shortName'] ?? '')), name: clean(String(row['name'] ?? '')) }) : reject(new RepositoryError('ไม่พบทีมแปลที่เลือก', 'create')); },
        error: () => reject(new RepositoryError('ไม่สามารถตรวจสอบทีมแปลได้', 'create'))
      });
    });
  }

  private getMasterTags(ids: string[]): Promise<string[]> {
    return new Promise((resolve, reject) => {
      this.cache.get('tags', () => from(get(ref(this.database, 'tags'))).pipe(map((snapshot) => Object.entries((snapshot.val() ?? {}) as Record<string, unknown>).map(([id, data]) => ({ id, ...(data as Record<string, unknown>) } as Record<string, unknown>))))).subscribe({
        next: (rows) => {
          const selected = new Set(ids);
          resolve([...new Set(rows.filter((row) => selected.has(String(row['id']))).map((row) => String(row['id']))) ]);
        },
        error: () => reject(new RepositoryError('ไม่สามารถตรวจสอบหมวดหมู่ได้', 'create'))
      });
    });
  }
}
