# Tally

An offline personal finance tracker built with Expo SDK 58, Expo Router, TypeScript, and Zustand. Everything is stored on the device.

## Run

```bash
npm install
npm start          # regenerates the provider logo map, then starts Expo. Scan the QR code with Expo Go.
```

| Script | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | `expo lint` |
| `npm test` | Unit tests for money parsing and balance derivation (Node test runner) |
| `npm run logos` | Rebuilds `src/constants/providerLogos.generated.ts` from `assets/providers/*.png` |

> `.npmrc` sets `legacy-peer-deps=true`. Expo Router's web-only dependencies pin `react-dom@19.3.1` against `react@19.3.0`, which trips npm's peer check, both locally and on EAS Build. Install packages normally with `npx expo install <pkg>`.

## Install on Android & ship updates

One-time setup (needs a free expo.dev account):

```bash
npx eas-cli@latest login
npx eas-cli@latest init               # links this folder to an Expo project
npx eas-cli@latest update:configure   # adds the update URL to app.json
npm run build:apk                     # cloud build; open the printed link on your phone to install
```

After that, ship JS/asset changes over the air:

```bash
npm run ota -- --message "What changed"
```

The app downloads updates at launch and applies them on the next restart. Some changes need a new `npm run build:apk` instead: a new native library, an Expo SDK upgrade, or native settings in `app.json` such as the icon, name or permissions. `runtimeVersion` uses the `fingerprint` policy, so an update never reaches a build it isn't compatible with.

## Logos

Put official logos in `assets/providers/<providerId>.png`, then run `npm run logos` or restart with `npm start`. A provider without a logo falls back to a text wordmark. See `assets/providers/README.md`.

## Brand colors

All card colors live in `src/constants/providers.ts`. They are approximate, so tune them freely.

## Subscriptions

The Subscriptions tab tracks recurring charges. A charge never touches balances on its own: when its billing day arrives it waits under "To confirm" until you mark it paid (which records an expense linked to the subscription) or skip it. Reminders are local notifications (`expo-notifications`), rebuilt from the data on every change and app launch, so they need an APK build (`npm run build:apk`), not just an OTA update. Scheduling logic lives in `src/lib/subscriptions.ts` and is unit tested.

Subscriptions priced in another currency are converted for estimates only (marked "≈"): market rates come from ExchangeRate-API's free open endpoint (`open.er-api.com`, no key, attribution shown in the rate sheet), fetched at most twice a day and cached for offline use, plus a per-card markup learned from confirmed payments. A rate typed in Settings → Exchange rates overrides both. Recorded payments always use the amount the user enters.

## Interest

A card can be marked "Earns interest" (rate per year, optional 20% withholding tax) in its edit form. On the last day of each month Tally adds an estimated Interest income entry ("≈", catching up on months the app wasn't opened) and sends a 9 AM reminder. **Update balance** (card screen, the Overview nudge or the notification) takes the balance shown in the bank app and turns the estimates into the real amount; anything that isn't interest can be recorded as a balance adjustment instead. Logic: `src/lib/interest.ts` (pure, unit tested) and `src/lib/interestActions.ts`.

## Layout

```
src/app/          routes (tabs, modals, card/transaction screens)
src/components/   UI: cards/, transactions/, ui/ primitives, TabBar, AppLockGate…
src/constants/    theme tokens, providers, categories
src/store/        Zustand stores (persisted to AsyncStorage)
src/lib/          money, balance (pure), selectors (chart-ready), dates, export/import
src/hooks/        useTheme, useBalances, useFilteredTransactions, useMoney, useHydration
src/types/        models
```
