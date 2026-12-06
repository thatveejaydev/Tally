# Tally feature reference

Details on how the main features behave. For a short overview, see the [README](../README.md).

## 🔁 Subscriptions

The Subscriptions tab tracks recurring charges. A charge never touches balances on its own: when its billing day arrives it waits under "To confirm" until you mark it paid (which records an expense linked to the subscription) or skip it. Reminders are local notifications (`expo-notifications`), rebuilt from the data on every change and app launch, so they need an APK build (`npm run build:apk`), not just an OTA update. Scheduling logic lives in `src/lib/subscriptions.ts` and is unit tested.

Subscriptions priced in another currency are converted for estimates only (marked "≈"): market rates come from ExchangeRate-API's free open endpoint (`open.er-api.com`, no key, attribution shown in the rate sheet), fetched at most twice a day and cached for offline use, plus a per-card markup learned from confirmed payments. A rate typed in Settings → Exchange rates overrides both. Recorded payments always use the amount the user enters.

## 💰 Interest

A card can be marked "Earns interest" (rate per year) in its edit form. On the last day of each month Tally adds an estimated Interest income entry ("≈", catching up on months the app wasn't opened) and sends a 9 AM reminder. **Match bank balance** (card screen, the Overview nudge or the notification) takes the balance shown in the bank app and turns the estimates into the real amount; anything that isn't interest can be recorded as a balance adjustment instead. Logic: `src/lib/interest.ts` (pure, unit tested) and `src/lib/interestActions.ts`.

## 🏷️ Provider logos

Put official logos in `assets/providers/<providerId>.png`, then run `npm run logos` or restart with `npm start`. A provider without a logo falls back to a text wordmark. See `assets/providers/README.md`.

## 🎨 Brand colors

All card colors live in `src/constants/providers.ts`. They are approximate, so tune them freely.

