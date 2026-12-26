#!/usr/bin/env bash
set -euo pipefail

CODE="${1:-}"
CODE="${CODE//[^0-9]/}"
if [ "${#CODE}" -ne 6 ]; then
  echo "Використання: bash $0 <6-значний-код-з-браузера-Tesla>"
  echo "Наприклад:    bash $0 482910"
  exit 1
fi

adb connect 127.0.0.1:5555 >/dev/null 2>&1 || true
adb -s 127.0.0.1:5555 shell am start-foreground-service -n pro.mangust.tesla/.stream.StreamingService -a pro.mangust.tesla.START_STREAM >/dev/null 2>&1 || true
sleep 1
adb -s 127.0.0.1:5555 shell am start -a android.intent.action.VIEW -d "mangustpro://pair?code=${CODE}" pro.mangust.tesla
echo "Код ${CODE} передано у хмарний MangustPro! Через 2–3 секунди браузер Tesla підключиться автоматично."
