# Spendy architecture

[PRD.md](PRD.md) is the product contract. The [implementation plan](IMPLEMENTATION_PLAN.md) tracks its phases and the [decision records](docs/decisions/) record technical choices. The Phase 0 app is a synthetic test harness.

## Boundaries

```mermaid
flowchart LR
    S[Owner-configured Shortcut] --> N[Swift App Intent]
    N --> Q[Encrypted inbox]
    Q --> I[Ingestion and review]
    U[Expo Router UI] --> C[Domain commands]
    I --> C
    A[Gemini tool policy] --> C
    C --> L[(SQLCipher ledger)]
    L --> R[Read repositories and reports]
    R --> U
```

- `app/` routes delegate to application services. The four tabs, Quick Add, accessibility, and interactive unlock arrive in Phase 2.
- `src/domain/` contains pure financial rules. Future ledger, account, category, investment, and subscription modules import neither React Native nor database adapters.
- `src/db/` owns connection policy, reviewed Drizzle/SQL migrations, repositories, and atomic command and receipt writes. Views and caches are rebuildable.
- `src/services/` orchestrates ingestion, documents, backups, analytics, and outbound adapters. Future `src/ai/` owns typed tools, proposal/approval policy, data minimization, and receipts. Gemini and FX are the only planned runtime outbound integrations.
- `modules/finance-intents/` is compiled into the app target. Swift owns the Phase 0 intent, key/file probes, and interactive app authorization through iOS device authentication. The native cover hides content as the scene deactivates. React Native guards routes, and Swift checks interactive authorization before returning ledger keys. Background capture uses its own authorization and key.

## Financial correctness

Phase 1 uses signed integer satang, checks safe integer boundaries for values and aggregate results at every JS/SQL boundary, and validates balanced multi-posting journals inside the same transaction as head, audit, and receipt updates. Trade quantity, prices, and FX use canonical decimal text with explicit half-up rounding at posting boundaries. Reversals and replacements preserve original rows. Transfer principal and card repayment stay outside recognized expenses. Historical queries need both an effective event cutoff and a defined correction policy. Persist UTC event time, source offset when available, and reporting date using the PRD defaults.

## Requirements review

| Risk or ambiguity                                             | Disposition and gate                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmed automatic posting vs. the PRD's permission to defer | Phase 0 queues only. Phase 6 can automatically post when the protected app can drain a validated event. Immediate locked-device posting needs a separate parity, protection, concurrency, and latency decision. Record unsupported OS states before claiming automation coverage.                                                                                             |
| Trigger vs. payload availability                              | Apple demonstrates app-specific notification triggers and content filters. Shortcuts payload fields, hidden previews, actual Thai bank availability, event identity and delivery after force-quit/reboot need physical evidence. Preserve receipt time separately from transaction time.                                                                                      |
| Parser priority in §8.2                                       | “Custom override” follows bank parsing in the listed order. Define whether explicit overrides supersede or only fill gaps before Phase 6. Require parser provenance and fixtures for the chosen behavior.                                                                                                                                                                     |
| Ledger history, identities and constraints                    | §7 has logical identity/head ordering and prose references to historical versions. Phase 1 must define effective-vs-recorded time semantics, referenced logical IDs, uniqueness scope including nullable columns, and same-timestamp ordering before freezing migrations. §7 lacks REFUND original-link metadata and expected version columns for every object Phase 4 edits. |
| Backup atomicity across DB, attachments and inbox             | Phase 3 must define a stable generation/pointer or journaled recovery protocol for multi-file replacement. Benchmark the KDF and define snapshot cutover, file size caps, integrity checks, and replay of arrivals during restore. No real import before recovery passes.                                                                                                     |
| Consent and storage across multiple consumers                 | Phase 4–6 must settle AI parser fallback eligibility, ignored/OTP notification retention, raw-document consent lifetimes and temp cleanup. Treat model output as untrusted and require deterministic evidence before automated posting.                                                                                                                                       |
| Reporting/valuation edge cases                                | Specify stale-price rules, reporting timezone changes, date-only statements and ties, and large-integer aggregate handling before implementing those paths. Preserve cost basis and distinguish cash movement from income/spending.                                                                                                                                           |
| Upgrades and distribution                                     | Expo docs establish a candidate toolchain. Signing, App Store Connect role, encryption export determination, phased update tests, backup exclusion and device/OS matrix remain release dependencies.                                                                                                                                                                          |

## Threat model and recovery

| Threat                                       | Control and validation                                                                                                                                                                                                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lost locked phone or app switcher disclosure | Separate foreground authorization from native capture. Keep ledger and Gemini keys separate from the device-bound queue key. Select the production ledger Keychain access control and file protection with device tests. Redact interactive content on lock.                        |
| Plaintext persistence or accidental backup   | SQLCipher must report a cipher version before any schema write. Queue uses CryptoKit AEAD and private Application Support. Inspect file protection, backup exclusion and sidecars on-device and exercise wrong-key and tamper tests. Diagnostics contain only operational evidence. |
| Duplicate capture or interrupted drain       | Keep each queue item until a receipt and any ledger effects commit in one transaction. Stable external IDs when available, evidence-based matching otherwise. Recover safely after commit-before-delete.                                                                            |
| Corruption, key loss or compromised backup   | Never regenerate a missing key over existing data. Authenticate, stage, validate and atomically activate restored generations, retaining a rollback snapshot. Derive archive keys separately. A lost device key requires a tested portable backup.                                  |
| Malicious content or accidental disclosure   | Notifications, PDF, OCR, and model output are data. No SQL/code execution tools. Confirm destructive actions, redact external inputs, and capture consent before raw upload. Unlocked device compromise and OS-level metadata are outside the app's protection guarantees.          |

Phase 0 stores synthetic encrypted artifacts using independent keys. Production lock, posting, backup/restore, telemetry, and provider integrations are outside the spike.
