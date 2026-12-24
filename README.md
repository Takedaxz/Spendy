# Spendy

Private, local-first iPhone personal finance manager built with Expo, React Native, SQLCipher, and an inline Swift native module. Spendy records balanced multi-posting journals in integer satang, tracks subscriptions and investments, encrypts local storage and backups, and provides an optional BYOK Gemini assistant.

> Use synthetic data only until the physical-iPhone backup/restore recovery drill passes. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for open release gates.

## Features Implemented

- **Financial core and manual ledger** (`src/domain/`, `src/db/`): Signed integer satang math, balanced multi-posting journals, Bangkok reporting dates (`Asia/Bangkok`), account and category archiving, one-level subcategories, multi-category expense splits, linked partial refunds, reversible edits with replacement references, search, and current-day reconciliation.
- **Navigation and screens** (`app/`): Native tabs for Home, Accounts, Insights, and AI, plus a Quick Add trigger and dedicated routes for Activity, Account detail, Transaction detail, Planning & Planning Editor, Workbook Import, Review inbox, Recovery, Settings, Unlock, Checks, and the Financial Core sample ledger.
- **Subscriptions and investments** (`src/domain/tracking.ts`, `src/services/tracking.ts`, `src/services/market-quotes.ts`): Recurring subscription schedules, due-date alerts on Home, zero-amount subscription confirmations, comparison against recorded expenses, investment trades, average cost tracking, realized/unrealized results, and manual prices and FX rates.
- **Security and native iOS integration** (`modules/finance-intents/`): Device-bound Keychain keys (separate keys for ledger, sample database, capture queue, and Gemini API), SQLCipher encryption verification before schema writes, iOS biometric/passcode unlock with configurable auto-lock, native privacy cover on scene deactivation, and an encrypted Shortcuts App Intent capture inbox.
- **Backup, restore, and export** (`src/db/ledger-backup.ts`, `src/services/backup-format.ts`, `src/services/ledger-recovery.ts`, `src/services/ledger-csv.ts`): Encrypted portable ledger backups, checked restore preview (validates in memory before transactional replacement), and CSV export.
- **AI assistant** (`src/ai/`, `src/services/ai-chats.ts`): BYOK Gemini integration using a Keychain-stored API key, model catalog loading, streaming responses, multi-turn chat, function-calling tools, spending reports, and batch action handling.

## Tech Stack

| Layer        | Technology                                                         |
| ------------ | ------------------------------------------------------------------ |
| Framework    | Expo `58.1.3`, Expo Router `58.1.0`, React `19.3.0`                |
| Runtime / UI | React Native `0.88.2` (iOS target `27.0`), `expo-symbols`          |
| Language     | TypeScript `6.0.3` (`strict`, `noUncheckedIndexedAccess`), Swift   |
| Persistence  | `expo-sqlite` `58.0.19` with SQLCipher (`enableFTS: false`)        |
| Crypto       | `@noble/ciphers` `2.1.1`, `@noble/hashes` `2.0.1`, Apple CryptoKit |
| Native mod   | Inline Expo module (`modules/finance-intents`)                     |
| Tooling      | ESLint `9.39.5`, Prettier `3.10.3`, Node built-in test runner, EAS |

## Repository Structure

```text
app/                        Expo Router screens and tab layout
  (main)/                   Native tabs: (home), accounts, insights, ai, quick-entry
  account/[id].tsx          Account detail screen
  transaction/[id].tsx      Transaction detail and correction history
  activity.tsx              Ledger activity and search
  quick-add.tsx             Manual entry sheet
  planning.tsx              Subscriptions and investments overview
  planning-editor.tsx       Subscription and investment entry editor
  workbook-import.tsx       Workbook import and merge flow
  review.tsx                Encrypted capture review inbox
  recovery.tsx              Encrypted backup, restore preview, CSV export
  settings.tsx              App lock, privacy, and Gemini settings
  unlock.tsx                Interactive device authentication gate
  ledger.tsx                Legacy/manual ledger entry route
  financial-core.tsx        Phase 1 sample ledger harness
  checks.tsx                Phase 0 environment and storage probes
modules/finance-intents/    Inline Swift module (App Intent, Keychain, SQLCipher/backup, lock)
src/
  ai/                       Gemini client, streaming, tools, spending reports
  db/                       SQLCipher connection, schema, migrations, backups, workbook merge
  domain/                   Pure financial rules (money, ledger, reporting dates, tracking)
  services/                 App orchestration (views, CSV, recovery, quotes, AI chats, imports)
  ui/                       Shared UI components, palette, forms, lock & settings controls
fixtures/                   Synthetic fixtures for financial core and capture tests
tests/
  integration/              Node test runner suites (*.test.ts)
  native/                   Swift app-lock policy test
docs/                       Runbooks, cleanup guide, UX handoff, and ADRs
```

## Getting Started

### Prerequisites

- Node.js `^22.13.0 || ^24.0.0` (see `engines` in [package.json](package.json))
- Signed Expo development client or local Xcode/iOS Simulator setup (iOS only; `platforms: ["ios"]` in [app.json](app.json))

### Install and Verify

```bash
npm ci
npm run check
npx expo install --check
npx expo export --platform ios
```

### Start Development Server

```bash
npm start
```

`npm start` launches Metro for the signed development client (`expo start --dev-client`).

- For EAS build profiles, LAN pairing, Shortcuts setup, and TestFlight checks, see [docs/phase-0.md](docs/phase-0.md).
- For macOS and external SSD simulator setup and cleanup, see [docs/mac-development-cleanup.md](docs/mac-development-cleanup.md).

## Scripts

| Command                | Description                                                     |
| ---------------------- | --------------------------------------------------------------- |
| `npm start`            | Start Metro bundler for the development client                  |
| `npm run typecheck`    | Run `tsc --noEmit`                                              |
| `npm run lint`         | Run `eslint . --max-warnings 0`                                 |
| `npm run format`       | Format files with Prettier                                      |
| `npm run format:check` | Check formatting with Prettier                                  |
| `npm test`             | Run integration tests in `tests/integration/*.test.ts` via Node |
| `npm run check`        | Run `typecheck`, `lint`, `format:check`, and `test`             |

Native Swift policy tests live at [tests/native/app-lock.test.swift](tests/native/app-lock.test.swift).

## Build Configuration

[eas.json](eas.json) defines two iOS build profiles using `macos-tahoe-26.6-xcode-27.2`:

- `development`: Internal development client build (`developmentClient: true`).
- `production`: Store distribution build with `autoIncrement: true` and `appVersionSource: "remote"`.

The app registers the URL scheme `spendy`, bundle identifier `com.spendy.phasezero`, and inline module directory `modules/finance-intents` in [app.json](app.json).

## Documentation

- [PRD.md](PRD.md) — Product contract and acceptance criteria
- [ARCHITECTURE.md](ARCHITECTURE.md) — Boundaries, financial correctness rules, and threat model
- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) — Phase roadmap and exit evidence
- [src/domain/README.md](src/domain/README.md) — Financial domain and manual ledger notes
- [docs/phase-0.md](docs/phase-0.md) — Phase 0 toolchain, EAS, Shortcuts, and device runbook
- [docs/mac-development-cleanup.md](docs/mac-development-cleanup.md) — Mac and external SSD development guide
- [docs/spendy-ux-ui-handoff.md](docs/spendy-ux-ui-handoff.md) — UX/UI handoff notes
- [docs/decisions/](docs/decisions/) — Architecture decision records (ADRs)
