# TelegGo

Telegram-клиент на Go + Wails 3 (в разработке).

Репозиторий начинается с CI для **TDLib**: собираем актуальный upstream `tdlib/td`
из исходников и публикуем готовые артефакты, чтобы Go/cgo часть не собирала TDLib каждый раз.

## Приложение

Каркас — официальный шаблон `wails3 init -t vue` (Wails 3.1.0, Vue 3 + TS + Vite).

```
main.go            # entrypoint, окно, регистрация сервисов
greetservice.go    # демо-сервис из шаблона
frontend/          # Vue 3 + TS + Vite
build/             # таскфайлы и ресурсы платформ (нужны в git)
Taskfile.yml       # task build / task dev
```

Сборка:

```bash
wails3 dev          # dev с hot reload
wails3 build        # production
```

TDLib линкуется через cgo, поэтому для Windows нужен `CGO_ENABLED=1` и скачанный SDK
(`bash scripts/fetch-tdlib.sh` → `third_party/tdlib`).

## TDLib CI

`.github/workflows/tdlib.yml`:

| платформа | раннер | тулчейн | артефакт |
|---|---|---|---|
| windows-x64 | windows-2022 | MSVC 2022 + vcpkg (`x64-windows-static`) | `tdlib-v<ver>-windows-x64.zip` |

Собирается только Windows x64: MSVC, статический CRT, статические OpenSSL/zlib — `tdjson.dll`
самодостаточен, vcredist на целевой машине не нужен.

Триггеры:
- `schedule` — каждый понедельник, 04:00 UTC: собирает `master`, если появился новый коммит;
- `workflow_dispatch` — вручную, вход `ref` (`master` по умолчанию или тег, например `1.8.71`);
- `push` в `main` при изменении самого воркфлоу.

Версия берётся из `project(TDLib VERSION ...)` в `CMakeLists.txt` на выбранном коммите,
поэтому артефакт всегда подписан реальной версией, а не тегом.

Релизы: `tdlib-v<ver>` для тегов, `tdlib-v<ver>-<sha7>` для сборок из `master`.
Артефакты также лежат в run'ах (90 дней).

### Раскладка архива

```
tdlib-v<ver>-windows-x64/
  include/td/telegram/td_json_client.h
  include/td/telegram/tdjson_export.h
  lib/tdjson.lib
  bin/tdjson.dll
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
cmake -S td -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PWD/tdlib -DTD_ENABLE_LTO=OFF
cmake --build build --target tdjson --parallel 3
cmake --install build
```

Нужны: CMake 3.10+, MSVC 2022, OpenSSL, zlib, gperf (для таблицы mime-типов).
