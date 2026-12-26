#!/bin/sh
# Starts as root only to give the app user the /data volume, then runs everything as that user.
set -e
mkdir -p /data/media /data/private-media
chown -R app:app /data
run() { setpriv --reuid=10001 --regid=10001 --clear-groups -- "$@"; }

run python manage.py migrate --noinput
run python manage.py collectstatic --noinput >/dev/null || echo "collectstatic skipped"
# First super admin, once: set DJANGO_SUPERUSER_PHONE_NUMBER + DJANGO_SUPERUSER_PASSWORD (+ FIRST_NAME / LAST_NAME).
if [ -n "$DJANGO_SUPERUSER_PHONE_NUMBER" ]; then
  run python manage.py createsuperuser --noinput >/dev/null 2>&1 && echo "super admin created" || true
fi
# Forgotten super admin password: set DJANGO_SUPERUSER_RESET_PASSWORD (+ the phone above), deploy, sign in,
# then remove the variable.
if [ -n "$DJANGO_SUPERUSER_RESET_PASSWORD" ]; then
  run python manage.py reset_superuser_password || echo "super admin password reset failed"
fi

# Catalog (venues, studios, customers with photos), once per empty install: set CATALOG_PASSWORD. Idempotent.
if [ -n "$CATALOG_PASSWORD" ]; then
  run python manage.py load_catalog --password "$CATALOG_PASSWORD" || echo "load_catalog failed"
fi

# Demo kortej teams and decorators (photos, cars, packages). Only adds businesses missing by name; owner
# accounts get CATALOG_PASSWORD when it is set, otherwise no usable password.
run python manage.py load_services --password "${CATALOG_PASSWORD:-}" || echo "load_services failed"

# Demo and test accounts only: one known password while DEMO_PASSWORD is set. Remove the variable afterwards.
if [ -n "$DEMO_PASSWORD" ]; then
  run python manage.py reset_demo_passwords || echo "demo password reset failed"
fi

# AI try-on sample garments (AI-generated photos, marked "Namuna (AI)"). Only adds missing ones, so staff
# edits and deletions stay.
run python manage.py import_ai_garments catalog_assets/garments --approve --only-new || echo "garment import failed"

# Demo activity on the demo catalog (bookings, budget plans, galleries). Fills only demo venues / customers
# that have none yet, so it runs once and never touches real data.
run python manage.py seed_showcase || echo "showcase seed failed"

exec setpriv --reuid=10001 --regid=10001 --clear-groups -- \
  gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" --threads 4 --timeout 120 --access-logfile - --forwarded-allow-ips="*"
