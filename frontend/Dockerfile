# ============================================================================
# STAGE 1: BUILD REACT + VITE FRONTEND
# ============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Nhận đường dẫn API tương đối (/api/v1) để Nginx reverse-proxy nội bộ sang container backend
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

RUN npm run build

# ============================================================================
# STAGE 2: SERVE VỚI NGINX + REVERSE PROXY /api/v1 & SSE REALTIME
# ============================================================================
FROM nginx:1.27-alpine AS runner

RUN apk add --no-cache tzdata

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
