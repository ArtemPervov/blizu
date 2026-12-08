# Мобильный staging Blizu

Staging использует отдельный стек из того же `docker-compose.yml`. Ветка для тестирования первой итерации — `codex/mvp-foundation`.

## Подключение Portainer и Nginx Proxy Manager

1. Создайте отдельный HTTPS-адрес. В примере ниже используется `staging-blizu.drillcloud.ru`.
2. В Portainer создайте Git-стек `blizu-staging` из репозитория Blizu. Укажите `refs/heads/codex/mvp-foundation` и путь `docker-compose.yml`.
3. В переменных среды задайте отдельные имена, учётные данные арбитра и, при необходимости, оператора. Используйте демонстрационный том, чтобы проверять сделки на вымышленных данных.

| Переменная | Значение для примера |
|---|---|
| `APP_ORIGIN` | `https://staging-blizu.drillcloud.ru` |
| `BLIZU_STACK_NAME` | `blizu-staging` |
| `BLIZU_IMAGE_PREFIX` | `blizu-staging` |
| `BLIZU_DATA_VOLUME` | `blizu_staging_data` |
| `BLIZU_PROXY_ALIAS` | `blizu-staging-web` |
| `ENABLE_DEMO` | `true` |
| `VITE_RUSSIAN_ONLY` | `true` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Отдельные данные арбитра staging |
| `PROXY_NETWORK` | Общая внешняя сеть Nginx Proxy Manager. По умолчанию `proxy` |

4. В Nginx Proxy Manager направьте staging-домен на `http://blizu-staging-web:8080` и включите SSL. Для закрытого тестирования можно ограничить доступ через Access List.
5. Проверьте `/healthz` и `/api/health` на staging-домене. Первый путь проверяет веб-контейнер, второй — API.

База данных и загруженные фотографии находятся в `blizu_staging_data`. Git-стек передаёт `VITE_RUSSIAN_ONLY` в сборку. Для готового веб-образа задайте тот же флаг при `docker build --build-arg VITE_RUSSIAN_ONLY=true`.

## Автодеплой после проверок

Workflow `MVP staging` запускает тесты и production-сборку. Для автодеплоя включите GitOps webhook у staging-стека, добавьте его HTTPS URL в секрет окружения `staging` **`BLIZU_STAGING_WEBHOOK`**, затем задайте переменные репозитория `BLIZU_STAGING_ENABLED=true` и `BLIZU_STAGING_URL` с адресом тестового сайта. Webhook должен быть доступен с раннера GitHub Actions. Используйте настройки staging-стека для сборки образов из репозитория.

После успешных проверок workflow отправляет запрос на обновление только для последнего проверенного коммита ветки. Статус сборки и запуска контейнеров проверяйте в Portainer. Если в установленной редакции Portainer GitOps webhook недоступен, после зелёной проверки обновляйте staging через **Pull and redeploy**. Polling реагирует на любой новый коммит, поэтому на рабочей ветке он может обновить стек раньше завершения проверок.

Встроенные webhooks стеков относятся к Business Edition. Portainer предлагает бесплатную BE-лицензию для трёх узлов. Условия лицензирования и доступность функций смотрите в [документации webhooks](https://docs.portainer.io/user/docker/stacks/webhooks) и [предложении 3 nodes free](https://www.portainer.io/take-3).

Для текущего staging webhook включён у стека `blizu-staging` с ID `59`. Polling выключен. HTTPS-маршрут webhook настроен в NPMplus через `/data/custom_nginx/blizu-staging-webhook.conf`, подключённый из `server_proxy.conf`. Маршрут принимает POST на staging-домене. Полный адрес хранится в GitHub Environment `staging` как секрет `BLIZU_STAGING_WEBHOOK`. После вызова webhook workflow проверяет `/healthz` и `/api/health`.

После восстановления управления Portainer использует именованный том `portainer_recovered_data`. При последующих обновлениях контейнера сохраняйте подключение этого тома к `/data`.

## Проверка на телефоне

- Откройте staging по HTTPS. В Android Chrome выберите установку приложения. В iOS Safari используйте «Поделиться» и «На экран Домой».
- При потере сети загружается оболочка приложения с сообщением о подключении. Каталог, личный кабинет и операции требуют сети. Service worker сохраняет статические ресурсы сборки и обходит запросы к `/api`.
- При появлении новой версии выберите «Обновить», когда закончите взаимодействие с открытой формой.

## Каркас Capacitor

Сборка React в `dist` используется в `capacitor.config.ts` с идентификатором `ru.drillcloud.blizu`. Для проверки самого веб-приложения на устройстве можно указать `BLIZU_CAPACITOR_PREVIEW_URL` с HTTPS origin staging, установить пакет целевой платформы, выполнить `npx cap add` и `npx cap sync`. Эта переменная предназначена для сборок предпросмотра. Схема входа из системного браузера и нативная сессия относятся к этапу авторизации.

## Локализация

Общий интерфейс читает `src/locales/ru.json`, `en.json` и `me.json`. Для нового текста добавьте одинаковый ключ во все каталоги и используйте его через `useUiText()`. Тексты API, сохранённые в данных текущей версии, переводятся по исходному сообщению. Сборка с `VITE_RUSSIAN_ONLY=true` показывает русский и скрывает переключатели языка. При обычной сборке доступны все три локали.

`npm run check:i18n` проверяет отсутствие кириллических строк в исходниках UI, наличие ключей и совпадение подстановок в словарях. Проверка выполняется при каждой сборке, включая Docker и GitHub Actions. Значения существующих записей API определены в `shared/market-values.ts`, их подписи берутся из словарей. Сообщения HTTP-ошибок сервера читаются из русского словаря через `shared/ui-messages.ts`.
