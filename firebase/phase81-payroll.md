# Phase 8.1 — Payroll va onboarding

## Hisoblash siyosati

Pul qiymati UZS uchun butun so‘mda, USD va EUR uchun sentlarda saqlanadi. Daromad sahifasi va eksport valyutani alohida tanlaydi. Ayirboshlash kursi qo‘llanmaydi. Avans asl valyutasida tahrirlanadi. Taxminiy daromad alohida ko‘rsatiladi va balansga qo‘shilmaydi.

- Soatbay hisob yopilgan smenadagi real millisekundlar va snapshot stavkasidan foydalanadi.
- Kunbay hisob Tashkent sanasi bo‘yicha birinchi yopilgan kunbay smenaga stavkani biriktiradi. Keyingi kunbay smena o‘sha kunga qo‘shimcha kunlik haq yaratmaydi.
- Smenabay va o‘zgaruvchan hisob har bir yopilgan smenaning tasdiqlangan summasidan foydalanadi. O‘zgaruvchan summa smenani boshlash dialogida tasdiqlanadi.
- Belgilangan oylik foydalanuvchi tasdiqlagan davr va hafta kunlariga taqsimlanadi. Faqat yopilgan smenasi bor rejalashtirilgan kun hisoblanadi. Kun ulushlarini hisoblashda davrdagi tartib raqami ishlatiladi. Butun davr to‘liq ishlansa va siyosat o‘zgarmasa, yig‘indi belgilangan oylikka teng. Dam olish kuni, bayram, kasallik va mehnat qonunchiligi bo‘yicha avtomatik qoida qo‘llanmaydi.
- Shaxsiy hisob uchun davr boshlanish kuni qisqa oyda oxirgi kunga moslanadi. To‘lov kuni mustaqil sozlama. Business hisobi va sozlanmagan eski hisoblar serverning oldingi payday qoidasi bilan ishlaydi.
- Tarixiy yozuvdagi stavka, usul va valyuta keyingi sozlama bilan o‘zgarmaydi. Kunlik yoki oylik jamlanma bir xil davrga boshqa yopilgan yozuv sinxronlanganda to‘liq yozuvlar to‘plami asosida qayta hisoblanadi.

## Saqlash va o‘tish

Eski smenaga snapshot bo‘lmasa, original tarixiy stavka bilan soatbay UZS ishlatiladi. Eski avans valyutasi UZS sifatida talqin qilinadi. Ushbu fallback saqlangan yozuvlarni qayta yozmaydi. Noaniq eski yozuvlar avvalgi recovery yo‘lida qoladi.

Yangi shaxsiy smena hujjatida ixtiyoriy `payroll` snapshot bor. Oylik snapshot davr chegaralari, nominal boshlanish kuni, haftalik jadval va rejalashtirilgan kunlar sonini saqlaydi. Server snapshot shakli va qiymatini tekshiradi va yopilishda snapshot o‘zgarishini rad etadi. Kunlik va oylik to‘lovni yozuvlar majmuasi bo‘yicha hisoblash uchun bunday smenadagi server `earnings` maydoni null qoladi. Organization yozuvlari avvalgi UZS va server stavkasi bilan ishlaydi. Firestore Rules’ga o‘zgartirish kiritilmadi.

Welcome belgisi qurilmada, setup va draft esa guest hamda loyiha/UID doirasida alohida saqlanadi. Tasdiqlangan bosqichlar davom ettiriladi. Amaldagi lokal yozuvlar yoki avvaldan ishlatilgan Auth hisobi topilsa, eski foydalanuvchi wizard’dan o‘tishga majbur bo‘lmaydi. Profil orqali sozlamani ixtiyoriy ochish mumkin. Personal setup qurilmada saqlanadi, yangi tarixiy smena va avanslar esa avvalgi sync navbati orqali yuboriladi. Boshqa qurilmada shaxsiy sozlamalar avtomatik ko‘chmaydi. SQLCipher yoqilgan native build’da setup kalitlari amaldagi shifrlangan adapterdan o‘tadi.

## Relizdan oldin

- Mobilda cold start, native splash rang va logo o‘tishi, Reduce Motion, keyboard, gesture hamda deep linkni real qurilmada sinang.
- Google va Apple OAuth, hisob ulash, offline setup resume va native GPS ruxsatlarini sinang. Legal havolalar uchun `EXPO_PUBLIC_PRIVACY_POLICY_URL` va `EXPO_PUBLIC_TERMS_URL` ga tasdiqlangan HTTPS URL’larni kiriting.
- Functions deployi va yangilangan klient tarqatilishini birga rejalashtiring. Klient server adaptive capability’ni e’lon qilmaguncha yangi payloadni yubormaydi. Yozuv lokalda va sync navbatida qoladi.
- Qurilmalarda SQLCipher va hisoblar izolyatsiyasini, PDF/XLSX’da valyutalar va matnni, ko‘p qurilmali yangilanishni tekshiring.
