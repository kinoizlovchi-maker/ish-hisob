# Phase 7 — interfeys va maxfiylik

## Eksport va o‘chirish

Profilning Ma’lumot va xavfsizlik bo‘limi haqiqiy lokal yozuvlarni JSON sifatida eksport qiladi. Web’da JSON fayl yuklanadi, native qurilmada tizimning Share oynasi ishlatiladi. Native matn ulashishida katta payload tizim cheklovi sabab rad etiladi. Lokal eksport joriy guest yoki hisob scope’idan olinadi.

Cloud yoqilgan development sessiyasida eksport Phase 6 `exportPersonalPage` funksiyasini sahifalab chaqiradi. Hisobni o‘chirish so‘rovida `prepareAccountDeletion` challenge olinadi, joriy Firebase foydalanuvchisi ayni Google hisobi bilan qayta autentifikatsiya qilinadi va yangilangan ID token bilan so‘rov yuboriladi. UI faqat server qaytargan `pending-review` holatini ko‘rsatadi. Retention ishchisi va haqiqiy o‘chirish bu bosqichda faollashtirilmagan.

## Lokal shifrlash bo‘yicha qaror

Ishxona koordinatalari va yangi nom/manzil yozuvi alohida scope’larda SecureStore’da qoladi. Smenalar, avanslar va offline navbat hozir AsyncStorage’da saqlanadi. Ular uchun tavsiya etiladigan yo‘l — Expo SQLite bilan SQLCipher, har qurilma uchun tasodifiy DB kaliti, SecureStore kalit saqlashi va UID/account bo‘yicha ajratilgan ma’lumotlar bazasi. Shifrlash native konfiguratsiyasini talab qiladi va Phase 7 da shifrlangan DB hali yoqilmagan.

Migratsiya yangi versiyali shifrlangan omborga ko‘chirishdan boshlanadi. Har scope yozuvlar soni, ID va moliyaviy qiymatlari bilan tekshiriladi. Tekshiruvdan so‘ng marker tranzaksiyada yoziladi. Uzilgan migratsiya davom ettiriladi, eski format marker yozilguncha qo‘llanadi. Muvaffaqiyatli verifikatsiya, qurilma darajasidagi tiklash sinovi va alohida retention siyosatigacha eski yozuvlar saqlanadi. Kalitni yo‘qotish yoki biometric/keychain o‘zgarishida tiklash alohida sinovdan o‘tadi.

## Apple login va mavjud xizmatlar

Sign in with Apple uchun Apple Developer App ID’da capability, Firebase Apple provider, nonce va joriy hisob bilan xavfsiz bog‘lash oqimi kerak. Expo Apple Authentication moduli, config plugin va imzolangan qurilma sinovi bu bosqichda qo‘shilmagan. Login ekranida faqat mavjud Google va guest oqimlari taklif qilinadi.

Maxfiylik siyosati, foydalanish shartlari va yordam uchun nashr qilingan havolalar aniqlanmadi. Profil buni ko‘rsatadi. Ishxona nomi va manzili lokal scope’ga tegishli. Server belgilaydigan stavka faqat ko‘rsatiladi, tarixiy stavkalar saqlanadi.
