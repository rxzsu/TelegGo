# Версии в CI

Проверено 2026-12-08 по GitHub API (`releases/latest`) и `actions/runner-images`.

## GitHub Actions

| экшен | версия | дата релиза |
|---|---|---|
| `actions/checkout` | **v7** (7.0.1) | 2026-07-20 |
| `actions/cache` | **v6** (6.1.0) | 2026-06-26 |
| `actions/upload-artifact` | **v7** (7.0.2) | 2026-10-07 |
| `actions/download-artifact` | **v8** (8.0.2) | 2026-10-07 |

## Раннер

`windows-2025` — Windows Server 2025, x64. Именно он, а не `windows-latest`
(миграция `-latest` идёт постепенно) и не `windows-2025-vs2026`/VS2027
(слишком свежие тулсеты для TDLib).

Из образа берём (версии на 2026-12-08):

| компонент | версия | примечание |
|---|---|---|
| Visual Studio | 2022 17.14 | MSVC v143, официально поддерживаемый TDLib компилятор |
| CMake | 3.31.6 | TDLib требует ≥ 3.10; 4.x сознательно не тащим |
| Ninja | 1.13.2 | в сборке не используется (VS-генератор), версия пишется в `BUILD_INFO.txt` |
| vcpkg | сборка из коммита `ba33ef1a2f` | зависимости ставятся из него |
| Go | 1.26.11 | нужен только для будущего Go/Wails шага |

## Зависимости TDLib (vcpkg, триплет `x64-windows-static`)

| пакет | что даёт |
|---|---|
| `openssl` | TLS/MTProto-крипто; статически, без DLL-зависимостей |
| `zlib` | сжатие данных в БД/сети; статически |
| `gperf` | генерация таблицы mime-типов (`TDUTILS_MIME_TYPE`) |

Триплет `x64-windows-static` = статический CRT (`/MT`) + статические OpenSSL/zlib,
поэтому `tdjson.dll` самодостаточен: на целевой машине не нужен vcredist.

## Почему MSVC, а не MinGW/gcc

TDLib официально поддерживает MSVC, GCC (Linux/Android) и Clang (macOS).
Сборка под Windows через MinGW-w64 не поддерживается и регулярно ломается на
WinAPI-специфике. Для cgo в артефакт дополнительно кладётся `libtdjson.dll.a`
(генерируется `gendef` + `dlltool`, если они есть в образе), а `tdjson.lib`
совместим с MinGW-линковщиком в большинстве случаев; крайний вариант —
линковать `.dll` напрямую, GNU ld умеет читать таблицу экспорта.

## Обновление

Версии экшенов обновляются правкой `.github/workflows/tdlib.yml`; проверка:

```bash
for r in actions/checkout actions/cache actions/upload-artifact actions/download-artifact; do
  printf "%s: " "$r"; gh api "repos/$r/releases/latest" --jq .tag_name
done
```
