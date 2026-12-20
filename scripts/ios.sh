#!/usr/bin/env bash
# Build and run the iPhone app.
#   ./scripts/ios.sh            -> iOS Simulator
#   ./scripts/ios.sh --device   -> your iPhone, connected by cable (Release build, works without the Mac afterwards)
set -euo pipefail
cd "$(dirname "$0")/.."

if ! xcodebuild -version >/dev/null 2>&1; then
  echo "Xcode isn't active. Install it from the App Store, open it once, then run:"
  echo "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
  exit 1
fi

# CocoaPods runs on a private Ruby in ~/.paisa-toolchain (macOS's built-in Ruby is too old; no admin rights needed).
RUBYBIN="$(ls -d "$HOME"/.paisa-toolchain/portable-ruby/*/bin 2>/dev/null | tail -1)"
export GEM_HOME="$HOME/.paisa-toolchain/gems"
export PATH="$GEM_HOME/bin:${RUBYBIN:+$RUBYBIN:}$PATH"
export LANG=en_US.UTF-8 # CocoaPods refuses to run without a UTF-8 locale

if [[ "${1:-}" == "--device" ]]; then
  npx expo run:ios --device --configuration Release
else
  npx expo run:ios --configuration Release
fi
