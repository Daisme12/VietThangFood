#!/usr/bin/env bash
# ============================================================================
# SCRIPT TỰ ĐỘNG SAO LƯU MYSQL (.sql.gz) -> ĐẨY LÊN GOOGLE DRIVE / TELEGRAM
# - Chạy thường:               ./scripts/backup-db.sh
# - Chạy trước khi sửa code:   ./scripts/backup-db.sh truoc-khi-code
# - Đặt Cronjob (mỗi 2 tiếng): 0 */2 * * * /opt/VietThangFood/scripts/backup-db.sh >> /var/log/vietthang-backup.log 2>&1
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Nạp biến môi trường từ file .env ở thư mục gốc nếu có
if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

CONTAINER_NAME="${MYSQL_CONTAINER_NAME:-vietthang-mysql}"
DB_NAME="${MYSQL_DATABASE:-vietthangfood}"
DB_PASS="${MYSQL_ROOT_PASSWORD:-}"

# Nếu chưa có mật khẩu từ .env gốc, tự động đọc từ backend/.env (DATABASE_URL) khi chạy trên máy local
if [ -z "$DB_PASS" ] && [ -f "$PROJECT_DIR/backend/.env" ]; then
  DB_PASS="$(sed -n 's/.*mysql:\/\/[^:]*:\([^@]*\)@.*/\1/p' "$PROJECT_DIR/backend/.env" | head -n 1)"
fi
DB_PASS="${DB_PASS:-password}"

GDRIVE_REMOTE="${GDRIVE_REMOTE:-gdrive}"
GDRIVE_FOLDER="${GDRIVE_FOLDER:-VietThangFood_Backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
DELETE_LOCAL_AFTER_GDRIVE="${DELETE_LOCAL_AFTER_GDRIVE:-true}"

# Hỗ trợ gắn nhãn ghi chú khi sao lưu trước khi sửa code (VD: ./scripts/backup-db.sh truoc-khi-code)
NOTE_TAG="${1:-}"
if [ -n "$NOTE_TAG" ]; then
  SAFE_TAG="_$(echo "$NOTE_TAG" | tr -cd 'a-zA-Z0-9_-')"
else
  SAFE_TAG=""
fi

TIMESTAMP="$(date +'%Y-%m-%d_%H-%M-%S')"
BACKUP_DIR="${BACKUP_LOCAL_DIR:-$PROJECT_DIR/backups}"
mkdir -p "$BACKUP_DIR"

BACKUP_FILE="$BACKUP_DIR/${DB_NAME}_${TIMESTAMP}${SAFE_TAG}.sql.gz"

echo "----------------------------------------------------------------------"
echo "[$(date +'%Y-%m-%d %H:%M:%S')] Bắt đầu sao lưu database '${DB_NAME}'..."

# 1. Tự động tìm MySQL trong Docker hoặc MySQL cài trên máy (Mac/Linux/XAMPP)
ACTIVE_CONTAINER=""
if command -v docker >/dev/null 2>&1; then
  if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$CONTAINER_NAME"; then
    ACTIVE_CONTAINER="$CONTAINER_NAME"
  else
    ACTIVE_CONTAINER="$(docker ps --format '{{.Names}}' 2>/dev/null | grep -i 'mysql' | head -n 1 || true)"
  fi
fi

if [ -n "$ACTIVE_CONTAINER" ]; then
  echo "[MySQL] Đang xuất dữ liệu từ Docker container '${ACTIVE_CONTAINER}'..."
  docker exec "$ACTIVE_CONTAINER" mysqldump \
    -u root \
    -p"$DB_PASS" \
    --single-transaction \
    --routines \
    --triggers \
    --default-character-set=utf8mb4 \
    "$DB_NAME" | gzip -9 > "$BACKUP_FILE"
else
  # Tìm binary mysqldump trên máy local (Homebrew / XAMPP / Linux)
  MYSQLDUMP_BIN="$(command -v mysqldump || true)"
  if [ -z "$MYSQLDUMP_BIN" ]; then
    for candidate in \
      /opt/homebrew/bin/mysqldump \
      /usr/local/mysql/bin/mysqldump \
      /Applications/XAMPP/xamppfiles/bin/mysqldump \
      /usr/bin/mysqldump; do
      if [ -x "$candidate" ]; then
        MYSQLDUMP_BIN="$candidate"
        break
      fi
    done
  fi

  if [ -z "$MYSQLDUMP_BIN" ]; then
    echo "[LỖI] Không tìm thấy Docker container MySQL đang chạy hoặc lệnh mysqldump!"
    exit 1
  fi

  echo "[MySQL] Đang xuất dữ liệu trực tiếp qua '${MYSQLDUMP_BIN}' (localhost:3306)..."
  "$MYSQLDUMP_BIN" \
    -h 127.0.0.1 \
    -P 3306 \
    -u root \
    -p"$DB_PASS" \
    --single-transaction \
    --routines \
    --triggers \
    --default-character-set=utf8mb4 \
    "$DB_NAME" | gzip -9 > "$BACKUP_FILE"
fi

FILE_SIZE="$(du -h "$BACKUP_FILE" | cut -f1)"
echo "[OK] Đã tạo file nén: $BACKUP_FILE (Dung lượng: $FILE_SIZE)"

# 2. (Tuỳ chọn) Gửi file backup về Telegram nếu có cấu hình TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
  echo "[Telegram] Đang gửi file backup về nhóm Telegram..."
  curl -sS -F "chat_id=${TELEGRAM_CHAT_ID}" \
    -F "document=@${BACKUP_FILE}" \
    -F "caption=📦 Backup VietThangFood ERP (${TIMESTAMP}${SAFE_TAG}) - Dung lượng: ${FILE_SIZE}" \
    "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendDocument" > /dev/null && \
    echo "[OK] Đã gửi bản sao lưu qua Telegram." || \
    echo "[CẢNH BÁO] Không gửi được qua Telegram."
fi

# 3. Đẩy thẳng lên Google Drive qua rclone và xoá file trên VPS để không tốn dung lượng máy
if command -v rclone >/dev/null 2>&1 && rclone listremotes | grep -q "^${GDRIVE_REMOTE}:"; then
  echo "[Google Drive] Đang tải file lên ${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/ ..."
  if [ "$DELETE_LOCAL_AFTER_GDRIVE" = "true" ]; then
    rclone move "$BACKUP_FILE" "${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/"
    echo "[OK] Đã chuyển file lên Google Drive và giải phóng dung lượng trên máy!"
  else
    rclone copy "$BACKUP_FILE" "${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/"
    echo "[OK] Đã sao chép file lên Google Drive!"
  fi

  echo "[Google Drive] Đang dọn các bản backup cũ hơn ${RETENTION_DAYS} ngày trên Drive..."
  rclone delete "${GDRIVE_REMOTE}:${GDRIVE_FOLDER}/" --min-age "${RETENTION_DAYS}d" || true
else
  echo "[LƯU Ý] Bản sao lưu đang được giữ tại máy: $BACKUP_FILE"
  find "$BACKUP_DIR" -name "${DB_NAME}_*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete
fi

echo "[$(date +'%Y-%m-%d %H:%M:%S')] Hoàn tất quy trình sao lưu!"
