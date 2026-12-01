#!/usr/bin/env bash
set -euo pipefail

# Run on the existing EC2 server as ubuntu: bash update-server-address.sh
cd /home/ubuntu/geuncha-upload
new_host=geuncha.3-104-223-115.sslip.io
old_host=geuncha.3-107-6-216.sslip.io
site=/etc/nginx/sites-available/geuncha
test -f .env
sudo test -f "$site"
test -x /snap/bin/certbot
grep -q '^APP_ORIGIN=' .env
sudo grep -Eq "server_name[[:space:]].*($old_host|$new_host)" "$site"
stamp=$(date +%Y%m%d-%H%M%S)
cp -p .env ".env.before-address-$stamp"
sudo cp -p "$site" "$site.before-address-$stamp"

# Change only server_name; preserve existing certificate file paths.
sudo sed -i "/^[[:space:]]*server_name[[:space:]]/s/geuncha\.3-107-6-216\.sslip\.io/$new_host/g" "$site"
sudo nginx -t
sudo systemctl reload nginx
sudo /snap/bin/certbot --nginx -d "$new_host" --redirect --non-interactive
sudo nginx -t
sed -i "s|^APP_ORIGIN=.*|APP_ORIGIN=https://$new_host|" .env
sudo docker compose up -d --no-deps app

# Retry while the recreated app starts. Keep TLS verification enabled.
curl --fail --show-error --silent --retry 12 --retry-delay 5 --retry-all-errors --connect-timeout 10 --max-time 15 "https://$new_host/api/health"
printf '\nURL: https://%s\n' "$new_host"
