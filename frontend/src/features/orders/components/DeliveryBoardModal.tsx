import React, { useMemo, useState } from 'react';
import {
  CloseOutlined,
  FileExcelOutlined,
  PrinterOutlined,
  TableOutlined,
} from '@ant-design/icons';
import { SharedApprovedOrderRecord } from '../../../lib/kitchenProductionStore';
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
  dateLabel?: string;
}

interface DeliveryBoardGroup {
  locationName: string;
  address: string;
  items: Array<{
    productName: string;
    qty: number;
  }>;
}

export const DeliveryBoardModal: React.FC<DeliveryBoardModalProps> = ({
  isOpen,
  onClose,
  orders,
  dateLabel,
}) => {
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const [exporting, setExporting] = useState(false);

  const locationAddressMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of masterLocations) {
      if (loc.name) {
        map.set(loc.name.trim().toLowerCase(), loc.address || '');
      }
    }
    return map;
  }, [masterLocations]);

  // Chỉ lấy Phiếu Giao Hàng (PGH) đang hiển thị (không lấy PGH đã xóa/ẩn hoặc đã hủy) theo bộ lọc hiện tại
  const { groups, grandTotalQty, pghOrderCount } = useMemo(() => {
    const pghOrders = orders.filter(
      (o) =>
        o.kind !== 'pxk' &&
        !String(o.code || '').toUpperCase().startsWith('PXK') &&
        (o as any).isHidden !== true &&
        (o as any).status !== 'cancelled',
    );

    const groupMap = new Map<
      string,
      {
        locationName: string;
        address: string;
        itemsMap: Map<string, { productName: string; qty: number }>;
      }
    >();

    for (const ord of pghOrders) {
      const locName = (ord.locationName || ord.customerName || 'Chưa rõ địa điểm').trim();
      const key = locName.toLowerCase();
      const resolvedAddr =
        (ord.locationAddress || '').trim() || locationAddressMap.get(key) || '';

      let entry = groupMap.get(key);
      if (!entry) {
        entry = {
          locationName: locName,
          address: resolvedAddr,
          itemsMap: new Map(),
        };
        groupMap.set(key, entry);
      } else if (!entry.address && resolvedAddr) {
        entry.address = resolvedAddr;
      }

      for (const it of ord.items || []) {
        const qty = Number(it.quantity) || 0;
        if (qty <= 0) continue;
        const prodName = (it.name || it.sku || 'Sản phẩm').trim();
        const prodKey = prodName.toLowerCase();
        const existingItem = entry.itemsMap.get(prodKey);
        if (existingItem) {
          existingItem.qty = Number((existingItem.qty + qty).toFixed(2));
        } else {
          entry.itemsMap.set(prodKey, { productName: prodName, qty });
        }
      }
    }

    const list: DeliveryBoardGroup[] = [];
    let totalQty = 0;
    for (const g of groupMap.values()) {
      const items = Array.from(g.itemsMap.values());
      if (items.length === 0) continue;
      for (const it of items) totalQty += it.qty;
      list.push({
        locationName: g.locationName,
        address: g.address,
        items,
      });
    }

    return {
      groups: list,
      grandTotalQty: Number(totalQty.toFixed(2)),
      pghOrderCount: pghOrders.length,
    };
  }, [orders, locationAddressMap]);

  if (!isOpen) return null;

  const handleExportExcel = async () => {
    if (exporting || groups.length === 0) return;
    try {
      setExporting(true);
      const ExcelJS = await import('exceljs');
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Bang Giao Hang');

      ws.columns = [
        { header: 'TÊN ĐỊA ĐIỂM', key: 'location', width: 28 },
        { header: 'ĐỊA CHỈ', key: 'address', width: 42 },
        { header: 'TÊN SẢN PHẨM', key: 'product', width: 32 },
        { header: 'SỐ LƯỢNG', key: 'qty', width: 14 },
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
        const startRow = currentRowIdx;
        const endRow = currentRowIdx + group.items.length - 1;
        const isShaded = gIdx % 2 === 1;

        group.items.forEach((item, iIdx) => {
          const row = ws.getRow(currentRowIdx);
          row.height = 24;
          row.values = [
            iIdx === 0 ? group.locationName : '',
            iIdx === 0 ? group.address : '',
            item.productName,
            item.qty,
          ];
          row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            cell.font = {
              bold: colNumber === 1 || colNumber === 4,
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

        if (endRow > startRow) {
          ws.mergeCells(startRow, 1, endRow, 1);
          ws.mergeCells(startRow, 2, endRow, 2);
        }
      });

      // Dòng tổng cộng
      const totalRow = ws.getRow(currentRowIdx);
      totalRow.height = 26;
      totalRow.values = ['TỔNG CỘNG', '', '', grandTotalQty];
      ws.mergeCells(currentRowIdx, 1, currentRowIdx, 3);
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
        const trs = g.items
          .map((item, idx) => {
            const locCells =
              idx === 0
                ? `<td rowspan="${g.items.length}" class="col-loc">${escapeHtml(g.locationName)}</td>
                   <td rowspan="${g.items.length}" class="col-addr">${escapeHtml(g.address || '—')}</td>`
                : '';
            return `<tr style="background:${bg};">
              ${locCells}
              <td class="col-prod">${escapeHtml(item.productName)}</td>
              <td class="col-qty">${item.qty.toLocaleString('vi-VN')}</td>
            </tr>`;
          })
          .join('');
        return `<tbody class="loc-group">${trs}</tbody>`;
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
      <div><strong>${groups.length}</strong> địa điểm • <strong>${pghOrderCount}</strong> phiếu giao hàng</div>
      <div class="meta-badge">Tổng SL: ${grandTotalQty.toLocaleString('vi-VN')}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:23%;">Tên địa điểm</th>
        <th style="width:34%;">Địa chỉ của địa điểm</th>
        <th style="width:31%;">Tên sản phẩm</th>
        <th style="width:12%;white-space:nowrap;">Số lượng</th>
      </tr>
    </thead>
    ${rowsHtml}
    <tfoot>
      <tr>
        <td colspan="3" style="text-align:right;padding-right:16px;text-transform:uppercase;letter-spacing:0.5px;">Tổng cộng</td>
        <td style="text-align:center;">${grandTotalQty.toLocaleString('vi-VN')}</td>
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
                {groups.length} địa điểm ({pghOrderCount} PGH) • Tổng số lượng:{' '}
                <strong className="text-emerald-300">
                  {grandTotalQty.toLocaleString('vi-VN')}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[22%]">
                      Tên địa điểm
                    </th>
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[36%]">
                      Địa chỉ của địa điểm
                    </th>
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[30%]">
                      Tên sản phẩm
                    </th>
                    <th className="border border-slate-700 px-3.5 py-2.5 text-center w-[12%]">
                      Số lượng
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group, gIdx) => {
                    const rowBg = gIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
                    return group.items.map((item, iIdx) => (
                      <tr key={`${group.locationName}-${iIdx}`} className={rowBg}>
                        {iIdx === 0 && (
                          <>
                            <td
                              rowSpan={group.items.length}
                              className="border border-slate-800 px-3.5 py-2.5 text-center align-middle font-bold text-slate-900"
                            >
                              {group.locationName}
                            </td>
                            <td
                              rowSpan={group.items.length}
                              className="border border-slate-800 px-3.5 py-2.5 text-center align-middle text-slate-800 leading-snug"
                            >
                              {group.address || '—'}
                            </td>
                          </>
                        )}
                        <td className="border border-slate-800 px-3.5 py-2 text-center align-middle font-semibold text-slate-900">
                          {item.productName}
                        </td>
                        <td className="border border-slate-800 px-3.5 py-2 text-center align-middle font-black text-slate-900">
                          {item.qty.toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ));
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-200/90 font-black text-slate-900">
                    <td
                      colSpan={3}
                      className="border border-slate-800 px-4 py-2.5 text-right uppercase text-xs tracking-wide"
                    >
                      Tổng cộng
                    </td>
                    <td className="border border-slate-800 px-3.5 py-2.5 text-center text-sm">
                      {grandTotalQty.toLocaleString('vi-VN')}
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
