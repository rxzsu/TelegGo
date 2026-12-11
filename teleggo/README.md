# TelegGo

Десктопный клиент Telegram в стиле iOS: **Wails v3** (Go) + **Vue 3** + **TDLib**.
Интерфейс на русском, тёмная тема, frameless-окно.

## Возможности

- вход по номеру телефона, коду, облачному паролю (2FA) и QR-коду;
- список чатов: пины, непрочитанные, архив, личные чаты, боты;
- история сообщений с подгрузкой, разделители дат, тики прочтения;
- форумы: список тем и отдельная история каждой темы;
- отправка текста, фото, документов; вставка изображений и файлов из буфера обмена;
- реакции, ответы на сообщения, удаление;
- статусы пользователей, «печатает…», mute;
- SOCKS5 / HTTP / MTProto прокси с сохранением настроек.

## Требования

- Windows 10/11 x64;
- Go 1.26+;
- [Task](https://taskfile.dev/) и [Wails3 CLI](https://v3.wails.io/) (`wails3`);
- Bun или npm для фронтенда;
- MinGW-w64 (UCRT64) — нужен cgo для сборки Go-части.

## Быстрый старт

```bash
cd teleggo

# 1. Скачать prebuilt TDLib в third_party/tdlib/current
task fetch:tdlib            # или: powershell -File scripts/fetch-tdlib.ps1
                            # или (Git Bash/CI): bash scripts/fetch-tdlib.sh 1.8.72

# 2. Создать конфиг
cp tdlib.config.example.json tdlib.config.json   # вписать свои api_id/api_hash

# 3. Запустить в dev-режиме
task dev
```

`tdlib.config.json` (не коммитится):

```json
{
  "api_id": 123456,
  "api_hash": "0123456789abcdef0123456789abcdef",
  "use_test_dc": false,
  "database_directory": "tdlib_data",
  "files_directory": "tdlib_files"
}
```

`api_id`/`api_hash` выдаются на <https://my.telegram.org>.

### Где ищется конфиг и данные

Конфиг ищется в таком порядке:

1. путь из переменной окружения `TELEGGO_CONFIG`;
2. рядом с исполняемым файлом;
3. в текущей рабочей директории;
4. в родительской директории;
5. в `%APPDATA%\TelegGo\tdlib.config.json`.

Относительные `database_directory` и `files_directory` создаются рядом с
конфигом, если туда можно писать (удобно в dev-режиме). Если директория
только для чтения (например, установка в `Program Files`), данные
автоматически переезжают в `%APPDATA%\TelegGo`.

## Сборка

```bash
task build        # текущая ОС
task package      # установщик
```

Wails-задачи для Windows лежат в `build/windows/Taskfile.yml`.
Для сборки нужен `third_party/tdlib/current` (см. `task fetch:tdlib`).

## TDLib

Проект использует предсобранный TDLib для Windows x64 из GitHub Releases
(собирается workflow `.github/workflows/tdlib.yml` на MSYS2 UCRT64).

```bash
task fetch:tdlib TD_VERSION=1.8.72
# без сети, из локального архива (PowerShell):
.\scripts\fetch-tdlib.ps1 -Version 1.8.72 -ZipPath C:\downloads\tdlib-v1.8.72-windows-x64.zip
# или в Git Bash / CI:
TELEGGO_TDLIB_ZIP=C:/downloads/tdlib-v1.8.72-windows-x64.zip bash scripts/fetch-tdlib.sh
```

Скрипт распаковывает `include/`, `lib/libtdjson.dll.a`, `bin/libtdjson.dll`
в `third_party/tdlib/current`. Именно этот путь указан в cgo-директивах
`internal/tdlib/client.go`, поэтому версия TDLib меняется без правки кода.

Рядом с готовым `.exe` должны лежать `libtdjson.dll`, `libstdc++-6.dll`,
`libgcc_s_seh-1.dll` и `libwinpthread-1.dll` (они есть в релизном архиве).

## Генерация TDLib API для фронтенда

`frontend/src/tdlib/api.ts` генерируется из `scripts/td_api.tl`:

```bash
bun scripts/gen_tdlib.ts
```

Не редактируйте `api.ts` вручную — изменения потеряются при следующей генерации.

## Структура

```
main.go                      точка входа Wails, окно и событие tdlib:update
teleggo_service.go           Go-сервис: конфиг, TDLib, прокси, файлы, буфер обмена
internal/tdlib/client.go     cgo-обёртка tdjson
scripts/fetch-tdlib.sh       загрузка prebuilt TDLib (Git Bash/CI)
scripts/fetch-tdlib.ps1      то же для Windows PowerShell
scripts/gen_tdlib.ts         генератор frontend/src/tdlib/api.ts
frontend/src/App.vue         весь UI и авторизация
frontend/src/stores/         Pinia-стор: чаты, сообщения, темы, реакции
frontend/src/tdlib/api.ts    автогенерируемые методы TDLib
build/                       Wails-шаблоны сборки (Windows/macOS/Linux/iOS/Android)
```

## Ограничения

- основная платформа — Windows: cgo-путь и работа с буфером обмена завязаны на неё;
- история сообщений и медиа хранятся в памяти сессии (медиа-кэш ограничен LRU);
- тестов пока нет.
