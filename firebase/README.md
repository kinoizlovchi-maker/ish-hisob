# IshHisob Firebase Foundation

## Holat

IshHisob ishga tushganda Phase 3 lokal repositorylarini ishlatadi. Firebase adapterlarini keyingi autentifikatsiya bosqichida sessiyadan ochish uchun `connectFirebaseRepositories(scope)` mavjud. U o‘chirilgan konfiguratsiyada `null` qaytaradi. Firebase adapterlari faqat serverdan o‘qiydi. Mutatsiya metodlari va Firestore Rules barcha klient yozuvlarini rad etadi.

## Firebase’ni sozlash

1. Firebase Console’da development va production uchun alohida loyihalar yarating. Firestore’ni Native mode’da yarating va ma’lumot joylashuvi hududini tanlang.
2. Har bir loyihada Android ilovasini `app.json`dagi `android.package` bilan, iOS ilovasini esa App Store uchun tanlangan bundle ID bilan ro‘yxatdan o‘tkazing. Har ikkala platformaning klient konfiguratsiya faylini tegishli muhitdan yuklab oling.
3. `.env.example`dan `.env.local` yarating. Firebase tanlansa, `EXPO_PUBLIC_FIREBASE_ENABLED=true`, muhit va tegishli project ID’ni kiriting. Native klient fayllari yo‘llari va iOS bundle ID’ni belgilang. Mahalliy fayllarni `firebase/local/` ichida saqlash mumkin. EAS’da dev/prod environment qiymatlarini va file o‘zgaruvchilarini alohida saqlang. Android uchun fayl mazmuni project ID va paket nomi bilan, iOS uchun project ID va bundle ID bilan tekshiriladi.
4. Keyingi bosqichda Firebase Auth providerlarini, Android SHA-256/SHA-1 talablarini va iOS capability’larini tanlangan providerga moslab sozlang. Yangi native development build talab qilinadi. Expo Go lokal oqimda ishlaydi.
5. Qoidalarni avval Emulator Suite va alohida development loyihasida sinang. Production konfiguratsiyasi va yozishlarni yoqishdan oldin sessiya, a’zo taklifi, Cloud Functions orqali tasdiqlash va App Check bo‘yicha sinovlar tugallanishi kerak.

`EXPO_PUBLIC_*` qiymatlari ilova paketida ko‘rinadi. Bu yerga Firebase klient identifikatorlari kiradi. Service account private key va server secretlarini faqat server credential boshqaruvida saqlang.

## Firestore sxemasi

Standart vaqt zonasi `Asia/Tashkent`, valyuta `UZS`. Barcha hujjatlarda `id` hujjat ID’siga teng, `schemaVersion: 1`, `createdAt` va `updatedAt` Firestore Timestamp, `revision` esa musbat butun son. `accounts` ostidagi har bir hujjat `accountId`ga ega. Yozuv metama’lumotlarini server belgilaydi. Lokal tarixni import qilishda asl vaqt va kelib chiqish metama’lumotlari saqlanadi.

| Hujjat yo‘li | Asosiy maydonlar |
| --- | --- |
| `users/{uid}` | `locale`, ko‘rsatiladigan ism, foydalanuvchi sozlamalari uchun havola |
| `accounts/{accountId}` | `kind` personal yoki organization, `ownerUid`, `timeZone`, `currency`. Personal ID `personal_{uid}`, tashkilot ID `org_{stableId}` |
| `accounts/{accountId}/memberships/{uid}` | `uid`, `status` invited/active/revoked, `role` owner/manager/payroll/employee |
| `accounts/{accountId}/workplaces/{id}` | `lat`, `lon`, `accuracy`, `timeZone`, ixtiyoriy `previousId`. Har bir yangilanish alohida hujjat |
| `accounts/{accountId}/shifts/{id}` | `subjectUid`, `workplaceId`, `startedAt`, `endedAt` Timestamp yoki null, tarixiy `hourlyRate`, `currency`, `timeZone`, kerak bo‘lganda tasdiqlash holati |
| `accounts/{accountId}/advances/{id}` | `subjectUid`, `date` (biznes sanasi), butun `amount`, `note`, `currency`, `timeZone`, `deletedAt` Timestamp yoki null, tasdiqlash holati |
| `accounts/{accountId}/settings/settings` | `payday`, `workplaceId` yoki null, `currency`, `timeZone` |
| `accounts/{accountId}/auditLogs/{eventId}` | `actorUid`, `subjectUid`, `entityId`, `action`, `operationId`, server vaqti va audit uchun zarur o‘zgarish ma’lumoti |

Smena daromadi haqiqiy davomiylik va o‘sha smenaning tarixiy stavkasidan Core Engine’da hisoblanadi. Maosh davri, manfiy qoldiq va smenani boshlanish sanasiga biriktirish qoidalari Phase 2 bilan bir xil.

## Rules va Cloud Functions chegarasi

Firestore Rules identifikatsiyani Firebase Auth UID bilan tekshiradi. Tashkilotga kirish uchun faol a’zolik zarur. Xodim o‘z smena va avans yozuvlarini ko‘radi. Manager smenalar va a’zolikni ko‘ra oladi. Tashkilotning moliya yozuvlari va auditi owner/payroll rollariga ochiq. Firestore Rules so‘rov natijasini filtrlab bermaydi. Xodimga tegishli ro‘yxat so‘rovi `subjectUid` bo‘yicha, avansda qo‘shimcha `deletedAt == null` bo‘yicha cheklanadi.

Keyingi Cloud Functions bosqichida a’zolik va rol tayinlash, ishxona o‘zgarishi, smenani tasdiqlash, avansni tasdiqlash/tahrirlash/bekor qilish va billing huquqlari server orqali bajariladi. Admin SDK Rules’ni chetlab o‘tadi. Har bir Function sessiya va rolni tekshiradi, kiruvchi sxemani validatsiya qiladi, oldingi revision va idempotency kalitini tranzaksiyada tekshiradi hamda audit yozuvini shu tranzaksiyada qo‘shadi. Bir vaqtda bitta faol smena talabini server tranzaksiyasidagi xodimga ajratilgan faol smena ko‘rsatkichi nazorat qiladi. App Check qurilma attestasiyasi uchun qo‘shimcha qatlam. U UID, rol, GPS haqiqiyligi yoki moliyaviy amal tasdig‘i o‘rnini bosa olmaydi.

App Check bosqichi uchun Android Play Integrity, iOS App Attest va zarurat bo‘lsa DeviceCheck fallback’ni rejalashtiring. Debug tokenlar faqat development muhitiga tegishli. Ilovalar ro‘yxatdan o‘tib, monitoring tekshirilgach enforcement qo‘llanadi.

## Offline va qurilmalararo sinxronizatsiya rejasi

- Hozir UI va maosh uchun ishonchli manba Phase 3 lokal saqlash qatlamidir. Firestore adapterlari serverdan o‘qiydi. Android/iOS Firestore SDK lokal persistence’ni sukut bo‘yicha qo‘llaydi, ammo autentifikatsiya, akkaunt almashishi va moliyaviy komandalar uchun kesh siyosati alohida tekshiriladi.
- Keyingi bosqichda sessiya UID va accountId bo‘yicha ajratilgan lokal snapshot va doimiy outbox ishlatiladi. Operatsiya lokal ID, alohida `operationId` va `expectedRevision` bilan saqlanadi. Navbat uzilishdan keyin davom etadi, server tasdig‘igacha yozuv kutilayotgan holatda qoladi.
- Server takroriy `operationId` uchun avvalgi natijani qaytaradi. Revision mos kelmasa, lokal nusxa, server nusxasi va konflikt sababi saqlanadi. Tasdiqlangan moliyaviy summa avtomatik ustiga yozilmaydi. O‘chirish tombstone orqali tarqatiladi.
- Reconnect’da sahifalangan va barqaror kursorli o‘zgarishlar olinadi. Sessiya almashganda obunalar, navbat ishchilari va ko‘rinadigan kesh UID/account bo‘yicha ajratiladi. Mavjud qurilma ma’lumotlarini Firebase’ga import qilish alohida tasdiqlanadigan oqim bo‘ladi.

## Keyingi integratsiyalar

Free/Premium tarif huquqlari serverda yuritiladi. Google Play Billing va Apple In-App Purchases xaridlari store tasdig‘idan o‘tgach huquq beradi. AdMob va Analytics foydalanuvchi roziligi hamda maxfiylik sozlamalariga bog‘lanadi. Ish va moliyaviy qiymatlar, aniq koordinatalar hamda identifikatorlar Analytics yoki Crashlytics payload’lariga kiritilmaydi. Remote Config UI parametrlarini boshqarishi mumkin, platformadagi kirish huquqlari serverda tekshiriladi. Push tokeni qurilma va sessiyaga bog‘lanadi. Lokalizatsiya uchun locale va vaqt zonasi, ko‘p valyuta uchun ISO valyuta kodi hamda aniq butun birlikdan foydalaniladi. Turli valyutalar ayirboshlash qoidasi belgilanmaguncha bir balansga qo‘shilmaydi.

## Lokal sinov

Firebase CLI va Java mavjud bo‘lsa, ildizdan `firebase emulators:start --only firestore --project demo-ishhisob` buyrug‘i lokal Firestore’ni ishga tushiradi. Qoida sinovlari uchun sintetik yozuvlardan foydalaning.

Repository va lokal fallback sinovlari: "node --test firebase/repositories.test.cjs". Rules test harnessi uchun firebase va @firebase/rules-unit-testing test muhitida mavjud bo‘lishi kerak. Firebase CLI orqali demo-ishhisob loyihasidagi Firestore Emulator ichida "node --test firebase/rules.test.cjs"ni ishga tushiring.
