# Firebase Authentication

## Mahalliy development sozlamasi

Android paketi va iOS bundle ID `com.ishhisob.app`. Firebase klient fayllarini `firebase/local/development/google-services.json` hamda `firebase/local/development/GoogleService-Info.plist` yo‘llarida saqlang. Bu yo‘llar va `.env.local` Git’dan chiqarilgan. IshHisob OAuth web client ID’ni Android faylidagi mos klientning `client_type: 3` yozuvidan oladi. iOS faylida `CLIENT_ID` va `REVERSED_CLIENT_ID` bo‘lishi kerak.

1. Firebase Console → **Authentication → Sign-in method → Google** bo‘limida Google yoqilganini, loyiha uchun support email belgilanganini va o‘zgarishlar saqlanganini tekshiring.
2. **Project settings → Your apps → Android `com.ishhisob.app`** bo‘limiga sinaydigan har bir imzolovchi sertifikatning SHA-1 va SHA-256 qiymatlarini qo‘shing. Development, preview va Play orqali o‘rnatiladigan paketlar uchun mos imzolarni tanlang.
3. Har ikki klient konfiguratsiya faylini qayta yuklab olib, yuqoridagi development fayllarini almashtiring. Google OAuth maydonlari hanuz bo‘sh bo‘lsa, Google Cloud Console’dagi OAuth consent screen hamda tegishli Web, Android va iOS OAuth klientlari aynan shu loyiha uchun sozlanganini tekshiring. Android OAuth klientida paket va SHA-1, iOS klientida bundle ID mos bo‘lishi kerak.
4. `.env.local`da development muhitini va tekshirilgan project ID’ni saqlang. Fayllar yangilangach `EXPO_PUBLIC_FIREBASE_ENABLED=true` qiling. Google Sign-In uchun yangi native development build kerak. Shu bosqichda signing credential yaratish, o‘zgartirish va build ishga tushirish bajarilmadi.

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
