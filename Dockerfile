FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /build
COPY package.json ./
RUN npm install --global "$(node --print "require('./package.json').packageManager")"
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm --filter @nearby-departures/web build \
  && pnpm --filter @nearby-departures/server build \
  && pnpm --filter @nearby-departures/server deploy --prod /server

FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389
ENV APP_DEPLOYED=1
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app/apps/server
COPY --from=build /server/package.json ./
COPY --from=build /server/node_modules ./node_modules
COPY --from=build /build/apps/server/dist ./dist
COPY --from=build /build/apps/server/data ./data
COPY --from=build /build/apps/web/dist /app/apps/web/dist
USER node
HEALTHCHECK --interval=5s --timeout=3s --retries=3 \
  CMD ["node", "--eval", "fetch('http://127.0.0.1:3000/health').then( \
    (answer) => process.exit(answer.status === 200 ? 0 : 1), \
    () => process.exit(1))"]
CMD ["node", "dist/main.js"]
