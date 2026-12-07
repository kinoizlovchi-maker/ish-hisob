# IshHisob Phase 9C audit

## Qamrov va davom ettirish

175 ta muallif yozgan source va konfiguratsiya fayli avtomatik to‘liq o‘qildi. Ikkita lockfile alohida o‘qildi. AST/JSON tahlilida sintaksis xatosi topilmadi. Quyidagi ro‘yxatda qo‘lda boshidan oxirigacha o‘qilgan fayllar belgilangan. Qolganlar avtomatik tahlil yoki bog‘lanish, test va xavfli kod yo‘llari bo‘yicha tanlab tekshirildi. Keyingi sessiyada ularni qo‘lda o‘qishdan davom eting. Git papkasi, dependency manbasi, build/cache, raster va maxfiy konfiguratsiya mazmuni ro‘yxatdan chiqarildi.

## Tasdiqlangan topilmalar

- Yuqori. Premium katalog holati RevenueCat foydalanuvchisi bilan bog‘landi. Hisob almashganda eski katalog ishlatilmaydi.
- Yuqori. Tashkilot o‘qishiga server ruxsatni rad etsa, faol tanlovdan chiqiladi. Offline kesh va outbox saqlanadi. Offline paytda serverdagi ruxsat o‘zgarishi darhol bilinmaydi.
- Yuqori. Lucide native SVG uchun SDK 58 mos bevosita bog‘liqlik qo‘shildi.
- O‘rta. Telemetriya roziligi o‘zgarganda eski navbatdan jo‘natish bloklanadi va muvaffaqiyatsiz consent init qayta uriniladi.
- O‘rta. Sinxronizatsiya konfliktidagi avans summasi yozuv valyutasida ko‘rsatiladi.
- Past. Home va Profile mavzuga mos IH belgisidan, native PDF esa offline PNG’dan foydalanadi.

## Qolgan tekshiruvlar

- Fizik Android/iOS cold start, ilovani yangilash va ma’lumot tiklanishi, SQLCipher/SecureStore, approximate/precise va yopiq bino GPS, PDF ko‘rinishi, sotib olish va tiklashning sandbox oqimi.
- Native Google OAuth konfiguratsiyasi va tegishli signing sertifikatlari, iOS Apple Sign-In, App Check, haqiqiy Auth/Firestore/Cloud Functions va to‘lov provayderi tekshiruvlari. Emulator production tayyorgarligini tasdiqlamaydi.
- Mobil npm audit 12 yuqori va 3 o‘rta, Functions 8 o‘rta. Odatdagi va omit-dev sonlari bir xil. Tranzitiv paketlar bo‘yicha SDK mosligi va production reachability alohida tekshirilishi kerak.
- 10 m GPS siyosati saqlandi. Lokal Guest Mode regression va emulator faqat mavjud test ssenariylarini qoplaydi. Barcha ekran kombinatsiyalari va moliyaviy chegaralar hali to‘liq tasdiqlanmagan.

## Fayllar bo‘yicha progress

- [x] .claude/settings.json — Phase 9D. Editor plugin declaration. Runtime import yo‘q.
- [x] .env.example — Phase 9D. Ixtiyoriy xizmatlar default off, real sirlar yo‘q.
- [x] .gitignore — Phase 9D. Credential, local config, env va native generatsiya ignore.
- [x] .vscode/extensions.json — Phase 9D. Expo editor tavsiyasi.
- [x] .vscode/settings.json — Phase 9D. Explicit edit actions.
- [x] app.config.js — Phase 9D. Native config, EAS target, SQLCipher va OAuth validatsiyasi. Real cloud tayyorgarlik alohida.
- [x] app.json — Phase 9D. App ID, brand asset, location, SecureStore va splash pluginlari.
- [x] assets/expo.icon/icon.json — Phase 9D. Expo template artwork. App config amaldagi IshHisob PNG’ni ko‘rsatadi.
- [x] eas.json — Phase 9D. Preview APK konfiguratsiyasi va environment selection.
- [x] eslint.config.js — Phase 9D. Expo flat config va generatsiya qilingan fayllar ignore.
- [x] firebase.json — Phase 9D. Emulator loopback hamda Node 22 va Rules delegation.
- [ ] firebase/auth.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [x] firebase/firestore.indexes.json — Phase 9D. Membership, shift va advance query index tarkibi.
- [x] firebase/firestore.rules — Phase 9D. Default deny, role va UID read scope, server-only writes.
- [ ] firebase/functions.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/phase8.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/phase81.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/phase9a1.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/phase9b.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/repositories.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/rules.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/sync.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [ ] firebase/ui-phase7.test.cjs — qo‘lda to‘liq tekshiruv ochiq
- [x] functions/package.json — Phase 9D. Node 22 va Functions 7 server dependency contracti.
- [ ] functions/src/business.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] functions/src/deletion.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] functions/src/entitlements.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] functions/src/index.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] functions/src/payroll.ts — Phase 9D. Minor-unit validation, BigInt rounding va monthly snapshot. Tarixiy juda eski sanalarda Date.UTC year 0–99 semantikasi ochiq.
- [x] functions/src/policy.ts — Phase 9D. Canonical timestamp, ID, range va action validation; payday cutoff; GPS radius 10.
- [x] functions/src/protocol.ts — Phase 9D. Cloud mutation va revision contractlari.
- [x] functions/tsconfig.json — Phase 9D. Node16 resolution, ES2022 va strict Functions compilation.
- [x] package.json — Phase 9D. Expo 58.1.1, RN 0.88.1, Hermes/native peer graph.
- [x] react-native.config.js — Phase 9D. Firebase, ads, billing va telemetry native autolinking muhitga bog‘liq.
- [ ] scripts/reset-project.js — qo‘lda to‘liq tekshiruv ochiq
- [x] src/app/(main)/_layout.tsx — to‘liq qo‘lda
- [ ] src/app/(main)/advances.tsx — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/app/(main)/earnings.tsx — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/app/(main)/index.tsx — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/app/(main)/profile.tsx — qo‘lda to‘liq tekshiruv ochiq
- [x] src/app/_layout.tsx — Phase 9D. Auth guard va splash booting ajratilgan. Deletion so‘rovi startupni kutdirmaydi.
- [ ] src/app/business.tsx — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/app/login.tsx — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/app/premium.tsx — qo‘lda to‘liq tekshiruv ochiq
- [x] src/components/animated-icon.module.css — Phase 9D. Web starter icon background style.
- [x] src/components/animated-icon.tsx — Phase 9D. Native Expo starter overlay. Faol startup BrandSplash ishlatadi.
- [x] src/components/animated-icon.web.tsx — Phase 9D. Expo starter animation Web fallback, overlay null.
- [x] src/components/app-tabs.tsx — Phase 9D. NativeTabs trigger, platform icon va theme.
- [x] src/components/app-tabs.web.tsx — Phase 9D. Router UI Trigger, ref typing va tab accessibility.
- [x] src/components/brand-mark.tsx — Phase 9D. Theme raster va platform decoration accessibility.
- [x] src/components/data-status.tsx — Phase 9D. StateCard alias.
- [x] src/components/external-link.tsx — Phase 9D. Native in-app browser va web target. Browser rad etilishi handlerda ushlanmaydi.
- [x] src/components/firebase-diagnostics.tsx — Phase 9D. Development gating, duplicate probe lock va redacted labels.
- [x] src/components/hint-row.tsx — Phase 9D. Themed layout wrapper.
- [ ] src/components/shift-detail.tsx — qo‘lda to‘liq tekshiruv ochiq
- [x] src/components/shift-recovery.tsx — Phase 9D. Raw recovery browse, batch expand va read-only.
- [x] src/components/shift-timer.tsx — Phase 9D. Memoized 1s interval cleanup, validated ISO input.
- [x] src/components/sync-badge.tsx — Phase 9D. Store subscribe va fallback badge.
- [x] src/components/sync-status.tsx — to‘liq qo‘lda
- [x] src/components/themed-text.tsx — Phase 9D. Themed style composition va platform mono weight.
- [x] src/components/themed-view.tsx — Phase 9D. Theme wrapper; optional lightColor/darkColor qiymatlari hozir ishlatilmaydi.
- [x] src/components/ui/collapsible.tsx — Phase 9D. Animated panel, expanded accessibility state berilmagan.
- [x] src/components/ui/decorative.ts — Phase 9D. Platform accessibility prop mapping.
- [ ] src/components/ui/primitives.tsx — qo‘lda to‘liq tekshiruv ochiq
- [x] src/components/ui/sheet-backdrop.tsx — Phase 9D. Decorative, nonfocusable pointer target.
- [x] src/components/ui/sheet-backdrop.web.tsx — Phase 9D. Tab va pointer focus bloklanadi.
- [x] src/components/web-badge.tsx — Phase 9D. Expo package version va theme raster badge.
- [x] src/config/firebase.ts — Phase 9D. Development/production project chegaralari va flag validatsiyasi.
- [x] src/config/sync.ts — Phase 9D. Cloud sync faqat opt-in va development project.
- [x] src/constants/theme.ts — Phase 9D. Cross-platform color, font va spacing constants.
- [x] src/core/advances/index.ts — to‘liq qo‘lda
- [x] src/core/datetime/index.ts — to‘liq qo‘lda
- [x] src/core/payroll/index.ts — to‘liq qo‘lda
- [x] src/core/payroll/policy.ts — to‘liq qo‘lda
- [x] src/core/shifts/gps.ts — to‘liq qo‘lda
- [x] src/core/shifts/index.ts — to‘liq qo‘lda
- [x] src/core/shifts/migration.ts — to‘liq qo‘lda
- [x] src/data/migrations/workplace.ts — Phase 9D. Asl qiymat secure arxivda tekshiriladi, keyin migratsiya head yoziladi.
- [x] src/data/migrations/workRecords.ts — Phase 9D. Yaroqsiz legacy moliya recovery yozuviga saqlanadi.
- [x] src/data/repositories/contracts.ts — Phase 9D. Recoverable record metadata va repository payload contracts.
- [ ] src/data/repositories/firebase/index.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/data/repositories/firebase/schema.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/data/repositories/localRecords.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/data/repositories/localWorkplace.ts — Phase 9D. Secure head va immutable tarix, sikl aniqlanadi.
- [x] src/data/state/context.tsx — to‘liq qo‘lda
- [ ] src/data/state/index.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/data/state/resource.ts — Phase 9D. Refresh dedup, stale snapshot va mutation ordering. Katta dataset uchun JSON solishtirish xarajati bor.
- [x] src/data/storage/asyncStorage.native.ts — Phase 9D. Shifrlangan authority flag bilan plaintext fallback bloklanadi.
- [x] src/data/storage/asyncStorage.ts — Phase 9D. Generic adapter, native resolver alohida shifrlash yo‘lini tanlaydi.
- [x] src/data/storage/cipher-migration.ts — Phase 9D. Dublikat va qiymat konflikti xato beradi, yozuvlar qayta o‘qib solishtiriladi.
- [x] src/data/storage/ids.ts — Phase 9D. UUID mavjud joyda qo‘llanadi. Fallback ID autentifikatsiya tokeni sifatida ishlatilmaydi.
- [x] src/data/storage/keyValue.ts — Phase 9D. Rejectdan keyin ketma-ket navbat davom etadi. Native never-settle navbatni ushlab qolishi mumkin.
- [x] src/data/storage/records.ts — Phase 9D. Malformed envelope fail-closed, raw recovery va serial update.
- [x] src/data/storage/runtime-error.ts — Phase 9D. Deadline va timer tozalash ishlaydi. Timeout ostidagi native operatsiyani bekor qilmaydi.
- [x] src/data/storage/scoped.ts — Phase 9D. UID va project ajratishi, UTF-16 nom kolliziyasini cheklaydi.
- [x] src/data/storage/secureStorage.ts — Phase 9D. Native modul lazy yuklanadi, xatolar kodlanadi. Fizik qurilma holati ochiq.
- [x] src/data/storage/secureStorage.web.ts — Phase 9D. SecureStore access talab qilinmaydi, plaintext fallback yo‘q.
- [x] src/data/storage/sqlcipher.native.ts — Phase 9D. SecureStore anahtari va cipher_version tekshiriladi, migratsiya bitta tranzaksiyada. Native ochilish va keychain sinovi ochiq.
- [x] src/data/storage/workplaceRecords.ts — Phase 9D. SecureStore qiymati bo‘laklari, readback va tarix tuguni validatsiyasi.
- [ ] src/data/sync/engine.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/data/sync/journal.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/data/sync/model.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/data/sync/projection.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/data/validation/index.ts — Phase 9D. ISO, integer, GPS snapshot, pay va schema validation.
- [x] src/features/ads/banner.native.tsx — to‘liq qo‘lda
- [x] src/features/ads/banner.tsx — Phase 9D. Non-native fallback reklamasiz.
- [x] src/features/billing/model.ts — Phase 9D. Verified paid entitlement va expiry chegarasi.
- [x] src/features/billing/store.native.ts — Phase 9D. Sandbox-only key, boshqariladigan RevenueCat identity va serial SDK chaqiriqlari.
- [x] src/features/billing/store.ts — Phase 9D. Non-native store fallback.
- [x] src/features/billing/use-entitlement.ts — to‘liq qo‘lda
- [x] src/features/business/api.ts — Phase 9D. Feature gate, scoped callable and paginated report limits.
- [x] src/features/business/local-scopes.ts — Phase 9D. Mahalliy org registri UID bo‘yicha ajratilgan, yozuv serial.
- [x] src/features/business/scope.ts — to‘liq qo‘lda
- [ ] src/features/deletion/receipts.native.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/features/deletion/receipts.ts — Phase 9D. Non-native receipt adapter has no persistent operations.
- [x] src/features/deletion/secure-purge.ts — Phase 9D. Tail-first scoped purge; missing node at retry vs corrupt chain cannot be distinguished.
- [x] src/features/onboarding/context.tsx — Phase 9D. Payroll policy va editor providerlarini ulaydi, storage side effect yo‘q.
- [ ] src/features/onboarding/copy.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/features/onboarding/gate.tsx — Phase 9D. Lokal storage startup deadline, scope remount va ixtiyoriy workplace deadline.
- [ ] src/features/onboarding/setup.tsx — qo‘lda to‘liq tekshiruv ochiq
- [x] src/features/onboarding/splash.tsx — Phase 9D. Reduced-motion listener va animation cleanup.
- [x] src/features/onboarding/storage.ts — Phase 9D. Draft, version va account scope validatsiyasi; noto‘g‘ri format overwrite qilinmaydi.
- [x] src/features/onboarding/welcome.tsx — Phase 9D. Swipe bounds, write lock va retry.
- [x] src/features/reports/brand-data.ts — Phase 9D. Offline native PDF haqiqiy 112×112 PNG payload.
- [x] src/features/reports/report.ts — to‘liq qo‘lda
- [x] src/features/reports/share.native.ts — to‘liq qo‘lda
- [x] src/features/reports/share.ts — Phase 9D. Unsupported platform report xatosi.
- [x] src/features/reports/share.web.ts — Phase 9D. XLSX download object URL lifecycle; PDF native-only.
- [x] src/features/telemetry/model.ts — Phase 9D. Event union va feature fallback.
- [x] src/features/telemetry/runtime.native.ts — to‘liq qo‘lda
- [x] src/features/telemetry/runtime.ts — Phase 9D. Platform fallback tarmoq va rozilik telemetry jo‘natmaydi.
- [x] src/global.css — Phase 9D. Static font variables va platform fallback.
- [x] src/hooks/use-color-scheme.ts — Phase 9D. Native API pass-through.
- [x] src/hooks/use-color-scheme.web.ts — Phase 9D. SSR snapshot light va hydrationdan keyin device scheme.
- [x] src/hooks/use-theme.ts — Phase 9D. Context-based color scheme lookup.
- [x] src/hooks/use-work-data-lifecycle.ts — Phase 9D. AppState refresh va subscription cleanup.
- [x] src/hooks/use-work-date.ts — Phase 9D. Tashkent yarim tun timeri va cleanup.
- [x] src/hooks/use-workplace-label.ts — Phase 9D. Secure label account scope va resource reuse. Har qo‘shilgan scope cache process davomida saqlanadi.
- [ ] src/hooks/use-work-records.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/lib/workplaceStorage.ts — Phase 9D. Secure storage mavjudligini talab qiladi.
- [x] src/lib/workRecords.ts — Phase 9D. WorkData va repository contract export.
- [x] src/localization/preferences.tsx — Phase 9D. Appearance va til persist; tez parallel patchlar eski snapshotdan keyingi qiymatni yozishi mumkin.
- [ ] src/localization/strings.ts — qo‘lda to‘liq tekshiruv ochiq
- [ ] src/services/auth/client.native.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/services/auth/client.ts — Phase 9D. Non-native guest uchun auth port null.
- [x] src/services/auth/google-config.ts — Phase 9D. Project va platform OAuth client tekshiruvi.
- [x] src/services/auth/google-proof.native.ts — Phase 9D. Joriy process ichidagi Google sign-in tasdig‘i.
- [x] src/services/auth/index.ts — Phase 9D. Singleton auth port va useSyncExternalStore obunasi.
- [x] src/services/auth/session.ts — Phase 9D. Auth restore deadline, logout snapshot izolatsiyasi va amallar lock.
- [x] src/services/export-share.ts — Phase 9D. Native JSON bridge hajmi chegaralangan.
- [x] src/services/export-share.web.ts — Phase 9D. Web JSON object URL yaratiladi va tozalanadi.
- [x] src/services/firebase/app-check.native.ts — Phase 9D. App instance cache hamda development debug gate.
- [x] src/services/firebase/callable.native.ts — Phase 9D. Development-only, emulator allowlist, timeout, UID recheck and App Check.
- [x] src/services/firebase/callable.ts — Phase 9D. Non-native callable port fail-closed.
- [x] src/services/firebase/client.native.ts — Phase 9D. Read from server, stable cursor and session recheck; large lists are accumulated in memory.
- [x] src/services/firebase/client.ts — Phase 9D. Non-native reader unsupported xatosi.
- [ ] src/services/firebase/diagnostics.native.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/services/firebase/diagnostics.ts — Phase 9D. Web live healthni PASS deb bermaydi.
- [x] src/services/firebase/diagnostics-model.ts — Phase 9D. Redacted state mapping va timeout.
- [x] src/services/firebase/errors.ts — Phase 9D. Provider xatolari normalizatsiyasi va cloud write fail-closed.
- [x] src/services/firebase/index.ts — Phase 9D. Config disable/invalid/read yo‘llari.
- [x] src/services/firebase/native-app.native.ts — Phase 9D. Native getApp va project/App ID mosligi.
- [x] src/services/firebase/privacy.ts — Phase 9D. Cloud export sahifalari va deletion reauth davomida UID qayta tekshiriladi.
- [x] src/services/firebase/reader.ts — Phase 9D. Read-only contracts.
- [ ] src/services/firebase/syncClient.native.ts — qo‘lda to‘liq tekshiruv ochiq
- [x] src/services/firebase/syncClient.ts — Phase 9D. Non-native sync port yo‘q.
- [x] src/services/location.ts — Phase 9D. Parallel chaqiriqlar bitta so‘rovga ulanadi, platforma natijasi capture portiga uzatiladi.
- [x] src/services/location-capture.ts — Phase 9D. Provider, permission, approximate, eskirgan va mock fix holatlari ajratiladi, watcher yopiladi.
- [x] src/types/advance.ts — Phase 9D. Currency va avans ma’lumoti contracti.
- [x] src/types/shift.ts — Phase 9D. Smena, payroll snapshot va GPS snapshot contracti.
- [x] tsconfig.json — Phase 9D. Expo base, strict va source aliases.
- [ ] web/account-deletion/index.html — qo‘lda to‘liq tekshiruv ochiq
- [x] assets/expo.icon/Assets/expo-symbol 2.svg — to‘liq qo‘lda
- [x] firebase/phase8.env.example — to‘liq qo‘lda
- [x] functions/.gitignore — to‘liq qo‘lda

## Yakuniy lokal tekshiruv

- Mobile va Functions TypeScript, ESLint, git diff --check, Expo public config, Android/iOS introspection, Android autolinking va web export o‘tdi.
- Lokal 37/37, Firebase demo Emulator 6/6. Chrome’da HTTPS bloklangan holda Guest setup va fokus qaytishi tekshirildi. PDF’dagi PNG signaturasi tekshirildi. Native PDF chop etish qurilmada sinovdan o‘tmadi.
- Expo Doctor 19/20. SDK darajasida 7 versiya tafovuti bor. Ularni birgalikda baholash va yangilashdan keyin native smoke test kerak.
- Preview APK va production reliz uchun hozircha NO-GO. Build, deploy va push bajarilmadi.

## Phase 9D — davom ettirilgan audit

175 fayldan 134 tasi chuqur o‘qildi (19 ta Phase 9C, 115 ta Phase 9D). Yuqoridagi 41 ta ochiq band navbatdagi chuqur tekshiruv ro‘yxati. Lokal qurilma tekshiruvlari qo‘lda source review hisobiga kiritilmagan.

| Paket | Oldin | SDK 58 tavsiyasi | O‘rnatildi |
| --- | --- | --- | --- |
| Expo | 58.0.26 | ~58.1.1 | 58.1.1 |
| @expo/ui | 58.0.29 | ~58.1.0 | 58.1.0 |
| expo-glass-effect | 58.0.5 | ~58.0.6 | 58.0.6 |
| expo-image | 58.0.18 | ~58.0.19 | 58.0.19 |
| expo-location | 58.0.22 | ~58.0.24 | 58.0.24 |
| expo-router | 58.0.32 | ~58.0.34 | 58.0.34 |
| expo-splash-screen | 58.0.14 | ~58.0.15 | 58.0.15 |

Expo Doctor 20/20, tekshiruvlar faol. Android va iOS config introspection hamda Expo Android autolinking o‘tdi. Preview-offline profili SQLCipher’ni yoqadi, legacy cleanup, Firebase, RevenueCat va AdMob’ni o‘chiradi. Mahalliy intro va runtime sinovi uchun ishlab turgan Preview profilidan alohida. Bir xil Android package bilan eski build ustiga o‘rnatishdan oldin test qurilmasida backup va signing mosligini tekshiring. Ishlatilayotgan QR yoki qurilmada production ma’lumotlari bo‘lsa, alohida test qurilmasidan foydalaning.

### Dependency security

| Advisory | Zanjir va toifa | IshHisob’dagi ta’sir va qaror |
| --- | --- | --- |
| CVE-2026-101916 / GHSA-m9gg-hp2v-232j va CVE-2026-101915 / GHSA-f596-whhp-79r4 | RN Firebase native paketlari → RN Firebase App → Firebase JS → Firestore / Firestore Compat → @grpc/grpc-js, production npm tree, jami 12 High zanjir topilmasi | Sertifikat konteksti va server xato matni Node gRPC serveriga tegishli. IshHisob native RN Firebase adapterlari Node gRPC serverini ochmaydi; web adapter Firebase’ni yuklamaydi. Firestore JS ~1.9.0 talab qiladi, patch 1.13.6. RN Firebase 20.1.0 downgrade va diapazondan tashqari override qo‘llanmadi. |
| CVE-2026-118764 / GHSA-g3hv-75wg-m249 va CVE-2026-140006 / GHSA-c859-jr93-m5j4 | expo → @expo/fingerprint 0.22.0 → minimatch 10.2.6, production npm tree, amalda build fingerprint, jami 3 Medium | Zararli glob fingerprint/build jarayonini sekinlatishi yoki matcher natijasiga ta’sir qilishi mumkin. Ilovada foydalanuvchi kiritadigan runtime glob yo‘li topilmadi. 11.0.8 SDK paketining ^10.2.6 diapazonidan tashqarida. Expo 52 downgrade bajarilmadi. |
| CVE-2026-41907 / GHSA-w5hq-g745-h8pq | firebase-admin 13 → Firestore → google-gax, yoki Storage → retry-request/teeny-request; gaxios ham uuid olib kelgan, ishlab chiqarish serveri, 8 Medium | UUID v3/v5/v6 caller buffer ishlatganda chegarani tekshirish muammosi. Ilova payloadidan ushbu bufferga bevosita yo‘l topilmadi. Admin 14.5.1 Node 22 va Functions 7 peer bilan mos. Yangilanishdan keyin Functions audit 0/0. |

Mobil audit odatiy va omit-dev 12 High + 3 Medium; Functions ikkalasida 0. SDK downgrade va npm audit fix --force ishlatilmadi. Paket zanjirlari soni noyob advisory sonidan farq qiladi.

### Lokal runtime va release davomiyligi

- SQLCipher kaliti SecureStore’dan olinadi va mavjud bazada kalit yo‘qolsa plaintextga o‘tilmaydi. Migratsiya tranzaksiyada tekshiriladi, Phase 9D profilida legacy cleanup o‘chiq. UI startup deadline osilgan native storage amalini bekor qilmaydi; haqiqiy qurilmada majburiy retry va qayta ochish tekshiruvi kerak.
- GPS 10 metr radius va aniqlik o‘zgarmadi. Provider off, permission, approximate, staleness va mock regression lokal testlarda bor.
- Til va tema yozuvlari ketma-ketlashtirildi. Bir-biriga yaqin kelgan patchlar so‘nggi saqlangan qiymatdan birlashtiriladi.
- APK, push va deploy bajarilmadi. Production qurilma regressiyasi, cloud OAuth, App Check, RevenueCat va AdMob sandbox hamda native PDF sinovlari ochiq.

### Phase 9D sinov natijalari va qaror

- Mobile va Functions TypeScript, ESLint, git diff --check o‘tdi. Lokal test 37/37, shu jumladan migration, payroll, GPS va cloud o‘chiq Guest.
- Android/iOS introspection, Expo Android native resolve va React Native autolinking CLI konfiguratsiyasi o‘tdi. Offline profilda Firebase, AdMob va Purchases autolink qilinmadi.
- Web production export va haqiqiy Chrome smoke o‘tdi: HTTPS bloklangan paytda Welcome, setup, dashboard va modal fokus. Dastlab dev SSR cache/build kechikishi bo‘ldi, toza dev server va production export orqali yakuniy smoke o‘tdi.
- Demo Auth/Firestore/Functions emulator Node 24 da 6/6. Node 22.23.5 dagi integratsiya urinishida vaqt chegarasidan oshgan testlar bor. Production Node 22 regressiyasi ochiq.
- Besh PNG signaturasi, 1024×1024 icon, adaptive icon burchagining alpha kanali va PDF ichidagi 112×112 PNG tekshirildi. Native PDF preview fizik qurilmada ochilmadi.
- Preview-offline: ichki, rozilik berilgan diagnostika APK uchun GO. Odatiy cloud Preview va production: NO-GO. Imzo/OAuth, real cloud va sandbox xizmatlar, Node 22 integratsiya hamda fizik Android/iOS regressiyasi ochiq.
