#!/usr/bin/env bash
set -e

echo "=========================================="
echo " Starting Campusly Deployment on VPS"
echo "=========================================="

APP_DIR="/var/www/campusly.thehps.in"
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
  pm2 reload campusly-backend --update-env --force
else
  pm2 start ecosystem.config.cjs --only campusly-backend
fi
pm2 save

echo "==> Ensuring Nginx virtual host is active..."
# Always deploy the latest config from the repo
cp "$APP_DIR/scripts/campusly.thehps.in.conf" /etc/nginx/sites-available/campusly.thehps.in.conf
ln -sf /etc/nginx/sites-available/campusly.thehps.in.conf /etc/nginx/sites-enabled/campusly.thehps.in.conf

if nginx -t 2>&1; then
  if systemctl is-active --quiet nginx; then
    systemctl reload nginx
  else
    echo "Nginx is not running. Freeing port 80 if held, then starting..."
    # Kill any non-nginx process holding port 80 (e.g. apache2, caddy)
    fuser -k 80/tcp 2>/dev/null || true
    fuser -k 443/tcp 2>/dev/null || true
    sleep 1
    systemctl restart nginx || systemctl start nginx || echo "[WARN] Nginx failed to start — check 'systemctl status nginx' on the VPS. Backend is still running."
  fi
else
  echo "[WARN] Nginx config test failed — skipping nginx reload. Check config on the VPS."
fi

echo "==> Verifying backend health..."
sleep 3
TARGET_PORT="${PORT:-5025}"
curl -f -s "http://127.0.0.1:$TARGET_PORT/api/health" || (echo "Health check failed!" && exit 1)

echo "=========================================="
echo " Campusly Deployed Successfully!"
echo "=========================================="
