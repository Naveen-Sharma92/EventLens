FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/sdk/package.json packages/sdk/package.json
RUN npm ci --no-audit --no-fund
COPY apps/api apps/api
COPY packages/sdk packages/sdk
RUN npm run build -w apps/api && npm prune --omit=dev
USER node
EXPOSE 3001
CMD ["node", "apps/api/dist/server.js"]
