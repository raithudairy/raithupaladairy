#!/usr/bin/env bash
set -euo pipefail

# RaithuPalaDairy — Weekly MongoDB Backup Script
# Requires: mongodump (MongoDB Database Tools) and MONGODB_URI in the environment.
# Usage:
#   MONGODB_URI="mongodb+srv://..." BACKUP_DIR="$HOME/rpd-backups" ./scripts/backup-mongodb.sh

if [[ -z "${MONGODB_URI:-}" ]]; then
  echo "Error: MONGODB_URI environment variable is required." >&2
  exit 1
fi

if ! command -v mongodump >/dev/null 2>&1; then
  echo "Error: mongodump is not installed. Install MongoDB Database Tools first." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/raithupaladairy-${TIMESTAMP}.archive.gz"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "Starting MongoDB backup to ${OUT_FILE}..."
mongodump --uri="${MONGODB_URI}" --archive="${OUT_FILE}" --gzip
chmod 600 "${OUT_FILE}"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name 'raithupaladairy-*.archive.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "Backup complete: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
