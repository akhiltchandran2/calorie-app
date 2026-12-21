# Snap & Track on Google Cloud Run: one Node server built with Next's standalone output.
# The two NEXT_PUBLIC_ values are public (they ship to every browser) but Next bakes them in
# at build time, so cloudbuild.yaml passes them in as build args from the trigger's settings.
FROM node:22-slim AS build
WORKDIR /app
ARG COMMIT_SHA=""
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV COMMIT_SHA=$COMMIT_SHA NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN test -n "$NEXT_PUBLIC_SUPABASE_URL" -a -n "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
      || (echo "Set _SUPABASE_URL and _SUPABASE_PUBLISHABLE_KEY on the Cloud Build trigger" && exit 1) \
 && npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 8080
USER node
CMD ["node", "server.js"]
