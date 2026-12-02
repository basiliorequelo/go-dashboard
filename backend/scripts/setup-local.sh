#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
backend_dir="$(cd "$script_dir/.." && pwd)"
env_file="$backend_dir/.env"
ca_dir="$backend_dir/certs"
ca_file="$ca_dir/eu-west-1-bundle.pem"

mkdir -p "$ca_dir"
if [ ! -f "$ca_file" ]; then
  curl_args=(-fsSLo "$ca_file")
  homebrew_ca="/opt/homebrew/etc/openssl@3/cert.pem"
  if [ -s "$homebrew_ca" ]; then curl_args+=(--cacert "$homebrew_ca"); fi
  curl "${curl_args[@]}" https://truststore.pki.rds.amazonaws.com/eu-west-1/eu-west-1-bundle.pem
fi

if [ -f "$env_file" ]; then
  echo "Ya existe backend/.env; no se ha sobrescrito."
  exit 0
fi

token="$(openssl rand -hex 32)"
sed \
  -e "s|APP_TOKEN=REEMPLAZAR_CON_TOKEN_ALEATORIO|APP_TOKEN=$token|" \
  -e "s|DB_SSL_CA_PATH=|DB_SSL_CA_PATH=$ca_file|" \
  "$backend_dir/.env.example" > "$env_file"
chmod 600 "$env_file"
echo "Configuración local creada. Completa DB_HOST, DB_USER, DB_PASSWORD y DB_COMPLETED_STATUSES en backend/.env."
