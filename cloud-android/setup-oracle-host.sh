#!/usr/bin/env bash
set -euo pipefail

echo "=================================================================="
echo "  MangustPro Multi-User Cloud — Oracle Cloud Always Free (ARM64)"
echo "  Підтримує 1–6 ізольованих Android 14 на одній безкоштовній VM!"
echo "=================================================================="

if [ "$(id -u)" -ne 0 ]; then
  echo "Запустіть із sudo: sudo bash $0"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "[1/6] Архітектура: $(uname -m) | CPU: $(nproc) | RAM: $(free -h | awk '/Mem:/{print $2}')"

echo "[2/6] Встановлення Docker, ADB та модуля ядра binder_linux (Redroid Android 14)..."
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates android-tools-adb docker.io docker-compose-v2 "linux-modules-extra-$(uname -r)" || true
systemctl enable --now docker

modprobe binder_linux devices="binder,hwbinder,vndbinder" || true
cat > /etc/modules-load.d/redroid.conf <<EOF
binder_linux
EOF
cat > /etc/modprobe.d/redroid.conf <<EOF
options binder_linux devices="binder,hwbinder,vndbinder"
EOF

echo "[3/6] Відкриття портів WebRTC / TURN (3478 + 49152-49552/udp)..."
if command -v iptables >/dev/null 2>&1; then
  iptables -C INPUT -p udp --dport 3478 -j ACCEPT 2>/dev/null || iptables -I INPUT -p udp --dport 3478 -j ACCEPT
  iptables -C INPUT -p tcp --dport 3478 -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport 3478 -j ACCEPT
  iptables -C INPUT -p udp --dport 49152:49552 -j ACCEPT 2>/dev/null || iptables -I INPUT -p udp --dport 49152:49552 -j ACCEPT
  iptables-save > /etc/iptables/rules.v4 2>/dev/null || true
fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "active"; then
  ufw allow 3478/udp || true
  ufw allow 3478/tcp || true
  ufw allow 49152:49552/udp || true
fi

echo "[4/6] Створення .env із білою IP сервера та TURN-ключами..."
PUBLIC_IP=$(curl -s4 --max-time 6 https://api.ipify.org || hostname -I | awk '{print $1}')
if [ -f .env ]; then
  echo "Знайдено існуючий .env — зберігаємо поточні TURN-ключі (оновлюємо PUBLIC_IP=$PUBLIC_IP)."
  sed -i "s/^PUBLIC_IP=.*/PUBLIC_IP=${PUBLIC_IP}/" .env
else
  TURN_USER="mangust"
  TURN_PASS=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')
  cat > .env <<EOF
PUBLIC_IP=${PUBLIC_IP}
TURN_USER=${TURN_USER}
TURN_PASS=${TURN_PASS}
EOF
  chmod 600 .env
fi

echo "[5/6] Запуск спільного TURN-сервера (coturn) та Docker-мережі mangust-net..."
docker network inspect mangust-net >/dev/null 2>&1 || docker network create mangust-net
docker compose up -d

echo "[6/6] Попереднє завантаження образу Android 14 (Redroid) та свіжого MangustPro.apk..."
mkdir -p cache users
docker pull redroid/redroid:14.0.0-latest
curl -fL "https://github.com/MangustPro/MangustPro-Tesla/releases/latest/download/MangustPro.apk" -o cache/MangustPro.apk
curl -fL "https://f-droid.org/repo/com.aurora.store_63.apk" -o cache/AuroraStore.apk 2>/dev/null || true

echo ""
echo "=================================================================="
echo "  СЕРВЕР ГОТОВИЙ! (Публічна IP: ${PUBLIC_IP})"
echo "=================================================================="
echo ""
echo "Тепер додай себе і друзів (кожному окремий ізольований Android 14):"
echo "  sudo bash ${SCRIPT_DIR}/manage-users.sh add bogdan"
echo "  sudo bash ${SCRIPT_DIR}/manage-users.sh add friend1"
echo "  sudo bash ${SCRIPT_DIR}/manage-users.sh add friend2"
echo ""
echo "Підключення Tesla друга (код із https://mangustpro.github.io/MangustPro-Tesla/):"
echo "  sudo bash ${SCRIPT_DIR}/manage-users.sh pair bogdan 482910"
echo ""
echo "Список усіх друзів та споживання RAM/CPU:"
echo "  sudo bash ${SCRIPT_DIR}/manage-users.sh list"
echo "=================================================================="
