# App only, replay mode by default. The LLM stays on Kaggle and is never put in this image.
FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Baked into prerendered pages, so it is a build argument and not a runtime variable.
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
RUN NEXT_PUBLIC_SITE_URL="$NEXT_PUBLIC_SITE_URL" DOCKER_BUILD=1 pnpm build

FROM base AS run
# Without Upstash the passcode and MCP routes refuse requests, same as on Vercel.
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 RATE_LIMIT_FAIL_CLOSED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Read with fs at runtime.
COPY --from=build /app/data ./data
COPY --from=build /app/assets/fonts ./assets/fonts
COPY --from=build /app/eval/results ./eval/results
COPY --from=build /app/lib/agent/prompts ./lib/agent/prompts
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
