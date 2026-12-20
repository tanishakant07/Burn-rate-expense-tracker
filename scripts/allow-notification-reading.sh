#!/usr/bin/env bash
# Lets Burn Rate read bank/payment notifications that Android 15+ marks "sensitive".
# Run once with the phone connected by USB (USB debugging on).
# Undo with --undo: puts back exactly the setting the phone had before.
set -euo pipefail
ADB="$HOME/Library/Android/sdk/platform-tools/adb"
PKG=com.burnrate.app
OP=RECEIVE_SENSITIVE_NOTIFICATIONS
LISTENER=$PKG/expo.modules.smsreader.PaymentNotificationListener
SERIAL=$("$ADB" get-serialno)
SAVED="$HOME/.burnrate-previous-$OP-$SERIAL"

current() { "$ADB" shell appops get "$PKG" "$OP" | sed -E 's/^[^:]+: ([a-z]+).*/\1/' | tr -d '\r'; }

if [[ "${1:-}" == "--undo" ]]; then
  MODE=$(cat "$SAVED" 2>/dev/null || echo ignore)
  rm -f "$SAVED"
else
  [[ -f "$SAVED" ]] || current > "$SAVED"
  MODE=allow
fi

"$ADB" shell appops set "$PKG" "$OP" "$MODE"
# Android reads this when it connects the listener, so reconnect it if access is on.
if "$ADB" shell dumpsys notification | grep -q "ComponentInfo{$LISTENER}"; then
  "$ADB" shell cmd notification disallow_listener "$LISTENER"
  "$ADB" shell cmd notification allow_listener "$LISTENER"
fi
echo "Burn Rate sensitive-notification access: $(current)"
