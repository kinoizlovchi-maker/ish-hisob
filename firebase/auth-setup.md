# Firebase Authentication

## Mahalliy development sozlamasi

Android paketi va iOS bundle ID `com.ishhisob.app`. Firebase klient fayllarini `firebase/local/development/google-services.json` hamda `firebase/local/development/GoogleService-Info.plist` yo‘llarida saqlang. Bu yo‘llar va `.env.local` Git’dan chiqarilgan. IshHisob OAuth web client ID’ni Android faylidagi mos klientning `client_type: 3` yozuvidan oladi. iOS faylida `CLIENT_ID` va `REVERSED_CLIENT_ID` bo‘lishi kerak.

1. Firebase Console → **Authentication → Sign-in method → Google** bo‘limida Google yoqilganini, loyiha uchun support email belgilanganini va o‘zgarishlar saqlanganini tekshiring.
2. **Project settings → Your apps → Android `com.ishhisob.app`** bo‘limiga sinaydigan har bir imzolovchi sertifikatning SHA-1 va SHA-256 qiymatlarini qo‘shing. Development, preview va Play orqali o‘rnatiladigan paketlar uchun mos imzolarni tanlang.
3. Har ikki klient konfiguratsiya faylini qayta yuklab olib, yuqoridagi development fayllarini almashtiring. Google OAuth maydonlari hanuz bo‘sh bo‘lsa, Google Cloud Console’dagi OAuth consent screen hamda tegishli Web, Android va iOS OAuth klientlari aynan shu loyiha uchun sozlanganini tekshiring. Android OAuth klientida paket va SHA-1, iOS klientida bundle ID mos bo‘lishi kerak.
4. `.env.local`da development muhitini va tekshirilgan project ID’ni saqlang. Fayllar yangilangach `EXPO_PUBLIC_FIREBASE_ENABLED=true` qiling. Google Sign-In uchun yangi native development build kerak. Shu bosqichda signing credential yaratish, o‘zgartirish va build ishga tushirish bajarilmadi.

## Phase 9A — EAS Preview konfiguratsiyasi

`eas.json` dagi `preview` profili Expo Dashboard’dagi **Preview** environment’ni tanlaydi. Preview build development Firebase loyihasidan foydalanadi.

| Environment variable | EAS turi | Qiymat yoki manba |
| --- | --- | --- |
| `EXPO_PUBLIC_FIREBASE_ENABLED` | Plain text | Ikkala Firebase fayli OAuth validatsiyasidan o‘tgach `true` |
| `EXPO_PUBLIC_FIREBASE_ENV` | Plain text | `development` |
| `EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID` | Plain text | Development Firebase project ID |
| `FIREBASE_IOS_BUNDLE_IDENTIFIER` | Plain text | `com.ishhisob.app` |
| `FIREBASE_ANDROID_GOOGLE_SERVICES_FILE` | Secret, File | Aynan development loyihasidan olingan `google-services.json` |
| `FIREBASE_IOS_GOOGLE_SERVICES_FILE` | Secret, File | Aynan development loyihasidan olingan `GoogleService-Info.plist` |

EAS File o‘zgaruvchisi worker’da yuklangan fayl yo‘lini beradi. Dastlabki EAS CLI baholashida Secret File qiymatlari mavjud bo‘lmaydi. Preview APK oldidan lokal sessiyada `FIREBASE_CONFIG_PLATFORM=android` belgilang va valid Android faylini `firebase/local/development/` ichida saqlang. iOS uchun `FIREBASE_CONFIG_PLATFORM=ios` va plist ishlatiladi. Platforma ko‘rsatilmagan lokal baholash ikkala faylni tekshiradi. Worker haqiqiy `EAS_BUILD_PLATFORM` qiymatidan foydalanadi va tanlangan platformaning Secret File’i talab qilinadi. `.easignore` bo‘lmaganda EAS upload `.gitignore` qoidalarini ishlatadi. Service account kaliti, Google OAuth client secret, JKS va `credentials.json` uchun ushbu jadvalda o‘zgaruvchi kerak emas. Mavjud EAS signing credentiallaridan foydalaniladi.

Google Auth sinovi uchun Cloud Sync va App Check flaglarini o‘chiq qoldirish mumkin. Preview’da diagnostika panelini ko‘rish uchun `EXPO_PUBLIC_FIREBASE_CONNECTION_DIAGNOSTICS_ENABLED=true` belgilang. Preview’da `EXPO_PUBLIC_FIREBASE_PROD_PROJECT_ID` va emulyator xosti kerak emas. Native Android OAuth yozuvidagi SHA-1 ni Preview APK’ni amalda imzolaydigan sertifikat bilan solishtiring. Faylda SHA-256 ko‘rinishi kutilmaydi. Uni Firebase Console’dagi shu Android app ro‘yxatidan tekshiring.

Expo config sinovi pluginlar, Android Gradle properties va iOS callback scheme yozilishini tekshiradi. Development Android uchun API 24 va Kotlin 2.4.21 belgilangan. RNFirebase 27 iOS’da dinamik SPM linkage va Xcode 26.2 yoki yangi versiyani talab qiladi. O‘rnatilgan GoogleSignIn-iOS 10.1.0 AppCheckCore 12.x ni qabul qiladi. Native compilation va qurilmada sessiya alohida tekshiriladi. [EAS File o‘zgaruvchilari](https://docs.expo.dev/eas/environment-variables/manage/#secrets-and-file-variables) · [RNFirebase iOS SPM](https://rnfirebase.io/ios-spm)

## Phase 9A.1 — blokirovkani yechish

1. Firebase Console’da aynan development loyihasining **Project settings → Your apps** bo‘limini oching. Android ilovasidagi package va iOS bundle ID `com.ishhisob.app` bo‘lsin. Mavjud Preview imzolovchi sertifikat SHA-1/SHA-256 qiymatlari aynan shu Android ilovaga qo‘shilganini solishtiring. Google provider va support email saqlanganini tekshiring.
2. O‘sha development loyihasining Google Cloud Console **Google Auth Platform → Clients** bo‘limida Web va Android klientlari borligini tekshiring. Android klientining package va SHA-1 qiymati Preview imzosiga mos bo‘lsin. iOS kerak bo‘lsa, shu loyihadagi iOS klientining bundle ID qiymatini ham tekshiring. OAuth consent holati va test foydalanuvchilari talab qilinsa, o‘sha bo‘limdan sozlang.
3. Tegishli Firebase client fayllarini Console’dan qayta yuklang. Android JSON’da mos app ostida `client_type: 3` va package/SHA-1 bilan `client_type: 1` bo‘lishi kerak. iOS plist’da `CLIENT_ID` va unga mos `REVERSED_CLIENT_ID` bo‘lishi kerak. Client ID’larni faylga qo‘lda yozmang.
4. Sintaksis va platforma mosligini `expo config --type introspect` bilan tekshiring. Development Firebase bayrog‘ini faqat fayl shu tekshiruvdan o‘tgach yoqing. To‘g‘ri faylni Preview environment’ga yuklang va o‘sha profil ishlatadigan imzoni qayta solishtiring.
5. Profil ekranidagi Firebase diagnostikasi har bir xizmatni alohida tekshiradi. SDK va loyiha testi lokal tekshiruv. Auth va network testi tokenni Firebase’dan majburan yangilaydi. Firestore serverdan joriy UID profilini o‘qiydi. Functions `listMyAccounts` orqali yozuv yaratmasdan tekshiradi. App Check real token olishga urinadi. Google OAuth `PASS` uchun joriy native sessiyada Google kirishi muvaffaqiyatli bo‘lishi kerak.
6. Development Auth metadata endpointi javob berdi, ammo `us-central1` dagi `listMyAccounts` URL’i HTTP 404 qaytardi. Auth-only Preview uchun Cloud Sync o‘chiq qolishi mumkin. Cloud Sync sinovi uchun alohida development deploy va ruxsatlar auditi kerak. Native Firestore, App Check va imzolangan APK’da Google Login hali tasdiqlanmagan.

## Android imzolari

| O‘rnatish manbasi | Firebase’ga kiritiladigan sertifikat |
| --- | --- |
| Mahalliy debug build | Gradle’da ishlatilgan debug keystore sertifikati. Standart keystore mavjud bo‘lsa, u foydalanuvchi profilidagi `.android/debug.keystore`. |
| EAS development yoki preview APK | Qurilmaga o‘rnatilgan APK’ni amalda imzolagan sertifikat. Profil va build sozlamasiga qarab debug yoki EAS keystore bo‘lishi mumkin. Mavjud APK bo‘lsa, undan tekshirish eng aniq usul. |
| Google Play, jumladan Internal Testing | Play Console → App integrity’dagi **App signing key certificate**. Upload key Play’ga yuborish uchun ishlatiladi. Bevosita o‘rnatilgan APK uchun APK imzosini tekshiring. |

Mavjud debug keystore’dan ikkala fingerprintni o‘qish:

```powershell
keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey
```

Android katalogi allaqachon mavjud bo‘lsa, Gradle qaysi sertifikatdan foydalanayotganini o‘qish:

```powershell
.\gradlew.bat signingReport
```

Mavjud EAS credentialini ko‘rish va kerak bo‘lsa faqat mavjud keystore’ni yuklab olib tekshirish:

```powershell
npx eas-cli@latest credentials -p android
keytool -list -v -keystore ".\existing-preview-keystore.jks" -alias "<existing-alias>"
```

Mavjud APK sertifikatini Android SDK Build Tools orqali tekshirish:

```powershell
apksigner verify --print-certs .\existing-preview.apk
```

Production muhitida production Firebase loyihasi va alohida klient konfiguratsiyasi ochiq tanlanadi. Service account kalitini, server credentialini yoki keystore’ni ilova konfiguratsiyasiga joylashtirmang.

## Hisob va Firestore provisioning

Google hisob bilan birinchi muvaffaqiyatli kirishda Firebase Auth foydalanuvchi hisobini yaratadi, keyingi kirishlarda sessiyani tiklaydi. Profil Auth’dan UID, ism, email va rasmni oladi. Tokenlarni Firebase SDK boshqaradi.

Guest eski lokal kalitlardan foydalanadi. Firebase sessiyalari lokal yozuv va SecureStore ishxona kalitlarini Firebase project ID va UID bo‘yicha ajratadi. Login, logout va hisob almashtirish guest yozuvlarini import qilmaydi. Authenticated yozuvlar ham shu qurilmada qoladi.

Keyingi bosqichda autentifikatsiyalangan foydalanuvchi chaqiradigan Cloud Function Admin SDK tranzaksiyasida `users/{uid}`, `accounts/personal_{uid}` va standart sozlamani idempotent yaratadi. UID faqat tekshirilgan Auth sessiyasidan olinadi. Client talab qilgan UID yoki rolga ishonilmaydi. Firestore Rules’ning default-deny va client write taqiqlari saqlanadi. Bu provisioning ushbu bosqichda faollashtirilmagan.

iOS relizidan oldin App Store Review Guideline 4.8 bo‘yicha mos ekvivalent loginni, odatda **Sign in with Apple**’ni tayyorlang. Apple capability, Firebase Apple provider, nonce va foydalanuvchi tasdiqlaydigan hisob bog‘lash oqimi alohida tekshiriladi. Ilovaga Apple tugmasi hali qo‘shilmagan.

## Dependency auditi

`cross-spawn` Expo CLI va build vositalari zanjirida mos 7.1.2 versiyaga yangilandi. Qolgan natija 7 high va 3 moderate. High natijalar React Native Firebase paketlari olib keladigan Firebase JS Firestore va uning Node gRPC zanjiridan keladi. `@firebase/firestore` hozir `@grpc/grpc-js ~1.9.0`ni talab qiladi, tuzatilgan diapazon esa 1.13.6 dan boshlanadi. Native Android/iOS Firestore adapteri Node gRPC serverini ishga tushirmaydi. Node server ishlatilsa yoki JS transporti yoqilsa, dependency yo‘lini qayta baholang. Moderate natijalar Expo fingerprint va build vositalaridagi `minimatch 10.2.6` zanjirida. Audit taklif qilgan SDK downgrade va dependency diapazonidan tashqaridagi override qo‘llanmadi.
