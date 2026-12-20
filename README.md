

https://github.com/user-attachments/assets/6f75b294-a36f-46a9-bec0-5300464d27a5

# Burn Rate 🔥

**Find out where your salary goes.** A privacy-first expense tracker for India that logs every UPI, card and ATM payment by reading your bank SMS and payment notifications on the phone itself. There's no bank login, no account aggregator and no server.

<p>
  <img src="docs/screenshots/03-today.png" width="200" alt="Today: daily budget and running tab" />
  <img src="docs/screenshots/04-where-it-went.png" width="200" alt="Where it went: daily chart and categories" />
  <img src="docs/screenshots/04b-top-merchants.png" width="200" alt="Top merchants, Random UPI and subscriptions" />
  <img src="docs/screenshots/05-history.png" width="200" alt="History grouped by day" />
</p>

▶️ **[Watch the 70-second demo](docs/demo.mp4)**: a payment arrives with the app closed, the ping fires, and the dashboard updates.

---

## The idea

Your salary lands and somehow it's gone by the 20th. Burn Rate turns the month into a **daily budget**, *(salary − fixed costs − savings goal) ÷ days in the month*, and keeps score:

| When | What you get |
|---|---|
| ☀️ Morning | "Good morning! Today's budget: ₹3,226" |
| 💸 Each payment | "−₹180 · Chaayos: you're ₹1,237 over today's ₹3,226" |
| 🌙 Night | "🫠 Budget ₹3,226 · You spent ₹4,463. Bro, you're literally working to fund your own bad decisions." |
| 📊 Any time | Where the money went: food, quick commerce, shopping, subscriptions, random UPI, travel, bills… |

<p>
  <img src="docs/screenshots/06-payment-pings.png" width="360" alt="Bank SMS arrives, Burn Rate pings with today's remaining budget" />
  <img src="docs/screenshots/08-night-roast.png" width="360" alt="Night report notification" />
</p>

Overspent days roll forward: the month card shows how much you can spend per remaining day to still finish on budget.

## Why on-device

Bank-linking apps need your net-banking login or an Account Aggregator consent, and they store your transactions on their servers. Every Indian bank already sends you a text for each payment, so Burn Rate reads those **on the phone** instead:

- Data lives in a local SQLite database. Nothing is uploaded, and export is a CSV you share yourself.
- The notification listener reads an **allowlist** of apps only (Google Messages, PhonePe, Google Pay, Paytm, BHIM, CRED, Amazon Pay, bank apps). Every other app's notifications are dropped on the first line and never stored.
- Chat-app notifications must look like a bank message (masked account/card number, UPI ref, bank name), so a friend texting "sent you ₹500" never counts.
- OTPs, "will be debited" reminders, collect requests, failed transactions, loan offers and promos are ignored.

## How a payment flows

```mermaid
flowchart LR
  A[Bank SMS] --> R[SmsReceiver<br/>Kotlin]
  B[Notification<br/>Google Messages / PhonePe / GPay…] --> L[NotificationListener<br/>allowlist only]
  R --> Q[Quick parse<br/>running total + instant ping]
  L --> Q
  L --> P[(Pending queue)]
  R -. app open .-> J
  P -. app opens .-> J[ingest.ts]
  I[SMS inbox] -. app opens .-> J
  J --> X[parser.ts<br/>amount · merchant · type] --> C[categories.ts] --> D[(SQLite<br/>dedupe)]
  D --> UI[Today · Where it went · History]
```

1. **Capture, even with the app closed.** A Kotlin `BroadcastReceiver` catches new SMS, and a `NotificationListenerService` catches payment notifications. Both update a native running total and post the "−₹X, ₹Y left" ping straight away, without starting the JS runtime.
2. **Ingest.** When the app opens it reads the SMS inbox since the last sync, then drains the queued notification payments. Each message goes through the TypeScript parser and categoriser and into SQLite.
3. **Dedupe.** One payment often arrives twice (bank SMS + the same alert as a Google Messages notification, or SMS + PhonePe). A transaction is dropped if it matches an earlier one by:
   - content hash (text + day),
   - the same amount and direction within 5 minutes, or
   - identical text within 3 days. This catches copies stamped with different clocks: the inbox records when the phone *received* an SMS, chat apps when the bank *sent* it.
4. **Schedule.** Morning and night messages are exact `AlarmManager` alarms, rescheduled after reboot. They read a snapshot the app writes, so the night report is correct even if the app hasn't been opened all day.

## Engineering notes

- **Why notifications as well as SMS:** banks increasingly send alerts as **RCS** messages. Google Messages shows them, but they never reach the SMS inbox, so SMS-only tracking silently misses payments.
- **Android 15+ hides "sensitive" notifications** (anything that looks like it carries a code, which includes bank alerts) from third-party listeners and passes a placeholder instead. The listener detects that placeholder and the app shows a warning with the one-time fix (`scripts/allow-notification-reading.sh`, which remembers and can restore the previous setting).
- **Parser:** regex-based, written against real formats from HDFC, ICICI, SBI, Axis and Kotak, plus PhonePe, Google Pay and Paytm notifications. "First verb wins" decides debit vs credit ("debited … credited to merchant" is a debit). Amounts next to *balance / limit / due* are skipped. Merchants are cleaned out of UPI strings (`UPI/P2M/…/ZEPTO`, `swiggy@ybl`), and person-to-person transfers go to *Random UPI*. Sender IDs are also recognised for Yes, IDFC First, IndusInd, PNB, BoB, Canara, Union, Federal, AU, RBL and others.
- **Categories:** keyword rules on the merchant first, then the message body. Re-categorising a merchant saves a rule ("Always do this for Zomato"). Rent, EMI and investment debits are kept out of the daily budget automatically.
- **Tests:** 30 unit tests cover the parser (bank SMS, UPI app notifications, ignored messages, the chat-app bank-signal rule) and the budget maths. They run with Node's built-in test runner, and CI also runs typecheck and lint.

## Tech stack

| Layer | |
|---|---|
| App | React Native 0.88 · Expo SDK 58 · Expo Router · TypeScript (strict) |
| Storage | expo-sqlite (on device) |
| Android native | Kotlin Expo module: `BroadcastReceiver`, `NotificationListenerService`, `AlarmManager`, boot receiver |
| iOS capture | Shortcuts automation → `burnrate://capture?sms=…` deep link (iOS doesn't let apps read SMS) |
| Notifications | Native on Android · expo-notifications on iOS |
| Quality | Node test runner · ESLint · `tsc` · GitHub Actions |

```
src/
  lib/        parser, categories, budget maths, formatting (pure, unit-tested)
  data/       SQLite schema + queries, settings, stats, React store
  services/   ingest pipeline, SMS/notification sync, scheduled notifications
  app/        screens (Expo Router): Today, Where it went, History, Settings, onboarding
  ui/         components and theme
modules/sms-reader/   Android native module (Kotlin)
scripts/              build-android.sh, ios.sh, allow-notification-reading.sh
```

## Run it

Requirements: Node 22.18+ (tests use built-in TypeScript support), JDK 17 and the Android SDK (for Android); Xcode and CocoaPods (for iOS).

```bash
npm install
npm test && npm run typecheck && npm run lint
npm run build:android        # → BurnRate.apk (arm64)
```

Install over USB with `adb install -r BurnRate.apk`. On Indian Android phones, Play Protect blocks sideloaded apps that ask for SMS access when they're opened from WhatsApp or a browser. Installing with adb avoids that. Then:

1. Open Burn Rate, enter your salary and **allow SMS access**. This month's bank SMS are imported immediately.
2. **Settings → Turn on notification access** to also catch RCS alerts and UPI apps.
3. Android 15+: run `./scripts/allow-notification-reading.sh` once with the phone connected (see above; `--undo` restores the previous setting).

Android 13+ may show **"Restricted setting"** for sideloaded apps: *Settings → Apps → Burn Rate → ⋮ → Allow restricted settings*. On Xiaomi, Oppo, Vivo and Realme, also allow *Autostart* and set battery to *No restrictions*.

<details>
<summary><b>iPhone</b></summary>

iOS never lets apps read SMS, so a Shortcuts automation forwards bank messages to the app.

```bash
npm run ios:sim       # Simulator
npm run ios:device    # iPhone connected by cable (free Apple ID: re-run every 7 days)
```

Shortcuts → Automation → **+** → Message → *Message Contains* `debited` → Run Immediately → **URL Encode** (Message content) → **Text** `burnrate://capture?sms=`+ *URL Encoded Text* → **Open URLs**. Repeat for `spent`, `sent Rs` and `credited`. The same steps are shown in the app under Settings.
</details>

## Status

- **Android:** running on a Pixel 9 (Android 17), and tested on an Android 15 emulator: SMS capture with the app closed, notification-only capture, a personal chat being ignored, SMS + notification counted once, morning and night alarms.
- **iOS:** builds are set up but **not yet tested on a device**.
- Bank formats are added as they're found. A message that isn't recognised can be pasted in-app, and a sample added to `src/lib/parser.test.ts` fixes it for good.

## License

MIT
