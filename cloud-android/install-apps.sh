#!/usr/bin/env bash
set -euo pipefail

adb connect 127.0.0.1:5555 >/dev/null 2>&1 || true
echo "Встановлення Aurora Store (безкоштовний магазин Google Play без сертифікації)..."
AURORA_URL="https://f-droid.org/repo/com.aurora.store_63.apk"
curl -fL "$AURORA_URL" -o /tmp/AuroraStore.apk || curl -fL "https://files.auroraoss.com/AuroraStore/Stable/AuroraStore-4.6.2.apk" -o /tmp/AuroraStore.apk
adb -s 127.0.0.1:5555 install -r -g /tmp/AuroraStore.apk
echo "Готово! Тепер відкрий Aurora Store прямо на екрані Tesla через MangustPro та встанови Waze, YouTube, Spotify, Telegram в 1 клік!"
