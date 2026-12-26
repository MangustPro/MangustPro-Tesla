#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo "  MangustPro Cloud — Oracle Cloud Always Free (ARM64) Setup"
echo "  100% Free Personal Cloud Android 14 for Tesla & iPhone!"
echo "============================================================"

if [ "$(id -u)" -ne 0 ]; then
  echo "Запустіть із sudo: sudo bash $0"
  exit 1
fi

ARCH=$(uname -m)
echo "[1/7] Архітектура: $ARCH"

echo "[2/7] Встановлення Docker, ADB та модулів ядра Android (binder_linux)..."
apt-get update -qq
apt-get install -y -qq curl ca-certificates android-tools-adb docker.io docker-compose-v2 "linux-modules-extra-$(uname -r)" || true
systemctl enable --now docker

# Load binder_linux kernel module required by Redroid Android 14
modprobe binder_linux devices="binder,hwbinder,vndbinder" || true
if ! grep -q "binder_linux" /etc/modules-load.d/redroid.conf 2>/dev/null; then
  echo "binder_linux" > /etc/modules-load.d/redroid.conf
  echo 'options binder_linux devices="binder,hwbinder,vndbinder"' > /etc/modprobe.d/redroid.conf
fi

echo "[3/7] Відкриття портів WebRTC / TURN у брандмауері сервера..."
if command -v iptables >/dev/null 2>&1; then
  iptables -I INPUT -p udp --dport 3478 -j ACCEPT || true
  iptables -I INPUT -p tcp --dport 3478 -j ACCEPT || true
  iptables -I INPUT -p udp --dport 49152:65535 -j ACCEPT || true
fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "active"; then
  ufw allow 3478/udp || true
  ufw allow 3478/tcp || true
  ufw allow 49152:65535/udp || true
fi

echo "[4/7] Налаштування публічної IP-адреси та TURN-доступу..."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PUBLIC_IP=$(curl -s4 --max-time 6 https://api.ipify.org || hostname -I | awk '{print $1}')
TURN_USER="mangust"
TURN_PASS=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')

cat > .env <<EOF
PUBLIC_IP=${PUBLIC_IP}
TURN_USER=${TURN_USER}
TURN_PASS=${TURN_PASS}
EOF
chmod 600 .env
echo "Публічна IP сервера: $PUBLIC_IP"

echo "[5/7] Запуск хмарного Android 14 (Redroid) + TURN..."
docker compose up -d

echo "[6/7] Очікування завантаження Android 14..."
for i in $(seq 1 60); do
  adb connect 127.0.0.1:5555 >/dev/null 2>&1 || true
  BOOT=$(adb -s 127.0.0.1:5555 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)
  if [ "$BOOT" = "1" ]; then
    echo "Android 14 завантажено!"
    break
  fi
  sleep 2
done

echo "[7/7] Завантаження та встановлення свіжого MangustPro.apk з GitHub..."
curl -fL "https://github.com/MangustPro/MangustPro-Tesla/releases/latest/download/MangustPro.apk" -o /tmp/MangustPro.apk
adb -s 127.0.0.1:5555 install -r -g /tmp/MangustPro.apk

# Grant privileged settings & enable Multi-Window / Freeform & persistent local ADB
adb -s 127.0.0.1:5555 shell pm grant pro.mangust.tesla android.permission.WRITE_SECURE_SETTINGS || true
adb -s 127.0.0.1:5555 shell settings put global enable_freeform_support 1 || true
adb -s 127.0.0.1:5555 shell settings put global force_resizable_activities 1 || true
adb -s 127.0.0.1:5555 shell settings put global adb_enabled 1 || true

# Start MangustPro Foreground StreamingService automatically
adb -s 127.0.0.1:5555 shell am start-foreground-service -n pro.mangust.tesla/.stream.StreamingService -a pro.mangust.tesla.START_STREAM || true

echo ""
echo "============================================================"
echo "  ГОТОВО! Твій безкоштовний MangustPro Cloud Android 14 запущено!"
echo "============================================================"
echo ""
echo "Тепер:"
echo "  1. Відкрий у браузері Tesla (або на ноутбуці): https://mangustpro.github.io/MangustPro-Tesla/"
echo "  2. Побачиш 6-значний код (наприклад 482 910)."
echo "  3. Введи тут у терміналі:"
echo "       bash ${SCRIPT_DIR}/pair-tesla.sh 482910"
echo ""
echo "  4. Для встановлення Waze, YouTube, Spotify, Telegram скачай Aurora Store:"
echo "       bash ${SCRIPT_DIR}/install-apps.sh"
echo "============================================================"
