import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircleOutlined,
  CloseOutlined,
  FileExcelOutlined,
  FireOutlined,
  LoadingOutlined,
  PrinterOutlined,
  TableOutlined,
} from '@ant-design/icons';
import {
  buildPxkCodeLookup,
  getOverdueUndeliveredDays,
  getPghDeliveryState,
  PghDeliveryState,
  SharedApprovedOrderRecord,
  syncOrdersFromBackend,
} from '../../../lib/kitchenProductionStore';
import { httpRequest } from '../../../lib/httpClient';
import {
  MASTER_KEYS,
  MasterLocation,
  useMasterList,
} from '../../../lib/masterDataStore';
import { showNotify } from '../../../lib/notify';

interface DeliveryBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: SharedApprovedOrderRecord[];
  allOrders?: SharedApprovedOrderRecord[];
  dateLabel?: string;
  onPxkCreated?: () => void;
  onOpenKitchenReport?: (mode: 'all' | 'approved' | 'undelivered') => void;
}

interface DeliveryBoardRow {
  key: string;
  orderId: string;
  orderCode: string;
  locationName: string;
  address: string;
  createdDateStr: string;
  createdTimeStr: string;
  createdTs: number;
  deliveryState: PghDeliveryState;
  hasAllPxk: boolean;
  isDelivered: boolean;
  overdueDays: number;
  totalQty: number;
}

function formatCreatedDateParts(
  createdAt?: string,
  fallbackDateStr?: string,
): { date: string; time: string } {
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return { date: `${dd}/${mm}/${yyyy}`, time: `${hh}:${min}` };
    }
  }
  return { date: fallbackDateStr || '—', time: '' };
}

export const DeliveryBoardModal: React.FC<DeliveryBoardModalProps> = ({
  isOpen,
  onClose,
  orders,
  allOrders,
  dateLabel,
  onPxkCreated,
  onOpenKitchenReport,
}) => {
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const [exporting, setExporting] = useState(false);
  // Lớp 1 chống double-click: khóa đồng bộ tức thì bằng Ref (0ms) + state hiển thị loading
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const [creatingKeys, setCreatingKeys] = useState<Record<string, boolean>>({});
  const [localApprovalOverride, setLocalApprovalOverride] = useState<Record<string, boolean>>({});
  const [sortBy, setSortBy] = useState<'default' | 'createdAt' | 'status'>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleToggleSort = (field: 'createdAt' | 'status') => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  // Xoá override tạm mỗi khi danh sách orders từ server cập nhật (tránh lệch trạng thái realtime)
  useEffect(() => {
    setLocalApprovalOverride({});
  }, [orders]);

  const locationAddressMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of masterLocations) {
      if (loc.name) {
        map.set(loc.name.trim().toLowerCase(), loc.address || '');
      }
    }
    return map;
  }, [masterLocations]);

  // Tách riêng từng Phiếu Giao Hàng (PGH) thành 1 dòng (kèm Mã đơn & Ngày lên đơn thực tế)
  const { groups, grandTotalQty, pghOrderCount, deliveredGroupCount, overdueCount } = useMemo(() => {
    const sourceForPxkCheck = allOrders && allOrders.length > 0 ? allOrders : orders;
    const pxkLookup = buildPxkCodeLookup(sourceForPxkCheck);

    const pghOrders = orders.filter(
      (o) =>
        o.kind !== 'pxk' &&
        !String(o.code || '').toUpperCase().startsWith('PXK') &&
        (o as any).isHidden !== true &&
        (o as any).status !== 'cancelled',
    );

    const list: DeliveryBoardRow[] = [];
    let totalQtyAll = 0;
    let deliveredCount = 0;
    let overdueTotal = 0;

    for (const ord of pghOrders) {
      const locName = (ord.locationName || ord.customerName || 'Chưa rõ địa điểm').trim();
      const locKey = locName.toLowerCase();
      const resolvedAddr =
        (ord.locationAddress || '').trim() || locationAddressMap.get(locKey) || '';
      const deliveryState = getPghDeliveryState(ord, pxkLookup);
      const hasAllPxk = deliveryState === 'pxk_created';
      const override = localApprovalOverride[ord.id];
      const isDelivered =
        hasAllPxk ||
        (override !== undefined ? override : deliveryState === 'approved');
      const overdueDays = isDelivered
        ? 0
        : getOverdueUndeliveredDays(ord, pxkLookup);

      let ordQty = 0;
      for (const it of ord.items || []) {
        const q = Number(it.quantity) || 0;
        if (q > 0) ordQty += q;
      }
      totalQtyAll += ordQty;
      if (isDelivered) deliveredCount++;
      if (overdueDays > 0) overdueTotal++;

      const createdParts = formatCreatedDateParts(ord.createdAt, ord.dateStr);
      const createdTs = ord.createdAt
        ? new Date(ord.createdAt).getTime() || 0
        : 0;
      list.push({
        key: ord.id,
        orderId: ord.id,
        orderCode: ord.code,
        locationName: locName,
        address: resolvedAddr,
        createdDateStr: createdParts.date,
        createdTimeStr: createdParts.time,
        createdTs,
        deliveryState,
        hasAllPxk,
        isDelivered,
        overdueDays,
        totalQty: Number(ordQty.toFixed(2)),
      });
    }

    if (sortBy === 'createdAt') {
      list.sort((a, b) =>
        sortDir === 'asc'
          ? a.createdTs - b.createdTs
          : b.createdTs - a.createdTs,
      );
    } else if (sortBy === 'status') {
      const rank = (r: DeliveryBoardRow) =>
        r.hasAllPxk ? 2 : r.isDelivered ? 1 : 0;
      list.sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return sortDir === 'asc' ? diff : -diff;
        return a.createdTs - b.createdTs;
      });
    }

    return {
      groups: list,
      grandTotalQty: Number(totalQtyAll.toFixed(2)),
      pghOrderCount: pghOrders.length,
      deliveredGroupCount: deliveredCount,
      overdueCount: overdueTotal,
    };
  }, [orders, allOrders, locationAddressMap, localApprovalOverride, sortBy, sortDir]);

  const handleToggleApproveDelivery = async (
    row: DeliveryBoardRow,
    nextApproved: boolean,
  ) => {
    if (row.hasAllPxk || inFlightKeysRef.current.has(row.key)) {
      return;
    }

    const numId = Number(row.orderId);
    if (!Number.isInteger(numId) || numId <= 0) return;

    inFlightKeysRef.current.add(row.key);
    setCreatingKeys((prev) => ({ ...prev, [row.key]: true }));

    try {
      await httpRequest('/orders/delivery-approval', {
        method: 'PATCH',
        body: JSON.stringify({
          orderIds: [numId],
          approved: nextApproved,
        }),
      });

      setLocalApprovalOverride((prev) => ({ ...prev, [row.key]: nextApproved }));
      await syncOrdersFromBackend(true);
      onPxkCreated?.();
      showNotify(
        'success',
        nextApproved
          ? `Đã duyệt giao phiếu #${row.orderCode} (${row.locationName})!`
          : `Đã huỷ duyệt giao phiếu #${row.orderCode} (${row.locationName}).`,
      );
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || `Không thể cập nhật trạng thái duyệt cho #${row.orderCode}!`,
      );
    } finally {
      inFlightKeysRef.current.delete(row.key);
      setCreatingKeys((prev) => {
        const next = { ...prev };
        delete next[row.key];
        return next;
      });
    }
  };

  if (!isOpen) return null;

  const handleExportExcel = async () => {
    if (exporting || groups.length === 0) return;
    try {
      setExporting(true);
      const ExcelJS = await import('exceljs');
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Bang Giao Hang');

      ws.columns = [
        { header: 'MÃ ĐƠN', key: 'code', width: 14 },
        { header: 'TÊN ĐỊA ĐIỂM', key: 'location', width: 32 },
        { header: 'ĐỊA CHỈ CỦA ĐỊA ĐIỂM', key: 'address', width: 48 },
        { header: 'NGÀY LÊN ĐƠN', key: 'createdDate', width: 18 },
      ];

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FF1E293B' } },
        left: { style: 'thin', color: { argb: 'FF1E293B' } },
        bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
        right: { style: 'thin', color: { argb: 'FF1E293B' } },
      };

      const headerRow = ws.getRow(1);
      headerRow.height = 28;
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0B1329' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = thinBorder;
      });

      let currentRowIdx = 2;
      groups.forEach((group, gIdx) => {
        const isShaded = gIdx % 2 === 1;
        const row = ws.getRow(currentRowIdx);
        row.height = 24;
        row.values = [
          group.orderCode,
          group.locationName,
          group.address || '—',
          group.createdTimeStr
            ? `${group.createdDateStr} ${group.createdTimeStr}`
            : group.createdDateStr,
        ];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = {
            bold: colNumber === 1 || colNumber === 2,
            size: 11,
            color: { argb: 'FF0F172A' },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true,
          };
          cell.border = thinBorder;
          if (isShaded) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF1F5F9' },
            };
          }
        });
        currentRowIdx++;
      });

      // Dòng tổng cộng
      const totalRow = ws.getRow(currentRowIdx);
      totalRow.height = 26;
      totalRow.values = ['TỔNG CỘNG', `${groups.length} đơn PGH`, '', ''];
      totalRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE2E8F0' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = thinBorder;
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeDate = (dateLabel || 'hom-nay').replace(/[^\dA-Za-z_-]+/g, '_');
      a.download = `BangGiaoHang_PGH_${safeDate}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showNotify('success', 'Đã xuất file Excel Bảng giao hàng (gộp ô chuẩn mẫu)!');
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể xuất file Excel!');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    if (groups.length === 0) return;
    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const logoUrl = `${window.location.origin}/logo-leaf-512.png`;

    const rowsHtml = groups
      .map((g, gIdx) => {
        const bg = gIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        const createdText = g.createdTimeStr
          ? `${g.createdDateStr} ${g.createdTimeStr}`
          : g.createdDateStr;
        return `<tbody class="loc-group"><tr style="background:${bg};">
          <td style="text-align:center;font-weight:800;white-space:nowrap;">#${escapeHtml(g.orderCode)}</td>
          <td class="col-loc">${escapeHtml(g.locationName)}</td>
          <td class="col-addr">${escapeHtml(g.address || '—')}</td>
          <td style="text-align:center;white-space:nowrap;">${escapeHtml(createdText)}</td>
        </tr></tbody>`;
      })
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bảng Giao Hàng (PGH) ${dateLabel ? `- ${escapeHtml(dateLabel)}` : ''}</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @page { size: A4 portrait; margin: 12mm; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      margin: 0;
      padding: 16px 20px;
      color: #0f172a;
      background: #ffffff;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 12px;
      margin-bottom: 14px;
      border-bottom: 2px solid #0b1329;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand img {
      width: 54px;
      height: 54px;
      object-fit: contain;
    }
    .title {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.4px;
      color: #0b1329;
      text-transform: uppercase;
    }
    .subtitle {
      margin: 3px 0 0;
      font-size: 12px;
      color: #475569;
      font-weight: 600;
    }
    .meta-box {
      text-align: right;
      font-size: 12px;
      line-height: 1.5;
      color: #334155;
    }
    .meta-badge {
      display: inline-block;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      border-radius: 6px;
      padding: 2px 8px;
      font-weight: 800;
      font-size: 12px;
      margin-top: 2px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    thead th {
      background: #0b1329;
      color: #ffffff;
      border: 1px solid #0b1329;
      padding: 10px 10px;
      text-transform: uppercase;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.4px;
      text-align: center;
    }
    tbody.loc-group {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    td {
      border: 1px solid #334155;
      padding: 9px 11px;
      vertical-align: middle;
      line-height: 1.4;
    }
    .col-loc {
      font-weight: 800;
      text-align: center;
      color: #0f172a;
    }
    .col-addr {
      text-align: center;
      color: #334155;
      font-size: 12.5px;
    }
    .col-prod {
      text-align: center;
      font-weight: 600;
      color: #0f172a;
    }
    .col-qty {
      text-align: center;
      font-weight: 800;
      font-size: 14px;
      color: #0b1329;
      white-space: nowrap;
    }
    tfoot td {
      background: #e2e8f0;
      border: 1px solid #0b1329;
      padding: 10px 12px;
      font-weight: 800;
      font-size: 14px;
      color: #0b1329;
    }
    .footer-note {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'" />
      <div>
        <h1 class="title">Bảng Tổng Hợp Giao Hàng (PGH)</h1>
      </div>
    </div>
    <div class="meta-box">
      ${dateLabel ? `<div><strong>Ngày giao:</strong> ${escapeHtml(dateLabel)}</div>` : ''}
      <div><strong>${pghOrderCount}</strong> phiếu giao hàng</div>
      <div class="meta-badge">Tổng SL: ${grandTotalQty.toLocaleString('vi-VN')}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:12%;">Mã đơn</th>
        <th style="width:28%;">Tên địa điểm</th>
        <th style="width:42%;">Địa chỉ của địa điểm</th>
        <th style="width:18%;">Ngày lên đơn</th>
      </tr>
    </thead>
    ${rowsHtml}
    <tfoot>
      <tr>
        <td colspan="3" style="text-align:right;padding-right:16px;text-transform:uppercase;letter-spacing:0.5px;">Tổng cộng</td>
        <td style="text-align:center;">${pghOrderCount} đơn PGH</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    // In trực tiếp ngay trên trang hiện tại bằng iframe ẩn (không mở tab about:blank mới)
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      showNotify('error', 'Không thể khởi tạo khung in trên trình duyệt này.');
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    iframe.contentWindow.onafterprint = cleanup;
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(cleanup, 60_000);
      }
    }, 250);
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-[95vw] max-w-[1440px] h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <header className="bg-[#0b1329] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
              <TableOutlined className="text-base" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider">
                Bảng giao hàng theo địa điểm (PGH)
              </h3>
              <p className="text-[11px] text-slate-300">
                {dateLabel ? `Lọc: ${dateLabel} • ` : ''}
                {pghOrderCount} đơn PGH • Đã duyệt/giao:{' '}
                <strong className="text-amber-300">
                  {deliveredGroupCount}/{groups.length}
                </strong>{' '}
                • Tổng số lượng:{' '}
                <strong className="text-emerald-300">
                  {grandTotalQty.toLocaleString('vi-VN')}
                </strong>
                {overdueCount > 0 && (
                  <>
                    {' '}•{' '}
                    <strong className="text-rose-400">
                      ⚠️ {overdueCount} đơn quá 3 ngày chưa giao
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenKitchenReport && (
              <button
                type="button"
                disabled={groups.length === 0}
                onClick={() => onOpenKitchenReport('all')}
                className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                title="Xem tổng đơn bếp (có bộ lọc Tất cả / Đã duyệt / Chưa giao)"
              >
                <FireOutlined />
                <span>Tổng ĐH bếp</span>
              </button>
            )}
            <button
              type="button"
              disabled={exporting || groups.length === 0}
              onClick={() => void handleExportExcel()}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <FileExcelOutlined />
              <span>{exporting ? 'Đang xuất...' : 'Xuất Excel'}</span>
            </button>
            <button
              type="button"
              disabled={groups.length === 0}
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <PrinterOutlined />
              <span>In bảng</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer transition"
              title="Đóng"
            >
              <CloseOutlined />
            </button>
          </div>
        </header>

        {/* BODY: BẢNG GỘP Ô CHUẨN MẪU */}
        <div className="flex-1 overflow-auto p-4 sm:p-5 bg-slate-50/40">
          {groups.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400 font-semibold">
              Không có Phiếu Giao Hàng (PGH) nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="overflow-x-auto bg-white rounded-xl shadow-xs">
              <table className="w-full border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase text-[11px] tracking-wide">
                    <th className="border border-slate-700 px-3 py-2.5 text-center w-[10%]">
                      Mã đơn
                    </th>
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[26%]">
                      Tên địa điểm
                    </th>
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[36%]">
                      Địa chỉ của địa điểm
                    </th>
                    <th
                      onClick={() => handleToggleSort('createdAt')}
                      className="border border-slate-700 px-3 py-2.5 text-center w-[14%] cursor-pointer select-none hover:text-amber-200 transition-colors"
                      title="Bấm để sắp xếp theo ngày lên đơn (Cũ nhất ↔ Mới nhất)"
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>Ngày lên đơn</span>
                        <span className="text-[10px] text-amber-300">
                          {sortBy === 'createdAt'
                            ? sortDir === 'asc'
                              ? '▲'
                              : '▼'
                            : '⇅'}
                        </span>
                      </span>
                    </th>
                    <th
                      onClick={() => handleToggleSort('status')}
                      className="border border-slate-700 px-3 py-2.5 text-center w-[14%] cursor-pointer select-none hover:text-amber-200 transition-colors"
                      title="Bấm để sắp xếp theo trạng thái (Chưa duyệt ↔ Đã duyệt / PXK)"
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>Thao tác</span>
                        <span className="text-[10px] text-amber-300">
                          {sortBy === 'status'
                            ? sortDir === 'asc'
                              ? '▲'
                              : '▼'
                            : '⇅'}
                        </span>
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group, gIdx) => {
                    const isOverdue = group.overdueDays > 0;
                    const rowBg = group.hasAllPxk
                      ? 'bg-[#ecfdf5]'
                      : group.isDelivered
                        ? 'bg-amber-50/70'
                        : isOverdue
                          ? 'bg-rose-50'
                          : gIdx % 2 === 1
                            ? 'bg-slate-50'
                            : 'bg-white';
                    const isCreating = Boolean(creatingKeys[group.key]);
                    return (
                      <tr key={group.key} className={rowBg}>
                        <td
                          className={`border border-slate-800 px-2.5 py-3 text-center align-middle font-mono font-black whitespace-nowrap ${
                            isOverdue ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          #{group.orderCode}
                        </td>
                        <td
                          className={`border border-slate-800 px-3.5 py-3 text-center align-middle font-bold ${
                            isOverdue ? 'text-rose-900' : 'text-slate-900'
                          }`}
                        >
                          {group.locationName}
                        </td>
                        <td className="border border-slate-800 px-3.5 py-3 text-center align-middle text-slate-800 leading-snug">
                          {group.address || '—'}
                        </td>
                        <td className="border border-slate-800 px-2.5 py-3 text-center align-middle whitespace-nowrap">
                          <div
                            className={`font-bold text-xs ${
                              isOverdue ? 'text-rose-700' : 'text-slate-800'
                            }`}
                          >
                            {group.createdDateStr}
                          </div>
                          {group.createdTimeStr && (
                            <div
                              className={`text-[10px] ${
                                isOverdue ? 'text-rose-500' : 'text-slate-500'
                              }`}
                            >
                              {group.createdTimeStr}
                            </div>
                          )}
                          {isOverdue && (
                            <div className="mt-1 inline-block rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              ⚠️ Quá {group.overdueDays} ngày
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-800 px-2.5 py-2.5 text-center align-middle">
                          {group.hasAllPxk ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-extrabold whitespace-nowrap">
                              <CheckCircleOutlined />
                              <span>Đã tạo PXK</span>
                            </span>
                          ) : group.isDelivered ? (
                            <button
                              type="button"
                              disabled={isCreating}
                              onClick={() => void handleToggleApproveDelivery(group, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-extrabold whitespace-nowrap cursor-pointer transition disabled:opacity-60"
                              title="Đã duyệt giao (bấm để huỷ duyệt nếu nhầm)"
                            >
                              {isCreating ? (
                                <LoadingOutlined />
                              ) : (
                                <CheckCircleOutlined />
                              )}
                              <span>Dự kiến giao</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isCreating}
                              onClick={() => void handleToggleApproveDelivery(group, true)}
                              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-wait text-white text-xs font-extrabold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
                              title="Duyệt giao hàng (đổi màu vàng đơn PGH, không tự tạo PXK)"
                            >
                              {isCreating ? (
                                <>
                                  <LoadingOutlined />
                                  <span>Đang duyệt...</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircleOutlined />
                                  <span>Duyệt</span>
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-200/90 font-black text-slate-900">
                    <td
                      colSpan={4}
                      className="border border-slate-800 px-4 py-2.5 text-right uppercase text-xs tracking-wide"
                    >
                      Tổng cộng: {pghOrderCount} đơn PGH
                    </td>
                    <td className="border border-slate-800 px-3 py-2.5 text-center text-xs text-emerald-800">
                      {deliveredGroupCount}/{groups.length} đã duyệt/giao
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
