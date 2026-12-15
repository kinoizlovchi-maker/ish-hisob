# Contributing to IshHisob

Read the [code of conduct](CODE_OF_CONDUCT.md) and [local setup](README.md#run-locally). Use [private reporting](SECURITY.md) for vulnerabilities.

## Pick a first contribution

- Compare the Uzbek, Russian and English entries in [strings.ts](src/localization/strings.ts). Include the screen and explain how the wording affects a worker.
- Document a pay example with fictional dates, currency, rate, advances and expected balance. Include the time zone for overnight shifts.
- Try guest onboarding on a small screen. Report clipped amounts or controls hidden by the keyboard.

## Make a change

1. Search existing issues and discuss changes to financial rules or stored data before implementation.
2. Fork the project, clone your fork and branch from the current master branch with `git switch -c fix/short-description`.
3. Follow [AGENTS.md](AGENTS.md). Keep routes in `src/app` and business rules outside screens. Use `npx expo install <package>` for necessary app dependencies. Keep generated native folders out of Git.
4. Check the affected platform with fictional records. For storage changes, check upgrades and restarts as well as clean installs. For pay changes, include expected and actual totals.
5. Run the baseline checks from the repository root.

```sh
npx expo lint
npx tsc --noEmit
```

For backend changes, also run `npm ci --prefix functions` and `npm run typecheck --prefix functions`. Consult the [Firebase guide](firebase/README.md) for emulator work. Keep tests isolated from live accounts.

Review `git diff --staged` before committing. Open a focused pull request against master. Include the reason, verification steps and any checks you skipped. Across issues, commits and screenshots, omit real worker data, local paths, keys and raw logs. See [GitHub email privacy](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address) before your first commit.
