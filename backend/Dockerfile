FROM node:24-alpine AS builder
WORKDIR /app
# npm ci installs exactly what the lockfile lists. After changing dependencies, run `npm run lock`
# in the repo root to refresh it, or this step fails.
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV DB_PATH=/data/notes.db
COPY package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
# Read at runtime from <cwd>/src/personas (see ai.ts)
COPY src/personas ./src/personas
EXPOSE 4000
VOLUME ["/data"]
CMD ["node", "dist/server.js"]
