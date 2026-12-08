#!/usr/bin/env bash
# Packages a TDLib install prefix into a portable archive for CI / local use.
# usage: pack-tdlib.sh <install-prefix> <version> <platform> [outdir]
set -euo pipefail

prefix="${1:?usage: pack-tdlib.sh <prefix> <version> <platform> [outdir]}"
version="${2:?version required}"
platform="${3:?platform required}"
outdir="${4:-.}"

name="tdlib-v${version}-${platform}"
stage="${outdir%/}/${name}"

rm -rf "$stage"
mkdir -p "$stage"
cp -R "$prefix"/. "$stage"/

# cmake/pkg-config noise is useless for cgo consumers
rm -rf "$stage/lib/cmake" "$stage/lib/pkgconfig"

cat >"$stage/BUILD_INFO.txt" <<EOF
tdlib_version: ${version}
platform: ${platform}
commit: ${TD_COMMIT:-unknown}
built_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)
built_on: $(uname -sm)
compiler: $( (c++ --version || clang++ --version) 2>/dev/null | head -n1 )
EOF

# sanity checks: cgo needs the JSON client header and a shared library
test -f "$stage/include/td/telegram/td_json_client.h" || { echo "missing td_json_client.h" >&2; exit 1; }
test -f "$stage/include/td/telegram/tdjson_export.h" || { echo "missing tdjson_export.h" >&2; exit 1; }
ls "$stage"/lib/*tdjson* >/dev/null 2>&1 || { echo "missing tdjson library" >&2; exit 1; }

(
  cd "$outdir"
  rm -f "${name}.tar.gz"
  tar -czf "${name}.tar.gz" "$name"
)

echo "packed: ${outdir%/}/${name}.tar.gz"
ls -lh "${outdir%/}/${name}.tar.gz"
