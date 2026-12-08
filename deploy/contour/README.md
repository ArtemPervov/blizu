# Свой контур blizu

Тестовая копия blizu с автообновлением: пуш в ветку на GitHub сам выкатывается примерно через минуту.
Staging blizu.drillcloud.ru сюда не относится — его обновляет команда вручную через Portainer.

Что работает на сервере:

- `docker-compose.yml` + `docker-compose.contour.yml` — api, web и Caddy (HTTPS на 80/443);
- `update.sh` — раз в минуту из cron проверяет ветку и пересобирает контейнеры, если есть новые коммиты.

## Первая установка (от root, один раз)

```bash
git clone https://github.com/ArtemPervov/blizu.git /opt/blizu
cd /opt/blizu
git checkout main        # или ветка, которую нужно показывать
docker network create blizu_contour
cp .env.example .env
nano .env
```

В `.env` поменять:

```
APP_ORIGIN=https://89-125-58-64.sslip.io
SITE_ADDRESS=89-125-58-64.sslip.io
PROXY_NETWORK=blizu_contour
ADMIN_EMAIL=<почта арбитра>
ADMIN_PASSWORD=<openssl rand -base64 18>
ENABLE_DEMO=true
```

Первый запуск и автообновление:

```bash
sh deploy/contour/update.sh --force
echo '* * * * * root BRANCH=main sh /opt/blizu/deploy/contour/update.sh >> /var/log/blizu-contour.log 2>&1' > /etc/cron.d/blizu-contour
```

## Проверка

- открыть https://89-125-58-64.sslip.io с телефона;
- журнал обновлений: `tail -f /var/log/blizu-contour.log`;
- состояние контейнеров: `docker compose -f docker-compose.yml -f deploy/contour/docker-compose.contour.yml ps`.

## Выключить автообновление

```bash
rm /etc/cron.d/blizu-contour
```
