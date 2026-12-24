FROM node:22.22.3-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/i18n/package.json packages/i18n/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci --workspace=@safeher/shared --workspace=@safeher/i18n --workspace=@safeher/api

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/i18n packages/i18n
COPY apps/api apps/api

RUN npm run build:packages
RUN npm run prisma:generate --workspace=@safeher/api
RUN npm run build --workspace=@safeher/api

EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
