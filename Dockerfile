FROM node:24-bookworm
WORKDIR /app
RUN npm install --global pnpm@10.34.10
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter web vision && pnpm check
RUN mkdir -p /app/data && chown node:node /app/data
ENV HOMEFRAG_DB=/app/data/homefrag.sqlite
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node","apps/game-server/server.ts"]
