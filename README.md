# TelegGo

Telegram-клиент на Go + Wails 3 (в разработке).

Репозиторий начинается с CI для **TDLib**: собираем актуальный upstream `tdlib/td`
из исходников и публикуем готовые артефакты, чтобы Go/cgo часть не собирала TDLib каждый раз.

## Приложение

Каркас — официальный шаблон `wails3 init -t vue` (Wails 3.1.0, Vue 3 + TS + Vite).

```
main.go              # entrypoint, окно, регистрация сервисов
greetservice.go      # демо-сервис из шаблона
internal/tdlib/      # cgo-обёртка над TDLib JSON API
cmd/tdsmoke/         # проверка, что SDK линкуется и отвечает
frontend/            # Vue 3 + TS + Vite
build/               # таскфайлы и ресурсы платформ (нужны в git)
Taskfile.yml         # task build / task dev
```

Сборка:

```bash
bash scripts/fetch-tdlib.sh   # SDK в third_party/tdlib
wails3 dev                    # dev с hot reload
wails3 build                  # production
```

TDLib линкуется через cgo: нужен `CGO_ENABLED=1` и MinGW-w64 gcc (UCRT64).
`libtdjson.dll` и mingw-рантайм должны лежать рядом с `.exe`.

Проверка связки:

```bash
CGO_ENABLED=1 go run ./cmd/tdsmoke
```

## TDLib CI

`.github/workflows/tdlib.yml` — одна сборка, Windows x64:

| раннер | тулчейн | артефакт |
|---|---|---|
| `windows-2025` | MinGW-w64 (MSYS2 UCRT64) + CMake + Ninja + ccache | `tdlib-v<ver>-windows-x64.zip` |

OpenSSL и zlib линкуются статически, поэтому `libtdjson.dll` не тянет
`libcrypto/libssl/libz`. В комплекте — `libstdc++-6.dll`, `libgcc_s_seh-1.dll`,
`libwinpthread-1.dll`.

Триггеры:
- `schedule` — каждый понедельник, 04:00 UTC: собирает `master`, если появился новый коммит;
- `workflow_dispatch` — вручную, вход `ref` (`master` по умолчанию или тег, например `1.8.71`);
- `push` в `main` при изменении самого воркфлоу.

Версия берётся из `project(TDLib VERSION ...)` в `CMakeLists.txt` на выбранном коммите,
поэтому артефакт подписан реальной версией, а не тегом.

Релизы: `tdlib-v<ver>` для тегов, `tdlib-v<ver>-<sha7>` для сборок из `master`.
Артефакты также лежат в run'ах (90 дней). Версии тулчейна — в `.github/versions.md`
и в `BUILD_INFO.txt` внутри архива.

### Раскладка архива

```
tdlib-v<ver>-windows-x64/
  include/td/telegram/td_json_client.h
  include/td/telegram/tdjson_export.h
  lib/libtdjson.dll.a
  bin/libtdjson.dll
  bin/libstdc++-6.dll, libgcc_s_seh-1.dll, libwinpthread-1.dll
  BUILD_INFO.txt
```

### Локально

```bash
bash scripts/fetch-tdlib.sh          # последний релиз
bash scripts/fetch-tdlib.sh 1.8.72   # конкретная версия
```

Кладёт распакованный SDK в `third_party/tdlib` (в git не попадает).

## Сборка TDLib вручную

```bash
cmake -S td -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX=$PWD/tdlib \
  -DOPENSSL_USE_STATIC_LIBS=TRUE -DZLIB_USE_STATIC_LIBS=TRUE \
  -DTD_INSTALL_STATIC_LIBRARIES=OFF -DTD_ENABLE_LTO=OFF
cmake --build build --target tdjson --parallel 3
cmake --install build
```

Нужны: MinGW-w64 gcc, CMake, Ninja, OpenSSL, zlib, gperf (таблица mime-типов).
