#!/usr/bin/env bash
# ==============================================================================
# One-Step SSL Repair Script for campusly.thehps.in
# Resolves NET::ERR_CERT_COMMON_NAME_INVALID by issuing a valid Let's Encrypt
# certificate and activating the dedicated HTTPS Nginx virtual host.
# ==============================================================================

set -euo pipefail

DOMAIN="campusly.thehps.in"
APP_DIR="/var/www/campusly.thehps.in"

echo "=========================================================="
echo " 1. Checking Certbot"
echo "=========================================================="
if ! command -v certbot >/dev/null 2>&1; then
    echo "Installing Certbot and Nginx plugin..."
    apt update && apt install -y certbot python3-certbot-nginx
else
    echo "✔ Certbot is installed."
fi

echo "=========================================================="
echo " 2. Setting up HTTP Virtual Host for ACME Challenge"
echo "=========================================================="
cat << 'EOF' > /etc/nginx/sites-available/campusly.thehps.in.conf
server {
    listen 80;
    listen [::]:80;
    server_name campusly.thehps.in;

    root /var/www/campusly.thehps.in/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5025;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

ln -sf /etc/nginx/sites-available/campusly.thehps.in.conf /etc/nginx/sites-enabled/
nginx -t
systemctl reload nginx
echo "✔ HTTP configuration reloaded."

echo "=========================================================="
echo " 3. Requesting Let's Encrypt Certificate for $DOMAIN"
echo "=========================================================="
certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos -m admin@thehps.in --keep-until-expiring

echo "=========================================================="
echo " 4. Activating Production HTTPS Virtual Host"
echo "=========================================================="
if [ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
    if [ -f "$APP_DIR/scripts/campusly.thehps.in.conf" ]; then
        cp "$APP_DIR/scripts/campusly.thehps.in.conf" /etc/nginx/sites-available/campusly.thehps.in.conf
    fi
    ln -sf /etc/nginx/sites-available/campusly.thehps.in.conf /etc/nginx/sites-enabled/
    nginx -t
    systemctl reload nginx
    echo "=========================================================="
    echo "✔ SUCCESS: Dedicated SSL Certificate active for $DOMAIN!"
    echo "=========================================================="
else
    echo "❌ Error: Certificate file /etc/letsencrypt/live/$DOMAIN/fullchain.pem not found."
    exit 1
fi
