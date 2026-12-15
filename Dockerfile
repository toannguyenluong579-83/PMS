FROM node:22-alpine

WORKDIR /app

# Install dependencies first for Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Copy application source (filtered by .dockerignore)
COPY . .

# Build frontend + PWA + bundle server.mjs (pure JS, zero runtime TS transform), then prune devDependencies
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "server.mjs"]
