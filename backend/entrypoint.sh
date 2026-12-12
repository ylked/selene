#!/bin/sh
set -e
alembic upgrade head
exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8080 \
  --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}" \
  --no-server-header --log-level info
