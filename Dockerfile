# syntax=docker/dockerfile:1

# Everything is made on the builder's own processor: the page is plain JavaScript and so are the server's packages. The final stage runs
# no command, so an image for another processor needs no emulation.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund && mkdir /empty

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production SH_LISTEN=0.0.0.0 SH_DATA=/var/lib/sourhouse3d
COPY package.json LICENSE CHANGELOG.md ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/*.mjs ./server/
# a new volume takes over the owner
COPY --from=build --chown=node:node --chmod=700 /empty /var/lib/sourhouse3d
VOLUME /var/lib/sourhouse3d
USER node
EXPOSE 5274
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.SH_PORT||5274}/api/health`).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["node", "server/cli.mjs"]
