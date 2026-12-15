# Roadmap

This is a development plan. Dates and store availability have not been committed.

## Implemented in the preview

- [Payroll and onboarding](firebase/phase81-payroll.md) introduced pay methods and guest setup.
- [Email authentication](firebase/phase12-auth.md) added an optional online path.
- [Personal ledger](firebase/phase13-payroll.md) added dated payment allocations and corrections.
- [Preview refinements](firebase/phase14.2-preview.md) cover email-only configuration and same-day variable pay corrections.

## Before wider testing

- Verify clean installs and upgrades on devices, including SQLCipher restart, guest import and interrupted shifts.
- Reconcile test totals across Tashkent midnight, month boundaries, voided payments and PDF/XLSX exports.
- Verify email delivery, session restoration, reset and deletion in an isolated Firebase project. Review the [disclosure checklist](legal/disclosure-checklist.md) against the actual build.

## Before multi-device use

Define a server protocol for ledger entries, duplicate submissions and conflicting edits. Demonstrate that two offline devices converge without double-counting a payment. Keep organization access and billing behind their existing controls until authorization and entitlement checks are verified.
