#!/usr/bin/env bash
# Downloads a prebuilt TDLib (Windows x64, MinGW) from the TelegGo releases and
# installs it into third_party/tdlib/current, which is the path referenced by
# cgo in internal/tdlib/client.go.
#
# Usage:
#   bash scripts/fetch-tdlib.sh [version]      # default: 1.8.72
#   TELEGGO_TDLIB_ZIP=/path/to/archive.zip bash scripts/fetch-tdlib.sh
#   TELEGGO_TDLIB_REPO=owner/repo bash scripts/fetch-tdlib.sh
#
# Releases are produced by .github/workflows/tdlib.yml.

set -euo pipefail

VERSION="${1:-${TD_VERSION:-1.8.72}}"
REPO="${TELEGGO_TDLIB_REPO:-rxzsu/TelegGo}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/third_party/tdlib"
CURRENT="$DEST/current"
NAME="tdlib-v${VERSION}-windows-x64"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

ZIP="${TELEGGO_TDLIB_ZIP:-}"
if [[ -z "$ZIP" ]]; then
  ZIP="$TMP/$NAME.zip"
  URL="https://github.com/$REPO/releases/download/tdlib-v$VERSION/$NAME.zip"
  echo "Downloading $URL"
  curl -fL --retry 3 --retry-delay 2 -o "$ZIP" "$URL"
fi

EXTRACT="$TMP/extract"
mkdir -p "$EXTRACT"
echo "Extracting $(basename "$ZIP")"
if command -v unzip >/dev/null 2>&1; then
  unzip -q "$ZIP" -d "$EXTRACT"
elif tar -tf "$ZIP" >/dev/null 2>&1; then
  tar -xf "$ZIP" -C "$EXTRACT"
else
  TELEGGO_ARCHIVE="$ZIP" TELEGGO_EXTRACT="$EXTRACT" \
    powershell -NoProfile -Command \
    "Expand-Archive -LiteralPath \$env:TELEGGO_ARCHIVE -DestinationPath \$env:TELEGGO_EXTRACT -Force"
fi

HEADER="$(find "$EXTRACT" -type f -path '*/include/td/telegram/td_json_client.h' | head -n1 || true)"
if [[ -z "$HEADER" ]]; then
  echo "error: td_json_client.h not found in the archive" >&2
  exit 1
fi
SRC="$(dirname "$(dirname "$(dirname "$(dirname "$HEADER")")")")"

if [[ ! -f "$SRC/lib/libtdjson.dll.a" ]]; then
  echo "error: missing lib/libtdjson.dll.a in the archive" >&2
  exit 1
fi
if [[ ! -f "$SRC/bin/libtdjson.dll" && ! -f "$SRC/lib/libtdjson.dll" ]]; then
  echo "error: missing libtdjson.dll in the archive" >&2
  exit 1
fi

echo "Installing TDLib $VERSION -> $CURRENT"
rm -rf "$CURRENT"
mkdir -p "$CURRENT"
cp -R "$SRC/." "$CURRENT/"
rm -rf "$CURRENT/lib/cmake" "$CURRENT/lib/pkgconfig"

# cgo needs the import library in lib/ and the runtime DLL in bin/.
if [[ ! -f "$CURRENT/bin/libtdjson.dll" && -f "$CURRENT/lib/libtdjson.dll" ]]; then
  mkdir -p "$CURRENT/bin"
  mv "$CURRENT/lib/libtdjson.dll" "$CURRENT/bin/libtdjson.dll"
fi

if [[ -f "$CURRENT/BUILD_INFO.txt" ]]; then
  echo
  cat "$CURRENT/BUILD_INFO.txt"
fi
echo
echo "Done. Build with: go build ."
