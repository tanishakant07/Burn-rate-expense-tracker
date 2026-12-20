#!/usr/bin/env bash
# Builds a standalone, installable APK at ./BurnRate.apk
set -euo pipefail
cd "$(dirname "$0")/.."

export JAVA_HOME="${JAVA_HOME:-$(ls -d "$HOME"/.paisa-toolchain/jdk-17*/Contents/Home 2>/dev/null | head -1)}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease --no-daemon -q
cd ..
cp android/app/build/outputs/apk/release/app-release.apk ./BurnRate.apk
echo "APK ready: $(pwd)/BurnRate.apk"
