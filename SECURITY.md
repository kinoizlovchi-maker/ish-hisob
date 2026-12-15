# Security policy

Security review currently focuses on the latest master branch. There is no published maintenance schedule for older previews.

## Report privately

Open the repository’s [Security tab](https://github.com/kinoizlovchi-maker/ish-hisob/security) and choose **Report a vulnerability** if available. If the option is missing, ask a maintainer to enable private reporting in a neutral issue without details. Wait for a private channel before sharing evidence.

Include the commit, platform, relevant feature flags, impact, and minimal steps using synthetic records in an isolated environment. Never attach real pay histories, credentials, signing files, debug tokens or unredacted logs. Avoid testing against other people’s accounts.

Maintainers should acknowledge privately, reproduce in isolation, assess affected builds, coordinate a fix and agree on disclosure timing with the reporter. Revoke exposed credentials promptly and review access logs. Deleting the latest copy alone leaves earlier commits intact.

## Trust boundaries

- Treat every `EXPO_PUBLIC_*` value as public. Keep service credentials in server-side secret storage. See [Firebase API key guidance](https://firebase.google.com/docs/projects/api-keys).
- [Firestore rules](firebase/firestore.rules) restrict reads by identity and account role, require verified email for password sessions and deny direct client writes. Review authorization in [callable functions](functions/src/index.ts) separately. Verify deployed rules and test cross-account denial before enabling sync.
- Client App Check and server enforcement are separate switches. Validate legitimate native clients before setting `ENFORCE_APP_CHECK=true` on Functions. Keep debug providers out of release builds. See [Firebase enforcement guidance](https://firebase.google.com/docs/app-check/cloud-functions).
- Native encryption depends on the build and storage key. Web data, legacy copies and exported documents require separate handling. Keep backups and signing material outside the checkout.
