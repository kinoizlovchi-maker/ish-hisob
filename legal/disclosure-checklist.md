# Google Play Data Safety and Apple App Privacy — draft checklist

- Confirm collection, purposes, sharing, optional nature, provider and retention for email, name, photo, account IDs, workplace location, shift and advance records, purchases, diagnostics and engagement.
- Review Cloud Functions, Firebase Auth, Firebase storage, Google Mobile Ads, RevenueCat, Apple, and Google Play in their enabled release configuration.
- Distinguish device-only records from cloud records and report the actual encryption status. SQLCipher on native is opt-in pending verification. Web local storage does not have application-managed database encryption.
- Verify UMP consent and withdrawal, behavior for users refusing diagnostics, and SDK default collection. No personalized tracking is planned in this phase. Reassess ATT and declarations if tracking is enabled.
- Publish privacy, support and deletion links, confirm access/download/deletion flow, and verify store cancellation links. Add approved legal contact details.
