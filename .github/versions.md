# Версии в CI

Проверено 2026-12-08 через GitHub API (`releases/latest`) и `actions/runner-images`.

## GitHub Actions

| экшен | версия | дата релиза |
|---|---|---|
| `actions/checkout` | **v7** (7.0.1) | 2026-07-20 |
| `actions/cache` | **v6** (6.1.0) | 2026-06-26 |
| `actions/upload-artifact` | **v7** (7.0.2) | 2026-10-07 |
| `actions/download-artifact` | **v8** (8.0.2) | 2026-10-07 |
| `mozilla-actions/sccache-action` | **v0.0.11** | 2026-07-29 |
| `msys2/setup-msys2` | **v2.34.0** | 2026-11-21 |

sccache внутри экшена — 0.21.0.

## Раннер

`windows-2025-vs2026` — Windows Server 2025 + Visual Studio 2026.

Из образа:

| компонент | версия |
|---|---|
| Visual Studio Enterprise 2026 | 18.12 |
| CMake | 4.5.0 |
| Ninja | 1.13.2 |
| vcpkg | коммит `ba33ef1a2f` |
| Go | 1.26.11 |
| MSYS2 | для MinGW-варианта |

`windows-2022` (VS 2022, CMake 3.31.6) — предыдущий вариант, оставлен в истории;
`windows-latest` не используем, потому что его миграция идёт постепенно.

## Две сборки

| артефакт | тулчейн | зависимости | кому |
|---|---|---|---|
| `windows-x64` | MSVC 2026 + vcpkg `x64-windows-static` | статический CRT, статические OpenSSL/zlib | MSVC-линковка, без runtime-DLL |
| `windows-x64-mingw` | MinGW-w64 (MSYS2, gcc) | статические OpenSSL/zlib, `libstdc++-6`/`libgcc_s_seh-1`/`libwinpthread-1` в комплекте | cgo с gcc (дефолт для Wails) |

Оба: `CMAKE_BUILD_TYPE=Release`, LTO off, mime-таблица через gperf.
`TDUTILS_MIME_TYPE=OFF` только если gperf не найден (тогда в логе будет warning).

## Кеш

| что | как | ключ |
|---|---|---|
| vcpkg `installed` (MSVC) | `actions/cache` | `vcpkg-win2025-vs2026-x64-windows-static-v1` |
| объектник MSVC | `sccache` + GitHub Actions cache | управляется самим sccache (GHA backend) |
| объектник MinGW | `ccache` (`CCACHE_DIR=.ccache`) | `ccache-mingw-<commit>` + `restore-keys: ccache-mingw-` |
| пакеты MSYS2 | `msys2/setup-msys2` c `cache: true` | внутри экшена |

Ключ ccache включает коммит TDLib, но `restore-keys` даёт частичные попадания между
версиями — TDLib меняется понемногу, так что переиспользуется почти всё.

## Почему MSVC и MinGW оба

TDLib официально поддерживает MSVC; MinGW-w64 не в списке поддерживаемых, но на
практике собирается (проверено локально: gcc 16.2 + CMake 4.2, configure проходит).
Для cgo нужен именно gcc-совместимый импорт-либ — поэтому MinGW-вариант основной,
а MSVC-вариант страхует (в него дополнительно кладётся `libtdjson.dll.a`,
сгенерированный `gendef` + `dlltool`).

## Обновление

```bash
for r in actions/checkout actions/cache actions/upload-artifact actions/download-artifact \
         mozilla-actions/sccache-action msys2/setup-msys2; do
  printf "%s: " "$r"; gh api "repos/$r/releases/latest" --jq .tag_name
done
```
