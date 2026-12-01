#!/bin/sh
# 容器啟動：先同步資料表結構，再啟動伺服器。
set -e

# Fly.io 等平台新建的永久磁碟屬於 root：先用 root 設定擁有者，再降成 node 使用者執行
if [ "$(id -u)" = "0" ]; then
  mkdir -p /data "${UPLOAD_DIR:-/data/uploads}"
  chown node:node /data "${UPLOAD_DIR:-/data/uploads}"
  [ -f /data/app.db ] && chown node:node /data/app.db*
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

mkdir -p "${UPLOAD_DIR:-/data/uploads}"
# db push 遇到會刪資料的變更會失敗（不加 --accept-data-loss），避免誤刪正式資料
node /prisma-cli/node_modules/prisma/build/index.js db push --skip-generate --schema ./prisma/schema.prisma
exec node server.js
