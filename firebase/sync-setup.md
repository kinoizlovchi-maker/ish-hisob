# IshHisob Phase 6

## Hozirgi holat

Lokal repository ekranlar uchun asosiy manba bo‘lib qoladi. Cloud sync sukut bo‘yicha o‘chiq. Development uchun uni alohida `EXPO_PUBLIC_CLOUD_SYNC_ENABLED=true` bilan tanlash mumkin. Firebase Auth konfiguratsiyasi yaroqsiz, sessiya yo‘q yoki development project ID mos emas bo‘lsa, cloud klient ochilmaydi. Production muhiti kod darajasida sync yoqishdan chiqarilgan. Mavjud lokal yozuvlarni avtomatik import qilish yo‘q.

## Functions va xavfsizlik

- `provisionPersonal` Firebase Auth UID va token profilidan foydalanadi. `users/{uid}`, shaxsiy hisob va standart sozlamalarni tranzaksiyada yaratadi.
- `setOrganizationMembership` faqat tashkilotning faol egasiga ochiq. Owner roli va tashkilotning boshlang‘ich hujjati ishonchli operator oqimida yaratiladi. Egani klientga uzatiladigan parametr bilan tayinlash yo‘li yo‘q. A’zolik reviziyasi va audit yozuvi bitta tranzaksiyada ishlanadi.
- `mutateWork` autentifikatsiya, faol a’zolik, amal turi, yozuv egasi va revisionni tekshiradi. Smenaning ishlangan vaqti va summasini server hisoblaydi. Tashkilotdagi moliyaviy tasdiq owner/payroll roliga beriladi. Smena uchun faol yozuv va ish kuni locklari qo‘llanadi. Operatsiya receipt’i va audit yozuvi biznes yozuvi bilan birga saqlanadi.
- `fetchWork` va `listMyAccounts` scoped, sahifalangan o‘qishni taqdim etadi. Klientda shaxsiy hisob oqimi ulangan. Tashkilot uchun repository scope va a’zolikni topish mavjud, tashkilot tanlash va payroll tasdiqlash interfeysi keyingi ishdir.
- `exportPersonalPage` faqat chaqiruvchi UID’ning shaxsiy hisobini sahifalab beradi.  `prepareAccountDeletion` bir martalik challenge yaratadi. `requestAccountDeletion` challengedan keyingi qayta autentifikatsiya va aniq `DELETE MY ACCOUNT` tasdig‘ini talab qiladi. Funksiya tekshiruv uchun so‘rov yaratadi. Retention siyosatini qo‘llaydigan o‘chirish ishchisi hamda mobil export/deletion interfeysi ushbu bosqichdan keyin ulanadi.

Firestore Rules klient yozuvlarini yopiq qoldiradi. Admin SDK Rules’ni chetlab o‘tganligi sababli har bir callable mustaqil authorization qo‘llaydi. Rules, App Check va GPS dalili bir-biridan mustaqil qatlamlar.

## Navbat va konfliktlar

Development sync tanlanganda lokal intent AsyncStorage’da project, UID va account scope bo‘yicha avval yoziladi. Mahalliy commitdan keyin intent tekshiriladi va yuborishga tayyorlanadi. Uzilishdan qolgan intent diskdagi yozuv bilan tekshiriladi. Workplaces uchun navbatda ID bo‘ladi. Koordinatalar yuborish paytida SecureStore’dan olinadi. Lokal diskda tasdiqlanmagan intent serverga ketmaydi.

Operatsiya ID va revision serverga uzatiladi. Vaqtinchalik aloqa xatosida eksponensial kutish va beshtagacha urinish ishlatiladi. Ilova foreground’ga qaytganda va foreground holatida davriy tekshiruvda navbat davom etadi. Logout yoki UID o‘zgarganda worker to‘xtatiladi. Yuborilgan HTTP so‘rovi serverda allaqachon bajarilgan bo‘lishi mumkin, shu sabab keyingi replay idempotent receipt’dan foydalanadi.

Server materiallashgan nusxalari sahifalab olinadi. Revision o‘zgargan va mahalliy yozuv farqlangan bo‘lsa, moliyaviy yozuv avtomatik almashtirilmaydi. Profil ziddiyatni ko‘rsatadi. Server nusxasini aniq tasdiqlash mahalliy variantni tiklash uchun arxivlaydi. Joriy nusxani saqlash uchun ziddiyatni ochiq qoldirish mumkin. O‘chirilgan avans serverda tombstone sifatida qoladi. Sinov tarqatmasidan oldin navbatni kompaktlash, incremental pull va katta hisoblar uchun so‘rov sarfini tekshirish kerak.

## Guest import va GPS

Profil ko‘chirishdan oldin yopilgan smenalar, avanslar, mos ishxona va sozlama sonini chiqaradi. Tasdiqlangan yozuvlar deterministik guest ID bilan faqat joriy hisobga qo‘shiladi. Guest nusxasi saqlanadi. Faol/noaniq smenalar importdan chiqariladi. Tarixiy stavka server siyosatiga mos kelmagan yozuv mahalliy qoladi va server uchun ziddiyat sifatida ko‘rinadi.

Smena startini tasdiqlashda yangi foreground GPS namunasi olinadi. 10 metr radius, accuracy, 10 soniyalik yangilik va mocked signali tekshiriladi. Android/iOS mocked belgisi yo‘q bo‘lsa, snapshotda noma’lum bo‘lib qoladi. Ishxona tarixida himoyalangan alohida yozuvlar bor. Smena dalilida ishxona ID, radius, o‘lchov vaqti, accuracy va masofa bor. Xodimning joriy kenglik/uzunligi ushbu yozuvga kiritilmaydi. GPS spoofingga qarshi to‘liq kafolat mavjud emas. 10 metr siyosati odatiy GPS xatosida qonuniy startni ham rad etishi mumkin.

## App Check va tariflar

- Lokal Auth, Firestore va Functions Emulator Suite sinovlari billingni talab qilmaydi. Firebase Auth va Firestore Spark rejimida tegishli mahsulot limitlari doirasida foydalanilishi mumkin. Cloud Functions’ni Firebase loyihasiga joylashtirish uchun Blaze kerak. Shu bosqichda deploy va tarif o‘zgarishi bajarilmadi.
- App Check Android’da Play Integrity, iOS’da App Attest va DeviceCheck fallback bilan tayyorlangan. Development debug provider faqat debug build va aniq bayroq bilan tanlanadi. Debug tokenlar repozitoriyga kiritilmaydi. Native Firebase/OAuth fayllari, imzolangan build va Firebase Console’dagi App Check ilova ro‘yxati talab qilinadi. Server enforcement uchun `ENFORCE_APP_CHECK` default o‘chiq. Avval metrics va debugdan tashqari qurilma sinovlarini o‘tkazing.
- AsyncStorage’dagi smena, avans va navbat lokal shifrlanmagan. Scope ajratish UI va saqlash kalitlari chegarasini ta’minlaydi. Qurilmaga tizim darajasida kirishdan disk shifrlashi kabi alohida choralar talab qilinadi. Workplace koordinatalari SecureStore’da saqlanadi. Qaysi ma’lumotlar logga chiqishini relizdagi SDK va observability sozlamalarida qayta tekshiring.
- Mobil npm zanjirida avvalgi Firebase JS/gRPC va Expo tooling topilmalari qolgan. Functions alohida lockfile’dan foydalanadi. Backend ishlatadigan Admin Firestore gRPC versiyasi mobil zanjirdan alohida. Paketlarni auditdan keyin va Node 22’da qayta verifikatsiya qiling.

## Phase 9 sinovlari

Ikki native qurilmada offline start va keyin sync, ilova yopilishi/paytida timeout, aynan bir vaqtda ikki start, approved avansni tahrirlash, revocation, prolonged offline retry, tombstone va konflikt arxivi tekshiriladi. Android/iOS GPS noaniqligi va deny/settings oqimi, Play Integrity/App Attest, logout paytida in-flight so‘rov, Spark kvotalari va deployed kompozit indekslar tekshiriladi. Export va deletion uchun foydalanuvchi interfeysi, re-auth UX, retention va zarur operator auditlari shu sinovlardan oldin yakunlanadi.
