#!/usr/bin/env bash
# Downloads a prebuilt TDLib archive from GitHub Releases into third_party/tdlib.
# usage: fetch-tdlib.sh [version]   (default: latest release)
set -euo pipefail

repo="${TDLIB_REPO:-rxzsu/TelegGo}"
version="${1:-}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dest="${root}/third_party"

os="$(uname -s)"
arch="$(uname -m)"
case "$os" in
  Linux)  platform="linux-x64";  ext="tar.gz" ;;
  Darwin) platform="macos-arm64"; ext="tar.gz" ;;
  MINGW*|MSYS*|CYGWIN*)
          platform="windows-x64"; ext="zip" ;;
  *) echo "unsupported OS: $os" >&2; exit 1 ;;
esac
if [[ "$os" == "Darwin" && "$arch" == "x86_64" ]]; then
  platform="macos-x64"
fi

if [[ -z "$version" ]]; then
  version="$(gh release list --repo "$repo" --limit 50 --json tagName --jq '.[].tagName' \
    | grep '^tdlib-v' | head -n1 | sed 's/^tdlib-v//')"
fi
[[ -n "$version" ]] || { echo "could not resolve latest TDLib release" >&2; exit 1; }

asset="tdlib-v${version}-${platform}.${ext}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "downloading ${asset} from ${repo}"
gh release download "tdlib-v${version}" --repo "$repo" --pattern "$asset" --dir "$tmp" --clobber

rm -rf "${dest}/tdlib"
mkdir -p "$dest"
if [[ "$ext" == "zip" ]]; then
  unzip -q "${tmp}/${asset}" -d "$tmp/x"
else
  mkdir -p "$tmp/x" && tar -xzf "${tmp}/${asset}" -C "$tmp/x"
fi
mv "${tmp}/x/tdlib-v${version}-${platform}" "${dest}/tdlib"
echo "TDLib v${version} -> ${dest}/tdlib"
