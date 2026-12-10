# Phase 14.2 · Email-only preview

The `preview-online` profile uses the EAS **preview** environment. The profile sets these public flags:

| Variable | Value |
| --- | --- |
| EXPO_PUBLIC_FIREBASE_ENABLED | true |
| EXPO_PUBLIC_FIREBASE_ENV | development |
| EXPO_PUBLIC_GOOGLE_AUTH_ENABLED | false |
| EXPO_PUBLIC_SQLCIPHER_ENABLED | true |
| EXPO_PUBLIC_SQLCIPHER_CLEANUP_ENABLED | false |
| EXPO_PUBLIC_CLOUD_SYNC_ENABLED | false |
| EXPO_PUBLIC_GPS_ENABLED | false |
| EXPO_PUBLIC_BILLING_TEST_ENABLED | false |
| EXPO_PUBLIC_ADS_TEST_ENABLED | false |
| EXPO_PUBLIC_ADMOB_BUILD_CONFIGURED | false |

Set `EXPO_PUBLIC_FIREBASE_DEV_PROJECT_ID` in EAS Preview to the actual development Firebase project ID. Upload the original Android `google-services.json` as an EAS File variable named `FIREBASE_ANDROID_GOOGLE_SERVICES_FILE`. For iOS, upload `GoogleService-Info.plist` as `FIREBASE_IOS_GOOGLE_SERVICES_FILE`. The Android package and iOS bundle identifier are both `com.ishhisob.app`. The files must match the development Firebase project and the corresponding registered app. For local Expo config evaluation, use the existing ignored `.env.local` and ignored `firebase/local/development/` files.

In the development Firebase Console, enable Email/Password and verify the password policy, email verification template and password reset template. The email-only profile omits the Google config plugin and Google OAuth prerequisites. It still validates the native Firebase files. Session restore, email delivery and native Firebase App initialization require a device test. Keep the existing EAS signing key when the next build is authorized.

A same-day completed variable shift can be corrected in Home with an explicit confirmation. The original payroll snapshot remains intact. The revision and audit history are stored inside the shift record. A currency-specific payment allocation for the earning day blocks correction until the relevant payment is voided. The check and write share the SQLCipher transaction. The correction is local and available with cloud sync disabled. This keeps the current Phase 13 local ledger separate from Firebase authorization and reconciliation.
