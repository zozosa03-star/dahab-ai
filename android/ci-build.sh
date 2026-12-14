#!/usr/bin/env bash
set -euo pipefail

GRADLE_VERSION="8.10.2"
GRADLE_HOME_DIR="$CM_BUILD_DIR/.codemagic/gradle-$GRADLE_VERSION"

echo "== Java =="
java -version

echo "== Android SDK =="
SDK_DIR="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
if [ -z "$SDK_DIR" ] || [ ! -d "$SDK_DIR" ]; then
  echo "ERROR: Android SDK was not found on this Codemagic machine."
  exit 1
fi
printf 'sdk.dir=%s\n' "$SDK_DIR" > android/local.properties

echo "== Gradle $GRADLE_VERSION =="
if [ ! -x "$GRADLE_HOME_DIR/bin/gradle" ]; then
  mkdir -p "$(dirname "$GRADLE_HOME_DIR")"
  ZIP_FILE="$CM_BUILD_DIR/.codemagic/gradle-$GRADLE_VERSION-bin.zip"
  curl --fail --location --retry 3 --output "$ZIP_FILE" \
    "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip"
  unzip -q -o "$ZIP_FILE" -d "$(dirname "$GRADLE_HOME_DIR")"
fi
export PATH="$GRADLE_HOME_DIR/bin:$PATH"
gradle --version

echo "== Assemble APK =="
gradle -p android --no-daemon clean :app:assembleDebug

APK_PATH="android/app/build/outputs/apk/debug/app-debug.apk"
if [ ! -s "$APK_PATH" ]; then
  echo "ERROR: APK was not created at $APK_PATH"
  exit 1
fi

echo "== APK ready =="
ls -lh "$APK_PATH"
