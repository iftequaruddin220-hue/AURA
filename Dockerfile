# Multi-stage production Dockerfile for AURA Analytics (Cloud Run / container deployments)
FROM oven/bun:1.4.5-alpine AS builder

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Prune devDependencies for minimal runtime image
RUN bun install --frozen-lockfile --production

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

# Create dedicated non-root user
RUN addgroup -S aura && adduser -S aura -G aura

COPY --from=builder --chown=aura:aura /app/package.json ./
COPY --from=builder --chown=aura:aura /app/node_modules ./node_modules
COPY --from=builder --chown=aura:aura /app/dist ./dist
COPY --from=builder --chown=aura:aura /app/drizzle ./drizzle

USER aura

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.cjs"]
