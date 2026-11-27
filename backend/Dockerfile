# ============================================================================
# STAGE 1: BUILD NESTJS & PRISMA CLIENT
# ============================================================================
FROM node:20-alpine AS builder

RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci
RUN npx prisma generate

COPY . .
RUN npm run build

# ============================================================================
# STAGE 2: PRODUCTION RUNTIME
# ============================================================================
FROM node:20-alpine AS runner

RUN apk add --no-cache openssl tzdata

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist

EXPOSE 3000

# Tự động đồng bộ schema Prisma vào MySQL rồi khởi chạy NestJS server
CMD ["sh", "-c", "npx prisma db push --skip-generate --accept-data-loss && node dist/main"]
