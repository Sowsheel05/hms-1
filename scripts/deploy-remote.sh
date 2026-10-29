#!/usr/bin/env bash
set -e

echo "=========================================="
echo " Starting Campusly Deployment on VPS"
echo "=========================================="

APP_DIR="/var/www/campusly.thehps.in"
DOMAIN="campusly.thehps.in"
cd "$APP_DIR"

echo "==> Syncing production backend environment..."
cat << EOF > backend/.env
PORT=${PORT:-5025}
DATABASE_URL=${DATABASE_URL}
JWT_SECRET=${JWT_SECRET}
JWT_EXPIRES_IN=${JWT_EXPIRES_IN:-7d}
CORS_ORIGIN=${CORS_ORIGIN:-https://campusly.thehps.in,http://campusly.thehps.in}
EOF

echo "==> Creating persistent storage directories..."
mkdir -p backend/uploads/complaints

echo "==> Installing production dependencies..."
npm --prefix backend install
npm --prefix frontend install

echo "==> Applying Prisma schema updates..."
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
npm --prefix backend run prisma:seed || true
node backend/ensure-demo-student.cjs || true

echo "==> Building backend and frontend production bundles..."
npm --prefix backend run build
npm --prefix frontend run build

echo "==> Reloading isolated PM2 process (campusly-backend)..."
if pm2 describe campusly-backend > /dev/null 2>&1; then
  pm2 reload campusly-backend --update-env
else
  pm2 start ecosystem.config.cjs --only campusly-backend
fi
pm2 save

echo "==> Ensuring SSL Certificate & Nginx Virtual Host..."
# Step 1: If certificate does not exist yet, bootstrap with HTTP so Certbot can verify ACME challenge
if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  echo "--> Let's Encrypt certificate not found for $DOMAIN. Bootstrapping HTTP virtual host..."
  cat << 'BOOTSTRAP_EOF' > /etc/nginx/sites-available/campusly.thehps.in.conf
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
BOOTSTRAP_EOF
  ln -sf /etc/nginx/sites-available/campusly.thehps.in.conf /etc/nginx/sites-enabled/
  nginx -t && systemctl reload nginx

  echo "--> Requesting SSL certificate from Let's Encrypt for $DOMAIN..."
  command -v certbot >/dev/null 2>&1 || (apt update && apt install -y certbot python3-certbot-nginx)
  certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos -m admin@thehps.in --keep-until-expiring || {
    echo "Warning: Certbot certificate issuance failed. Retaining HTTP configuration."
  }
fi

# Step 2: Apply the full production HTTPS configuration if certificate is ready
if [ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  echo "--> SSL Certificate active. Installing full HTTPS virtual host..."
  cp "$APP_DIR/scripts/campusly.thehps.in.conf" /etc/nginx/sites-available/campusly.thehps.in.conf
  ln -sf /etc/nginx/sites-available/campusly.thehps.in.conf /etc/nginx/sites-enabled/
  nginx -t && systemctl reload nginx
  echo "✔ Nginx HTTPS active and verified."
else
  echo "⚠ Running in HTTP mode (SSL certificate pending)."
fi

echo "==> Verifying backend health..."
sleep 3
TARGET_PORT="${PORT:-5025}"
curl -f -s "http://127.0.0.1:$TARGET_PORT/api/health" || (echo "Health check failed!" && exit 1)

echo "=========================================="
echo " Campusly Deployed Successfully!"
echo "=========================================="
