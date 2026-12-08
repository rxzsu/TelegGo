#!/usr/bin/env bash
# Downloads a prebuilt TDLib (windows-x64) archive from GitHub Releases into third_party/tdlib.
# usage: fetch-tdlib.sh [version]
#   TDLIB_VARIANT=mingw|msvc   (default mingw — matches cgo/gcc toolchain)
set -euo pipefail

repo="${TDLIB_REPO:-rxzsu/TelegGo}"
version="${1:-}"
variant="${TDLIB_VARIANT:-mingw}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dest="${root}/third_party"

case "$variant" in
  mingw) suffix="windows-x64-mingw" ;;
  msvc)  suffix="windows-x64" ;;
  *) echo "TDLIB_VARIANT must be mingw or msvc" >&2; exit 1 ;;
esac

if [[ -z "$version" ]]; then
  version="$(gh release list --repo "$repo" --limit 50 --json tagName,createdAt \
    --jq 'sort_by(.createdAt) | reverse | .[].tagName' \
    | grep '^tdlib-v' | head -n1 | sed 's/^tdlib-v//')"
fi
[[ -n "$version" ]] || { echo "could not resolve latest TDLib release" >&2; exit 1; }

asset="tdlib-v${version}-${suffix}.zip"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "downloading ${asset} from ${repo}"
gh release download "tdlib-v${version}" --repo "$repo" --pattern "$asset" --dir "$tmp" --clobber 2>/dev/null \
  || gh release download --repo "$repo" --pattern "$asset" --dir "$tmp" --clobber

rm -rf "${dest}/tdlib"
mkdir -p "${dest}"
unzip -q "${tmp}/${asset}" -d "$tmp/x"
mv "${tmp}/x/tdlib-v${version}-${suffix}" "${dest}/tdlib"
echo "TDLib v${version} (${variant}) -> ${dest}/tdlib"
