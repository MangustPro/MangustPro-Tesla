#!/usr/bin/env bash
set -euo pipefail

NDK="/Users/bogdancis/Library/Android/sdk/ndk/27.2.12479018"
TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/darwin-x86_64/bin"
OUT_ARM64="/Users/bogdancis/Downloads/Tesla/android/app/src/main/jniLibs/arm64-v8a"
mkdir -p "$OUT_ARM64"

cd "$(dirname "$0")"
go mod tidy

echo "=== Cross-compiling libmangust_tesla.so for Android arm64-v8a ==="
CGO_ENABLED=1 \
GOOS=android \
GOARCH=arm64 \
CC="$TOOLCHAIN/aarch64-linux-android32-clang" \
CXX="$TOOLCHAIN/aarch64-linux-android32-clang++" \
go build -buildmode=c-shared -ldflags="-s -w -checklinkname=0" -o "$OUT_ARM64/libmangust_tesla.so" .

rm -f "$OUT_ARM64/libmangust_tesla.h"
ls -lh "$OUT_ARM64/libmangust_tesla.so"
