# Spendy

Phase 0 feasibility harness for the iPhone finance manager in [PRD.md](PRD.md). Use synthetic data only.

## Windows setup

Install Node 22 LTS (EAS candidate Node 22.23.4) and use PowerShell.

```powershell
npm ci
npm run check
npx expo install --check
npx expo export --platform ios
```

`npm start` starts Metro for the signed development client. The [Phase 0 runbook](docs/phase-0.md) covers EAS profiles, pairing a development client over LAN, Shortcuts setup, encrypted storage checks and TestFlight.

## Design and delivery

- [Architecture and threat model](ARCHITECTURE.md)
- [Phase roadmap](IMPLEMENTATION_PLAN.md)
- [Architecture decisions](docs/decisions/)

The probe writes a synthetic database and inbox in Application Support. The planned encrypted portable backup, full restore and schema migrations are Phase 3 gates. Keep synthetic artifacts through a TestFlight update to test retention. The future recovery drill must pass before using production data.
