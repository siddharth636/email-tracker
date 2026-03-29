FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# Create logs dir
RUN mkdir -p logs

# Credentials mounted at runtime via volume or env-injected secrets
RUN mkdir -p credentials

EXPOSE 3000

CMD ["node", "dist/index.js"]
