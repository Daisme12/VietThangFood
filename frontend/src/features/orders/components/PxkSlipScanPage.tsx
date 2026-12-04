import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AppstoreOutlined,
  CheckCircleOutlined,
  CloseOutlined,
  DeleteOutlined,
  EyeOutlined,
  FireOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  PlusCircleOutlined,
  ScanOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../../lib/httpClient';
import { showNotify } from '../../../lib/notify';
import { formatCurrencyVnd } from '../../../lib/formatters';
import {
  getUnifiedOrdersList,
  SharedApprovedOrderRecord,
  syncOrdersFromBackend,
} from '../../../lib/kitchenProductionStore';

interface QueuedSlipImage {
  id: string;
  fileName: string;
  dataUrl: string;
  mimeType: string;
}

interface ScannedPxkLine {
  orderItemId: string | null;
  productId: number | null;
  productCode: string | null;
  productName: string;
  unit: string;
  pghQty: number;
  actualQty: number;
  returnedQty: number;
  diffQty: number;
  unitPrice: number;
  vatRate: number;
  handwrittenNote: string | null;
}

interface ScannedPxkCard {
  imageIndex: number;
  fileName: string;
  previewUrl: string;
  detectedCode: string;
  detectedLocation: string;
  detectedDate: string;
  matchedOrderId: string | null;
  matchedOrderCode: string | null;
  matchedOrderDate: string | null;
  customerName: string | null;
  locationName: string | null;
  shipperName: string | null;
  alreadyHasPxk: boolean;
  existingPxkCode: string | null;
  deliveryStatus: 'full' | 'short' | 'blurry' | 'not_found';
  warning: string | null;
  handwrittenSummary: string | null;
  model: string;
  items: ScannedPxkLine[];
  totalAmount: number;
  skipped: boolean;
}

async function compressImageToJpeg(file: Blob, maxWidth = 1280): Promise<{
  dataUrl: string;
  mimeType: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve({ dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' });
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const scale = w > maxWidth ? maxWidth / w : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.84),
          mimeType: 'image/jpeg',
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

function recalcCard(card: ScannedPxkCard): ScannedPxkCard {
  let total = 0;
  let hasDiff = false;
  const items = card.items.map((it) => {
    const diffQty = Number((it.actualQty - it.pghQty).toFixed(3));
    if (diffQty !== 0 || it.returnedQty > 0) hasDiff = true;
    const netQty = Math.max(0, it.actualQty - it.returnedQty);
    const lineBefore = netQty * it.unitPrice;
    const lineVat = Math.round((lineBefore * it.vatRate) / 100);
    total += lineBefore + lineVat;
    return { ...it, diffQty };
  });
  const deliveryStatus = !card.matchedOrderId
    ? 'not_found'
    : card.deliveryStatus === 'blurry' && !hasDiff
      ? 'blurry'
      : hasDiff
        ? 'short'
        : 'full';
  return {
    ...card,
    items,
    totalAmount: Math.round(total),
    deliveryStatus,
  };
}

export const PxkSlipScanPage: React.FC = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [queuedImages, setQueuedImages] = useState<QueuedSlipImage[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0 });
  const [lastModel, setLastModel] = useState('');
  const [cards, setCards] = useState<ScannedPxkCard[]>([]);
  const [isConfirming, setIsConfirming] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [allOrders, setAllOrders] = useState<SharedApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void syncOrdersFromBackend().then(() => {
      setAllOrders(getUnifiedOrdersList());
    });
  }, []);

  // Danh sách PGH chưa có PXK để cho phép chọn lại thủ công khi ảnh bị mờ mã phiếu
  const availablePghs = useMemo(() => {
    const pxkCodes = new Set<string>();
    const pxkParents = new Set<string>();
    allOrders.forEach((o) => {
      const isPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
      if (isPxk) {
        pxkCodes.add(o.code);
        if (o.parentCode) pxkParents.add(o.parentCode);
      }
    });
    return allOrders.filter((o) => {
      const isPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
      return !isPxk && !pxkCodes.has(o.code) && !pxkParents.has(o.code);
    });
  }, [allOrders]);

  const appendImageFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) {
      showNotify('warning', 'Vui lòng chọn file ảnh (.png, .jpg, .webp).');
      return;
    }
    const added: QueuedSlipImage[] = [];
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const compressed = await compressImageToJpeg(f);
      added.push({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`,
        fileName: f.name || `Ảnh Zalo #${queuedImages.length + i + 1}`,
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
      });
    }
    setQueuedImages((prev) => [...prev, ...added]);
    showNotify('success', `Đã thêm ${added.length} ảnh phiếu giao hàng vào hàng đợi!`);
  };

  // Lắng nghe Cmd+V toàn trang khi đang ở Bước 1 (cho phép dán liên tiếp nhiều ảnh từ Zalo!)
  useEffect(() => {
    if (step !== 'input') return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        void appendImageFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, queuedImages.length]);

  const handleScanAllImages = async () => {
    if (isScanning || queuedImages.length === 0) return;
    try {
      setIsScanning(true);
      setScanProgress({ done: 0, total: queuedImages.length });
      const batchSize = 3;
      const allResults: ScannedPxkCard[] = [];
      let usedModel = '';

      for (let i = 0; i < queuedImages.length; i += batchSize) {
        const slice = queuedImages.slice(i, i + batchSize);
        const res = await httpRequest<{
          results: Array<Omit<ScannedPxkCard, 'previewUrl' | 'skipped'>>;
          model: string;
        }>('/orders/scan-pxk-slips', {
          method: 'POST',
          body: JSON.stringify({
            images: slice.map((img) => ({
              imageBase64: img.dataUrl,
              mimeType: img.mimeType,
              fileName: img.fileName,
            })),
          }),
        });
        if (res.model) usedModel = res.model;
        (res.results || []).forEach((r, localIdx) => {
          const srcImg = slice[localIdx];
          allResults.push({
            ...r,
            imageIndex: i + localIdx,
            previewUrl: srcImg?.dataUrl || '',
            skipped: Boolean(r.alreadyHasPxk || !r.matchedOrderId),
          });
        });
        setScanProgress({
          done: Math.min(queuedImages.length, i + slice.length),
          total: queuedImages.length,
        });
      }

      setLastModel(usedModel);
      setCards(allResults);
      setStep('preview');
      showNotify(
        'success',
        `AI đã đọc xong ${allResults.length} ảnh phiếu giao hàng!`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể phân tích ảnh phiếu giao hàng!');
    } finally {
      setIsScanning(false);
    }
  };

  const handleChangeLineQty = (
    cardIdx: number,
    lineIdx: number,
    field: 'actualQty' | 'returnedQty',
    rawVal: string,
  ) => {
    const num = Math.max(0, Number(rawVal) || 0);
    setCards((prev) =>
      prev.map((c, ci) => {
        if (ci !== cardIdx) return c;
        const nextItems = c.items.map((it, li) =>
          li === lineIdx ? { ...it, [field]: num } : it,
        );
        return recalcCard({ ...c, items: nextItems });
      }),
    );
  };

  const handleManualSelectPgh = (cardIdx: number, orderIdStr: string) => {
    const found = availablePghs.find((o) => String(o.id) === String(orderIdStr));
    if (!found) return;
    setCards((prev) =>
      prev.map((c, ci) => {
        if (ci !== cardIdx) return c;
        const items: ScannedPxkLine[] = (found.items || []).map((it) => {
          const pghQty = Math.max(0, Number(it.quantity) || 0);
          return {
            orderItemId: it.id,
            productId: Number((it as any).productId) || null,
            productCode: it.sku,
            productName: it.name,
            unit: it.unit || 'Chai',
            pghQty,
            actualQty: pghQty,
            returnedQty: 0,
            diffQty: 0,
            unitPrice: Number(it.price) || 0,
            vatRate: Number(it.vatRate) || 0,
            handwrittenNote: null,
          };
        });
        return recalcCard({
          ...c,
          matchedOrderId: String(found.id),
          matchedOrderCode: found.code,
          matchedOrderDate: found.dateStr,
          customerName: found.customerName,
          locationName: found.locationName,
          shipperName: found.shipperName || null,
          alreadyHasPxk: false,
          existingPxkCode: null,
          warning: null,
          skipped: false,
          items,
        });
      }),
    );
  };

  const readyCards = useMemo(
    () =>
      cards.filter(
        (c) =>
          !c.skipped &&
          !c.alreadyHasPxk &&
          Boolean(c.matchedOrderId) &&
          c.items.some((it) => it.productId && it.actualQty > 0),
      ),
    [cards],
  );

  const stats = useMemo(() => {
    let full = 0;
    let short = 0;
    let issue = 0;
    let already = 0;
    cards.forEach((c) => {
      if (c.alreadyHasPxk) already++;
      else if (c.deliveryStatus === 'full') full++;
      else if (c.deliveryStatus === 'short') short++;
      else issue++;
    });
    return { full, short, issue, already };
  }, [cards]);

  const handleConfirmCreateAllPxk = async () => {
    if (isConfirming || readyCards.length === 0) return;
    try {
      setIsConfirming(true);
      const payload = {
        orders: readyCards.map((c) => ({
          orderId: Number(c.matchedOrderId),
          note: c.handwrittenSummary || undefined,
          slipImageBase64: c.previewUrl || undefined,
          items: c.items
            .filter((it) => it.productId)
            .map((it) => ({
              productId: Number(it.productId),
              qtyDelivered: it.actualQty,
              qtyReturned: it.returnedQty,
            })),
        })),
      };

      const res = await httpRequest<{
        createdCount: number;
        createdCodes: string[];
        skipped: Array<{ orderId: number; reason: string }>;
      }>('/orders/confirm-pxk-batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      await syncOrdersFromBackend();
      if (res.createdCount > 0) {
        showNotify(
          'success',
          `Đã tạo thành công ${res.createdCount} PXK (${res.createdCodes.join(', ')})!`,
        );
        navigate('/orders/list');
      } else {
        showNotify(
          'warning',
          res.skipped?.[0]?.reason || 'Không có PXK mới nào được tạo.',
        );
      }
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể tạo hàng loạt PXK!');
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="space-y-4 pb-10">
      {/* BREADCRUMB & QUICK LINKS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
          <button
            type="button"
            onClick={() => navigate('/orders/list')}
            className="hover:text-blue-600 cursor-pointer"
          >
            Home
          </button>
          <span>/</span>
          <span className="text-slate-400">QL PHIẾU HÀNG</span>
          <span>/</span>
          <span className="text-slate-900 font-extrabold">TẠO PXK TỪ ẢNH PGH</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden md:flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => navigate('/orders/list')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCircleOutlined className="text-emerald-600" />
              <span>Danh sách đơn hàng</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/kitchen/production')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FireOutlined className="text-rose-500" />
              <span>Tổng bếp sản xuất</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/kitchen/batch')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <AppstoreOutlined className="text-blue-600" />
              <span>Quy đổi Mẻ &amp; Nguyên liệu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/orders/add')}
            className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      {/* KHUNG CHÍNH FULL WIDTH */}
      <div className="w-full min-h-[calc(100vh-145px)] bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
        {/* HEADER ĐEN */}
        <header className="bg-[#0b1329] text-white px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <ScanOutlined className="text-lg" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black tracking-wide">
                Đọc Ảnh Phiếu Giao Hàng &amp; Tạo PXK Hàng Loạt bằng AI
              </h3>
              <p className="text-[11px] text-slate-300">
                Dán liên tiếp nhiều ảnh từ Zalo (Cmd+V) hoặc chọn 1 loạt ảnh — AI tự đọc mã phiếu, số lượng giao thiếu / hàng trả viết tay &amp; đối chiếu MySQL
                {lastModel ? (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-white/10 text-emerald-300 font-mono text-[10px]">
                    {lastModel}
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {step === 'preview' && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300">
                Giao đủ: {stats.full}
              </span>
              {stats.short > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300">
                  Thiếu / Trả: {stats.short}
                </span>
              )}
              {stats.issue > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300">
                  Cần xem lại: {stats.issue}
                </span>
              )}
              {stats.already > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-300">
                  Đã có PXK: {stats.already}
                </span>
              )}
            </div>
          )}
        </header>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50 space-y-4">
          {step === 'input' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer?.files?.length) {
                  void appendImageFiles(e.dataTransfer.files);
                }
              }}
              className="rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-6 space-y-5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    Bấm{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-slate-200 font-mono text-xs">
                      Cmd+V
                    </kbd>{' '}
                    dán liên tiếp nhiều ảnh phiếu từ Zalo, kéo-thả hoặc chọn nhiều ảnh cùng lúc
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Hỗ trợ ảnh chụp hơi mờ và chữ viết tay gạch sửa số lượng giao / ghi cột SL trả. Ảnh tự nén gọn trước khi gửi AI.
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void appendImageFiles(e.target.files);
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />
                  {queuedImages.length > 0 && (
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => setQueuedImages([])}
                      className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                    >
                      Xóa tất cả ({queuedImages.length})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <PictureOutlined />
                    <span>Chọn nhiều ảnh PGH</span>
                  </button>
                </div>
              </div>

              {queuedImages.length === 0 ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/40 py-14 px-4 text-center cursor-pointer transition space-y-2"
                >
                  <div className="text-4xl text-emerald-600">
                    <ScanOutlined />
                  </div>
                  <div className="text-sm font-bold text-slate-700">
                    Bấm chọn nhiều ảnh, kéo-thả vào đây, hoặc bấm{' '}
                    <span className="text-emerald-700 font-black">Cmd+V</span> dán từng ảnh từ Zalo
                  </div>
                  <div className="text-xs text-slate-400">
                    Mỗi lần bấm Cmd+V sẽ tự cộng dồn thêm ảnh vào danh sách (hỗ trợ 10–30 ảnh cùng lúc)
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                  {queuedImages.map((img, idx) => (
                    <div
                      key={img.id}
                      className="group relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shadow-2xs"
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.fileName}
                        onClick={() => setZoomImageUrl(img.dataUrl)}
                        className="w-full h-36 object-cover cursor-zoom-in bg-white"
                      />
                      <div className="px-2.5 py-1.5 flex items-center justify-between gap-1 bg-white border-t border-slate-100">
                        <span className="text-[11px] font-bold text-slate-700 truncate">
                          #{idx + 1} • {img.fileName}
                        </span>
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() =>
                            setQueuedImages((prev) => prev.filter((x) => x.id !== img.id))
                          }
                          className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                          title="Xóa ảnh này"
                        >
                          <DeleteOutlined className="text-xs" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isScanning && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-extrabold text-emerald-900">
                    <span>
                      AI đang đọc &amp; đối chiếu ảnh phiếu giao hàng ({scanProgress.done}/
                      {scanProgress.total})...
                    </span>
                    <span>
                      {scanProgress.total > 0
                        ? Math.round((scanProgress.done / scanProgress.total) * 100)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-emerald-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{
                        width: `${
                          scanProgress.total > 0
                            ? Math.max(8, Math.round((scanProgress.done / scanProgress.total) * 100))
                            : 10
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50/90 border border-blue-200 px-4 py-3 text-xs text-blue-950">
                <div className="flex items-center gap-2">
                  <InfoCircleOutlined className="text-blue-600 text-sm shrink-0" />
                  <span>
                    Đã đối chiếu <strong>{cards.length} ảnh phiếu</strong> (sẵn sàng tạo{' '}
                    <strong className="text-emerald-700">{readyCards.length} PXK</strong>). Bấm vào
                    ảnh thu nhỏ bên trái để phóng to kiểm tra chữ viết tay, sửa SL giao / SL trả nếu
                    cần rồi bấm <strong>Xác nhận &amp; Tạo tất cả PXK</strong>.
                  </span>
                </div>
              </div>

              {cards.map((card, cardIdx) => {
                const borderColor = card.skipped
                  ? 'border-slate-200 opacity-65'
                  : card.deliveryStatus === 'full'
                    ? 'border-emerald-300'
                    : card.deliveryStatus === 'short'
                      ? 'border-amber-400'
                      : 'border-rose-300';

                return (
                  <div
                    key={`${card.imageIndex}-${card.fileName}`}
                    className={`rounded-2xl border-2 bg-white shadow-2xs overflow-hidden transition ${borderColor}`}
                  >
                    {/* HEADER CARD */}
                    <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-black">
                          ẢNH #{cardIdx + 1}
                        </span>
                        {card.matchedOrderCode ? (
                          <span className="text-xs font-extrabold text-slate-900">
                            PGH <span className="font-mono text-rose-600">#{card.matchedOrderCode}</span> —{' '}
                            {card.locationName}
                          </span>
                        ) : (
                          <span className="text-xs font-extrabold text-rose-700">
                            Chưa khớp PGH (AI đọc mã: {card.detectedCode || '—'} /{' '}
                            {card.detectedLocation || '—'})
                          </span>
                        )}
                        {card.matchedOrderDate && (
                          <span className="px-2 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[11px] font-bold">
                            {card.matchedOrderDate.includes('-')
                              ? card.matchedOrderDate.split('-').reverse().join('/')
                              : card.matchedOrderDate}
                          </span>
                        )}
                        {card.alreadyHasPxk ? (
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-extrabold">
                            Đã tạo PXK (#{card.existingPxkCode})
                          </span>
                        ) : card.deliveryStatus === 'full' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                            ✓ Giao đủ
                          </span>
                        ) : card.deliveryStatus === 'short' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-extrabold">
                            ⚠ Giao thiếu / Có trả hàng
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-extrabold">
                            ⚠ Ảnh mờ / Cần chọn PGH
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={card.skipped}
                            onChange={(e) =>
                              setCards((prev) =>
                                prev.map((x, i) =>
                                  i === cardIdx ? { ...x, skipped: e.target.checked } : x,
                                ),
                              )
                            }
                            className="h-4 w-4 rounded accent-slate-700 cursor-pointer"
                          />
                          <span>Bỏ qua phiếu này</span>
                        </label>
                        <span className="text-xs font-black text-emerald-700">
                          {formatCurrencyVnd(card.totalAmount)}
                        </span>
                      </div>
                    </div>

                    {!card.skipped && (
                      <div className="p-4 flex flex-col lg:flex-row gap-4">
                        {/* ẢNH THU NHỎ BÊN TRÁI (BẤM PHÓNG TO) */}
                        <div className="lg:w-44 shrink-0 space-y-2">
                          {card.previewUrl && (
                            <div
                              onClick={() => setZoomImageUrl(card.previewUrl)}
                              className="relative group rounded-xl border border-slate-200 overflow-hidden cursor-zoom-in bg-slate-100"
                            >
                              <img
                                src={card.previewUrl}
                                alt={card.fileName}
                                className="w-full h-44 lg:h-48 object-cover"
                              />
                              <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/35 transition flex items-center justify-center">
                                <span className="opacity-0 group-hover:opacity-100 px-2.5 py-1 rounded-lg bg-white text-slate-900 text-[11px] font-extrabold flex items-center gap-1 shadow">
                                  <EyeOutlined /> Phóng to
                                </span>
                              </div>
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 truncate text-center">
                            {card.fileName}
                          </div>
                        </div>

                        {/* BẢNG ĐỐI SOÁT BÊN PHẢI */}
                        <div className="flex-1 min-w-0 space-y-3">
                          {card.warning && (
                            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900 flex items-center gap-2">
                              <WarningOutlined className="text-amber-600 shrink-0" />
                              <span>{card.warning}</span>
                            </div>
                          )}

                          {card.handwrittenSummary && (
                            <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs text-indigo-900">
                              <strong>Ghi chú viết tay AI đọc được:</strong> {card.handwrittenSummary}
                            </div>
                          )}

                          {!card.matchedOrderId && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-slate-700">
                                Chọn PGH khớp thủ công:
                              </span>
                              <select
                                value={card.matchedOrderId || ''}
                                onChange={(e) => handleManualSelectPgh(cardIdx, e.target.value)}
                                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:border-blue-500 focus:outline-none max-w-md"
                              >
                                <option value="">-- Chọn PGH chưa có PXK --</option>
                                {availablePghs.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    #{p.code} — {p.locationName} ({p.dateStr})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="rounded-xl border border-slate-200 overflow-x-auto">
                            <table className="min-w-full border-collapse text-xs">
                              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200">
                                <tr>
                                  <th className="px-3 py-2 text-left">Sản phẩm</th>
                                  <th className="px-3 py-2 text-center w-20">SL PGH</th>
                                  <th className="px-3 py-2 text-center w-28">SL giao</th>
                                  <th className="px-3 py-2 text-center w-24">SL trả</th>
                                  <th className="px-3 py-2 text-left">Trạng thái / Viết tay</th>
                                  <th className="px-3 py-2 text-right w-28">Thành tiền</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {card.items.map((it, lineIdx) => {
                                  const netQty = Math.max(0, it.actualQty - it.returnedQty);
                                  const lineBefore = netQty * it.unitPrice;
                                  const lineTotal =
                                    lineBefore + Math.round((lineBefore * it.vatRate) / 100);
                                  const isDiff = it.diffQty !== 0 || it.returnedQty > 0;
                                  return (
                                    <tr
                                      key={`${cardIdx}-${lineIdx}`}
                                      className={isDiff ? 'bg-amber-50/70' : 'hover:bg-slate-50'}
                                    >
                                      <td className="px-3 py-2 font-bold text-slate-800">
                                        {it.productName}
                                        <span className="ml-1 text-[11px] font-normal text-slate-400">
                                          ({it.unit})
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 text-center font-bold text-slate-500">
                                        {it.pghQty}
                                      </td>
                                      <td className="px-3 py-2 text-center">
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          value={it.actualQty}
                                          onFocus={(e) => e.currentTarget.select()}
                                          onChange={(e) =>
                                            handleChangeLineQty(
                                              cardIdx,
                                              lineIdx,
                                              'actualQty',
                                              e.target.value,
                                            )
                                          }
                                          className="w-20 px-2 py-1 text-center font-black text-blue-700 bg-white border border-slate-300 rounded-lg focus:border-blue-600 focus:outline-none"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-center">
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          value={it.returnedQty}
                                          onFocus={(e) => e.currentTarget.select()}
                                          onChange={(e) =>
                                            handleChangeLineQty(
                                              cardIdx,
                                              lineIdx,
                                              'returnedQty',
                                              e.target.value,
                                            )
                                          }
                                          className="w-16 px-2 py-1 text-center font-bold text-rose-600 bg-white border border-slate-300 rounded-lg focus:border-rose-500 focus:outline-none"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-[11px]">
                                        {it.diffQty === 0 && it.returnedQty === 0 ? (
                                          <span className="text-emerald-700 font-bold">Đủ</span>
                                        ) : (
                                          <div className="space-y-0.5">
                                            {it.diffQty < 0 && (
                                              <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-extrabold mr-1">
                                                Thiếu {Math.abs(it.diffQty)}
                                              </span>
                                            )}
                                            {it.diffQty > 0 && (
                                              <span className="inline-block px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-extrabold mr-1">
                                                Dư +{it.diffQty}
                                              </span>
                                            )}
                                            {it.returnedQty > 0 && (
                                              <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-extrabold">
                                                Trả {it.returnedQty}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                        {it.handwrittenNote && (
                                          <div className="text-slate-500 italic mt-0.5">
                                            {it.handwrittenNote}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right font-bold text-slate-800 whitespace-nowrap">
                                        {formatCurrencyVnd(lineTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER STICKY */}
        <footer className="bg-white border-t border-slate-200 px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {step === 'preview' ? (
            <>
              <button
                type="button"
                onClick={() => setStep('input')}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                ← Quay lại chọn ảnh
              </button>
              <button
                type="button"
                disabled={isConfirming || readyCards.length === 0}
                onClick={() => void handleConfirmCreateAllPxk()}
                className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <CheckCircleOutlined />
                <span>
                  {isConfirming
                    ? 'Đang tạo PXK...'
                    : `Xác nhận & Tạo tất cả (${readyCards.length} PXK)`}
                </span>
              </button>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-500 font-semibold">
                Đã chọn: <strong className="text-slate-900">{queuedImages.length} ảnh</strong>
              </span>
              <button
                type="button"
                disabled={isScanning || queuedImages.length === 0}
                onClick={() => void handleScanAllImages()}
                className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <ScanOutlined />
                <span>
                  {isScanning
                    ? `Đang phân tích (${scanProgress.done}/${scanProgress.total})...`
                    : `Phân tích ${queuedImages.length} ảnh PGH bằng AI`}
                </span>
              </button>
            </>
          )}
        </footer>
      </div>

      {/* MODAL PHÓNG TO ẢNH ĐỂ ĐỐI CHIẾU CHỮ VIẾT TAY */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomImageUrl(null)}
        >
          <div
            className="relative max-w-5xl max-h-[92vh] bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer z-10"
            >
              <CloseOutlined />
            </button>
            <img
              src={zoomImageUrl}
              alt="Phóng to phiếu giao hàng"
              className="max-w-full max-h-[90vh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
