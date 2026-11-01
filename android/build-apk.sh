#!/usr/bin/env bash
# ============================================================
# 今日打卡 · 安卓安装包构建脚本
#
#   用法：bash android/build-apk.sh
#   产物：android/dist/daily-checkin.apk
#
# 为什么不用 Gradle：这台机器的 maven.google.com 被挡，
# 拿不到 AGP / androidx。这里只用 aapt2 + javac + d8 + apksigner，
# 全在 Android SDK 本地，不联外网拉依赖。
#
# 依赖（一次性）：JDK 17+、SDK platforms;android-34 build-tools;34.0.0
# ============================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PROJ="$(cd "$HERE/.." && pwd)"
SDK="${ANDROID_SDK:-$HOME/AppData/Local/Android/Sdk}"
BT="$SDK/build-tools/34.0.0"
AJ="$SDK/platforms/android-34/android.jar"

# 后面要给 d8/apksigner 这些 Windows 程序传路径。
# 传 /c/Users/... 会被当成 \c\Users\... 直接报错，所以统一 cd 进来用相对路径。
cd "$HERE"
OUT="build"
DIST="dist"

# 版本号跟网页 badge 保持一致
VERSION_NAME="1.8.0"
VERSION_CODE="1"

[ -f "$AJ" ] || { echo "✗ 找不到 android.jar：$AJ"; exit 1; }

echo "[1/6] 同步网页资源 → assets"
rm -rf "$HERE/app/assets/www"
mkdir -p "$HERE/app/assets/www"
for f in index.html app.js plan.js style.css manifest.json icon-180.png icon-192.png icon-512.png; do
  [ -f "$PROJ/$f" ] || { echo "✗ 缺文件：$PROJ/$f"; exit 1; }
  cp "$PROJ/$f" "$HERE/app/assets/www/$f"
done

echo "[2/6] 编译资源"
rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"
"$BT/aapt2.exe" compile --dir "$HERE/app/res" -o "$OUT/res.zip"

echo "[3/6] 链接资源与清单"
"$BT/aapt2.exe" link -o "$OUT/base.apk" -I "$AJ" \
  --manifest "$HERE/app/AndroidManifest.xml" \
  -R "$OUT/res.zip" \
  --java "$OUT/gen" \
  --auto-add-overlay \
  --min-sdk-version 21 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"

echo "[4/6] 编译 Java → dex"
javac -J-Duser.language=en -encoding UTF-8 --release 11 -classpath "$AJ" \
  -d "$OUT/classes" \
  "$OUT/gen/com/oldysy/daily/R.java" \
  "$HERE"/app/src/com/oldysy/daily/*.java
MSYS_NO_PATHCONV=1 "$BT/d8.bat" --lib "$(cygpath -w "$AJ")" --min-api 21 \
  --output "$OUT/dex" "$OUT"/classes/com/oldysy/daily/*.class

echo "[5/6] 封装 assets + dex"
# 注意：不能用 aapt2 的 -A 参数。它在 Windows 上会把 assets 路径写成
# 反斜杠塞进 zip 的 local header，中央目录却是正斜杠，结果整包坏掉
# （zipalign 报 header mismatch，设备上直接装不上）。
python - "$OUT" "$HERE/app/assets" <<'PY'
import os, sys, zipfile

out, assets_root = sys.argv[1], sys.argv[2]
src, dst = os.path.join(out, 'base.apk'), os.path.join(out, 'merged.apk')
STAMP = (2026, 11, 1, 0, 0, 0)

with zipfile.ZipFile(src) as zi, zipfile.ZipFile(dst, 'w') as zo:
    for item in zi.infolist():
        data = zi.read(item.filename)
        info = zipfile.ZipInfo(item.filename, date_time=item.date_time)
        info.external_attr = item.external_attr
        info.compress_type = item.compress_type
        zo.writestr(info, data)

    n = 0
    for dirpath, _, files in os.walk(assets_root):
        for name in sorted(files):
            full = os.path.join(dirpath, name)
            arc = 'assets/' + os.path.relpath(full, assets_root).replace(os.sep, '/')
            info = zipfile.ZipInfo(arc, date_time=STAMP)
            info.compress_type = zipfile.ZIP_STORED if name.endswith('.png') else zipfile.ZIP_DEFLATED
            with open(full, 'rb') as f:
                zo.writestr(info, f.read())
            n += 1

    info = zipfile.ZipInfo('classes.dex', date_time=STAMP)
    info.compress_type = zipfile.ZIP_DEFLATED
    with open(os.path.join(out, 'dex', 'classes.dex'), 'rb') as f:
        zo.writestr(info, f.read())

print('     assets %d 个 + classes.dex 已装入' % n)
PY

echo "[6/6] 对齐 + 签名"
"$BT/zipalign.exe" -f -p 4 "$OUT/merged.apk" "$OUT/aligned.apk"
mkdir -p "$DIST"
MSYS_NO_PATHCONV=1 "$BT/apksigner.bat" sign \
  --ks daily-release.keystore --ks-pass pass:daily2026 \
  --ks-key-alias daily \
  --out "$DIST/daily-checkin.apk" "$OUT/aligned.apk" 2>&1 | grep -v "^WARNING" || true

MSYS_NO_PATHCONV=1 "$BT/apksigner.bat" verify "$DIST/daily-checkin.apk" 2>&1 | grep -v "^WARNING" || true
echo "✓ 完成：$DIST/daily-checkin.apk  $(du -h "$DIST/daily-checkin.apk" | cut -f1)"
