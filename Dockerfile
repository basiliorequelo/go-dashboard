FROM node:20-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/

RUN npm install \
  && npm --prefix backend install \
  && npm --prefix frontend install

COPY backend ./backend
COPY frontend ./frontend
COPY data ./data
COPY docs ./docs

# La CA de RDS está en .gitignore (local); se descarga en build (bundle público AWS).
RUN mkdir -p /app/backend/certs \
  && apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && curl -fsSL \
    https://truststore.pki.rds.amazonaws.com/eu-west-1/eu-west-1-bundle.pem \
    -o /app/backend/certs/eu-west-1-bundle.pem \
  && apt-get purge -y curl \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/*

# Railway inyecta variables de servicio como build-args cuando se declaran ARG.
ARG VITE_APP_TOKEN
ENV VITE_APP_TOKEN=$VITE_APP_TOKEN

RUN npm --prefix frontend run build \
  && npm --prefix backend run build

ENV NODE_ENV=production
ENV STATIC_DIR=/app/frontend/dist
ENV DB_SSL_CA_PATH=/app/backend/certs/eu-west-1-bundle.pem

WORKDIR /app/backend
EXPOSE 3001

CMD ["node", "dist/index.js"]
