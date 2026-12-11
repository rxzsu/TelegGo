# Версии в CI

Проверено 2026-12-10 через GitHub API (`releases/latest`) и `actions/runner-images`.

## GitHub Actions

| экшен | версия | дата релиза |
|---|---|---|
| `actions/checkout` | **v7** (7.0.1) | 2026-07-20 |
| `actions/cache` | **v6** (6.1.0) | 2026-06-26 |
| `actions/upload-artifact` | **v7** (7.0.2) | 2026-10-07 |
| `actions/download-artifact` | **v8** (8.0.2) | 2026-10-07 |
| `msys2/setup-msys2` | **v2.34.0** | 2026-11-21 |

## Раннер

`windows-2025` — Windows Server 2025, x64. Не `windows-latest` (миграция `-latest`
идёт постепенно) и не `-vs2026` (VS не нужен: собираем mingw-тулчейном из MSYS2).

## Тулчейн (MSYS2 UCRT64)

| компонент | версия |
|---|---|
| gcc | 16.2.0 |
| CMake | 4.5.1 |
| Ninja | 1.13.2 |
| ccache | 4.14.3 |
| OpenSSL | 4.1.0 (статически) |
| zlib | 1.4 (статически) |
| gperf | 3.3 |

Пакеты ставятся через `msys2/setup-msys2` (`msystem: UCRT64`), версии пишутся
в `BUILD_INFO.txt` внутри артефакта.

## Почему MinGW, а не MSVC

MSVC-вариант работал, но обходился дорого: vcpkg (17 минут на openssl/zlib при
каждом промахе кеша), отдельный прогон vcvars с подменой `VCPKG_ROOT`, и MSBuild
игнорирует `CMAKE_*_COMPILER_LAUNCHER` — кеш компиляции не работал вообще.
MinGW-сборка собирается за ~20 минут, нормально кешируется ccache и даёт
`libtdjson.dll.a`, который cgo линкует без танцев с импорт-либами.

## Кеш

| что | как | ключ |
|---|---|---|
| объектник | `ccache` (`CCACHE_DIR=.ccache`) | `ccache-mingw-<commit>` + `restore-keys: ccache-mingw-` |
| пакеты MSYS2 | `msys2/setup-msys2` c `cache: true` | внутри экшена |

Ключ включает коммит TDLib, но `restore-keys` даёт частичные попадания между
версиями — TDLib меняется понемногу, переиспользуется почти всё.

## Обновление

```bash
for r in actions/checkout actions/cache actions/upload-artifact actions/download-artifact \
         msys2/setup-msys2; do
  printf "%s: " "$r"; gh api "repos/$r/releases/latest" --jq .tag_name
done
```
