# Tally

**An offline personal finance tracker for your phone.**

Tally keeps all your accounts, cards, loans and subscriptions in one place, so you can see where your money goes. Everything is stored on your device. There is no account to create and no server that holds your data.

> 📱 Android app · Built with Expo and React Native · Works fully offline

## 💡 Why Tally?

- 🔒 **Private.** Your data never leaves your phone. An optional app lock protects it.
- 🧮 **Accurate.** Balances are calculated from your transactions, so they can't drift. Corrections are recorded as adjustments you can see.
- 🔁 **Never miss a bill.** Subscriptions wait for your confirmation before they touch a balance, and reminders warn you in advance.
- ⚡ **Quick to use.** Add a transaction from an Android home-screen widget or shortcut.
- 📴 **Offline first.** No internet is needed, apart from an optional exchange-rate refresh.

## ✨ Core features

| | |
|---|---|
| 💳 **Cards and accounts** | Track banks, e-wallets and cards with their brand colors and logos. Transfers and fees are handled for you. |
| 🧾 **Transactions** | Record expenses, income and transfers. Filter, edit and undo. Organize them with your own categories. |
| 📊 **Analytics** | Charts and summaries of your spending and income over time. |
| 🔁 **Subscriptions** | Recurring charges wait under "To confirm" until you mark them paid or skip them. Local reminders are included. |
| 💱 **Foreign currencies** | Subscriptions in another currency are converted for estimates (marked "≈"), using free exchange rates cached for offline use. You can override any rate. |
| 💰 **Interest** | Mark a card as "Earns interest" and Tally estimates it each month. **Match bank balance** turns the estimate into the real amount. |
| 🤝 **Loans** | Track money you lent or borrowed, and record repayments. |
| 🔐 **App lock** | Lock the app with your device's biometrics or PIN. |
| 📤 **Export and import** | Back up your data and restore it when you need to. |

More detail on subscriptions, interest and provider logos is in the **[feature reference](docs/FEATURES.md)**.

## 🚀 Quick start

### 📲 Try it on your phone

1. Install the **Expo Go** app on your phone.
2. Run the project (see [Run from source](#-run-from-source)).
3. Scan the QR code that appears in the terminal.

### 📦 Install on Android

Build your own installable APK with EAS (needs a free [expo.dev](https://expo.dev) account):

```bash
npx eas-cli@latest login
npx eas-cli@latest init               # links this folder to an Expo project
npx eas-cli@latest update:configure   # adds the update URL to app.json
npm run build:apk                     # cloud build; open the printed link on your phone to install
```

### 🔄 Ship updates

After the first install, push JavaScript and asset changes over the air:

```bash
npm run ota -- --message "What changed"
```

The app downloads updates at launch and applies them on the next restart. Some changes need a new `npm run build:apk` instead: a new native library, an Expo SDK upgrade, or native settings in `app.json` such as the icon, name or permissions. Reminders also need an APK build. The `fingerprint` runtime policy makes sure an update never reaches a build it isn't compatible with.

## 🛠️ Run from source

**Requirements:** [Node.js](https://nodejs.org) and npm.

```bash
npm install
npm start      # rebuilds the provider logo map, then starts Expo. Scan the QR code with Expo Go.
```

| Script | What it does |
|---|---|
| `npm run typecheck` | Strict TypeScript check |
| `npm run lint` | Lint with `expo lint` |
| `npm test` | Unit tests for money parsing, balances and more (Node test runner) |
| `npm run logos` | Rebuild the provider logo map from `assets/providers/*.png` |
| `npm run build:apk` | Cloud APK build with EAS |
| `npm run ota` | Publish an over-the-air update |

> 💬 `.npmrc` sets `legacy-peer-deps=true`. Expo Router's web-only dependencies pin `react-dom@19.3.1` against `react@19.3.0`, which trips npm's peer check, both locally and on EAS Build. Add packages with `npx expo install <package>`.

## 🗂️ Project layout

| Path | What it holds |
|---|---|
| `src/app/` | Screens and routes: tabs, cards, loans, subscriptions, transactions, settings |
| `src/components/` | UI components: cards, transactions, basic building blocks, tab bar, app lock |
| `src/constants/` | Theme, providers, categories |
| `src/store/` | Zustand stores, saved on the device with AsyncStorage |
| `src/lib/` | Money, balances, charts data, dates, subscriptions, interest, export and import |
| `src/hooks/` | Shared React hooks |
| `src/types/` | Data models |
| `plugins/` | Android quick-add widget generator |
| `assets/providers/` | Provider logos, as `<providerId>.png` |

Built with [Expo](https://expo.dev), [Expo Router](https://docs.expo.dev/router/introduction/), TypeScript and [Zustand](https://zustand.docs.pmnd.rs).

## 📄 License

See [LICENSE](LICENSE).
