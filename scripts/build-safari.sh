#!/usr/bin/env bash
set -euo pipefail

# Builds the Safari Web Extension bundle with WXT and converts it to an Xcode project
# Requires macOS with Xcode Command Line Tools installed.

BUNDLE_ID="${SAFARI_BUNDLE_ID:-com.example.purelyui}"
APP_NAME="${SAFARI_APP_NAME:-Purely UI}"
OUT_DIR="safari-xcode"

echo "==> Building Safari Web Extension via WXT..."
npx wxt build -b safari

if ! command -v xcrun >/dev/null 2>&1; then
  echo "Error: xcrun not found. Run this script on macOS with Xcode installed."
  exit 1
fi

echo "==> Converting .output/safari-mv3 to Xcode project in ./${OUT_DIR}..."
SAFARI_BUILD_DIR=".output/safari-mv3"
if [ ! -d "${SAFARI_BUILD_DIR}" ]; then
  SAFARI_BUILD_DIR=".output/safari-mv2"
fi

if [ ! -d "${SAFARI_BUILD_DIR}" ]; then
  echo "Error: Safari build output directory not found under .output/"
  exit 1
fi

xcrun safari-web-extension-converter "${SAFARI_BUILD_DIR}" \
  --project-location "${OUT_DIR}" \
  --app-name "${APP_NAME}" \
  --bundle-identifier "${BUNDLE_ID}" \
  --swift \
  --force \
  --no-open

echo "==> Done! Open ./${OUT_DIR}/${APP_NAME}/${APP_NAME}.xcodeproj in Xcode to run or archive."
