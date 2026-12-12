FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

FROM base AS deps
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/types/package.json packages/types/
COPY packages/shared/package.json packages/shared/
COPY database/package.json database/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile || pnpm install

FROM deps AS builder
COPY packages/types packages/types
COPY packages/shared packages/shared
COPY database database
COPY apps/api apps/api
RUN pnpm --filter @cmp/database prisma:generate
RUN pnpm --filter @cmp/types build
RUN pnpm --filter @cmp/shared build
RUN pnpm --filter @cmp/api build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S cmp && adduser -S cmp -G cmp
COPY --from=builder --chown=cmp:cmp /app/node_modules ./node_modules
COPY --from=builder --chown=cmp:cmp /app/packages ./packages
COPY --from=builder --chown=cmp:cmp /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=cmp:cmp /app/apps/api/package.json ./apps/api/package.json
USER cmp
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:4000/api/v1/health || exit 1
CMD ["node", "apps/api/dist/main.js"]
