#!/usr/bin/env bash
# ============================================================================
# SCRIPT KHÔI PHỤC (IMPORT / RESTORE) DATABASE TỪ FILE .sql.gz HOẶC .sql
# Cách 1 (Khôi phục bản mới nhất): ./scripts/restore-db.sh latest
# Cách 2 (Chọn 1 file cụ thể):     ./scripts/restore-db.sh backups/vietthangfood_2026-11-24.sql.gz
# Cách 3 (Tải từ Google Drive):    ./scripts/restore-db.sh gdrive
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

CONTAINER_NAME="${MYSQL_CONTAINER_NAME:-vietthang-mysql}"
DB_NAME="${MYSQL_DATABASE:-vietthangfood}"
DB_PASS="${MYSQL_ROOT_PASSWORD:-}"

if [ -z "$DB_PASS" ] && [ -f "$PROJECT_DIR/backend/.env" ]; then
  DB_PASS="$(sed -n 's/.*mysql:\/\/[^:]*:\([^@]*\)@.*/\1/p' "$PROJECT_DIR/backend/.env" | head -n 1)"
fi
DB_PASS="${DB_PASS:-password}"

GDRIVE_REMOTE="${GDRIVE_REMOTE:-gdrive}"
GDRIVE_FOLDER="${GDRIVE_FOLDER:-VietThangFood_Backups}"
BACKUP_DIR="${BACKUP_LOCAL_DIR:-$PROJECT_DIR/backups}"
mkdir -p "$BACKUP_DIR"

if [ $# -lt 1 ]; then
  echo "======================================================================"
  echo "HƯỚNG DẪN KHÔI PHỤC (IMPORT) DỮ LIỆU:"
  echo "  1. Khôi phục bản mới nhất trên máy:       ./scripts/restore-db.sh latest"
  echo "  2. Khôi phục bản mới nhất từ Google Drive: ./scripts/restore-db.sh gdrive"
  echo "  3. Khôi phục 1 file chỉ định:              ./scripts/restore-db.sh <đường_dẫn_file.sql.gz>"
  echo "======================================================================"
  echo "Các bản backup hiện có trong thư mục '$BACKUP_DIR':"
  ls -lh "$BACKUP_DIR" 2>/dev/null || echo "  (Chưa có file nào)"
  exit 1
fi

TARGET_ARG="$1"
BACKUP_FILE=""

if [ "$TARGET_ARG" = "gdrive" ]; then
  echo "[Google Drive] Đang tìm bản backup mới nhất trên ${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/ ..."
  LATEST_REMOTE_FILE="$(rclone lsf "${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/" --files-only | grep -E '\.sql(\.gz)?$' | sort | tail -n 1)"
  if [ -z "$LATEST_REMOTE_FILE" ]; then
    echo "[LỖI] Không tìm thấy file backup nào trên Google Drive (${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/)!"
    exit 1
  fi
  echo "[Google Drive] Đang tải '$LATEST_REMOTE_FILE' về máy..."
  rclone copy "${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/${LATEST_REMOTE_FILE}" "$BACKUP_DIR/"
  BACKUP_FILE="$BACKUP_DIR/$LATEST_REMOTE_FILE"
elif [ "$TARGET_ARG" = "latest" ]; then
  BACKUP_FILE="$(ls -1t "$BACKUP_DIR"/*.sql* 2>/dev/null | head -n 1 || true)"
  if [ -z "$BACKUP_FILE" ]; then
    echo "[LỖI] Không tìm thấy file backup nào trong '$BACKUP_DIR'. Hãy thử: ./scripts/restore-db.sh gdrive"
    exit 1
  fi
else
  BACKUP_FILE="$TARGET_ARG"
fi

if [ ! -f "$BACKUP_FILE" ]; then
  echo "[LỖI] Không tìm thấy file '$BACKUP_FILE'"
  exit 1
fi

echo "----------------------------------------------------------------------"
echo "Chuẩn bị import dữ liệu từ: $BACKUP_FILE"
echo "Vào database:               $DB_NAME"
echo "----------------------------------------------------------------------"

# Tự động tìm MySQL trong Docker hoặc MySQL cài trên máy
ACTIVE_CONTAINER=""
if command -v docker >/dev/null 2>&1; then
  if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$CONTAINER_NAME"; then
    ACTIVE_CONTAINER="$CONTAINER_NAME"
  else
    ACTIVE_CONTAINER="$(docker ps --format '{{.Names}}' 2>/dev/null | grep -i 'mysql' | head -n 1 || true)"
  fi
fi

run_mysql_import() {
  if [ -n "$ACTIVE_CONTAINER" ]; then
    docker exec -i "$ACTIVE_CONTAINER" mysql -u root -p"$DB_PASS" --default-character-set=utf8mb4 "$DB_NAME"
  else
    MYSQL_BIN="$(command -v mysql || true)"
    if [ -z "$MYSQL_BIN" ]; then
      for candidate in \
        /opt/homebrew/bin/mysql \
        /usr/local/mysql/bin/mysql \
        /Applications/XAMPP/xamppfiles/bin/mysql \
        /usr/bin/mysql; do
        if [ -x "$candidate" ]; then
          MYSQL_BIN="$candidate"
          break
        fi
      done
    fi
    if [ -z "$MYSQL_BIN" ]; then
      echo "[LỖI] Không tìm thấy Docker container MySQL hoặc lệnh mysql!"
      exit 1
    fi
    "$MYSQL_BIN" -h 127.0.0.1 -P 3306 -u root -p"$DB_PASS" --default-character-set=utf8mb4 "$DB_NAME"
  fi
}

if [[ "$BACKUP_FILE" == *.gz ]]; then
  gunzip -c "$BACKUP_FILE" | run_mysql_import
else
  run_mysql_import < "$BACKUP_FILE"
fi

echo "[OK] Đã import khôi phục dữ liệu từ '$BACKUP_FILE' thành công!"
