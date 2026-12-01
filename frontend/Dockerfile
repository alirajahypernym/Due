# The Due web app (Next.js standalone server).
FROM node:22.21.1-alpine3.22 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22.21.1-alpine3.22 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The API origin is baked into the rewrites at build time.
ARG DUE_API_ORIGIN=http://api.due.internal:8000
ENV DUE_API_ORIGIN=$DUE_API_ORIGIN
# On Render the API is a private service; its internal host:port is passed instead.
ARG DUE_API_HOSTPORT=
ENV DUE_API_HOSTPORT=$DUE_API_HOSTPORT
RUN npm run build

FROM node:22.21.1-alpine3.22 AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=10001:10001 /app/.next/standalone ./
COPY --from=build --chown=10001:10001 /app/.next/static ./.next/static
USER 10001
EXPOSE 3000
CMD ["node", "server.js"]
