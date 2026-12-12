FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

FROM base AS builder
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/ packages/
COPY apps/admin/ apps/admin/
RUN pnpm install --no-frozen-lockfile
ENV NEXT_OUTPUT_STANDALONE=true
RUN pnpm --filter @cmp/types build && pnpm --filter @cmp/shared build && pnpm --filter @cmp/ui build && pnpm --filter @cmp/admin build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/admin/.next/standalone ./
COPY --from=builder /app/apps/admin/.next/static ./apps/admin/.next/static
EXPOSE 3001
CMD ["node", "apps/admin/server.js"]
