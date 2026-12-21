# GlobeSecure — image pour Coolify (PostgreSQL sur Coolify seulement ; aucun MongoDB).
# Construire : Coolify « Dockerfile » build pack ; le SHA du commit est passé par SOURCE_COMMIT
# (variable fournie par Coolify) et renvoyé par GET /api/health (champ « release »).
# Aucune valeur secrète dans l'image : toutes les variables sont injectées à l'exécution.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ARG SOURCE_COMMIT=local
# Fail the image build closed: a deployable image must carry the exact full Git SHA.
RUN printf '%s' "$SOURCE_COMMIT" | grep -Eq '^[0-9a-f]{40}COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm test && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S -G app app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# Exécuteur de migrations gardé (refuse d'agir sans GLOBESECURE_MIGRATE_ENABLED, BACKUP_VERIFIED et
# DEPLOYMENT_ENV) — lancé à la main depuis le terminal Coolify, jamais automatiquement au démarrage.
COPY --from=build --chown=app:app /app/db ./db
COPY --from=build --chown=app:app /app/lib/migrations.mjs ./lib/migrations.mjs
COPY --from=build --chown=app:app /app/scripts/migrate-db.mjs ./scripts/migrate-db.mjs
COPY --from=build --chown=app:app /app/scripts/prune-positions.mjs ./scripts/prune-positions.mjs
# pg et ses dépendances sont déjà tracés dans .next/standalone/node_modules (vérifié 2026-12-10).
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_SITE_URL=https://globesecure.ca \
    GLOBESECURE_BUILD_SHA=${SOURCE_COMMIT}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm test && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S -G app app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# Exécuteur de migrations gardé (refuse d'agir sans GLOBESECURE_MIGRATE_ENABLED, BACKUP_VERIFIED et
# DEPLOYMENT_ENV) — lancé à la main depuis le terminal Coolify, jamais automatiquement au démarrage.
COPY --from=build --chown=app:app /app/db ./db
COPY --from=build --chown=app:app /app/lib/migrations.mjs ./lib/migrations.mjs
COPY --from=build --chown=app:app /app/scripts/migrate-db.mjs ./scripts/migrate-db.mjs
COPY --from=build --chown=app:app /app/scripts/prune-positions.mjs ./scripts/prune-positions.mjs
# pg et ses dépendances sont déjà tracés dans .next/standalone/node_modules (vérifié 2026-12-10).
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
