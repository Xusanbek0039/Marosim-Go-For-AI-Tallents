# MarosimGo backend — container image for ITC-HOST (and any Docker host). cPanel still uses passenger_wsgi.py.
# Persistent data lives on the /data volume: DATABASE_URL=sqlite:////data/db.sqlite3, MEDIA_ROOT=/data/media.
FROM mirror.gcr.io/library/python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 PORT=8000
# ffmpeg: logo (watermark) copies of studio videos
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn==23.0.0

COPY . .
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin app \
 && mkdir -p /data staticfiles && chown -R app:app /app /data && chmod +x docker-entrypoint.sh

EXPOSE 8000
CMD ["./docker-entrypoint.sh"]
