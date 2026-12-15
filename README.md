# IshHisob

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)](package.json)
[![React Native 0.88.2](https://img.shields.io/badge/React%20Native-0.88.2-155e75?logo=react)](package.json)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)](package.json)

IshHisob helps workers keep a personal record of shifts, earnings, advances and payments. It is a mobile-first project in **preview**. You can start as a guest and keep records on your device.

[Get started](#run-locally) · [Roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## Why keep a personal ledger?

Suppose you work five shifts at 150,000 UZS each and take a 200,000 UZS advance. Before any other payments or adjustments, you expect 550,000 UZS on payday. If the amount differs, a dated list of shifts and advances gives you something concrete to discuss with your employer.

IshHisob brings those records together for workers in Uzbekistan and elsewhere in Central Asia who track pay in notebooks or chat messages. Uzbek, Russian and English interfaces help people review records in a familiar language. Local entry also helps when connectivity is intermittent. Work dates follow **Asia/Tashkent**. Check that this matches your pay period if you work elsewhere.

## What you can try

| Task | Current behavior |
| --- | --- |
| Record work | Start and finish shifts, review history and recover an interrupted shift. |
| Set pay terms | Choose hourly, daily, monthly, per-shift or variable pay. Shifts retain a snapshot of their pay terms. |
| Review earnings | Check a pay period, record advances and track payments against dated earnings. Amounts use integer minor units for UZS, USD and EUR. |
| Share a record | Generate XLSX reports or use PDF on native builds. Treat exported files as sensitive. |

**Data stays local by default.** Signing in does not back up the personal payment ledger. Deleting app data can lose records. Use synthetic examples while evaluating the preview. Estimates depend on your entries and do not establish statutory pay or deductions.

## Run locally

Use Git, npm and Node.js 22.13+ on the 22.x line to match the Functions runtime. The web preview is the simplest way to explore navigation, guest setup and translations.

```sh
git clone https://github.com/kinoizlovchi-maker/ish-hisob.git
cd ish-hisob
npm ci
npm run web
```

No Firebase account or environment file is required for this path. Choose guest mode and configure a sample pay rate. To override defaults, copy [.env.example](.env.example) to `.env.local` in a fresh checkout and restart Metro. Keep the example free of credentials.

### Native preview

Web storage and Expo Go cannot exercise the native SQLCipher transactions used by the ledger. For a local Android build, install the [Android development tools](https://docs.expo.dev/workflow/android-studio-emulator/), start an emulator or connect a device, and set `EXPO_PUBLIC_SQLCIPHER_ENABLED=true` in `.env.local`. Leave Firebase, GPS and SQLCipher cleanup disabled.

```sh
npx expo run:android
```

For iOS, use `npx expo run:ios` on macOS with Xcode. These commands generate the native projects and launch Metro. For subsequent JavaScript changes, use `npx expo start` and reopen the installed debug app. Rebuild after changing native plugins. See [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/).

### Optional services

- [EAS profiles](eas.json) include offline previews and an email-only Firebase development preview. Forks should use their own EAS project, owner, Firebase project IDs and matching native files. Follow the [preview configuration](firebase/phase14.2-preview.md) before enabling authentication.
- The [sync experiment](firebase/sync-setup.md) requires explicit development configuration. It does not reconcile the [personal ledger](firebase/phase13-payroll.md) across devices.
- Organization workflows, billing, ads and location have separate build or service requirements. The [GPS-free configuration](firebase/gps-free-mode.md) excludes location autolinking. See the [roadmap](ROADMAP.md) for release gaps.

## Architecture

A screen reads work data through hooks and shared state. Repositories load scoped records, payroll functions compute totals, and report adapters format the results for each platform.

| Path | Responsibility |
| --- | --- |
| [src/app](src/app) and [src/components](src/components) | Expo Router screens, tabs and reusable React Native UI |
| [src/core](src/core) | Shift rules, advances, work dates and payroll calculations |
| [src/data](src/data) | Validation, migrations, repositories, AsyncStorage, optional native SQLCipher and sync journal |
| [src/features](src/features) and [src/localization](src/localization) | Onboarding, ledger UI, exports, optional integrations and translations |
| [src/services](src/services) and [src/config](src/config) | Platform adapters, authentication and environment checks |
| [functions/src](functions/src) and [firebase](firebase) | Shared TypeScript pay definitions, callable Cloud Functions, Firestore rules, emulator tests and engineering notes |

## Development

Start with [contribution guidelines](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Translation reviews, reproducible pay examples and offline recovery checks are particularly useful. The [legal documents](legal) are drafts.

IshHisob started with [create-expo-app](https://www.npmjs.com/package/create-expo-app) and uses [file-based routing](https://docs.expo.dev/router/introduction/). See the [MIT license file](LICENSE) for the existing Expo copyright notice.
