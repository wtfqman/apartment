# Деплой Apartment Bot

Памятка для сервера:

```text
root@194.87.140.23
/opt/apartmentbot
GitHub: https://github.com/wtfqman/apartment.git
PM2 app name: apartmentbot
```

## Зайти на сервер

```bash
ssh root@194.87.140.23
```

## Первая установка сервера

```bash
apt update
apt install -y curl git build-essential python3 make g++

curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

npm install -g pm2

node -v
npm -v
pm2 -v
```

## Первый деплой проекта

```bash
mkdir -p /opt
cd /opt
git clone https://github.com/wtfqman/apartment.git apartmentbot
cd /opt/apartmentbot
```

Создать `.env`:

```bash
cat > .env <<'EOF'
BOT_TOKEN=ВСТАВЬ_ТОКЕН_БОТА
ADMIN_IDS=867866993,8471141711
DATABASE_PATH=src/data/apartments.sqlite
RAW_IMPORT_PATH=src/data/apartments_raw.txt
EOF
```

Установить зависимости, проверить и импортировать квартиры:

```bash
npm ci
npm test
npm run import
```

Запустить через PM2:

```bash
mkdir -p logs
pm2 delete apartmentbot || true
pm2 start ecosystem.config.cjs
pm2 save
```

Включить автозапуск после перезагрузки сервера:

```bash
pm2 startup systemd -u root --hp /root
```

Если PM2 выведет длинную команду, скопировать ее и выполнить. Потом:

```bash
pm2 save
systemctl status pm2-root --no-pager
```

## Отключить старый systemd-сервис, если он был создан

Бот не должен работать одновременно через systemd и PM2.

```bash
systemctl stop apartmentbot || true
systemctl disable apartmentbot || true
systemctl reset-failed apartmentbot || true
```

## Обновление после новых правок

```bash
ssh root@194.87.140.23
cd /opt/apartmentbot

git pull
npm ci
npm test
npm run import
pm2 restart apartmentbot
pm2 status
```

## Проверка работы

```bash
pm2 status
pm2 logs apartmentbot --lines 100 --nostream
```

В Telegram проверить:

```text
/start
/id
/admin
160
3000
110
```

`110` должен показать выбор:

```text
110 авт
110 обр
```

## Частые команды PM2

Статус:

```bash
pm2 status
```

Логи:

```bash
pm2 logs apartmentbot
```

Логи без зависания в просмотре:

```bash
pm2 logs apartmentbot --lines 100 --nostream
```

Перезапуск:

```bash
pm2 restart apartmentbot
```

Остановить:

```bash
pm2 stop apartmentbot
```

Запустить после остановки:

```bash
pm2 start apartmentbot
```

Удалить процесс из PM2:

```bash
pm2 delete apartmentbot
```

Сохранить текущий список процессов для автозапуска:

```bash
pm2 save
```

## Проверка автозапуска

```bash
systemctl status pm2-root --no-pager
```

Жесткая проверка через перезагрузку:

```bash
reboot
```

После перезагрузки:

```bash
ssh root@194.87.140.23
pm2 status
```

Должно быть:

```text
apartmentbot online
```

## Важно

- Не запускать локально `npm start` на Windows, если бот уже работает на сервере.
- Один Telegram bot token должен работать только в одном polling-процессе.
- `.env`, SQLite-база и `node_modules` не пушатся в GitHub.
- После изменения `src/data/apartments_raw.txt` нужно выполнить `npm run import` на сервере.
