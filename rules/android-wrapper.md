# Android Wrapper (`com.thairomdb.app`)

Native Kotlin WebView wrapper in `android/` loading `https://thairomdb.pages.dev` and exposing `window.ThaiRomDbAndroid` (`web/src/app/shared/android-bridge.util.ts`).

## Google Sign-In (Credential Manager)

- Do **not** use `signInWithPopup` inside the Android WebView (`403 disallowed_useragent`). `AuthService.signInWithGoogle()` delegates to `ThaiRomDbAndroid.signInWithGoogle()` → Android Credential Manager (`GetGoogleIdOption`) → `signInWithCredential`.
- Register Android app `com.thairomdb.app` in Firebase Console (**Project Settings → Your apps**) and add the signing keystore's **SHA-1** under **SHA certificate fingerprints**.
- Do **not** download `google-services.json` or add the `com.google.gms.google-services` Gradle plugin (the wrapper does not use the Firebase Android SDK).
- Set `GOOGLE_WEB_CLIENT_ID` in `android/local.properties` (git-ignored) to the **Web client ID** (`<id>.apps.googleusercontent.com` from **Authentication → Sign-in method → Google → Web SDK configuration**), **not** the Firebase App ID (`1:...:android:...`).

## Build & Install

- Prerequisites: JDK 17/21 (`JAVA_HOME`) and Android SDK (`ANDROID_HOME=D:\Android\Sdk`, `sdk.dir` in `android/local.properties`).
- Build & install debug APK:
  ```powershell
  cd android
  .\gradlew.bat assembleDebug
  adb install -r app\build\outputs\apk\debug\app-debug.apk
  ```
- Remember that `MainActivity` loads the live `https://thairomdb.pages.dev` site: any changes to `window.ThaiRomDbAndroid` consumers in `web/` require deploying `web/` before testing in the Android app.
