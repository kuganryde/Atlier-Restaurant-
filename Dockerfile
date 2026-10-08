FROM node:22-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
RUN useradd -r app && mkdir -p /app/data && chown app /app/data
USER app
EXPOSE 3000
CMD ["npx", "tsx", "server.ts"]
