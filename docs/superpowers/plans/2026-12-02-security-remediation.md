# Dependency Security Remediation Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task by task. Steps use checkbox syntax for tracking.

**Goal:** Clear the workspace's npm security audit while preserving recorder behavior, coverage, linting, and Capacitor tooling.

**Architecture:** Upgrade a direct parent where it already supports patched dependencies; use narrowly targeted overrides for the remaining transitive major-version changes. Regenerate the lockfile with pnpm and validate the actual affected tooling before accepting the changes.

**Tech Stack:** pnpm 11.8.0 workspace, TypeScript, ESLint 10, Jest 30/ts-jest, Capacitor 8; CI runs Node 24.

**Spec:** User request: plan remediation for security issues remaining after `pnpm audit --fix update`. This document contains the investigation and proposed implementation; dependency fixes have not been applied.

## Evidence and diagnosis

Fresh registry audit on 2026-12-02: **21 advisories, 16 high and 5 moderate**. All findings have `dev: true`. `pnpm audit --prod --json` exits successfully with zero advisories. This establishes npm production-dependency status, not a native-platform security assessment.

| Package currently locked | Dependency chain | Findings | Required patched floor | Proposed target |
| --- | --- | --- | --- | --- |
| `tar@7.5.24` | `example > @capacitor/cli@8.6.3 > tar` | 16 high, 1 moderate | `8.0.2` | `8.0.2` |
| `glob@10.5.0` | Jest transform/coverage > `babel-plugin-istanbul > test-exclude@7.0.2 > glob` | 1 moderate | `13.0.7` for cancellation issue; must also avoid affected 13.x versions below | `14.0.7` |
| `glob@13.0.7` | `@jest/reporters`, `jest-config`, `jest-runtime` | 1 moderate | `14.0.6` | `14.0.7` |
| `minimatch@9.0.9`, `10.2.6` | ESLint; Jest coverage via `test-exclude` and `glob` | 2 moderate advisories affecting both versions | `11.0.8` covers both advisories | `11.0.10` |

The audit counts advisories rather than dependency paths. Multiple Jest paths do not mean separate fixes are needed for every path.

Why update mode left findings: installed parent manifests request `tar:^7.5.3`, `glob:^10.4.1` or `^13.0.6`, and `minimatch:^9.0.4`, `^10.2.2`, or `^10.2.6`. The patched major versions fall outside those ranges. Release-age exclusions permit a version through the age policy; they do not make those ranges accept it.

Registry metadata checked during planning:

- `eslint@10.16.0` requests `minimatch:^11.0.5`; existing `@eslint/js@10.0.1` accepts ESLint `^10.0.0`.
- Latest `jest@30.5.2` still brings the affected chains.
- Latest `@capacitor/cli@9.0.0` still requests `tar:^7.5.3`; a Capacitor major upgrade would not solve this issue.
- Latest `test-exclude@8.0.0` still requests `glob:^13.0.6` and `minimatch:^10.2.2`; overriding it alone would not solve the findings.
- Proposed `tar@8.0.2`, `glob@14.0.7`, and `minimatch@11.0.10` exist and were published more than 24 hours before investigation. Their Node requirements support CI's Node 24. `tar@8.0.5` was published today; use the audited, mature `8.0.2` target initially and recheck advisories at implementation time.

## Constraints and review focus

- Preserve the user's uncommitted changes in `package.json`, `example/package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml`.
- Keep Capacitor 8 and the plugin's public API unchanged. Do not edit generated `dist/` or manually edit the lockfile.
- Preserve `minimumReleaseAge: 1440`, `blockExoticSubdeps`, `trustPolicy`, and strict build approvals. Do not suppress advisories or registry failures.
- Major transitive overrides are proposals requiring compatibility verification, not proven drop-in replacements.
- Test discovery and coverage exclusions must keep selecting the expected files; a green run with fewer tests is a failure.
- Capacitor's CommonJS `require('tar').extract({file, cwd})` must continue to extract bundled Android/iOS templates and support native project sync.
- Run checks on Node 24 as used in CI; the local Node 26 installation alone is insufficient evidence of CI compatibility.

## Task 1: Capture baseline and remove the ESLint constraint

**Files:** Modify `package.json` and generated `pnpm-lock.yaml`.

- [x] Save `git diff` and fresh full/production audit JSON outside the tracked source tree. Confirm the advisory inventory above still matches; update targets if new advisories have appeared.
- [x] Run baseline `pnpm lint`, `pnpm exec jest --listTests`, and `pnpm test:web:coverage`. Record selected test files, test counts, and coverage-included source files for comparison. Record existing failures separately.
- [x] Change the exact ESLint pin from `10.14.0` to `10.16.0`. Retain `@eslint/js@10.0.1`, which has a compatible peer range.
- [x] Run `pnpm install`, then `pnpm lint`. Confirm ESLint resolves patched minimatch and no new peer or engine incompatibilities appear. Do not broadly update unrelated packages.

## Task 2: Replace the remaining vulnerable transitive versions

**Files:** Modify `pnpm-workspace.yaml` and generated `pnpm-lock.yaml`.

- [x] Add these entries to the existing `overrides` map, preserving its current entries:

```yaml
  '@capacitor/cli@8>tar': 8.0.2
  'test-exclude@7>glob': 14.0.7
  '@jest/reporters@30>glob': 14.0.7
  'jest-config@30>glob': 14.0.7
  'jest-runtime@30>glob': 14.0.7
  'minimatch@>=7.0.0 <11.0.8': 11.0.10
```

The minimatch selector covers both affected older versions and prevents the new glob/ESLint ranges from resolving an affected 11.x version. Parent selectors limit the glob/tar major overrides to the observed consumers. Prefer parent upgrades instead if compatible releases have fixed these ranges by implementation time.

- [x] Add comments identifying the advisories listed below and when each override can be removed: when all relevant parents resolve safe versions without it.
- [x] Run `pnpm install` to regenerate the lockfile. Inspect the diff for unexpected upgrades, engine failures, and peer conflicts. Do not bypass integrity or trust failures.
- [x] Run `pnpm audit --json` and `pnpm audit --prod --json`. Require zero advisories and successful registry responses for both. If a parent selector missed a chain, trace that chain before changing the override scope.
- [x] Review `minimumReleaseAgeExclude` additions from the previous fix. Remove entries only after confirming the corresponding registry versions have aged past 1440 minutes and a fresh resolution succeeds without the exception. Do not remove unrelated existing overrides or trust exceptions in this change.

## Task 3: Verify the affected behavior and reproducibility

**Files:** No product source changes expected. Temporary fixtures belong outside the tracked tree.

- [x] Run `pnpm install --frozen-lockfile` on Node 24 and ensure it succeeds without changing dependency files. Prefer a fresh disposable checkout/install to expose stale local links or caches.
- [x] Run `pnpm lint`, `pnpm test:web`, and `pnpm test:web:coverage`. Compare discovered tests, passing test counts, and included coverage files with Task 1. Specifically exercise coverage because the vulnerable `test-exclude` chain may not be exercised by ordinary tests.
- [x] Run `pnpm build` followed by `pnpm -C example run build`. Review any generated README changes; do not commit generated output.
- [x] In a disposable copy of the example app, run the workspace's Capacitor CLI to add Android and iOS platforms into an initially platform-free project, then sync both. This must exercise bundled tar template extraction, not just `cap --version`. Assert expected native project files exist, extraction finishes, and no module-loading/API error occurs. Confirm that all CLI commands use this workspace's overridden dependency tree.
- [x] Run `pnpm test` and `pnpm verify` with the required native SDKs, or require the existing CI native jobs before merge if the environment lacks them. The real `pnpm test` script includes web, Android, and iOS, despite the shorter repository guideline description.
- [x] Re-run full and production audits after final installation. Review the final diff for unrelated edits and generated artifacts. If an override is incompatible, stop that change and use a maintained parent patch/fork with the patched dependency plus focused behavior tests; do not declare completion based solely on a clean audit.

## Task 4: Prevent recurrence

**Files:** Modify `.github/workflows/ci.yml`.

- [x] Add a dependency audit job using the existing checkout/pnpm/Node 24 setup and `pnpm install --frozen-lockfile`, followed by `pnpm audit --audit-level=low`. Include all workspace development dependencies; production-only auditing would miss every current finding.
- [x] Include the audit job in the `build` job's `needs` list so publishing remains blocked by failed security checks. Retain all current native, web, and example build gates.
- [x] Let registry outages fail the check and be retried; do not use `--ignore-registry-errors` or advisory ignore lists to make the check pass.
- [ ] Verify a PR CI run succeeds with the clean lockfile and the audit job is a prerequisite of publishing. Local YAML parsing and dependency assertions passed; hosted execution awaits a push/PR. Keep the existing weekly Dependabot updates; remove temporary overrides in later changes once parent releases adopt the safe versions.

## Acceptance criteria

- Full and production npm audits both report zero vulnerabilities without exclusions or an elevated severity threshold.
- Frozen install succeeds on Node 24; tests, coverage selection, lint, plugin/example builds, native validation, and Capacitor template extraction pass.
- Changes are limited to dependency declarations/configuration, the generated lockfile, and the audit CI gate. Existing user edits are preserved.
- No release or publish command is run as part of this remediation validation.

## Sources

- [pnpm audit: update and override modes, release-age exceptions](https://github.com/pnpm/pnpm/blob/main/pnpm/docs/cli/audit.md)
- [tar patched floor 8.0.2: GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp)
- [glob cancellation: GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- [glob ignore expansion: GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c)
- [minimatch amplification: GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- [minimatch escape: GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)
- npm registry manifests and local parent package manifests inspected on 2026-12-02. Context7 served pnpm 11.28.5 documentation as its closest indexed version; installed pnpm 11.8.0 help was also checked for supported options.

`RTK.md` referenced by the supplied instructions was absent from the repository and checked ancestor locations during planning.


## Implementation results — 2026-12-02

Implemented ESLint 10.16.0, the six planned overrides, regenerated lockfile, removal of the seven expired exceptions from the earlier audit fix, and the CI audit gate. Existing user dependency changes remain intact.

Validation on Node 24.16.0:

- Full and production audits: zero advisories, both exit 0.
- Fresh disposable frozen install: passed; lockfile unchanged.
- Lint: passed. Web tests: 8 suites / 41 tests passed. Test discovery and coverage source files unchanged. Coverage unchanged: statements 84.31%, branches 71.84%, functions 90.66%, lines 83.39%.
- Plugin and example builds: passed. Generated-only README formatting change discarded.
- Android: 60 tests passed; native verification build passed.
- iOS: 60 tests passed; native verification build passed.
- Capacitor CLI: Android/iOS add and sync passed in a disposable app, with tar 8.0.2 resolution and expected template files verified.
- CI YAML parsing and assertions that audit gates build/publish: passed. Hosted CI execution awaits pushing these changes.
- Independent diff review: no actionable findings.

Known pre-existing warning: the user's baseline lockfile resolves @capacitor/filesystem 9.0.0 against @capacitor/core 8.6.3, which does not satisfy Filesystem's >=9 core peer requirement. Preserved as outside the security remediation; it should be addressed separately. Build output also retains Rollup external/global warnings and Gradle deprecation warnings.

Execution continued in the existing dependency-upgrade branch to preserve the user's edits. No commits, pushes, or publishes were performed. Detailed logs and the original user diff are in `/tmp/voice-security-validation/`.
