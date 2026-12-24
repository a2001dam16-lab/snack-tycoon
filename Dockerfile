# 全台台味小吃大亨：遊戲＋家用伺服器
FROM node:22-alpine
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY server/*.mjs ./
COPY index.html sw.js /app/
# 容器裡要聽所有介面，隧道容器才連得到；對外只開給這台電腦（見 docker-compose.yml）
ENV HOST=0.0.0.0 PORT=8787 TRUST_PROXY=1 NODE_ENV=production
EXPOSE 8787
CMD ["node", "server.mjs"]
