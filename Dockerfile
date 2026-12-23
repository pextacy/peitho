# One image, two processes that share the /app/data volume:
#   web:     scripts/serve.sh          (public; HOST=0.0.0.0; must NOT get T3N_API_KEY)
#   worker:  npx tsx server/src/worker.ts   (private; gets T3N_API_KEY)
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && mkdir -p data && chown node data
USER node
ENV HOST=0.0.0.0
EXPOSE 8787
# As root (a host with one container and one disk): both processes, as two users. Otherwise only the server.
CMD ["sh", "-c", "if [ \"$(id -u)\" = 0 ]; then exec scripts/host.sh; else exec scripts/serve.sh; fi"]
