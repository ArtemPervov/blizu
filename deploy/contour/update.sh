#!/bin/sh
# Автообновление своего контура: раз в минуту запускается из cron.
# Если в ветке BRANCH на GitHub появились новые коммиты — забирает их и пересобирает контейнеры.
# Ручной запуск с пересборкой без новых коммитов: sh deploy/contour/update.sh --force
set -eu

main() {
  cd "$(dirname "$0")/../.."
  branch="${BRANCH:-main}"

  # Не запускаться второй раз, пока идёт предыдущая сборка.
  exec 9>/tmp/blizu-contour-update.lock
  flock -n 9 || exit 0

  git fetch --quiet origin "$branch"
  if [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$branch")" ] && [ "${1:-}" != "--force" ]; then
    exit 0
  fi

  # Копия на сервере только для запуска: локальные правки в ней не храним (.env в git не входит).
  git checkout --quiet -B "$branch" "origin/$branch"
  echo "$(date -Is) deploy $branch $(git rev-parse --short HEAD)"
  docker compose -f docker-compose.yml -f deploy/contour/docker-compose.contour.yml up -d --build --remove-orphans
  echo "$(date -Is) done"
}

# Функция читается целиком до запуска, поэтому git checkout может безопасно заменить этот файл.
main "$@"
