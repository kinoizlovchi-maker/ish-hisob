# IshHisob GPS-free rejimi

Hozirgi Preview profillari `EXPO_PUBLIC_GPS_ENABLED=false` ishlatadi. Bayroq berilmasa ham GPS o‘chiq. Shu rejimda `expo-location` Android va iOS autolinking’dan chiqarilgan, Android manifesti location ruxsatlarini birlashuvdan olib tashlaydi va iOS config location usage description qo‘shmaydi.

Shaxsiy smenalar GPS dalilisiz saqlanadi. Tashkilot serveri yangi smenaga GPS dalili talab qiladi, shu sabab tashkilotda yangi smena ochish bloklangan. Oldindan ochilgan smenani amaldagi server qoidalari asosida yakunlash mumkin. Tarixiy smena dalillari, koordinatalar va sozlamalar saqlanadi. Setup’dagi eski GPS bosqichidan tasdiqlash ekraniga o‘tiladi va draftning GPS tanlovi saqlanadi.

Shaxsiy PDF va XLSX eksporti lokal hisobotdan yaratiladi. PDF native platformalarda mavjud. Mahalliy JSON eksporti koordinata arxivini imkon bo‘lsa qo‘shadi. Arxivni o‘qib bo‘lmasa, moliyaviy eksport davom etadi va payload `workplacesUnavailable` belgisini oladi.

## GPS’ni qayta yoqish

1. `package.json`dagi `expo.autolinking.exclude` ro‘yxatidan `expo-location`ni chiqaring.
2. Kerakli EAS profilida va mahalliy native konfiguratsiya uchun `EXPO_PUBLIC_GPS_ENABLED=true` belgilang. Shunda `app.config.js` Expo Location pluginini ulaydi.
3. Expo config, Android manifest, iOS Info.plist va har ikki platformada autolinking’ni tekshiring. Yangi native build kerak.
4. Qurilmada permission, fresh fix, mock, aniqlik va 10 metr chegarasini, shuningdek tashkilotning GPS dalili talabi hamda eski ishxona tarixini tekshiring.

GPS’siz saqlangan smenalarga keyinchalik sun’iy GPS tasdig‘i qo‘shilmaydi.
