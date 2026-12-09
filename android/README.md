# THAI ROM DB - Android Wrapper

Native Kotlin WebView wrapper for `https://thairomdb.pages.dev` (`com.thairomdb.app`).

## ความสามารถของ Wrapper
- กดปุ่ม **ค้นหารูปภาพ** ในหน้า `/add` แล้วเปิดเข้าแอป **Google Chrome** แยกหน้าต่าง (`com.android.chrome` + `FLAG_ACTIVITY_NEW_TASK`) เพื่อให้สลับแอปคัดลอกรูปปกและชื่อเกมกลับมาวางได้สะดวก
- ปุ่ม **HLTB** และลิงก์ภายนอกอื่น ๆ ยังคงเปิดใน **Chrome Custom Tab** ตามเดิม
- รองรับ **Clipboard** (ทั้งรูปภาพและข้อความ) และ `<input type="file">` ผ่าน `ThaiRomDbAndroid` JS bridge
- รองรับ **Google Sign-In** แบบ Native ผ่าน Android Credential Manager (เพราะ Google บล็อกการล็อกอินใน WebView โดยตรง)

---

## การตั้งค่าก่อน Build APK

1. **ติดตั้ง JDK 17 หรือ 21** (เช่น Microsoft OpenJDK 21 / Temurin 21) และตรวจสอบ `JAVA_HOME`
2. **สร้างไฟล์ `android/local.properties`** (ไฟล์นี้ถูก ignore ใน Git):
   ```properties
   sdk.dir=D\:\\Android\\Sdk
   GOOGLE_WEB_CLIENT_ID=<Web Client ID จาก Firebase Console>
   ```
   - หา `GOOGLE_WEB_CLIENT_ID` ได้จาก **Firebase Console → Project Settings → Your apps → Web app / Authentication → Google Sign-In → Web SDK configuration → Web client ID**
   - และใน Firebase Console ให้เพิ่ม **Android app** (`com.thairomdb.app`) พร้อมใส่ **SHA-1** ของเครื่องที่ build ด้วย:
     ```powershell
     keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android -keypass android
     ```
3. **Build และติดตั้งลงมือถือ**:
   - เปิดโฟลเดอร์ `android/` ด้วย **Android Studio** แล้วกด Run / Build APK ได้เลย
   - หรือผ่านคำสั่ง Gradle (หากมี `gradle` หรือ `gradlew`):
     ```powershell
     cd d:\me\rom_collector\android
     .\gradlew assembleDebug
     adb install -r app\build\outputs\apk\debug\app-debug.apk
     ```
