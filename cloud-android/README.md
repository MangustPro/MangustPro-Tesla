# MangustPro Multi-User Cloud — Oracle Cloud Always Free (1–6 друзів за 0 грн/міс!)

Повноцінна мультикористувацька платформа для Tesla та iPhone (повний безкоштовний аналог **Catsla Cloud** для тебе й друзів):
- Кожен друг отримує **власний повністю ізольований Android 14 ARM64** (свої Waze, YouTube, Spotify, Telegram, свої дані й свій код входу).
- Працює на **одній безкоштовній VM Oracle Cloud Always Free** (4 ARM64 ядра Ampere A1 + 24 ГБ RAM + 200 ГБ диска + 10 ТБ трафіку/міс = **0 грн назавжди**).
- Вбудований спільний **TURN-сервер (`coturn`)** на публічному IP сервера — пробиває будь-який 4G NAT у Tesla по всій Україні та Європі!

---

## Крок 1. Створи безкоштовну VM в Oracle Cloud Always Free (5 хвилин)

1. Зареєструйся на [cloud.oracle.com/cloud/free](https://www.oracle.com/cloud/free/) *(картка потрібна лише для верифікації, на Always Free гроші не списує)*.
2. **Compute → Instances → Create Instance**:
   - **Image:** `Ubuntu 22.04` або `Ubuntu 24.04`
   - **Shape:** **Ampere (`VM.Standard.A1.Flex`)** → вистав **4 OCPU** і **24 GB RAM** *(Always Free!)*
   - **Boot volume:** `150–200 GB` *(Always Free до 200 GB)*
   - **SSH Keys:** збережи приватний `.key` файл.
3. Відкрий порти у **Virtual Cloud Network → Security Lists → Default Security List → Add Ingress Rules**:
   - `UDP` порт `3478` (`0.0.0.0/0`)
   - `TCP` порт `3478` (`0.0.0.0/0`)
   - `UDP` порти `49152-49552` (`0.0.0.0/0`)

---

## Крок 2. Одноразове налаштування сервера (1 команда)

Підключись по SSH (`ssh -i your.key ubuntu@<IP_СЕРВЕРА>`) і виконай:

```bash
git clone https://github.com/MangustPro/MangustPro-Tesla.git
cd MangustPro-Tesla/cloud-android
sudo bash setup-oracle-host.sh
```

Скрипт сам поставить Docker, `binder_linux`, налаштує брандмауер, підніме спільний `coturn` і завантажить Android 14 + `MangustPro.apk` + `Aurora Store`.

---

## Крок 3. Додай себе і друзів!

```bash
sudo bash manage-users.sh add bogdan
sudo bash manage-users.sh add andriy
sudo bash manage-users.sh add dmytro
```

Кожен користувач отримує свій контейнер (`mangust-bogdan`, `mangust-andriy`, ...) із лімітом 4 ГБ RAM і власним ізольованим диском.

---

## Крок 4. Підключи Tesla кожного друга (10 секунд)

1. Друг відкриває у браузері Tesla: `https://mangustpro.github.io/MangustPro-Tesla/` і бачить **6-значний код** (наприклад `482 910`).
2. Ти виконуєш на сервері:

```bash
sudo bash manage-users.sh pair andriy 482910
```

Через 2 секунди Tesla друга підключається й запам’ятовує його персональний хмарний Android назавжди! Усередині вже стоїть **Aurora Store**, з якого друг сам ставить Waze, YouTube, Spotify, Telegram прямо з екрана Tesla.

---

## Корисні команди керування

```bash
# Подивитися всіх друзів та споживання RAM/CPU:
sudo bash manage-users.sh list

# Оновити MangustPro.apk до останньої версії у ВСІХ друзів одразу:
sudo bash manage-users.sh update-all

# Зупинити / запустити / видалити друга:
sudo bash manage-users.sh stop andriy
sudo bash manage-users.sh start andriy
sudo bash manage-users.sh remove andriy
```
