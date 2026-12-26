# MangustPro Cloud — Безкоштовний Android 14 у хмарі для Tesla та iPhone (0 грн/міс)

Повний 100% безкоштовний аналог Catsla Cloud: ви їздите в Tesla взагалі **без Android-телефона** (з iPhone або навіть без телефона), а в браузері Tesla просто відкриваєте:
`https://mangustpro.github.io/MangustPro-Tesla/`

---

## Крок 1. Створіть безкоштовний сервер на Oracle Cloud Always Free (5 хвилин)

1. Зареєструйтесь на [cloud.oracle.com](https://www.oracle.com/cloud/free/) *(картка потрібна лише для перевірки, тариф **Always Free** — 0 грн назавжди)*.
2. Натисніть **Compute → Instances → Create Instance**:
   - **Image:** `Ubuntu 22.04` або `Ubuntu 24.04`
   - **Shape:** оберіть **Ampere (`VM.Standard.A1.Flex`)** — виставте **4 OCPU** і **24 GB RAM** *(входить у Always Free!)*
   - **SSH Keys:** збережіть приватний ключ (`.key`) на комп’ютер.
3. У налаштуваннях мережі (**Virtual Cloud Network → Security Lists → Default Security List → Add Ingress Rules**) додайте 2 правила:
   - `UDP` порт `3478` (джерело `0.0.0.0/0`)
   - `UDP` порти `49152-65535` (джерело `0.0.0.0/0`) — для прямого WebRTC відеопотоку!

---

## Крок 2. Запустіть 1-командний інсталятор

Підключіться по SSH до вашого сервера Oracle (`ssh -i your.key ubuntu@<IP_СЕРВЕРА>`) та виконайте:

```bash
git clone https://github.com/MangustPro/MangustPro-Tesla.git
cd MangustPro-Tesla/cloud-android
sudo bash install-oracle-cloud.sh
```

Скрипт автоматично:
- поставить Docker + модуль ядра `binder_linux`;
- запустить **Android 14 ARM64 (Redroid)** і власний **TURN-сервер (`coturn`)**;
- завантажить свіжий **`MangustPro.apk`** з GitHub і запустить службу трансляції.

---

## Крок 3. Підключіть Tesla або ноутбук (1 команда)

1. Відкрийте у браузері Tesla `https://mangustpro.github.io/MangustPro-Tesla/` — на екрані з’явиться **6-значний код** (наприклад `482 910`).
2. Виконайте в терміналі сервера:

```bash
bash pair-tesla.sh 482910
```

Через 2–3 секунди браузер Tesla запам’ятає ваш хмарний Android назавжди!

## Крок 4. Встановіть Waze, YouTube, Spotify, Telegram

```bash
bash install-apps.sh
```

Після цього прямо на екрані Tesla відкрийте **Aurora Store** та встановіть усі потрібні додатки (Waze, YouTube, Spotify, Telegram, Google Maps) в 1 тап.
