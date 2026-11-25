#!/usr/bin/env bash
# ============================================================================
# SCRIPT CẬP NHẬT CODE & DEPLOY AN TOÀN TRÊN VPS - VIETTHANGFOOD ERP
# Chạy trực tiếp trên VPS:   ./scripts/deploy.sh
# Hoặc chạy từ xa từ MacBook: ssh root@<IP_VPS> "/opt/VietThangFood/scripts/deploy.sh"
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "main")"

echo "======================================================================"
echo "[$(date +'%Y-%m-%d %H:%M:%S')] Bắt đầu deploy VietThangFood ERP (nhánh: $BRANCH)"
echo "======================================================================"

# 1. Tự động sao lưu Database trước khi đụng vào hệ thống (nếu MySQL đang chạy)
if docker ps --format '{{.Names}}' 2>/dev/null | grep -qi 'mysql'; then
  echo "[1/4] Đang sao lưu Database an toàn trước khi cập nhật..."
  "$SCRIPT_DIR/backup-db.sh" truoc-khi-deploy
else
  echo "[1/4] Bỏ qua bước backup vì container MySQL chưa chạy (lần cài đặt đầu tiên)."
fi

# 2. Kéo code mới nhất từ GitHub
echo "[2/4] Đang tải code mới nhất từ GitHub (origin/$BRANCH)..."
git pull origin "$BRANCH"

# 3. Build lại và khởi động các container Docker
echo "[3/4] Đang build và khởi động lại hệ thống Docker..."
docker compose up -d --build

# 4. Dọn dẹp Docker image thừa cũ để không tốn ổ cứng VPS
echo "[4/4] Đang dọn dẹp các Docker image cũ..."
docker image prune -f >/dev/null 2>&1 || true

echo "----------------------------------------------------------------------"
docker compose ps
echo "======================================================================"
echo "[OK] Đã deploy thành công lúc $(date +'%Y-%m-%d %H:%M:%S')!"
