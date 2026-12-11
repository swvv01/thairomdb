import { jwtVerify, createRemoteJWKSet } from 'jose';

const FIREBASE_PROJECT_ID = 'thairomdb';
const FIREBASE_DATABASE_URL = 'https://thairomdb-default-rtdb.asia-southeast1.firebasedatabase.app';
const JWKS_URI = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const JWKS = createRemoteJWKSet(new URL(JWKS_URI));
const ALLOWED_COLLECTIONS = new Set(['patches', 'tags', 'systems', 'translators', 'sidebarLinks', 'articles', 'marquees']);

export interface Env {
  COVERS_BUCKET: R2Bucket;
  PUBLIC_URL_BASE: string;
  PURGE_KEY?: string;
  FIREBASE_DB_SECRET?: string;
  GEMINI_API_KEY?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*', // ปรับเป็นโดเมนของแอปจริงเมื่อ deploy production
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Purge-Key, X-Gemini-Api-Key',
      'Access-Control-Expose-Headers': 'X-Edge-Cached-At, X-Cache-Status',
    };

    // จัดการ Preflight Request (CORS)
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Endpoint: ดึงข้อมูลพร้อม R2 Global Cache (รองรับทั้ง GET และ HEAD)
    const dataMatch = url.pathname.match(/^\/api\/data\/([a-zA-Z0-9_-]+)$/);
    if (['GET', 'HEAD'].includes(request.method) && dataMatch) {
      const collection = dataMatch[1];
      if (!ALLOWED_COLLECTIONS.has(collection)) {
        return new Response(JSON.stringify({ error: `Collection '${collection}' not found or not allowed` }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const isFresh = url.searchParams.get('fresh') === 'true' || url.searchParams.get('fresh') === '1';
      const purgeKey = request.headers.get('X-Purge-Key');
      const expectedKey = (env as unknown as { PURGE_KEY?: string }).PURGE_KEY || 'thairomdb-cache-key-2026';
      const isAuthorizedBypass = isFresh && purgeKey === expectedKey;

      const cacheUrl = new URL(url.pathname, url.origin);
      const cacheKey = new Request(cacheUrl.toString());
      const r2CacheKey = `cache/${collection}.json`;

      // 1. ตรวจสอบ Global Cache ใน R2 (เมื่อไม่ได้ส่งคำสั่ง Bypass)
      if (!isAuthorizedBypass && env.COVERS_BUCKET) {
        if (request.method === 'HEAD') {
          try {
            const r2Head = await env.COVERS_BUCKET.head(r2CacheKey);
            if (r2Head) {
              const cachedAt = r2Head.customMetadata?.['cachedAt'] || r2Head.uploaded.toISOString();
              return new Response(null, {
                status: 200,
                headers: {
                  ...corsHeaders,
                  'Content-Type': 'application/json',
                  'Cache-Control': 'no-cache, must-revalidate',
                  'X-Edge-Cached-At': cachedAt,
                  'X-Cache-Status': 'R2-HIT'
                }
              });
            }
          } catch (r2Err) {
            console.warn(`R2 head check failed for ${collection}:`, r2Err);
          }
        } else {
          try {
            const r2Object = await env.COVERS_BUCKET.get(r2CacheKey);
            if (r2Object) {
              const data = await r2Object.text();
              const cachedAt = r2Object.customMetadata?.['cachedAt'] || r2Object.uploaded.toISOString();
              return new Response(data, {
                status: 200,
                headers: {
                  ...corsHeaders,
                  'Content-Type': 'application/json',
                  'Cache-Control': 'no-cache, must-revalidate',
                  'X-Edge-Cached-At': cachedAt,
                  'X-Cache-Status': 'R2-HIT'
                }
              });
            }
          } catch (r2Err) {
            console.warn(`R2 cache read failed for ${collection}:`, r2Err);
          }
        }
      }

      // 2. ถ้าไม่มีใน R2 หรือเป็นคำสั่ง Bypass (Admin Force Refresh) -> ดึงจาก Firebase RTDB
      try {
        const dbSecret = env.FIREBASE_DB_SECRET;
        const authParam = dbSecret ? `?auth=${encodeURIComponent(dbSecret)}` : '';
        const fbRes = await fetch(`${FIREBASE_DATABASE_URL}/${collection}.json${authParam}`);
        if (!fbRes.ok) {
          return new Response(JSON.stringify({ error: `Firebase responded with status ${fbRes.status}` }), {
            status: fbRes.status,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        const data = await fbRes.text();
        const cachedAt = new Date().toISOString();

        // บันทึกเข้า R2 เป็น Global Cache สำหรับทุก POP ทั่วโลก
        if (env.COVERS_BUCKET) {
          await env.COVERS_BUCKET.put(r2CacheKey, data, {
            customMetadata: { cachedAt },
            httpMetadata: { contentType: 'application/json' }
          });
        }

        // ล้าง Local POP Cache ตกค้างถ้ามี
        ctx.waitUntil(caches.default.delete(cacheKey).catch(() => undefined));

        const responseHeaders = {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, must-revalidate',
          'X-Edge-Cached-At': cachedAt,
          'X-Cache-Status': isAuthorizedBypass ? 'BYPASS' : 'MISS'
        };

        if (request.method === 'HEAD') {
          return new Response(null, { status: 200, headers: responseHeaders });
        }
        return new Response(data, { status: 200, headers: responseHeaders });
      } catch (err) {
        console.error(`Fetch from Firebase failed for ${collection}:`, err);
        return new Response(JSON.stringify({ error: `Failed to fetch ${collection} from Firebase RTDB` }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }

    // Endpoint: เคลียร์ Cloudflare Edge Cache และ R2 Cache (กรณีฉุกเฉินหรือ manual maintenance)
    if (request.method === 'POST' && url.pathname === '/api/clear-cache') {
      const purgeKey = request.headers.get('X-Purge-Key');
      const expectedKey = (env as unknown as { PURGE_KEY?: string }).PURGE_KEY || 'thairomdb-cache-key-2026';
      if (purgeKey !== expectedKey) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
      }
      try {
        let targetCollection = url.searchParams.get('collection');
        if (!targetCollection) {
          try {
            const body = await request.clone().json() as { collection?: string };
            if (body && typeof body.collection === 'string') {
              targetCollection = body.collection;
            }
          } catch {
            // body is optional or not JSON
          }
        }

        const cache = caches.default;
        const collectionsToPurge = targetCollection
          ? [targetCollection]
          : Array.from(ALLOWED_COLLECTIONS);

        await Promise.all(
          collectionsToPurge.flatMap((col) => {
            const cacheUrl = new URL(`/api/data/${col}`, url.origin);
            const ops: Promise<unknown>[] = [cache.delete(new Request(cacheUrl.toString()))];
            if (env.COVERS_BUCKET) {
              ops.push(env.COVERS_BUCKET.delete(`cache/${col}.json`).catch(() => undefined));
            }
            return ops;
          })
        );

        return new Response(JSON.stringify({
          success: true,
          message: targetCollection ? `Cache cleared for ${targetCollection}` : 'All data caches cleared'
        }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      } catch (err) {
        console.error('Clear cache failed:', err);
        return new Response(JSON.stringify({ error: 'Failed to clear cache' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }

    // Endpoint: Backfill Cache-Control สำหรับรูปภาพใน R2 ทั้งหมด (Batching ด้วย cursor)
    if (request.method === 'POST' && url.pathname === '/api/admin/backfill-covers-cache') {
      const purgeKey = request.headers.get('X-Purge-Key');
      const expectedKey = (env as unknown as { PURGE_KEY?: string }).PURGE_KEY || 'thairomdb-cache-key-2026';
      if (purgeKey !== expectedKey) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
      }

      if (!env.COVERS_BUCKET) {
        return new Response(JSON.stringify({ error: 'COVERS_BUCKET not configured' }), { status: 500, headers: corsHeaders });
      }

      try {
        const limitParam = url.searchParams.get('limit');
        const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 100, 1), 200) : 100;
        const cursor = url.searchParams.get('cursor') || undefined;

        const listOptions: R2ListOptions = {
          prefix: 'covers/',
          limit,
        };
        (listOptions as unknown as { include?: string[] }).include = ['httpMetadata', 'customMetadata'];
        if (cursor) {
          listOptions.cursor = cursor;
        }

        const listed = await env.COVERS_BUCKET.list(listOptions);
        const targetCacheControl = 'public, max-age=31536000, immutable';
        let updated = 0;
        let skipped = 0;

        for (const obj of listed.objects) {
          // ถ้ามี Cache-Control เป้าหมายอยู่แล้ว ให้ข้ามเพื่อประหยัด R2 operation
          if (obj.httpMetadata?.cacheControl === targetCacheControl) {
            skipped++;
            continue;
          }

          const r2Obj = await env.COVERS_BUCKET.get(obj.key);
          if (r2Obj) {
            await env.COVERS_BUCKET.put(obj.key, r2Obj.body, {
              httpMetadata: {
                contentType: r2Obj.httpMetadata?.contentType || 'image/webp',
                cacheControl: targetCacheControl,
              },
              customMetadata: r2Obj.customMetadata,
            });
            updated++;
          }
        }

        return new Response(JSON.stringify({
          success: true,
          processed: listed.objects.length,
          updated,
          skipped,
          nextCursor: listed.truncated ? listed.cursor : null,
          hasMore: listed.truncated,
        }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } catch (err) {
        console.error('Backfill cache control failed:', err);
        return new Response(JSON.stringify({ error: 'Failed to backfill cache control' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // ตรวจสอบสิทธิ์ สำหรับ POST (/upload) และ DELETE (/delete)
    if (['POST', 'DELETE'].includes(request.method)) {
      const authHeader = request.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Unauthorized: No token provided' }), { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
      }

      const token = authHeader.split('Bearer ')[1];
      try {
        const { payload } = await jwtVerify(token, JWKS, {
          issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
          audience: FIREBASE_PROJECT_ID,
        });

        if (!payload.sub) {
          throw new Error('Invalid token payload');
        }
      } catch (e) {
        console.error('JWT Verification failed:', e);
        return new Response(JSON.stringify({ error: 'Unauthorized: Invalid token' }), { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
      }
    }

    // Endpoint: อัปโหลดรูปภาพ
    if (request.method === 'POST' && url.pathname === '/upload') {
      try {
        const formData = await request.formData();
        const file = formData.get('file') as File | null;
        const patchId = formData.get('patchId') as string | null;

        if (!file) {
          return new Response(JSON.stringify({ error: 'Missing file' }), { status: 400, headers: corsHeaders });
        }

        // จัดการชื่อไฟล์ โดยใช้ patchId หรือ random UUID
        const extension = file.name.split('.').pop() || 'jpg';
        const filename = patchId ? `${patchId}.${extension}` : `${crypto.randomUUID()}.${extension}`;
        const objectName = `covers/${filename}`;

        // บันทึกไฟล์ลง R2 Bucket พร้อม Cache-Control 1 ปี (immutable)
        await env.COVERS_BUCKET.put(objectName, file.stream(), {
          httpMetadata: { 
            contentType: file.type,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });

        const publicUrl = `${env.PUBLIC_URL_BASE}/${objectName}`;

        return new Response(JSON.stringify({ 
          success: true, 
          url: publicUrl,
          objectName: objectName
        }), { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
      } catch (e) {
        console.error(e);
        return new Response(JSON.stringify({ error: 'Upload failed' }), { status: 500, headers: corsHeaders });
      }
    }

    // Endpoint: ลบรูปภาพ
    if (request.method === 'DELETE' && url.pathname === '/delete') {
      try {
        const body = (await request.json()) as { url?: string; objectName?: string };
        let objectName = body.objectName;
        
        // หากส่ง url มา ให้สกัด objectName ออกมา (ตัด PUBLIC_URL_BASE ออก)
        if (body.url && env.PUBLIC_URL_BASE) {
          const parsedUrl = new URL(body.url);
          // เอา path ที่ไม่มี / นำหน้ามาใช้เป็น objectName (หรือปรับตาม logic ของ PUBLIC_URL_BASE)
          // เช่น https://pub-xxx.r2.dev/covers/xxx.jpg -> objectName = covers/xxx.jpg
          if (body.url.startsWith(env.PUBLIC_URL_BASE)) {
             objectName = body.url.substring(env.PUBLIC_URL_BASE.length + 1);
          } else {
             // Fallback
             objectName = parsedUrl.pathname.substring(1);
          }
        }

        if (!objectName) {
           return new Response(JSON.stringify({ error: 'Missing objectName or url' }), { status: 400, headers: corsHeaders });
        }

        await env.COVERS_BUCKET.delete(objectName);
        
        return new Response(JSON.stringify({ success: true }), { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
      } catch (e) {
        console.error(e);
        return new Response(JSON.stringify({ error: 'Delete failed' }), { status: 500, headers: corsHeaders });
      }
    }

    // Endpoint: ดึงรายชื่อโมเดล Gemini ที่รองรับ generateContent
    if (request.method === 'POST' && url.pathname === '/api/admin/gemini-models') {
      const apiKey = request.headers.get('X-Gemini-Api-Key')?.trim() || env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        return jsonResponse({ error: 'ยังไม่ได้ตั้งค่า Gemini API Key (กรุณาใส่ในหน้าเว็บหรือตั้งค่า GEMINI_API_KEY ใน Worker)' }, 400, corsHeaders);
      }

      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`);
        if (res.status === 429) {
          return jsonResponse({ error: 'โควต้า Gemini API เต็ม (429)', code: 'QUOTA_EXCEEDED' }, 429, corsHeaders);
        }
        const data = await res.json() as {
          models?: Array<{
            name?: string;
            displayName?: string;
            supportedGenerationMethods?: string[];
          }>;
          error?: { message?: string; status?: string };
        };
        if (!res.ok) {
          if (data.error?.status === 'RESOURCE_EXHAUSTED') {
            return jsonResponse({ error: 'โควต้า Gemini API เต็ม (429)', code: 'QUOTA_EXCEEDED' }, 429, corsHeaders);
          }
          return jsonResponse({ error: data.error?.message || `Gemini API error (${res.status})` }, res.status, corsHeaders);
        }

        const excluded = /embedding|imagen|veo|tts|aqa|audio|robotics|computer-use/i;
        const models = (data.models ?? [])
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => {
            const id = String(m.name ?? '').replace(/^models\//, '');
            return { id, displayName: String(m.displayName || id) };
          })
          .filter((m) => m.id && !excluded.test(m.id));

        return jsonResponse({ models }, 200, corsHeaders);
      } catch (err) {
        console.error('Failed to list Gemini models:', err);
        return jsonResponse({ error: 'ไม่สามารถดึงรายชื่อโมเดล Gemini ได้' }, 502, corsHeaders);
      }
    }

    // Endpoint: Proxy รูปภาพปกจากเว็บ Mod Tool (หลีกเลี่ยงปัญหา CORS)
    if (request.method === 'POST' && url.pathname === '/api/admin/proxy-image') {
      try {
        const body = await request.json() as { url?: string };
        const parsed = parsePublicHttpUrl(body?.url ?? '');
        if (!parsed) {
          return jsonResponse({ error: 'URL รูปภาพไม่ถูกต้องหรือไม่รองรับ' }, 400, corsHeaders);
        }

        const imgRes = await fetch(parsed.toString(), {
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ThaiRomDB-Bot/1.0)' }
        });
        if (!imgRes.ok) {
          return jsonResponse({ error: `ไม่สามารถดาวน์โหลดรูปภาพได้ (${imgRes.status})` }, 502, corsHeaders);
        }

        const contentType = imgRes.headers.get('content-type') || '';
        if (!contentType.toLowerCase().startsWith('image/')) {
          return jsonResponse({ error: 'ไฟล์ปลายทางไม่ใช่รูปภาพ' }, 400, corsHeaders);
        }

        const contentLength = Number(imgRes.headers.get('content-length') || '0');
        if (contentLength > 10 * 1024 * 1024) {
          return jsonResponse({ error: 'รูปภาพมีขนาดใหญ่เกิน 10MB' }, 400, corsHeaders);
        }

        return new Response(imgRes.body, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': contentType,
            'Cache-Control': 'private, max-age=3600',
          }
        });
      } catch (err) {
        console.error('Proxy image failed:', err);
        return jsonResponse({ error: 'ไม่สามารถโหลดรูปภาพผ่าน Proxy ได้' }, 502, corsHeaders);
      }
    }

    // Endpoint: สแกนหน้าเว็บ Mod Tool ด้วย Gemini AI หรือดึง JSON ตรง
    if (request.method === 'POST' && url.pathname === '/api/admin/scan-mod-tool') {
      try {
        const body = await request.json() as {
          url?: string;
          maxGames?: number;
          sortBy?: string;
          sortDirection?: 'asc' | 'desc';
          includeFields?: string[];
          filterEquals?: Record<string, string | boolean>;
          filterNotEquals?: Record<string, string | boolean>;
        };

        const rawMaxGames = typeof body?.maxGames === 'number' ? body.maxGames : 10;
        const maxGames = rawMaxGames === 0
          ? 0
          : Math.min(Math.max(Math.round(rawMaxGames), 1), 200);
        const sortBy = typeof body?.sortBy === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(body.sortBy.trim())
          ? body.sortBy.trim()
          : undefined;
        const sortDirection: 'asc' | 'desc' = body?.sortDirection === 'asc' ? 'asc' : 'desc';
        const includeFields = Array.isArray(body?.includeFields)
          ? body.includeFields
              .map((f) => String(f).trim())
              .filter((f) => /^[a-z0-9_.-]{1,64}$/i.test(f))
              .slice(0, 20)
          : undefined;
        const sanitizeFilterMap = (raw: unknown): Record<string, string | boolean> | undefined =>
          raw && typeof raw === 'object' && !Array.isArray(raw)
            ? Object.fromEntries(
                Object.entries(raw as Record<string, unknown>)
                  .filter((entry): entry is [string, string | boolean] =>
                    /^[a-z0-9_.-]{1,64}$/i.test(entry[0]) && (typeof entry[1] === 'string' || typeof entry[1] === 'boolean')
                  )
                  .slice(0, 10)
              )
            : undefined;
        const filterEquals = sanitizeFilterMap(body?.filterEquals);
        const filterNotEquals = sanitizeFilterMap(body?.filterNotEquals);

        const cleanedUrl = cleanModToolUrl(body?.url ?? '');
        const parsed = parsePublicHttpUrl(cleanedUrl);
        if (!parsed) {
          return jsonResponse({ error: 'URL ของ Mod Tool ไม่ถูกต้อง' }, 400, corsHeaders);
        }

        const { finalUrl, catalogItems } = await fetchModToolContent(
          parsed.toString(),
          380_000,
          maxGames,
          sortBy,
          sortDirection,
          includeFields,
          2000,
          true,
          filterEquals,
          filterNotEquals
        );

        if (!catalogItems || catalogItems.length === 0) {
          return jsonResponse({ error: 'ไม่พบข้อมูล JSON รายการเกมจาก URL ที่ระบุ' }, 400, corsHeaders);
        }

        return jsonResponse({
          finalUrl,
          rawCatalog: catalogItems
        }, 200, corsHeaders);
      } catch (err) {
        console.error('Scan mod tool failed:', err);
        return jsonResponse({
          error: err instanceof Error ? err.message : 'ไม่สามารถสแกนเว็บ Mod Tool ได้'
        }, 500, corsHeaders);
      }
    }

    // Endpoint: วิเคราะห์ข้อความจาก Facebook Post เพื่อดึงชื่อเกมและเครื่องเกมด้วย Gemini AI
    if (request.method === 'POST' && url.pathname === '/api/admin/parse-fb-post') {
      const apiKey = request.headers.get('X-Gemini-Api-Key')?.trim() || env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        return jsonResponse({ error: 'ยังไม่ได้ตั้งค่า Gemini API Key (กรุณาใส่ในหน้าเว็บหรือตั้งค่า GEMINI_API_KEY ใน Worker)' }, 400, corsHeaders);
      }

      try {
        const body = await request.json() as {
          text?: string;
          systems?: string[];
          model?: string;
        };

        const postText = String(body?.text ?? '').trim().slice(0, 15_000);
        if (!postText) {
          return jsonResponse({ error: 'กรุณาวางข้อความจาก Facebook Post ก่อนวิเคราะห์' }, 400, corsHeaders);
        }

        const model = (body?.model || 'gemini-3.8-flash').trim();
        if (!/^[a-z0-9][a-z0-9._-]{1,64}$/i.test(model)) {
          return jsonResponse({ error: 'ชื่อโมเดล Gemini ไม่ถูกต้อง' }, 400, corsHeaders);
        }

        const systemsList = Array.isArray(body?.systems)
          ? body.systems.map((s) => String(s).trim()).filter(Boolean)
          : [];

        const prompt = buildFbPostParsePrompt(postText, systemsList);
        const geminiResult = await callGeminiGenerateJson(apiKey, model, prompt, {
          type: 'OBJECT',
          properties: {
            gameTitle: { type: 'STRING' },
            system: { type: 'STRING' }
          },
          required: ['gameTitle', 'system']
        });

        if (!geminiResult.ok) {
          return jsonResponse(geminiResult.errorBody, geminiResult.status, corsHeaders);
        }

        let parsed: { gameTitle?: string; system?: string } = {};
        try {
          parsed = JSON.parse(geminiResult.rawText || '{}') as { gameTitle?: string; system?: string };
        } catch {
          parsed = {};
        }

        return jsonResponse({
          gameTitle: String(parsed.gameTitle ?? '').trim().replace(/\s+/g, ' '),
          system: String(parsed.system ?? '').trim(),
          model
        }, 200, corsHeaders);
      } catch (err) {
        console.error('Parse Facebook post failed:', err);
        return jsonResponse({
          error: err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ข้อความได้'
        }, 500, corsHeaders);
      }
    }

    return new Response('Not found', { status: 404, headers: corsHeaders });
  },
};

function jsonResponse(payload: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function parsePublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function cleanModToolUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      if (key === 'fbclid' || key === 'mibextid' || key.startsWith('utm_')) {
        keysToDelete.push(key);
      }
    });
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function cleanHtmlForHashAndPrompt(text: string): string {
  return text
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/data:image\/[^"'\s)]+/gi, 'data:image/removed')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractRedirectTarget(html: string, baseUrl: string): string | null {
  if (html.length >= 8000) return null;
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const locationMatch = html.match(/location\.href\s*=\s*["']([^"']+)["']/i);
  const rawTarget = canonicalMatch?.[1] || locationMatch?.[1];
  if (!rawTarget) return null;
  try {
    const resolved = new URL(rawTarget, baseUrl);
    const current = new URL(baseUrl);
    if (resolved.toString() !== current.toString() && parsePublicHttpUrl(resolved.toString())) {
      return resolved.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchModToolContent(
  startUrl: string,
  maxTotalLen = 25_000,
  maxGames = 10,
  sortBy?: string,
  sortDirection: 'asc' | 'desc' = 'desc',
  includeFields?: string[],
  maxStringLen = 350,
  preserveNewlines = false,
  filterEquals?: Record<string, string | boolean>,
  filterNotEquals?: Record<string, string | boolean>
): Promise<{ finalUrl: string; combinedText: string; catalogItems?: Record<string, unknown>[] }> {
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; ThaiRomDB-Bot/1.0)' };
  const mainRes = await fetch(startUrl, { redirect: 'follow', headers });
  if (!mainRes.ok) {
    throw new Error(`โหลดหน้าเว็บ Mod Tool ไม่สำเร็จ (${mainRes.status})`);
  }

  let finalUrl = mainRes.url || startUrl;
  let mainHtml = await mainRes.text();

  const hopTarget = extractRedirectTarget(mainHtml, finalUrl);
  if (hopTarget) {
    const hopRes = await fetch(hopTarget, { redirect: 'follow', headers });
    if (hopRes.ok) {
      finalUrl = hopRes.url || hopTarget;
      mainHtml = await hopRes.text();
    }
  }

  // ถ้า URL หลักเป็นไฟล์ JSON หรือ JS catalog รายการเกมโดยตรง ให้ย่อแล้วส่งกลับทันที
  const directCompacted = compactCatalogJson(mainHtml, maxGames, sortBy, sortDirection, includeFields, maxStringLen, preserveNewlines, filterEquals, filterNotEquals);
  if (directCompacted) {
    return {
      finalUrl,
      combinedText: `=== JSON CATALOG (${finalUrl}) ===\n${directCompacted.jsonText}`.slice(0, maxTotalLen),
      catalogItems: directCompacted.items
    };
  }

  // รองรับเว็บที่ใช้ Supabase admin_catalog ผ่าน assets/supabase-config.js (เช่น murphy-th.com)
  const supabaseCatalog = await fetchSupabaseAdminCatalog(mainHtml, finalUrl, headers);
  if (supabaseCatalog) {
    const compacted = compactCatalogJson(supabaseCatalog, maxGames, sortBy, sortDirection, includeFields, maxStringLen, preserveNewlines, filterEquals, filterNotEquals);
    if (compacted) {
      return {
        finalUrl,
        combinedText: `=== JSON CATALOG (${finalUrl}) ===\n${compacted.jsonText}`.slice(0, maxTotalLen),
        catalogItems: compacted.items
      };
    }
  }

  const baseOrigin = new URL(finalUrl).origin;
  const jsonMatches = Array.from(mainHtml.matchAll(/["']([^"'?#\s]+\.json(?:\?[^"'\s]*)?)["']/gi))
    .map((m) => m[1])
    .filter((ref) => !/(?:^|\/)(?:manifest\.json|site\.webmanifest|favicon[^/]*\.json)/i.test(ref));

  const seenUrls = new Set<string>([finalUrl]);
  const jsonUrls: string[] = [];

  for (const ref of jsonMatches) {
    if (jsonUrls.length >= 3) break;
    try {
      const resolved = new URL(ref, finalUrl);
      if (resolved.origin === baseOrigin && !seenUrls.has(resolved.toString())) {
        seenUrls.add(resolved.toString());
        jsonUrls.push(resolved.toString());
      }
    } catch {
      // ignore invalid relative path
    }
  }

  // ให้ความสำคัญกับไฟล์ .json รายการเกมก่อน (แม้ HTML หลักจะยาวเกิน maxTotalLen)
  const catalogJsonParts: string[] = [];
  const catalogItemsAll: Record<string, unknown>[] = [];
  const otherJsonAssets: Array<{ url: string; text: string }> = [];
  const maxJsonFetchBytes = 3_000_000;

  for (const jsonUrl of jsonUrls) {
    try {
      const jsonRes = await fetch(jsonUrl, { redirect: 'follow', headers });
      if (!jsonRes.ok) continue;
      const declaredLen = Number(jsonRes.headers.get('content-length') || '0');
      if (declaredLen > maxJsonFetchBytes) continue;
      const rawJson = await jsonRes.text();
      if (rawJson.length > maxJsonFetchBytes) continue;

      const compacted = compactCatalogJson(rawJson, maxGames, sortBy, sortDirection, includeFields, maxStringLen, preserveNewlines, filterEquals, filterNotEquals);
      if (compacted) {
        catalogJsonParts.push(`=== JSON CATALOG (${jsonUrl}) ===\n${compacted.jsonText}`);
        catalogItemsAll.push(...compacted.items);
      } else {
        otherJsonAssets.push({ url: jsonUrl, text: rawJson });
      }
    } catch {
      // ignore failed json asset
    }
  }

  if (catalogJsonParts.length > 0) {
    return {
      finalUrl,
      combinedText: catalogJsonParts.join('\n\n').slice(0, maxTotalLen),
      catalogItems: catalogItemsAll
    };
  }

  const cleanedMain = cleanHtmlForHashAndPrompt(mainHtml);
  const parts: string[] = [`=== MAIN PAGE (${finalUrl}) ===\n${cleanedMain}`];
  let totalLen = parts[0].length;
  const maxExtraLen = Math.min(250_000, maxTotalLen);

  for (const asset of otherJsonAssets) {
    if (totalLen >= maxTotalLen) break;
    const cleanedExtra = cleanHtmlForHashAndPrompt(asset.text).slice(0, maxExtraLen);
    const remaining = maxTotalLen - totalLen;
    if (remaining <= 0) break;
    const chunk = `\n\n=== ASSET (${asset.url}) ===\n${cleanedExtra.slice(0, remaining)}`;
    parts.push(chunk);
    totalLen += chunk.length;
  }

  const extraUrls: string[] = [];
  const visibleTextLen = mainHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim().length;

  const moduleJsMatches = Array.from(
    mainHtml.matchAll(/<script[^>]+(?:type=["']module["'][^>]*src=|src=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*type=["']module["'])[^>]*>/gi)
  ).map((m) => m[1]).filter(Boolean);

  const anyJsMatches = Array.from(mainHtml.matchAll(/<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["']/gi))
    .map((m) => m[1]);

  if (visibleTextLen < 1500 || moduleJsMatches.length > 0) {
    const jsCandidates = moduleJsMatches.length > 0 ? moduleJsMatches : anyJsMatches;
    let jsCount = 0;
    for (const ref of jsCandidates) {
      if (jsCount >= 2) break;
      try {
        const resolved = new URL(ref, finalUrl);
        if (resolved.origin === baseOrigin && !seenUrls.has(resolved.toString())) {
          seenUrls.add(resolved.toString());
          extraUrls.push(resolved.toString());
          jsCount++;
        }
      } catch {
        // ignore invalid path
      }
    }
  }

  for (const extraUrl of extraUrls) {
    if (totalLen >= maxTotalLen) break;
    try {
      const extraRes = await fetch(extraUrl, { redirect: 'follow', headers });
      if (!extraRes.ok) continue;
      const rawExtra = await extraRes.text();
      const cleanedExtra = cleanHtmlForHashAndPrompt(rawExtra).slice(0, maxExtraLen);
      const remaining = maxTotalLen - totalLen;
      if (remaining <= 0) break;
      const chunk = `\n\n=== ASSET (${extraUrl}) ===\n${cleanedExtra.slice(0, remaining)}`;
      parts.push(chunk);
      totalLen += chunk.length;
    } catch {
      // ignore failed auxiliary asset
    }
  }

  return {
    finalUrl,
    combinedText: parts.join('').slice(0, maxTotalLen)
  };
}

const IGNORED_CATALOG_KEYS = new Set([
  'file', 'patch', 'patchurl', 'download', 'downloadurl',
  'accept', 'inputhint', 'outputname', 'outputextension',
  'crc', 'sha1', 'md5', 'hash', 'size',
  'franchise', 'genre', 'newuntil', 'updatebadge'
]);

function compareCatalogField(aVal: unknown, bVal: unknown, direction: 'asc' | 'desc'): number {
  const aMissing = aVal === undefined || aVal === null || aVal === '';
  const bMissing = bVal === undefined || bVal === null || bVal === '';
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  if (typeof aVal === 'number' && typeof bVal === 'number') {
    return (aVal - bVal) * mult;
  }

  const aStr = String(aVal).trim();
  const bStr = String(bVal).trim();
  const aTime = Date.parse(aStr);
  const bTime = Date.parse(bStr);
  if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) {
    return (aTime - bTime) * mult;
  }

  return aStr.localeCompare(bStr, 'th', { sensitivity: 'base' }) * mult;
}

const THAI_MONTH_MAP: Record<string, number> = {
  'มกราคม': 0, 'ม.ค.': 0,
  'กุมภาพันธ์': 1, 'ก.พ.': 1,
  'มีนาคม': 2, 'มี.ค.': 2,
  'เมษายน': 3, 'เม.ย.': 3,
  'พฤษภาคม': 4, 'พ.ค.': 4,
  'มิถุนายน': 5, 'มิ.ย.': 5,
  'กรกฎาคม': 6, 'ก.ค.': 6,
  'สิงหาคม': 7, 'ส.ค.': 7,
  'กันยายน': 8, 'ก.ย.': 8,
  'ตุลาคม': 9, 'ต.ค.': 9,
  'พฤศจิกายน': 10, 'พ.ย.': 10,
  'ธันวาคม': 11, 'ธ.ค.': 11
};

function parseThaiDateToMs(raw: string): number {
  const match = raw.trim().match(/^(\d{1,2})\s+([^\s]+)\s+(\d{4})$/);
  if (!match) return 0;
  const day = Number(match[1]);
  const monthIdx = THAI_MONTH_MAP[match[2]];
  let year = Number(match[3]);
  if (!Number.isFinite(day) || monthIdx === undefined || !Number.isFinite(year)) return 0;
  if (year >= 2400) year -= 543;
  // Convert 00:00 Asia/Bangkok (+07:00) to UTC ms
  return Date.UTC(year, monthIdx, day) - 7 * 3600_000;
}

async function fetchSupabaseAdminCatalog(
  html: string,
  baseUrl: string,
  headers: Record<string, string>
): Promise<string | null> {
  if (!html.includes('admin_catalog')) return null;
  const configMatch = html.match(/<script[^>]+src=["']([^"']*supabase-config\.js(?:\?[^"']*)?)["']/i);
  if (!configMatch?.[1]) return null;

  let configUrl: string;
  try {
    configUrl = new URL(configMatch[1], baseUrl).toString();
  } catch {
    return null;
  }
  if (!parsePublicHttpUrl(configUrl)) return null;

  const cfgRes = await fetch(configUrl, { redirect: 'follow', headers });
  if (!cfgRes.ok) return null;
  const cfgText = await cfgRes.text();

  const supabaseUrl = cfgText.match(/url\s*:\s*["'](https:\/\/[^"']+\.supabase\.co)["']/i)?.[1];
  const anonKey = cfgText.match(/anonKey\s*:\s*["']([^"']+)["']/i)?.[1];
  if (!supabaseUrl || !anonKey || !parsePublicHttpUrl(supabaseUrl)) return null;

  const catalogRes = await fetch(`${supabaseUrl}/rest/v1/admin_catalog?id=eq.main&select=data`, {
    redirect: 'follow',
    headers: {
      ...headers,
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`
    }
  });
  if (!catalogRes.ok) return null;

  const rows = await catalogRes.json() as Array<{
    data?: {
      games?: Array<{
        game?: Record<string, unknown>;
        profile?: Record<string, unknown>;
      }>;
      displayOrder?: unknown[];
    };
  }>;
  const data = rows?.[0]?.data;
  const rawGames = Array.isArray(data?.games) ? data.games : [];
  if (rawGames.length === 0) return null;

  const orderIndex = new Map<string, number>();
  if (Array.isArray(data?.displayOrder)) {
    data.displayOrder.forEach((id, idx) => {
      const key = String(id ?? '').trim();
      if (key && !orderIndex.has(key)) orderIndex.set(key, idx);
    });
  }

  const orderedGames = [...rawGames].sort((a, b) => {
    const aId = String(a?.game?.['id'] ?? '').trim();
    const bId = String(b?.game?.['id'] ?? '').trim();
    const aIdx = orderIndex.get(aId) ?? Number.MAX_SAFE_INTEGER;
    const bIdx = orderIndex.get(bId) ?? Number.MAX_SAFE_INTEGER;
    return aIdx - bIdx;
  });

  const normalized: Record<string, unknown>[] = [];
  for (const entry of orderedGames) {
    const game = entry?.game;
    const profile = entry?.profile;
    if (!game || typeof game !== 'object') continue;
    if (game['hidden'] === true) continue;
    if (String(game['status'] ?? '').trim().toLowerCase() === 'translating') continue;

    const consoles = Array.isArray(game['consoles']) ? game['consoles'] : [];
    const rawPlatform = String(consoles[0] ?? String(game['console'] ?? '').split(/[•,/]/)[0] ?? '').trim();
    if (/^(?:pc|java mobile)$/i.test(rawPlatform)) continue;

    const title = String(game['title'] ?? '').trim();
    if (!title) continue;

    const rawSummary = String(profile?.['summary'] ?? '').replace(/\[\[[a-z0-9_-]+:([\s\S]*?)\]\]/gi, '$1').trim();
    const updatedMs = parseThaiDateToMs(String(profile?.['updated'] ?? ''));

    normalized.push({
      id: String(game['id'] ?? '').trim(),
      title,
      platform: rawPlatform,
      version: String(game['version'] ?? '').trim(),
      description: rawSummary,
      cover: String(game['cardCover'] ?? game['cover'] ?? profile?.['cover'] ?? '').trim(),
      ...(updatedMs > 0 ? { effectiveUpdatedAt: updatedMs } : {})
    });
  }

  return normalized.length > 0 ? JSON.stringify(normalized) : null;
}

function extractBalancedJsonArray(source: string, startIdx: number): unknown[] | null {
  if (startIdx < 0 || source[startIdx] !== '[') return null;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(source.slice(startIdx, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function extractJsWindowArray(source: string, varName: string): unknown[] | null {
  const assignPattern = new RegExp(`window\\.${varName}\\s*=\\s*\\[`);
  const match = assignPattern.exec(source);
  if (!match) return null;
  return extractBalancedJsonArray(source, match.index + match[0].length - 1);
}

function extractExportDefaultArray(source: string): unknown[] | null {
  const match = /export\s+default\s*\[/.exec(source);
  if (!match) return null;
  return extractBalancedJsonArray(source, match.index + match[0].length - 1);
}

function extractCatalogJsData(rawText: string): Record<string, unknown>[] | null {
  const catalog = extractJsWindowArray(rawText, 'GAME_CATALOG');
  if (!catalog || catalog.length === 0) {
    const defaultExport = extractExportDefaultArray(rawText);
    if (!defaultExport || defaultExport.length === 0) return null;
    return defaultExport.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item))
    );
  }

  const updates = extractJsWindowArray(rawText, 'GAME_UPDATES') ?? [];
  const updatesBySlug = new Map<string, Array<{ version: string; note: string }>>();
  for (const rawUpdate of updates) {
    if (!rawUpdate || typeof rawUpdate !== 'object' || Array.isArray(rawUpdate)) continue;
    const upd = rawUpdate as Record<string, unknown>;
    const slug = String(upd['slug'] ?? '').trim();
    const note = String(upd['note'] ?? '').trim();
    if (!slug || !note) continue;
    const version = String(upd['version'] ?? '').trim().toLowerCase();
    const list = updatesBySlug.get(slug) ?? [];
    list.push({ version, note });
    updatesBySlug.set(slug, list);
  }

  return catalog.map((rawItem) => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return {};
    const item = { ...(rawItem as Record<string, unknown>) };
    const slug = String(item['slug'] ?? '').trim();
    const version = String(item['version'] ?? '').trim().toLowerCase();
    const matchedUpdates = slug ? updatesBySlug.get(slug) : undefined;
    if (matchedUpdates && matchedUpdates.length > 0 && item['description'] === undefined) {
      const exactMatch = version ? matchedUpdates.find((u) => u.version === version) : undefined;
      item['description'] = (exactMatch ?? matchedUpdates[0]).note;
    }
    const latestUpdateAt = typeof item['latestUpdateAt'] === 'number' ? item['latestUpdateAt'] : 0;
    const addedAtMs = typeof item['addedAt'] === 'string' ? Date.parse(item['addedAt']) : Number.NaN;
    item['effectiveUpdatedAt'] = Math.max(
      Number.isFinite(latestUpdateAt) ? latestUpdateAt : 0,
      Number.isFinite(addedAtMs) ? addedAtMs : 0
    );
    return item;
  });
}

function matchesFilterValue(val: unknown, expected: string | boolean): boolean {
  if (typeof expected === 'boolean') return val === expected;
  return typeof val === 'string' && val.trim().toLowerCase() === expected.trim().toLowerCase();
}

function compactCatalogJson(
  rawJson: string,
  maxGames: number,
  sortBy?: string,
  sortDirection: 'asc' | 'desc' = 'desc',
  includeFields?: string[],
  maxStringLen = 350,
  preserveNewlines = false,
  filterEquals?: Record<string, string | boolean>,
  filterNotEquals?: Record<string, string | boolean>
): { jsonText: string; items: Record<string, unknown>[] } | null {
  const trimmed = rawJson.trim();
  let catalogArray: unknown[] | null = null;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }

    if (Array.isArray(parsed)) {
      catalogArray = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      for (const key of ['games', 'patches', 'items', 'data', 'list', 'rows']) {
        if (Array.isArray(obj[key])) {
          catalogArray = obj[key] as unknown[];
          break;
        }
      }
    }
  } else {
    catalogArray = extractCatalogJsData(trimmed);
  }

  if (!catalogArray || catalogArray.length === 0) return null;

  const flattenItem = (rawItem: unknown): Record<string, unknown> | null => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
    const obj = rawItem as Record<string, unknown>;
    if (obj['hidden'] === true) return null;
    const entry = obj['entry'];
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const merged: Record<string, unknown> = { ...(entry as Record<string, unknown>) };
      for (const [k, v] of Object.entries(obj)) {
        if (k !== 'entry' && merged[k] === undefined) {
          merged[k] = v;
        }
      }
      return merged;
    }
    return obj;
  };

  const isGameItem = (item: Record<string, unknown> | null): item is Record<string, unknown> => {
    if (!item) return false;
    const keys = Object.keys(item).map((k) => k.toLowerCase());
    return keys.some((k) => k === 'game' || k === 'title' || k === 'gametitle' || k === 'name' || k === 'id');
  };

  const normalizedItems = catalogArray.map(flattenItem).filter(isGameItem);
  if (normalizedItems.length === 0) return null;

  const filterEntries = filterEquals ? Object.entries(filterEquals) : [];
  const excludeEntries = filterNotEquals ? Object.entries(filterNotEquals) : [];
  const filteredItems = (filterEntries.length > 0 || excludeEntries.length > 0)
    ? normalizedItems.filter((item) =>
        filterEntries.every(([key, expected]) => matchesFilterValue(item[key], expected)) &&
        excludeEntries.every(([key, excluded]) => !matchesFilterValue(item[key], excluded))
      )
    : normalizedItems;
  if (filteredItems.length === 0) return null;

  const sorted = sortBy
    ? [...filteredItems].sort((a, b) => compareCatalogField(a[sortBy], b[sortBy], sortDirection))
    : filteredItems;

  const sliced = maxGames > 0 ? sorted.slice(0, maxGames) : sorted;
  const includeSet = includeFields && includeFields.length > 0
    ? new Set(includeFields.map((f) => f.toLowerCase()))
    : null;
  const compacted = sliced
    .map((item) => {
      const cleanItem: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(item)) {
        const lowerKey = key.toLowerCase();
        if (includeSet) {
          if (!includeSet.has(lowerKey)) continue;
        } else if (IGNORED_CATALOG_KEYS.has(lowerKey)) {
          continue;
        }
        if (typeof val === 'string') {
          if (val.startsWith('data:image/')) continue;
          const normalized = val.replace(/·/g, '-');
          const cleanStr = preserveNewlines
            ? normalized.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
            : normalized.replace(/\s+/g, ' ').trim();
          if (!cleanStr) continue;
          cleanItem[key] = cleanStr.length > maxStringLen ? `${cleanStr.slice(0, maxStringLen)}...` : cleanStr;
        } else if (typeof val === 'number' || typeof val === 'boolean') {
          cleanItem[key] = val;
        }
      }
      return cleanItem;
    });

  if (compacted.length === 0) return null;
  return {
    jsonText: JSON.stringify(compacted),
    items: compacted
  };
}

function sanitizeVersionLine(raw: string): string {
  const firstLine = raw.split(/\r?\n/)[0] ?? '';
  return firstLine.replace(/·/g, '-').trim();
}

function sanitizeBullet(raw: string): string {
  return raw
    .replace(/^[-•*]+\s*/, '')
    .replace(/·/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatPatchVersion(versionLine: string, bullets: string[]): string {
  if (!versionLine) return '';
  if (bullets.length === 0) return versionLine;
  return `${versionLine}\n${bullets.map((b) => `- ${b}`).join('\n')}`;
}

function resolveCoverUrl(rawCover: string, baseUrl: string): string {
  const trimmed = rawCover.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const base = new URL(baseUrl);
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
      const firstSegment = trimmed.split('/')[0];
      if (firstSegment && base.pathname.startsWith(`/${firstSegment}/`)) {
        return new URL(`/${trimmed}`, base.origin).toString();
      }
    }
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

function buildModToolScanPrompt(
  translatorName: string,
  pageUrl: string,
  systems: string[],
  content: string,
  maxGames = 10
): string {
  const systemsText = systems.length > 0 ? systems.join(', ') : 'PS1, PS2, PSP, GBA, NDS, 3DS, SNES, NES, Switch, PC';
  const countRule = maxGames > 0
    ? `1. Extract AT MOST ${maxGames} game patches (prioritize the newest / top items listed first on this page/assets).`
    : '1. Extract every game patch listed on this page/assets.';
  return [
    'You are extracting Thai-translated game patch listings from a translator Mod Tool webpage.',
    `Translator: ${translatorName || 'Unknown'}`,
    `Source URL: ${pageUrl}`,
    `Known system shortNames in database: ${systemsText}`,
    '',
    'Instructions:',
    countRule,
    '2. gameTitle: official game title without console name prefix/suffix or version tags.',
    '3. system: map to the closest matching shortName from the known system list above when possible.',
    '4. Keep ONLY the latest version per game.',
    '5. versionLine: short version label ONLY on one line (e.g. "v1.0", "v1.2.1", "v2.0"). If no version is stated, return "".',
    '6. changelogBullets: rewrite ONLY the latest version release notes found on the page into concise, consistent Thai bullet items (plain text WITHOUT leading "-" or "•", and NEVER use the middle dot character "·"). If no changelog details exist for that version, return []. Never invent or guess details.',
    '7. coverUrl: cover image URL for the game if present in the page/assets, otherwise "".',
    '',
    'Webpage content:',
    content
  ].join('\n');
}

async function callGeminiGenerateJson(
  apiKey: string,
  model: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<
  | { ok: true; rawText: string }
  | { ok: false; status: number; errorBody: { error: string; code?: string } }
> {
  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema
        }
      })
    }
  );

  const geminiJson = await geminiRes.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string; status?: string };
  };

  if (geminiRes.status === 429 || geminiJson?.error?.status === 'RESOURCE_EXHAUSTED') {
    return {
      ok: false,
      status: 429,
      errorBody: {
        error: 'โควต้า Gemini API เต็ม (429) กรุณาสลับโมเดลหรือเปลี่ยน API Key',
        code: 'QUOTA_EXCEEDED'
      }
    };
  }

  if (!geminiRes.ok) {
    return {
      ok: false,
      status: geminiRes.status,
      errorBody: {
        error: geminiJson?.error?.message || `Gemini API error (${geminiRes.status})`
      }
    };
  }

  return {
    ok: true,
    rawText: geminiJson.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
  };
}

function buildFbPostParsePrompt(postText: string, systems: string[]): string {
  const systemsText = systems.length > 0 ? systems.join(', ') : 'PS1, PS2, PSP, GBA, NDS, 3DS, SFC, NES, NSW, PC';
  return [
    'You are extracting the game title and console/platform system from a Thai game translation team Facebook post.',
    `Known system shortNames in database: ${systemsText}`,
    '',
    'Instructions:',
    '1. gameTitle: extract the clean official game title (in English/romaji if present, without Thai translation tags like [ซับไทย], [พากย์ไทย], [แปลไทย], version numbers like v1.0, or console/platform names). If no game title can be determined, return "".',
    '2. system: map the mentioned console/platform to the single best matching shortName from the known system list above (e.g., PS1/PSX -> PS1, Switch -> NSW, Super Famicom/SNES -> SFC, etc.). Only return a value from the known list if matched, or "" if the platform is not mentioned or cannot be determined.',
    '',
    'Facebook post text:',
    postText
  ].join('\n');
}
