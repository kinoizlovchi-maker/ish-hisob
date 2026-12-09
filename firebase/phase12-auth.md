# Phase 12 · Email Auth va online Beta

Preview Offline uchun EAS profili Firebase, GPS, Billing va Ads’ni o‘chiq, SQLCipher’ni yoqilgan holda saqlaydi. SDK sessiyani boshqaradi. Ilova parol yoki tokenni lokal yozuvga qo‘shmaydi.

## Development va online Beta

- Alohida Firebase development yoki beta loyihasida Authentication → Sign-in method → Email/Password provayderini yoqing. Password policy va email enumeration protection’ni tekshiring. Email verification hamda password reset shablonlarini sozlang.
- Android/iOS native client fayllari aynan tanlangan loyiha va `com.ishhisob.app` paketiga mos bo‘lsin. Native beta profilida `EXPO_PUBLIC_SQLCIPHER_ENABLED=true` belgilang. Development URL va EAS file variables orqali fayllarni bering. `EXPO_PUBLIC_FIREBASE_ENABLED=true` ishlatilganda `EXPO_PUBLIC_FIREBASE_ENV=development` va development project ID talab qilinadi.
- Google tayyor bo‘lmasa, development muhitida `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED=false` belgilang. Android Firebase project va package validatsiyasi ishlashda davom etadi. Google’ni yoqish uchun shu apk signing key’ning SHA-1/SHA-256 fingerprint’larini Firebase Android ilovasiga qo‘shing, Google Console’da package + SHA-1 juftligi qaysi loyihaga tegishli ekanini tekshiring va Android native hamda Web OAuth client’lari bor yangi faylni yuklang. Boshqa loyiha credentialini o‘zgartirishdan oldin uning egasi bilan tekshiring.
- Email/password foydalanuvchisi lokal maydondan foydalanishi mumkin. Firestore Rules va callable serveri email tasdiqlanmagan password tokenni rad etadi. Tasdiqlashdan so‘ng Profil orqali holatni yangilang. Joriy server kodi deploy qilingandan keyingina live backend bu siyosatni qo‘llaydi.
- Online Beta cloud sync alohida opt-in. Development emulator testlari live Google, email yetkazilishi, App Check yoki haqiqiy qurilmadagi sessiya tiklanishini tasdiqlamaydi.

## Mehmon ma’lumotlari

Import foydalanuvchi tasdiqidan keyin boshlanadi. Tugallangan smenalar, avanslar, mos sozlamalar va dastlabki setup’da mavjud mehmon payroll policy nusxalanadi. Asl mehmon yozuvlari qoladi. Phase 11 overlap validatsiyasi, barqaror ID va revision mexanizmi ishlatiladi. SQLCipher va cloud sync o‘chiq holatda ledger va payroll setup bitta tranzaksiyada saqlanadi. Cloud sync yoqilgan muhitda mavjud outbox har yozuv uchun alohida qayta urinishni ta’minlaydi; uzilish paytida ayrim yozuvlar avvalroq ko‘chgan bo‘lishi mumkin. Faol mehmon smenasi o‘z scope’ida qoladi. Uni yakunlagach alohida import qilish mumkin.

