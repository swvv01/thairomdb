# คู่มือการตั้งค่าและใช้งาน AI Mod Tool Scanner (`/admin/mod-tool-scanner`)

เอกสารนี้สรุปสถาปัตยกรรม การตั้งค่า Cloudflare Worker + Gemini API และวิธีเพิ่ม/ปรับแต่ง Config ของทีมแปลแต่ละทีมในระบบ **AI Mod Tool Scanner**

---

## 1. ภาพรวมสถาปัตยกรรม

```text
[หน้า Admin /admin/mod-tool-scanner]
   ├── POST /api/admin/scan-mod-tool   ──▶ [r2-worker] ──▶ ดึงเว็บ Mod Tool / JSON
   │                                           │           └── ย่อ & เรียงข้อมูล + คำนวณ SHA-256 Hash
   │                                           └── ส่ง Prompt ให้ Google Gemini API
   ├── POST /api/admin/gemini-models   ──▶ [r2-worker] ──▶ ดึงรายชื่อโมเดลจากคีย์ที่ใช้
   ├── POST /api/admin/proxy-image     ──▶ [r2-worker] ──▶ ดึงรูปปกหลีกเลี่ยง CORS
   └── กดปุ่ม Add / อัปเดตเลย
         ├── Add: เปิดแท็บใหม่ #/add?prefill=<token> (เติมทีม, เกม, เครื่อง, เวอร์ชัน, ปก)
         └── อัปเดตเลย: อัปเดต patchVersion, updateDate, haveUpdateFlag ลง Firebase RTDB (ไม่ Sync Edge อัตโนมัติ)
```

- **ไม่เสียค่าใช้จ่ายเพิ่มเติม:** ใช้ Cloudflare Workers Free Tier + Google Gemini API Free Tier
- **ไม่แก้ Schema ของ Firebase:** ข้อมูลสแกน, Hash หน้าเว็บ, รายการที่ซ่อน, และ API Key ที่กรอกเองเก็บใน `localStorage` ของเบราว์เซอร์

---

## 2. การตั้งค่า Gemini API Key และ Deploy Worker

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

### 2.2 การใส่ API Key และเลือกโมเดลบนหน้าเว็บ
- **Gemini API Key (ช่องในหน้าเว็บ):** เว้นว่างไว้เพื่อใช้ `GEMINI_API_KEY` จาก Worker Secret หรือกรอกคีย์สำรองเอง (ส่งผ่าน Header `X-Gemini-Api-Key` และเก็บใน `localStorage`) กรณีโควต้าหลักเต็ม (`429`)
  - *หมายเหตุ:* โควต้าฟรีของ Google AI Studio คิด **ต่อ Project** (หากสร้างคีย์สำรองควรสร้างจากคนละ Project)
- **โมเดล Gemini:** ค่าเริ่มต้นคือ `gemini-3.8-flash` (สลับเป็น `gemini-3.6-flash` หรือ `gemini-3.5-flash-lite` หรือกด **ดึงรายชื่อโมเดล** เพื่อโหลดโมเดลที่คีย์นั้นรองรับได้)

---

## 3. Config ของแต่ละทีมแปล (`SUPPORTED_MOD_TOOL_PROFILES`)

รายชื่อทีมแปลที่เปิดให้สแกนในหน้า `/admin/mod-tool-scanner` ถูกกำหนดแบบ Hardcode ใน `SUPPORTED_MOD_TOOL_PROFILES` ที่ไฟล์ [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts#L20-L41)

### 3.1 โครงสร้าง `ModToolTranslatorProfile`

| ฟิลด์ | ประเภท | บังคับ | คำอธิบาย |
|---|---|---|---|
| `shortName` | `string` | ใช่ | ชื่อ `shortName` ของทีมแปลในระบบ (เทียบแบบไม่สนตัวพิมพ์เล็ก-ใหญ่) |
| `enabled` | `boolean` | ไม่ | เปิดใช้งานเป็นค่าเริ่มต้นหรือไม่ (ค่าเริ่มต้น `true`) |
| `scanUrl` | `string` | ไม่ | URL เฉพาะสำหรับสแกน หากต้องการใช้แทน `translator.modTool` (เช่น ชี้ตรงไปยังไฟล์ `.json`) |
| `maxContentChars` | `number` | ไม่ | จำกัดจำนวนตัวอักษรของเนื้อหาเว็บเฉพาะทีมนี้ (`0` = สูงสุด 380,000; หากไม่ระบุจะใช้ค่าจากหน้าเว็บ Default `25,000`) |
| `maxGames` | `number` | ไม่ | จำกัดจำนวนเกมสูงสุดเฉพาะทีมนี้ (`0` = ทั้งหมด; หากไม่ระบุจะใช้ค่าจากหน้าเว็บ Default `10`) |
| `sortBy` | `string` | ไม่ | ชื่อฟิลด์ใน JSON สำหรับเรียงลำดับรายการก่อนตัด `maxGames` (รองรับวันที่, ตัวเลข, ข้อความ) |
| `sortDirection` | `'asc' \| 'desc'` | ไม่ | ทิศทางการเรียงลำดับ (ค่าเริ่มต้น `'desc'`) |
| `includeFields` | `string[]` | ไม่ | รายชื่อฟิลด์ใน JSON ที่ต้องการเก็บไว้เท่านั้น (ตัดฟิลด์อื่นออกทั้งหมด) |

### 3.2 Config ปัจจุบันของทีมแปลที่เปิดใช้งานแล้ว

| ทีมแปล (`shortName`) | `scanUrl` | `sortBy` / `sortDirection` | ค่า Override อื่นๆ | หมายเหตุ |
|---|---|---|---|---|
| `monster-plae` | `https://monster-plae.pages.dev/api/catalog` | `updatedAt` / `desc` | `includeFields: ['game', 'platform', 'updatedAt']` | ยิงตรงเข้า `/api/catalog` แตก `rows[].entry`, ข้าม `hidden: true`, เรียงตาม `updatedAt` ล่าสุดแล้วตัดเหลือเฉพาะ 3 ฟิลด์สำหรับ 10 เกมแรก |

ตัวอย่างโค้ดใน [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts):

```ts
export const SUPPORTED_MOD_TOOL_PROFILES: readonly ModToolTranslatorProfile[] = [
  {
    shortName: 'monster-plae',
    scanUrl: 'https://monster-plae.pages.dev/api/catalog',
    sortBy: 'updatedAt',
    sortDirection: 'desc',
    includeFields: ['game', 'platform', 'updatedAt']
  }
];
```

---

## 4. ขั้นตอนเพิ่มทีมแปลใหม่เข้าสู่ระบบสแกน

1. ตรวจสอบลิงก์ Mod Tool ของทีมแปลในเมนู **จัดการทีมแปล** (`/admin/translators`) ว่ามีค่า `modTool` หรือหา URL ของ API/JSON จริงที่เว็บนั้นเรียกใช้ (เช่น `/api/catalog` หรือ `games.json`)
2. เพิ่มออบเจ็กต์ใหม่เข้าไปใน `SUPPORTED_MOD_TOOL_PROFILES` ใน [mod-tool-scanner.service.ts](file:///d:/me/rom_collector/web/src/app/services/mod-tool-scanner.service.ts):
   - หากเว็บใช้ API/JSON แยกและไม่ได้เรียงเกมใหม่ไว้บนสุด ให้ระบุ `scanUrl` พร้อม `sortBy` + `sortDirection: 'desc'` (เช่น `updatedAt` หรือ `newUntil`) เพื่อคัดเฉพาะเกมล่าสุดก่อนตัด `maxGames`
   - ระบุ `includeFields` เฉพาะฟิลด์ที่จำเป็น (เช่น `['game', 'platform', 'updatedAt']`) เพื่อลด Token ให้สั้นที่สุด
3. เปิดหน้า `/admin/mod-tool-scanner` เลือกทีมนั้นจากช่อง **ทีมแปลเป้าหมาย** ติ๊ก **บังคับสแกนใหม่** แล้วกด **เริ่มสแกน**
4. กด **ดู Prompt** ในประวัติการสแกนรายทีม เพื่อตรวจสอบว่าเนื้อหาที่ส่งไปให้ AI ครบถ้วนและประหยัด Token ตามต้องการ (หากยังไม่ตรง ให้ปรับ `scanUrl`, `maxContentChars`, `maxGames`, `sortBy`, หรือ `includeFields` ในโปรไฟล์ของทีมนั้น)

---

## 5. เงื่อนไขการทำงานและข้อควรรู้

- **การเทียบชื่อเกมที่มีตัวอักษร Latin Accent (เช่น `Pokémon`):** หน้า `/add` มีการแปลง `é` เป็น `e` ก่อนบันทึกลง DB ดังนั้น `normalizeGameTitleKey()` จะตัด Latin Combining Diacritical Marks (`\u0300-\u036f`) ออกด้วย `.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')` เพื่อเทียบชื่อให้ตรงกันโดยไม่กระทบสระ/วรรณยุกต์ภาษาไทย
- **การตรวจจับเกมอัปเดตเวอร์ชัน:** ระบบเทียบเฉพาะบรรทัดแรกของ `patchVersion` (ตัด `v` / `V` / `Ver.` / ช่องว่างออก) และจะขึ้นการ์ดอัปเดตเฉพาะเมื่อ **ทั้งใน DB และเว็บ Mod Tool มีเลขเวอร์ชันไม่ตรงกัน**
- **รูปแบบ `patchVersion` ที่ AI สร้าง:** บรรทัดแรกเป็นเลขเวอร์ชันสั้นๆ เท่านั้น (เพื่อให้การ์ดหน้าแรกตัดแสดงได้ถูกต้อง) และบรรทัดถัดมาเป็นรายการสรุปภาษาไทยขึ้นต้นด้วย `- ` (ห้ามใช้ `·`)
- **การซิงค์ Edge Cache:** ปุ่ม **อัปเดตเลย** และหน้า `/add` จะบันทึกเข้า Firebase RTDB เท่านั้น เมื่อเพิ่มหรืออัปเดตเสร็จทั้งหมดแล้ว ให้กด **ซิงค์ข้อมูล Edge** ในเมนู Sidebar ด้วยตนเอง
- **การเก็บค่าใน `localStorage`:**
  - `thairomdb_mod_scanner_api_key`: API Key ที่กรอกเอง
  - `thairomdb_mod_scanner_model` / `thairomdb_mod_scanner_models`: โมเดลที่เลือกและรายการที่ดึงมา
  - `thairomdb_mod_scanner_max_chars` / `thairomdb_mod_scanner_max_games`: ขนาดเนื้อหาและจำนวนเกมสูงสุด
  - `thairomdb_mod_scanner_disabled_teams`: รายชื่อทีมที่กดปิดชั่วคราวด้วย Checkbox
  - `thairomdb_mod_scanner_state`: ผลสแกน, Hash หน้าเว็บล่าสุด, รายการที่ซ่อน/เปิด/เสร็จสิ้น (หากเปลี่ยนเครื่องสแกน รอบแรกจะเรียก AI ใหม่เพราะยังไม่มี Hash บนเครื่องใหม่)

---

## 6. การแก้ปัญหาที่พบบ่อย

| อาการ / Error | สาเหตุ | วิธีแก้ไข |
|---|---|---|
| `This model is currently experiencing high demand...` (`503`) | เซิร์ฟเวอร์ของโมเดลรุ่นนั้นฝั่ง Google หนาแน่นชั่วคราว | สลับโมเดลใน Dropdown (เช่น `gemini-3.6-flash` หรือ `gemini-3.5-flash-lite`) หรือรอสักครู่แล้วกด **สแกนซ้ำ** (กด **ดู Prompt** เพื่อนำ Prompt ไปใช้ต่อได้) |
| `429 RESOURCE_EXHAUSTED` | โควต้า RPM/TPM/RPD ของ Project เต็ม | สลับโมเดล หรือใส่ API Key จาก Project อื่นในช่อง Gemini API Key แล้วกดสแกนต่อ |
| กด **สแกนซ้ำ** แล้วขึ้น `หน้าเว็บไม่เปลี่ยนแปลง` | Hash ของเนื้อหาเว็บตรงกับครั้งก่อน | ติ๊ก **บังคับสแกนใหม่ (ไม่สน hash หน้าเว็บเดิม)** ก่อนกดสแกน |
| ข้อมูลที่ส่งให้ AI ยังเป็น HTML เปล่าหรือยาวเกิน | เว็บโหลดข้อมูลจากไฟล์ `.json` แยกและ HTML ไม่ได้เขียนลิงก์ไว้ตรงๆ | หา URL ของไฟล์ `.json` แล้วกำหนดใน `scanUrl` ของทีมนั้นใน `SUPPORTED_MOD_TOOL_PROFILES` |
