#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [ ! -f .env ]; then
  echo "Спочатку запустіть налаштування сервера: sudo bash ${SCRIPT_DIR}/setup-oracle-host.sh"
  exit 1
fi

# shellcheck disable=SC1091
source .env
USERS_DIR="${SCRIPT_DIR}/users"
CACHE_DIR="${SCRIPT_DIR}/cache"
mkdir -p "$USERS_DIR" "$CACHE_DIR"

usage() {
  cat <<EOF
MangustPro Multi-User Cloud Manager (Oracle Cloud Always Free / Linux ARM64)

Команди:
  add <name>             Створити та запустити окремий Android 14 для користувача (напр. bogdan, andriy)
  pair <name> <6-цифр>   Підключити браузер Tesla / ноутбука користувача за 6-значним кодом
  list                   Показати всіх користувачів, порти та споживання RAM/CPU
  update-all             Оновити MangustPro.apk до останньої версії у ВСІХ користувачів
  stop <name>            Зупинити контейнер користувача (дані зберігаються)
  start <name>           Запустити контейнер користувача
  restart <name>         Перезапустити контейнер користувача
  remove <name>          Видалити контейнер і дані користувача
EOF
}

sanitize_name() {
  local raw="${1:-}"
  local clean
  clean=$(echo "$raw" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_-]//g')
  if [ -z "$clean" ]; then
    echo "Некоректне ім’я користувача (використовуйте латинські літери/цифри, напр. bogdan)." >&2
    exit 1
  fi
  echo "$clean"
}

next_free_port() {
  local port=5551
  while true; do
    if ! grep -rq "^ADB_PORT=${port}$" "$USERS_DIR"/*/user.env 2>/dev/null; then
      echo "$port"
      return
    fi
    port=$((port + 1))
  done
}

wait_for_boot() {
  local port="$1"
  for _ in $(seq 1 60); do
    adb connect "127.0.0.1:${port}" >/dev/null 2>&1 || true
    local boot
    boot=$(adb -s "127.0.0.1:${port}" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)
    if [ "$boot" = "1" ]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

configure_container() {
  local name="$1"
  local port="$2"
  local turn_url="turn:${TURN_USER}:${TURN_PASS}@${PUBLIC_IP}:3478"

  adb connect "127.0.0.1:${port}" >/dev/null 2>&1 || true
  adb -s "127.0.0.1:${port}" install -r -g "${CACHE_DIR}/MangustPro.apk"
  if [ -f "${CACHE_DIR}/AuroraStore.apk" ]; then
    adb -s "127.0.0.1:${port}" install -r -g "${CACHE_DIR}/AuroraStore.apk" >/dev/null 2>&1 || true
  fi

  adb -s "127.0.0.1:${port}" shell pm grant pro.mangust.tesla android.permission.WRITE_SECURE_SETTINGS || true
  adb -s "127.0.0.1:${port}" shell settings put global enable_freeform_support 1 || true
  adb -s "127.0.0.1:${port}" shell settings put global force_resizable_activities 1 || true
  adb -s "127.0.0.1:${port}" shell settings put global adb_enabled 1 || true

  # Inject TURN relay credentials + auto-start StreamingService inside container
  adb -s "127.0.0.1:${port}" shell am start -a android.intent.action.VIEW \
    -d "mangustpro://config?turn=${turn_url}&autostart=1" pro.mangust.tesla >/dev/null 2>&1 || true
  sleep 1
  adb -s "127.0.0.1:${port}" shell am start-foreground-service \
    -n pro.mangust.tesla/.stream.StreamingService -a pro.mangust.tesla.START_STREAM >/dev/null 2>&1 || true
}

cmd="${1:-}"
case "$cmd" in
  add)
    NAME=$(sanitize_name "${2:-}")
    UDIR="${USERS_DIR}/${NAME}"
    CNAME="mangust-${NAME}"
    if [ -f "${UDIR}/user.env" ]; then
      echo "Користувач '${NAME}' уже існує! Для спарення: sudo bash $0 pair ${NAME} <6-цифр>"
      exit 1
    fi

    if [ ! -f "${CACHE_DIR}/MangustPro.apk" ]; then
      curl -fL "https://github.com/MangustPro/MangustPro-Tesla/releases/latest/download/MangustPro.apk" -o "${CACHE_DIR}/MangustPro.apk"
    fi

    PORT=$(next_free_port)
    mkdir -p "${UDIR}/data"
    cat > "${UDIR}/user.env" <<EOF
USER_NAME=${NAME}
CONTAINER_NAME=${CNAME}
ADB_PORT=${PORT}
CREATED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

    echo "[1/3] Запуск ізольованого Android 14 для '${NAME}' (ADB 127.0.0.1:${PORT}, RAM limit 4GB)..."
    docker rm -f "$CNAME" >/dev/null 2>&1 || true
    docker run -d \
      --name "$CNAME" \
      --hostname "$CNAME" \
      --network mangust-net \
      --restart unless-stopped \
      --privileged \
      --memory="4g" \
      --cpus="2.0" \
      -p "127.0.0.1:${PORT}:5555" \
      -v "${UDIR}/data:/data" \
      redroid/redroid:14.0.0-latest \
      androidboot.redroid_width=1280 \
      androidboot.redroid_height=720 \
      androidboot.redroid_dpi=200 \
      androidboot.redroid_fps=60 \
      androidboot.redroid_gpu_mode=guest \
      "ro.product.model=MangustPro (${NAME})" \
      ro.product.manufacturer=MangustPro \
      ro.secure=0 \
      ro.adb.secure=0

    echo "[2/3] Очікування завантаження Android 14 для '${NAME}'..."
    wait_for_boot "$PORT"

    echo "[3/3] Встановлення MangustPro + Aurora Store + налаштування TURN..."
    configure_container "$NAME" "$PORT"

    echo ""
    echo "=================================================================="
    echo "  Готово! Хмарний Android 14 для '${NAME}' запущено!"
    echo "  Нехай '${NAME}' відкриє у Tesla: https://mangustpro.github.io/MangustPro-Tesla/"
    echo "  і продиктує 6 цифр, а ти виконай:"
    echo "      sudo bash $0 pair ${NAME} <6-цифр>"
    echo "=================================================================="
    ;;

  pair)
    NAME=$(sanitize_name "${2:-}")
    CODE="${3:-}"
    CODE="${CODE//[^0-9]/}"
    UDIR="${USERS_DIR}/${NAME}"
    if [ ! -f "${UDIR}/user.env" ]; then
      echo "Користувача '${NAME}' не знайдено. Спершу створіть: sudo bash $0 add ${NAME}"
      exit 1
    fi
    if [ "${#CODE}" -ne 6 ]; then
      echo "Вкажіть рівно 6 цифр коду з браузера Tesla: sudo bash $0 pair ${NAME} 482910"
      exit 1
    fi
    # shellcheck disable=SC1091
    source "${UDIR}/user.env"
    adb connect "127.0.0.1:${ADB_PORT}" >/dev/null 2>&1 || true
    adb -s "127.0.0.1:${ADB_PORT}" shell am start-foreground-service \
      -n pro.mangust.tesla/.stream.StreamingService -a pro.mangust.tesla.START_STREAM >/dev/null 2>&1 || true
    sleep 1
    adb -s "127.0.0.1:${ADB_PORT}" shell am start -a android.intent.action.VIEW \
      -d "mangustpro://pair?code=${CODE}" pro.mangust.tesla
    echo "Код ${CODE} надіслано в Android '${NAME}'! Через 2–3 секунди Tesla підключиться автоматично."
    ;;

  list)
    printf "%-14s %-12s %-10s %-24s\n" "КОРИСТУВАЧ" "СТАТУС" "ADB ПОРТ" "РЕСУРСИ (CPU / RAM)"
    printf "%-14s %-12s %-10s %-24s\n" "----------" "------" "--------" "-------------------"
    shopt -s nullglob
    for f in "$USERS_DIR"/*/user.env; do
      # shellcheck disable=SC1090
      source "$f"
      STATE=$(docker inspect -f '{{.State.Status}}' "$CONTAINER_NAME" 2>/dev/null || echo "missing")
      STATS="—"
      if [ "$STATE" = "running" ]; then
        STATS=$(docker stats --no-stream --format "{{.CPUPerc}} / {{.MemUsage}}" "$CONTAINER_NAME" 2>/dev/null || echo "—")
      fi
      printf "%-14s %-12s %-10s %-24s\n" "$USER_NAME" "$STATE" "$ADB_PORT" "$STATS"
    done
    ;;

  update-all)
    echo "Завантаження найсвіжішого MangustPro.apk з GitHub Releases..."
    curl -fL "https://github.com/MangustPro/MangustPro-Tesla/releases/latest/download/MangustPro.apk" -o "${CACHE_DIR}/MangustPro.apk"
    shopt -s nullglob
    for f in "$USERS_DIR"/*/user.env; do
      # shellcheck disable=SC1090
      source "$f"
      echo "→ Оновлення '${USER_NAME}' (127.0.0.1:${ADB_PORT})..."
      configure_container "$USER_NAME" "$ADB_PORT"
    done
    echo "Усіх користувачів оновлено!"
    ;;

  stop|start|restart)
    NAME=$(sanitize_name "${2:-}")
    UDIR="${USERS_DIR}/${NAME}"
    # shellcheck disable=SC1091
    source "${UDIR}/user.env"
    docker "$cmd" "$CONTAINER_NAME"
    if [ "$cmd" != "stop" ]; then
      wait_for_boot "$ADB_PORT"
      configure_container "$NAME" "$ADB_PORT"
    fi
    echo "Готово: ${cmd} ${NAME}"
    ;;

  remove)
    NAME=$(sanitize_name "${2:-}")
    UDIR="${USERS_DIR}/${NAME}"
    if [ -f "${UDIR}/user.env" ]; then
      # shellcheck disable=SC1091
      source "${UDIR}/user.env"
      adb disconnect "127.0.0.1:${ADB_PORT}" >/dev/null 2>&1 || true
      docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
      rm -rf "$UDIR"
      echo "Користувача '${NAME}' і його дані видалено."
    else
      echo "Користувача '${NAME}' не знайдено."
    fi
    ;;

  *)
    usage
    exit 1
    ;;
esac
