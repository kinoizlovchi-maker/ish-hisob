# Phase 13 · Personal payroll ledger

The first ledger read starts with an empty version 1 record. It reads historical shifts and advances from their existing repositories and never invents received payments or rewrites the original records. The encrypted storage adapter retains its existing migration manifest. The payment ledger lives under the same per-project and per-UID SQLCipher scope, with a separate scope for guests. Currency amounts remain integer minor units.

Each attendance or sales day has a stable date identifier. Each payment has a unique identifier and one or more dated FIFO allocations. Revisions and the prior value of a corrected record are stored with the ledger. A correction to earnings with existing allocations requires voiding the associated payment before entering the correction. The local Android financial write uses the existing SQLite transaction, including reading legacy sources for allocation.

Monthly attendance keeps the rate and period snapshot. Rounding uses the difference between consecutive cumulative amounts. Confirmed rest-day attendance has zero automatic earnings. A conflicting monthly policy mid-period is rejected to preserve historical accrual. Advances reduce the running, currency-specific balance once. Payment reminders are in-app and persisted per currency and Tashkent work date.

Guest ledger import is supported for an empty personal scope in a local SQLCipher transaction. Conflicting scopes and sync-enabled web or native transfers require manual reconciliation. Guest data remains intact.

Phase 13 ledger records stay local. Existing Firebase sync for shifts and advances is unchanged. Firestore denies all direct access to new collections, and a Phase 13 cloud record protocol with server-side ledger consistency and cross-device conflict handling remains a release blocker for multi-device use. Do not treat a local payment as shared organization or server state.

Native checks should cover a clean install and an upgrade, offline login screen navigation from Profile, keyboard and reset form, attendance and payment across a Tashkent date rollover, SQLCipher restart and guest transfer, and PDF/XLSX/JSON output.
