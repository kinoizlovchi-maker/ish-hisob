# IshHisob V1.0 Phase 8 sozlamalari va Phase 9 sinovlari

Mahalliy ishlash uchun Phase 8 bayroqlari o‘chiq qolishi mumkin. Test uchun alohida Firebase development loyihasi, sintetik hisoblar va vaqtinchalik test qurilmalari ishlatiladi. Native modul yoki config plugin o‘zgarganda mos Expo development build kerak. Expo Go bilan bu oqimlarni tekshirib bo‘lmaydi.

## Firebase Console va RevenueCat

1. Tanlangan development ilovasining package va bundle identifikatorini `com.ishhisob.app` bilan solishtiring. Android uchun amaldagi debug va EAS preview sertifikatlarining SHA-1 va SHA-256 qiymatlarini Firebase’ga kiriting. Play App Signing sertifikatlari Play relizi uchun alohida. Google provider yoqilgach, ikkala konfiguratsiya faylini qayta yuklang. Android JSON’da web OAuth client, iOS plist’da `CLIENT_ID` va `REVERSED_CLIENT_ID` mavjudligini tekshiring.
2. RevenueCat Test Store’da `premium` va `business` entitlement hamda shu identifikatorli offering oching. Har ikkisiga oylik va yillik paketlarni biriktiring. Test public SDK kalitini mobil `EXPO_PUBLIC_REVENUECAT_TEST_KEY` orqali bering. Secret API key faqat Functions muhitidagi sirlar boshqaruviga tegishli. Repository va mobil ilovaga kiritmang.
3. Functions’dagi `BILLING_VERIFICATION_ENABLED` development sinovidan oldin alohida yoqiladi. `BILLING_ACCEPT_PRODUCTION` o‘chiq qoladi. Test xarididan so‘ng server RevenueCat’dan holatni tekshiradi. Pullik huquq muddat va verifikatsiya yangiligiga bog‘liq. Production uchun provider notification, qayta tekshirish, refund monitoring va hisoblararo restore siyosati tekshirilishi kerak.
4. Business faqat cloud sync va Business bayroqlari bilan, development loyihasida ochiladi. Owner ma’lumotni tasdiqlovchi payroll a’zolarini taklif qilishi mumkin. Hamkorlik testidan oldin xodimlar uchun alohida sintetik hisoblar tayyorlang. Firestore yozuvlari nazoratlangan Functions orqali amalga oshadi.
5. App Check debug rejimi faqat development uchun. Release sinovida Android Play Integrity, Apple App Attest yoki DeviceCheck hamda web challenge provider’ni tekshiring. Callable enforcement’ni tegishli klientlar tayyor bo‘lgach yoqing.
6. Remote Config’da `ads_enabled`, `premium_enabled`, `business_enabled`, `maintenance_mode` Boolean parametrlarini tekshiring. Lokal aktivatsiya bayroqlari saqlanadi. Remote Config rollar va entitlement tekshiruvlarini almashtirmaydi.
7. Deletion worker uchun retensiya siyosati, xavfsiz sinov, kutilayotgan so‘rovlarni kuzatish va operatsion tasdiq zarur. `DELETION_WORKER_ENABLED` va `DELETION_RETENTION_POLICY_APPROVED` o‘chiq qoladi. Tashkilot egasi avval egalikni a’zoga o‘tkazadi. Faol subscription do‘kon billing sozlamalarida alohida bekor qilinadi. So‘rov va receipt metadatasiga tasdiqlangan retention/TTL qo‘llang. Web shablonida faqat mo‘ljallangan project public config va ruxsatli domenni kiriting. Hech qanday admin kalit kerak emas.

## AdMob, Play Console va Apple Developer

- Development reklama uchun AdMob testi bayrog‘i, Google UMP va rasmiy native test App ID’lari ishlatiladi. Test banner reklama targetiga hisob, moliya yoki lokatsiya ma’lumotini bermaydi. Tracking ishlatiladigan kelajakdagi iOS oqimida UMP va ATT’ni reklama so‘rovidan oldin sinang. Phase 8 NPA test oqimi ATT prompt bermaydi.
- Play Console’da kelajakdagi test uchun Play Billing subscription mahsulotlari, bazaviy rejalar, test hisoblari va test track ruxsatlarini qo‘lda tayyorlang. Play App Signing sertifikatlarini development va preview sertifikatlaridan alohida saqlang.
- Apple Developer’da App ID uchun Sign in with Apple capability, App Store Connect’da subscription group, oylik/yillik mahsulotlar va sandbox testerlarni tayyorlang. Firebase Auth’da Apple provider, web uchun Service ID va redirect domenini moslang. Apple revocation’ni test akkaunti bilan tekshiring. Production billing va reklama faollashtirish alohida reliz qaroridir.
- Operator nomi, aloqa, do‘kon listing va deletion URL placeholderlarini to‘ldiring. App Privacy va Data Safety deklaratsiyalariga haqiqatan yoqilgan SDK konfiguratsiyasi hamda operator retention siyosatini kiriting.

## Dependency auditi

Mobil: `npm audit` va `npm audit --omit=dev` ikkisida ham 12 yuqori va 3 o‘rta topilma. Firebase JS orqali `@grpc/grpc-js@1.9.16` mavjud. Advisory’lar gRPC serverining sertifikat va xato matni ishloviga tegishli. Ushbu yo‘lda IshHisob gRPC server ochmaydi. `minimatch@10.2.6` Expo fingerprint vositasida ishlatiladi. Bu bog‘liqlik production npm daraxtida ham ko‘rinadi va build jarayoniga tegishli. Tuzatilgan `minimatch` major versiyasi Expo SDK 58 fingerprint diapazonidan tashqarida.

Functions: ikkala auditda 8 o‘rta topilma. Firebase Admin ichidagi `uuid@9.0.1` bir necha transitive yo‘ldan keladi. Advisory UUID v3/v5/v6 buferlariga tegishli. IshHisob Functions biznes kodida ushbu chaqiriqlar mavjud emas. Gaxios downgrade barcha yo‘llarni tuzatmaydi. Ushbu auditdan so‘ng SDK yoki lockfile uchun majburiy override ishlatilmadi.

## Phase 9 test checklist

- [ ] Android/iOS development va preview’da cold launch, guest mode, Google login, account switch, offline GPS va navbatni qayta yuborish.
- [ ] RevenueCat Test Store to‘rt kombinatsiyasi, lokal narxlar, pending, cancel, restore, expiration/refund, foydalanuvchi almashishi, server uzilishi va subscription boshqaruvi.
- [ ] Banner faqat Daromad/Avansda, UMP rozilik/emulator geolokatsiyasi, yuklanmaslik, moliyaviy dialoglar, Free/Premium/Business va maintenance holatlari.
- [ ] Business’da ikki tashkilot bilan owner/payroll/employee, eski a’zolik, taklif, rad etish/tasdiqlash, audit, ishxona, export va ownership transfer.
- [ ] Telefonlarda SQLCipher kalitini saqlash, eski appdan migratsiya, majburiy yopilish, qayta urinish, hisoblar izolyatsiyasi, disk to‘lishi, qayta o‘rnatish va tasdiqlangan eski nusxani tozalash. SQLCipher web uchun ishlatilmaydi.
- [ ] PDF/XLSX’ni Excel, Numbers va native share’da UZ/RU/EN, uzun izohlar, manfiy balans hamda tarixiy stavka bilan ochish. Web’da XLSX va bepul JSON oqimini tekshirish.
- [ ] Apple birinchi va keyingi login, relay email, Google hisobga ulash, nonce, bekor qilish, credential revocation. iOS review hisob/deletion oqimini tekshirish.
- [ ] Deletion reauth, qayta yuborish, worker uzilishi, owner blokirovkasi, boshqa tashkilot ledgerini saqlash, Auth o‘chishi va keyingi ishga tushirishda lokal tozalash.
- [ ] Analytics consent yoqish/o‘chirish, yuborilgan payloadni tekshirish, Crashlytics sanitizatsiyasi va alohida development/production ma’lumotlari, Remote Config fallback.
- [ ] Dependencies auditini takrorlash va versiya/SDK bilan mos tuzatishlarni sinash. Store metadata, privacy formalar va server ogohlantirishlarini tasdiqlash.
