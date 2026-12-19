# Used only by Fly.io to build the app on its servers; you don't need Docker locally.
# One image holds the API and the built web app; the API serves both.
FROM node:22-slim
ENV CI=true
RUN npm install -g pnpm@9.15.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
ENV NODE_ENV=production PORT=8080 WEB_DIST=/app/apps/web/dist
WORKDIR /app/apps/api
EXPOSE 8080
CMD ["node", "dist/server.js"]
