# mgu-carplay-wifi

Приложение и системный сервис для **BMW MGU (iDrive 7 и iDrive 8)** в экосистеме [mgu-store](https://github.com/robertnisipeanu/mgu-store), позволяющие просматривать и изменять **канал и диапазон Wi-Fi (5 ГГц / 2.4 ГГц / Авто)**, используемые для беспроводного **Apple CarPlay**.

## Архитектура

1. **`carplay-wifi-daemon`** (`native/carplay-wifi-daemon`) — root-демон на системном Node.js 8:
   - Читает текущее состояние Wi-Fi и P2P-группы (`iw dev`, `iw reg get`, `iw phy`, `/proc/net/tcp` для определения активной сессии CarPlay UID `13002`).
   - Применяет выбранный канал/диапазон через безопасную цепочку:
     1. Живое переключение канала CSA (`wpa_cli chan_switch` / `iw dev <p2p> switch`), если поддерживается драйвером.
     2. Настройка P2P-политики `wpa_supplicant` (`OperRegClass` / `OperChannel` через D-Bus `fi.w1.wpa_supplicant1` + `wpa_cli p2p_set disallow_freq`).
     3. Мягкий перезапуск только `p2p-*` группы (при подтверждении пользователем).
   - **Никогда не перезапускает `carplay.service`**, чтобы не вызвать перезагрузку ГУ сторожевым таймером (`recmgr`).
2. **`mgu_carplay_wifi`** (`apps/mgu_carplay_wifi`) — штатное OAP-приложение на нативных RHMI-виджетах (ID7 и ID8, русский и английский языки, без зависимости от `mgu-render`).

## Установка через mgu-store

1. Опубликуйте этот репозиторий на GitHub (или скопируйте на USB-флешку через `node mgu-install.js usb-repo <диск> <путь_к_папке>`).
2. В автомобиле откройте **Store → Настройки → Источники → Добавить источник** и укажите `owner/mgu-carplay-wifi`.
3. Установите **CarPlay Wi-Fi** (он автоматически установит зависимость `carplay-wifi-daemon`).
4. На iDrive 8 перезагрузите ГУ после установки.

## Диагностика

В приложении есть экран **Диагностика** (**Собрать диагностику**), который сохраняет отчёт (без паролей и VIN) в:
`/var/opt/carplay-wifi-daemon/diag-latest.json`

## Проверка и тесты (локально)

```sh
node apps/mgu_carplay_wifi/tools/gen_icon.js
node apps/mgu_carplay_wifi/tools/gen_rhmi.js
node test/run.js
```
