# M Projects 正式環境映像（Fly.io 或任何能跑 Docker 的主機）
# 資料（SQLite 資料庫、附件）放在 /data，請掛載永久磁碟。

FROM node:22-bookworm-slim AS base
# Prisma 引擎需要 OpenSSL
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- 安裝套件 ----
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---- Prisma CLI（啟動時同步資料表用）：單獨安裝，版本與 package-lock 相同，不把整包開發套件放進映像 ----
FROM base AS prisma-cli
COPY --from=deps /app/node_modules/prisma/package.json /tmp/prisma-package.json
COPY package.json /tmp/app-package.json
# overrides 與主專案相同（修補 Prisma CLI 相依套件的已知弱點）
RUN mkdir /prisma-cli && cd /prisma-cli && \
    node -e "require('fs').writeFileSync('package.json', JSON.stringify({private:true, overrides: require('/tmp/app-package.json').overrides}))" && \
    npm install --omit=dev --no-audit --no-fund "prisma@$(node -p "require('/tmp/prisma-package.json').version")"

# ---- 建置 ----
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# 建置時只需要一個佔位資料庫網址（不會連線）
RUN DATABASE_URL="file:/tmp/build.db" npx prisma generate && DATABASE_URL="file:/tmp/build.db" npm run build

# ---- 執行 ----
FROM base AS runner
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL=file:/data/app.db \
    UPLOAD_DIR=/data/uploads
COPY --from=prisma-cli /prisma-cli /prisma-cli
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY docker-entrypoint.sh ./
COPY scripts ./scripts
# Windows 的 Git 預設會把文字檔換成 CRLF，shell 腳本帶 CR 會變成 "not found" 而一直重啟：這裡一律去掉
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh
RUN mkdir -p /data && chown -R node:node /data /app
# 以 root 啟動 entrypoint：修正永久磁碟的擁有者後，立刻降成 node 使用者執行伺服器
EXPOSE 3000
CMD ["./docker-entrypoint.sh"]
