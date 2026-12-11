# คู่มือการตั้งค่าและใช้งาน Mod Tool Scanner (`/scanner`)

เอกสารนี้สรุปสถาปัตยกรรม การตั้งค่า Cloudflare Worker (`r2-worker`) และวิธีเพิ่ม/ปรับแต่ง Config ของทีมแปลแต่ละทีมในระบบ **Mod Tool Scanner** (`/scanner`, โหมด Direct JSON ไม่ใช้ AI) รวมถึงการตั้งค่า Gemini API ที่ยังใช้ในหน้า `/add` (วิเคราะห์โพสต์ Facebook)

---

## 1. ภาพรวมสถาปัตยกรรม

```text
[หน้า Admin /scanner] (สแกนทีละทีม, Direct JSON เท่านั้น)
   ├── POST /api/admin/scan-mod-tool   ──▶ [r2-worker] ──▶ ดึง JSON / JS / MJS / Supabase ของเว็บทีมแปล
   │                                                       └── กรอง (filterEquals/filterNotEquals) + เรียง (sortBy) + ตัด maxGames
   ├── POST /api/admin/proxy-image     ──▶ [r2-worker] ──▶ ดึงรูปปกหลีกเลี่ยง CORS
   └── กดปุ่ม Add / อัปเดตเลย / อัปเดตเงียบ / Up-to-date
         ├── Add: เปิดแท็บใหม่ #/add?prefill=<token> (เมื่อบันทึกสำเร็จ จะย้ายการ์ดไปแท็บ Up-to-date อัตโนมัติ)
         ├── อัปเดตเลย: อัปเดต patchVersion, updateDate, haveUpdateFlag=true ลง RTDB แล้วย้ายไป Up-to-date
         ├── อัปเดตเงียบ: อัปเดตเฉพาะ patchVersion + haveUpdateFlag=false (คง updateDate เดิม) แล้วย้ายไป Up-to-date
         └── Up-to-date / Up-to-date ทั้งหมด: บันทึกเวอร์ชันล่าสุดลง localStorage (สูงสุด 200 รายการ)

[หน้า Admin /add] (ตัวช่วยวิเคราะห์โพสต์ Facebook)
   ├── POST /api/admin/gemini-models   ──▶ [r2-worker] ──▶ ดึงรายชื่อโมเดลจากคีย์ที่ใช้
   └── POST /api/admin/parse-fb-post   ──▶ [r2-worker] ──▶ วิเคราะห์ชื่อเกมและเครื่องเกมด้วย Gemini AI
```

- **ไม่เสียค่าใช้จ่ายเพิ่มเติม:** ใช้ Cloudflare Workers Free Tier (หน้า `/scanner` ไม่เรียก Gemini AI และไม่เสียโควต้า AI)
- **ไม่แก้ Schema ของ Firebase:** ข้อมูลสแกน, รายการที่เปิด/เสร็จสิ้น และประวัติ **Up-to-date** เก็บใน `localStorage` ของเบราว์เซอร์

---

## 2. การตั้งค่า Gemini API Key (สำหรับหน้า `/add`) และ Deploy Worker

### 2.1 ตั้งค่าคีย์หลักใน Cloudflare Worker (ทำครั้งเดียว)
1. สร้าง API Key ฟรีจาก Google AI Studio
2. บันทึก Secret เข้า `r2-worker`:
   ```powershell
   cd d:\me\rom_collector\r2-worker
   npx wrangler secret put GEMINI_API_KEY
   ```
3. Deploy Worker ด้วยสคริปต์:
   ```powershell
   .\_deploy_worker.bat
   ```

### 2.2 การใส่ API Key และเลือกโมเดลในหน้า `/add`
- **Gemini API Key:** เว้นว่างไว้เพื่อใช้ `GEMINI_API_KEY` จาก Worker Secret หรือกรอกคีย์สำรองเอง (ส่งผ่าน Header `X-Gemini-Api-Key` และเก็บใน `localStorage`) กรณีโควต้าหลักเต็ม (`429`)
  - *หมายเหตุ:* โควต้าฟรีของ Google AI Studio คิด **ต่อ Project** (หากสร้างคีย์สำรองควรสร้างจากคนละ Project)
- **โมเดล Gemini:** ค่าเริ่มต้นคือ `gemini-3.8-flash` (สลับเป็น `gemini-3.6-flash` หรือ `gemini-3.5-flash-lite` หรือดึงรายชื่อโมเดลที่คีย์นั้นรองรับได้)

---

## 3. Config ของแต่ละทีมแปล (`SUPPORTED_MOD_TOOL_PROFILES`)

รายชื่อทีมแปลที่เปิดให้สแกนในหน้า `/scanner` ถูกกำหนดแบบ Hardcode ใน `SUPPORTED_MOD_TOOL_PROFILES` ที่ไฟล์ [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts#L20-L41)

### 3.1 โครงสร้าง `ModToolTranslatorProfile`

| ฟิลด์ | ประเภท | บังคับ | คำอธิบาย |
|---|---|---|---|
| `shortName` | `string` | ใช่ | ชื่อ `shortName` ของทีมแปลในระบบ (เทียบแบบไม่สนตัวพิมพ์เล็ก-ใหญ่) |
| `enabled` | `boolean` | ไม่ | เปิดใช้งานเป็นค่าเริ่มต้นหรือไม่ (ค่าเริ่มต้น `true`) |
| `scanUrl` | `string` | ไม่ | URL เฉพาะสำหรับสแกน หากต้องการใช้แทน `translator.modTool` (เช่น ชี้ตรงไปยังไฟล์ `.json`) |
| `maxContentChars` | `number` | ไม่ | จำกัดจำนวนตัวอักษรของเนื้อหาเว็บเฉพาะทีมนี้ (`0` = สูงสุด 380,000; หากไม่ระบุจะใช้ค่าจากหน้าเว็บ Default `25,000`) |
| `maxGames` | `number` | ไม่ | จำกัดจำนวนเกมสูงสุดเฉพาะทีมนี้ (`0` = ทั้งหมด; หากไม่ระบุจะใช้ค่าจากหน้าเว็บ Default `5`) |
| `sortBy` | `string` | ไม่ | ชื่อฟิลด์ใน JSON สำหรับเรียงลำดับรายการก่อนตัด `maxGames` (รองรับวันที่, ตัวเลข, ข้อความ) |
| `sortDirection` | `'asc' \| 'desc'` | ไม่ | ทิศทางการเรียงลำดับ (ค่าเริ่มต้น `'desc'`) |
| `includeFields` | `string[]` | ไม่ | รายชื่อฟิลด์ใน JSON ที่ต้องการเก็บไว้เท่านั้น (ตัดฟิลด์อื่นออกทั้งหมด) |
| `directJson` | `boolean` | ไม่ | `true` = ดึงและแปลง JSON ตรงในโค้ดโดยไม่เรียก Gemini AI |
| `platformMap` | `Record<string, string>` | ไม่ | ตารางแปลงชื่อเครื่องเกม (key: ตัวพิมพ์เล็ก, value: `shortName` ใน DB) สำหรับโหมด `directJson` |
| `patchToolUrlTemplate` | `string` | ไม่ | เทมเพลตลิงก์ Patch Tool เฉพาะเกม รองรับ `{id}` และ `{slug}` (เช่น `https://www.nonplae.com/?game={slug}`) |
| `stripTitlePlatformSuffix` | `boolean` | ไม่ | `true` = ตัดวงเล็บเครื่องเกมและแท็กเวอร์ชันท้ายชื่อเกมออก (เช่น `"Game (GBA) V1.2"` -> `"Game"`) |
| `stripTitleThaiSubtitle` | `boolean` | ไม่ | `true` = ตัดคำอธิบายภาษาไทยหลัง `" — "` ท้ายชื่อเกมออก (เช่น `"Game — ชื่อไทย"` -> `"Game"`) |
| `extractVersionOnly` | `boolean` | ไม่ | `true` = แยกเฉพาะเลขเวอร์ชัน `vX.Y.Z` จากฟิลด์ `version` (เช่น `"ภาษาไทย v1.1"` -> `"v1.1"`) |
| `coverUrlReplace` | `{ from: string; to: string }` | ไม่ | แทนที่ prefix URL ของรูปปกจากโดเมนเก่าเป็นโดเมนใหม่ |
| `filterEquals` | `Record<string, string \| boolean>` | ไม่ | กรองรายการใน Worker ก่อนเรียงและตัด `maxGames` (เช่น `{ status: 'published' }`) |
| `filterNotEquals` | `Record<string, string \| boolean>` | ไม่ | ตัดรายการที่ตรงกับเงื่อนไขออกใน Worker ก่อนเรียงและตัด `maxGames` (เช่น `{ platform: 'switch' }`) |
| `descriptionMarkers` | `string[]` | ไม่ | ตัดเอาเฉพาะรายละเอียดแพตช์ที่อยู่หลังหัวข้อแรกที่พบใน `description` (เช่น `['รายละเอียดการแปล', 'Note :']`) |
| `stripNoteVersionPrefix` | `boolean` | ไม่ | `true` = ตัดคำนำหน้าเวอร์ชันใน `note` เช่น `"อัปเดตแพตช์ v1.0.4:"` หรือ `"เพิ่มเข้าคลังม็อดภาษาไทย v1.0.0"` |

### 3.2 Config ปัจจุบันของทีมแปลที่เปิดใช้งานแล้ว

| ทีมแปล (`shortName`) | `scanUrl` | `sortBy` / `sortDirection` | ค่า Override อื่นๆ | หมายเหตุ |
|---|---|---|---|---|
| `monster-plae` | `https://monster-plae.pages.dev/api/catalog` | `updatedAt` / `desc` | `directJson: true`, `platformMap: MONSTER_PLAE_PLATFORM_MAP` | ดึงตรงจาก `/api/catalog` ไม่ผ่าน AI, แปลงเครื่องเกม, แกะเลขเวอร์ชันขึ้นบรรทัดแรก, และแปลงรูป `./api/...` เป็น URL เต็ม |
| `nonplae` | `https://www.nonplae.com/api/patch-games` | `patchUpdatedAt` / `desc` | `directJson: true`, `stripTitlePlatformSuffix: true`, `platformMap: NONPLAE_PLATFORM_MAP` | ดึงตรงจาก `/api/patch-games` ไม่ผ่าน AI, ตัดวงเล็บเครื่องเกมท้ายชื่อ, ใช้ `v` + `versionTag` + `description` (คง `\n`), แปลง `Movie` -> `PSP`, `PC - UNREAL ENGINE` -> `PORT`, และผูก `patchTool` ด้วย `{slug}` |
| `happy2you.net` | `https://happy2you.net/api/games` | `updated_at` / `desc` | `directJson: true`, `filterEquals: { status: 'published' }`, `descriptionMarkers: ['รายละเอียดการแปล', 'Note :']` | ดึงตรงจาก `/api/games`, กรองเฉพาะ `status === 'published'`, ใช้ `v` + `current_version` + เนื้อหาหลังหัวข้อรายละเอียดแพตช์, แปลง `PS` -> `PSX`, `NES` -> `FC`, `WII` -> `Wii`, และผูก `patchTool` ด้วย `{slug}` |
| `TaLubGameThai` | `https://talub-game-thai.pages.dev/catalog-index.js` | `effectiveUpdatedAt` / `desc` | `directJson: true`, `filterNotEquals: { platform: 'switch' }`, `stripNoteVersionPrefix: true`, `platformMap: TALUBGAMETHAI_PLATFORM_MAP` | ดึง `GAME_CATALOG` จับคู่ `note` จาก `GAME_UPDATES` ตาม `slug`, ข้ามเครื่อง `switch`, ตัดคำนำหน้าเวอร์ชันใน `note`, แปลง `snes` -> `SFC`, `ps1` -> `PSX`, และผูก `patchTool` เป็น `game.html?game={slug}` |
| `PlaeGameKao` | `https://thai-patch-library.windswitchnsp.chatgpt.site/plaegamekao/catalog.mjs` | `date` / `desc` | `directJson: true`, `stripTitleThaiSubtitle: true`, `extractVersionOnly: true`, `coverUrlReplace` | ดึงจาก `export default [...]`, ตัดชื่อไทยหลัง `—`, แยกเฉพาะ `vX.Y.Z`, ไม่ส่ง `patchTool`, แปลง `"Nintendo DSi / 3DS"` -> `NDS`, และแทนที่รูปปกจาก GitHub เดิมเป็น `/library/` |
| `murphy-th` | `https://www.murphy-th.com/` | ตาม `displayOrder` | `directJson: true`, `platformMap: MURPHY_TH_PLATFORM_MAP` | Worker อ่าน public `anonKey` จาก `assets/supabase-config.js` ไปดึง Supabase `admin_catalog`, เรียงตาม `displayOrder`, ข้าม `hidden` / `translating` / `PC` / `Java Mobile`, ตัด tag สี `[[color:...]]` ใน `summary`, และไม่ส่ง `patchTool` |

ตัวอย่างโค้ดใน [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts):

```ts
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
  }
];
```

---

## 4. ขั้นตอนเพิ่มทีมแปลใหม่เข้าสู่ระบบสแกน

1. ตรวจสอบ URL ของ API/JSON จริงที่เว็บของทีมแปลเรียกใช้ (เช่น `/api/catalog`, `/api/patch-games`, `/api/games`)
2. เพิ่มออบเจ็กต์ใหม่เข้าไปใน `SUPPORTED_MOD_TOOL_PROFILES` ใน [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts):
   - กำหนด `scanUrl` ชี้ไปยัง JSON API พร้อม `directJson: true`
   - หากมีรายการร่าง (`draft`) ให้ระบุ `filterEquals` (เช่น `{ status: 'published' }`) เพื่อกรองก่อนเรียงและตัด `maxGames`
   - ระบุ `sortBy` + `sortDirection: 'desc'` (เช่น `updatedAt`, `patchUpdatedAt`, `updated_at`)
   - ระบุ `includeFields` เฉพาะฟิลด์ที่จำเป็น พร้อม `platformMap` และ `patchToolUrlTemplate` (`{id}` หรือ `{slug}`)
   - หากชื่อเกมมีวงเล็บเครื่องเกมต่อท้ายให้ตั้ง `stripTitlePlatformSuffix: true` และหากต้องตัดเฉพาะรายละเอียดแพตช์หลังหัวข้อ ให้ระบุ `descriptionMarkers`
3. เปิดหน้า `/scanner` เลือกทีมนั้นจากช่อง **ทีมแปลเป้าหมาย** (สแกนได้ทีละทีม) แล้วกด **เริ่มสแกน**

---

## 5. เงื่อนไขการทำงานและข้อควรรู้

- **โหมด `directJson` (ไม่ใช้ Gemini AI):** หน้า `/scanner` ทำงานแบบ Direct ทั้งหมด โดย Worker รองรับ JSON API, ไฟล์ `.js` (`window.GAME_CATALOG` + `window.GAME_UPDATES`), `.mjs` (`export default [...]`) ด้วย `extractBalancedJsonArray()` + `JSON.parse()` (ไม่ใช้ `eval`) และเว็บ Supabase (`fetchSupabaseAdminCatalog()` อ่าน public `anonKey` จาก `assets/supabase-config.js` แบบไดนามิกโดยไม่ hardcode คีย์) พร้อมกรอง/เรียง/คัดฟิลด์และคง `\n` ไว้ให้ฝั่งเว็บแปลงโดยตรง
- **ตัวเลือกจำนวนเกม, แสดงวันที่บนการ์ด และโฟกัสแท็บหลังสแกน:** ช่องจำนวนเกมสูงสุดต่อเว็บมีตัวเลือก `5` (ค่าเริ่มต้น), `10`, `20`, `ทั้งหมด (0)`; บนการ์ดแสดง `อัปเดตเมื่อ: yyyy-MM-dd HH:mm` (Local Time); และหลังสแกนเสร็จ (ไม่มี error/abort) จะสลับกลับมาที่แท็บ **ใหม่ + อัปเดต** เสมอ (นำส่วน `ประวัติการสแกนรายทีม` ออกแล้ว)
- **Update Date Mode (`/scanner`) และปุ่ม `เมื่อวาน` (`/add`):**
  - Dropdown **Update Date** ใช้ร่วมกันทั้งปุ่ม `Add` และ `อัปเดตเลย` (`source` = ตามวันที่อัปเดตของเว็บ/fallback ปัจจุบัน, `now` = ปัจจุบัน, `yesterday` = เมื่อวาน `23:59`, `tomorrow` = พรุ่งนี้ `00:00`)
  - หน้า `/add` มีปุ่มลัดสำหรับ `#update-date-input` เรียงเป็น `ตอนนี้` | `พรุ่งนี้` (`00:00`) | `เมื่อวาน` (`23:59`)
- **การตัดข้อความหลังหัวข้อ (`extractDescriptionAfterMarkers`):** ห้ามใส่ `-` ใน regex ตัดคำนำหน้าหลังหัวข้อ (ใช้ `^[\s:：]+`) เพื่อไม่ให้เครื่องหมาย `- ` ของ bullet แรกหายไป
- **แยกช่อง Version และ Description บนการ์ด:** การ์ดทุกทีมแปลแยกเป็นช่อง `Version` (`<input>`) และ `รายละเอียดแพตช์` (`<textarea>`) พร้อมปุ่ม **ล้างรายละเอียด** แล้วรวมเป็น `version\ndescription` (หรือเฉพาะ `version` หากล้างรายละเอียด) ตอนกด `Add` หรือ `อัปเดตเลย`
- **แท็บและการติดตาม Up-to-date:** แสดง 5 แท็บ (`ใหม่ + อัปเดต` -> `ใหม่` -> `อัปเดต` -> `Up-to-date` -> `ทั้งหมด`) พร้อมปุ่ม **Up-to-date ทั้งหมด** โดยจำประวัติ Up-to-date สูงสุด 200 รายการล่าสุด; เมื่อบันทึก `/add` สำเร็จ (รับสัญญาณผ่าน `window:storage`) หรือกด **อัปเดตเลย** / **อัปเดตเงียบ** สำเร็จ การ์ดจะย้ายไปแท็บ **Up-to-date** อัตโนมัติ (โดยหน้าจอยังคงอยู่แท็บเดิม) และหากเว็บอัปเดตเวอร์ชันใหม่ เกมนั้นจะเด้งกลับมาที่แท็บ **อัปเดต** อัตโนมัติ
- **ปุ่ม `อัปเดตเงียบ`:** ใช้เมื่อต้องการแก้/เติม `patchVersion` ใน RTDB โดยไม่ดันเกมขึ้นหน้าแรก (`quickUpdateVersion` รับ `updateDate = null` เพื่อคงวันที่เดิม และตั้ง `haveUpdateFlag = false`)
- **การเทียบชื่อเกมแบบตัดอักขระพิเศษ (`normalizeGameTitleKey`):** นอกจากตัด Latin diacritics (`\u0300-\u036f`) แล้ว ระบบตัดอักขระพิเศษและช่องว่างด้วย `/[^\p{L}\p{M}\p{N}]+/gu` (คง `\p{M}` ไว้เพื่อไม่ให้สระบน/ล่างและวรรณยุกต์ภาษาไทยหาย)
- **การโหลดรูปปกในแท็บ `/add?prefill=...` ที่เปิดใหม่:** ต้องรอ `await auth.authStateReady()` ก่อนดึง ID Token (ป้องกัน `currentUser` เป็น `null` ช่วงกู้เซสชันแท็บใหม่) และพัก `Blob` ไว้โหลดใน `ngAfterViewInit()` หาก `@ViewChild(CoverInputComponent)` ยังไม่พร้อม
- **การตรวจจับเกมอัปเดตเวอร์ชัน:** ระบบเทียบเฉพาะบรรทัดแรกของ `patchVersion` (ตัด `v` / `V` / `Ver.` / ช่องว่างออก) และจะขึ้นการ์ดอัปเดตเฉพาะเมื่อเลขเวอร์ชันไม่ตรงกับ DB (หรือเปลี่ยนจากเวอร์ชันที่เคยกด Up-to-date ไว้)
- **การซิงค์ Edge Cache:** ปุ่ม **อัปเดตเลย** และหน้า `/add` จะบันทึกเข้า Firebase RTDB เท่านั้น เมื่อเพิ่มหรืออัปเดตเสร็จทั้งหมดแล้ว ให้กด **ซิงค์ข้อมูล Edge** ในเมนู Sidebar ด้วยตนเอง
- **การเก็บค่าใน `localStorage`:**
  - `thairomdb_mod_scanner_selected_translator`: ทีมแปลล่าสุดที่เลือกในหน้า `/scanner`
  - `thairomdb_mod_scanner_max_games`: จำนวนเกมสูงสุดต่อเว็บ
  - `thairomdb_mod_scanner_update_date_mode`: โหมด Update Date (`source` | `now` | `yesterday` | `tomorrow`)
  - `thairomdb_mod_scanner_state`: ผลสแกนล่าสุด, รายการที่เปิด/เสร็จสิ้น และประวัติ **Up-to-date** (`acknowledgedVersions` สูงสุด 200 รายการล่าสุด)
  - `thairomdb_mod_scanner_api_key` / `thairomdb_mod_scanner_model` / `thairomdb_mod_scanner_models`: API Key และโมเดล Gemini สำหรับหน้า `/add`

---

## 6. การแก้ปัญหาที่พบบ่อย

| อาการ / Error | สาเหตุ | วิธีแก้ไข |
|---|---|---|
| `ไม่พบข้อมูล JSON รายการเกมจาก URL ที่ระบุ` | URL ไม่ได้คืน JSON array/object ที่มีคีย์ `games`/`rows`/`items` หรือ `filterEquals` กรองออกหมด | ตรวจสอบ `scanUrl`, `filterEquals` และโครงสร้าง JSON ของ API นั้น |
| ข้อมูล description ที่ดึงมาติดคำอธิบายเกมยาวๆ | เว็บใส่ข้อมูลเกมไว้ด้านบนและใส่รายละเอียดแพตช์ไว้หลังหัวข้อ | เพิ่มหัวข้อคั่นใน `descriptionMarkers` ของโปรไฟล์ทีมนั้น หรือกดปุ่ม **ล้างรายละเอียด** บนการ์ด |
| เกมที่เคยกด Up-to-date เด้งกลับมาในแท็บอัปเดต | เว็บต้นทางอัปเดตเลขเวอร์ชันใหม่ไม่ตรงกับที่บันทึกไว้ | ตรวจสอบเวอร์ชันใหม่แล้วกด **อัปเดตเลย** / **Add** หรือกด **Up-to-date** อีกครั้ง |
