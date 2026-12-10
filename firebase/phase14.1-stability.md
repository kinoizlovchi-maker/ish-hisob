# Phase 14.1 · Android va Firebase tekshiruvi

- `preview-offline` Firebase’ni o‘chiradi. Google va email submit amallari shu APK’da o‘chiq. Guest va SQLCipher shu profilda ishlatiladi.
- `preview-online` development Firebase loyihasini va SQLCipher’ni yoqadi. EAS Preview muhitiga `EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID` hamda `FIREBASE_ANDROID_GOOGLE_SERVICES_FILE` (File) qo‘shing. iOS uchun `FIREBASE_IOS_GOOGLE_SERVICES_FILE` (File) ham kerak. Mahalliy Expo tekshiruvi `.env.local` va `firebase/local/development/` dagi asl fayllardan foydalanishi mumkin. Fayllarni Git’ga qo‘shmang.
- Firebase Console → Authentication → Sign-in method orqali Email/Password provayderini yoqing. Verification va reset shablonlarini tekshiring. Google sozlanmaganda email-only preview profilidan foydalanish mumkin.
- Google uchun mavjud preview imzo sertifikatining SHA-1 va SHA-256 fingerprint’larini aynan development Android app’iga qo‘shing. Bir xil Android package va fingerprint boshqa Google OAuth client’iga tegishli bo‘lsa, Google Cloud Console orqali egasini aniqlang. Yangilangan Android faylida type 1 va type 3 klientlari, iOS faylida CLIENT_ID va REVERSED_CLIENT_ID kelgach, `preview-online` profilidagi `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED` qiymatini `true` qiling. Expo konfiguratsiyasi loyiha va OAuth mosligini tekshiradi.
- Yangi attendance, commission va payment yozuvlari qurilma ichida qoladi. Phase 13 Firebase sync cheklovi saqlanadi.

## Fizik Android logcat

PowerShell’da ADB mavjud bo‘lgan qurilmada:

```powershell
adb.exe devices -l
adb.exe shell dumpsys package com.ishhisob.app | Select-String 'versionCode=|versionName='
adb.exe logcat -c
adb.exe shell monkey -p com.ishhisob.app -c android.intent.category.LAUNCHER 1
$appPid = (adb.exe shell pidof -s com.ishhisob.app).Trim()
adb.exe logcat --pid=$appPid -v threadtime 'ReactNativeJS:V' 'AndroidRuntime:E' 'SQLiteLog:W' 'ExpoSQLite:V' '*:S'
```

Log oqimi ishlayotganida muammoni takrorlang va `Ctrl+C` bosing. Ilova qayta ishga tushsa PID’ni yangilang. IshHisob diagnostika satrlaridan kod va bosqichni, Android stack’dan exception tipini ulashing. Token, email, summalar va SQLite statement qiymatlarini olib tashlang. Debug payroll diagnostikasi stage/code/kind chiqaradi. Oldingi release APK ichida yangi diagnostika kodi mavjud bo‘lmaydi.
