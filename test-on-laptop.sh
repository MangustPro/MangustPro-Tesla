#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
ADB="/Users/bogdancis/Library/Android/sdk/platform-tools/adb"
APK="$ROOT_DIR/android/app/build/outputs/apk/debug/MangustPro.apk"

echo "=== MangustPro · Режим тестування на ноутбуці ==="

if [ -x "$ADB" ] && "$ADB" devices | grep -qE "\tdevice$"; then
  echo "✓ Знайдено Android-телефон по USB!"
  if [ -f "$APK" ]; then
    echo "→ Встановлюємо / оновлюємо MangustPro.apk на телефон..."
    "$ADB" install -r "$APK" || true
  fi
  echo "→ Прокидаємо порт 8080 (adb forward tcp:8080 tcp:8080)..."
  "$ADB" forward tcp:8080 tcp:8080
  echo "→ Відкрийте MangustPro на телефоні та натисніть «Почати трансляцію»."
  echo "→ Потім відкрийте в браузері ноутбука: http://127.0.0.1:8080"
  open "http://127.0.0.1:8080" 2>/dev/null || true
else
  echo "ℹ️ Android-телефон по USB не підключено — запускаємо локальний Web Player + Cloud сервер для тесту інтерфейсу!"
  echo "→ Відкрийте в браузері ноутбука: http://127.0.0.1:8787"
  open "http://127.0.0.1:8787" 2>/dev/null || true
  cd "$ROOT_DIR/cloud-server"
  [ -d node_modules ] || npm install --no-audit --no-fund
  node server.js
fi
