import type ExcelJS from 'exceljs';
import {
  calcOrderTotals,
  SharedApprovedOrderRecord,
} from '../../../lib/kitchenProductionStore';
import {
  convertNumberToVietnameseWords,
  formatDisplayDate,
  parseOrderDate,
} from '../../../lib/formatters';
import { getCompanyDeliveryInfo } from '../../../lib/companySettings';
import {
  MASTER_KEYS,
  MasterCustomer,
  readMasterList,
} from '../../../lib/masterDataStore';

export interface ExportDebtExcelParams {
  orders: SharedApprovedOrderRecord[];
  isOrderPaid: (order: SharedApprovedOrderRecord) => boolean;
  customerName?: string;
  locationName?: string;
  dateFrom?: Date | null;
  dateTo?: Date | null;
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatFileDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function makeUniqueSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned = rawName
    .replace(/[\\/*?:[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Địa điểm';
  let base = cleaned.slice(0, 31).trim();
  if (!usedNames.has(base.toLowerCase())) {
    usedNames.add(base.toLowerCase());
    return base;
  }
  let idx = 2;
  while (true) {
    const suffix = ` (${idx})`;
    const candidate = `${base.slice(0, 31 - suffix.length).trim()}${suffix}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    idx += 1;
  }
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

const NUM_FMT_MONEY = '#,##0';

/**
 * Tạo ảnh PNG logo mờ (watermark) bằng canvas để chèn chìm giữa bảng Excel mà không che chữ
 */
async function createWatermarkPngBuffer(
  imageUrl: string,
  opacity = 0.08,
  size = 256,
): Promise<ArrayBuffer | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imageUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);
    ctx.globalAlpha = opacity;
    const scale = Math.min(size / img.width, size / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) return null;
    return await blob.arrayBuffer();
  } catch (err) {
    console.warn('[debtExcelExport] Không thể tạo logo chìm watermark:', err);
    return null;
  }
}

/**
 * Xuất file Excel (.xlsx) công nợ chuẩn định dạng:
 * - Sheet 1 ("Tổng Thanh Toán"): NGÀY | ĐỊA ĐIỂM (merge theo địa điểm) | TỔNG TIỀN + dòng TỔNG nền vàng chữ đỏ
 * - Các sheet tiếp theo (mỗi Địa Điểm 1 sheet): Chi tiết từng ngày (merge cột Ngày) lấy sản phẩm gì, dòng cộng từng ngày nền xám nhạt, dòng TỔNG nền vàng chữ đỏ.
 * Tên file: Doanh thu {Khách Hàng} {Khoảng ngày}.xlsx
 */
export async function exportDebtWorkbook({
  orders,
  customerName,
  locationName,
  dateFrom,
  dateTo,
}: ExportDebtExcelParams): Promise<string> {
  const targetCustomer =
    customerName && locationName
      ? `${customerName} - ${locationName}`
      : locationName || customerName || 'Tất cả khách hàng';

  const fromStr = dateFrom ? formatFileDate(dateFrom) : '';
  const toStr = dateTo ? formatFileDate(dateTo) : '';
  const dateRangeFileLabel =
    fromStr && toStr
      ? fromStr === toStr
        ? fromStr
        : `${fromStr} - ${toStr}`
      : fromStr || toStr || formatFileDate(new Date());

  // Sắp xếp đơn hàng theo ngày tăng dần, rồi mã phiếu
  const sortedOrders = [...orders].sort((a, b) => {
    const ta = parseOrderDate(a.dateStr)?.getTime() || 0;
    const tb = parseOrderDate(b.dateStr)?.getTime() || 0;
    if (ta !== tb) return ta - tb;
    return a.code.localeCompare(b.code, 'vi');
  });

  // Nhóm đơn theo Địa điểm -> theo Ngày
  interface DayProductRow {
    name: string;
    unit: string;
    qtyDelivered: number;
    qtyReturned: number;
    unitPrice: number;
    vatRate: number;
    amountBeforeVat: number;
    vatAmount: number;
    totalAfterVat: number;
  }

  interface LocationDayGroup {
    dateStr: string;
    orderCode: string;
    timestamp: number;
    dayBeforeVat: number;
    dayVat: number;
    dayTotal: number;
    dayDeliveredQty: number;
    dayReturnedQty: number;
    products: DayProductRow[];
    slipImageUrls: string[];
  }

  interface LocationExportGroup {
    locationName: string;
    days: LocationDayGroup[];
    locationBeforeVat: number;
    locationVat: number;
    locationTotal: number;
    locationDeliveredQty: number;
    locationReturnedQty: number;
  }

  const locMap = new Map<string, SharedApprovedOrderRecord[]>();
  sortedOrders.forEach((ord) => {
    const locKey = (ord.locationName || ord.customerName || 'Địa điểm').trim();
    const list = locMap.get(locKey) || [];
    list.push(ord);
    locMap.set(locKey, list);
  });

  const locationGroups: LocationExportGroup[] = Array.from(locMap.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'vi'))
    .map(([locName, locOrders]) => {
      // Tách riêng từng phiếu (kể cả khi cùng 1 ngày có 2 mã phiếu khác nhau) để mỗi phiếu giữ đúng 1 link ảnh riêng
      const days: LocationDayGroup[] = [...locOrders]
        .sort((a, b) => {
          const ta = parseOrderDate(a.dateStr)?.getTime() || 0;
          const tb = parseOrderDate(b.dateStr)?.getTime() || 0;
          if (ta !== tb) return ta - tb;
          return (a.code || '').localeCompare(b.code || '', 'vi');
        })
        .map((ord) => {
          const dateStr = ord.dateStr;
          const ts = parseOrderDate(dateStr)?.getTime() || 0;
          let dayBeforeVat = 0;
          let dayVat = 0;
          let dayTotal = 0;
          let dayDeliveredQty = 0;
          let dayReturnedQty = 0;
          const products: DayProductRow[] = [];

          if (!ord.items || ord.items.length === 0) {
            const t = calcOrderTotals(ord);
            dayBeforeVat += t.beforeVat;
            dayVat += t.vat;
            dayTotal += t.afterVat;
          } else {
            ord.items.forEach((it) => {
              const qtyDel = Number(it.quantity) || 0;
              const qtyRet = Number(it.returnedQty) || 0;
              dayDeliveredQty += qtyDel;
              dayReturnedQty += qtyRet;
              const netQty = qtyDel - qtyRet;
              const price = Number(it.price) || 0;
              const vatRate = Number(it.vatRate) || 0;
              const lineBefore = netQty * price;
              const lineVat = Math.round((lineBefore * vatRate) / 100);
              const lineAfter = lineBefore + lineVat;
              dayBeforeVat += lineBefore;
              dayVat += lineVat;
              dayTotal += lineAfter;

              products.push({
                name: it.name,
                unit: it.unit || 'Chai',
                qtyDelivered: qtyDel,
                qtyReturned: qtyRet,
                unitPrice: price,
                vatRate,
                amountBeforeVat: lineBefore,
                vatAmount: lineVat,
                totalAfterVat: lineAfter,
              });
            });
          }

          const slipUrl = (ord.slipImageUrl || '').trim();
          const slipImageUrls = slipUrl ? [slipUrl] : [];

          return {
            dateStr,
            orderCode: (ord.code || '').trim(),
            timestamp: ts,
            dayBeforeVat,
            dayVat,
            dayTotal,
            dayDeliveredQty,
            dayReturnedQty,
            products,
            slipImageUrls,
          };
        });

      const locationBeforeVat = days.reduce((s, d) => s + d.dayBeforeVat, 0);
      const locationVat = days.reduce((s, d) => s + d.dayVat, 0);
      const locationTotal = days.reduce((s, d) => s + d.dayTotal, 0);
      const locationDeliveredQty = days.reduce((s, d) => s + d.dayDeliveredQty, 0);
      const locationReturnedQty = days.reduce((s, d) => s + d.dayReturnedQty, 0);
      return {
        locationName: locName,
        days,
        locationBeforeVat,
        locationVat,
        locationTotal,
        locationDeliveredQty,
        locationReturnedQty,
      };
    });

  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VietThangFood ERP';
  wb.created = new Date();

  const usedSheetNames = new Set<string>(['tổng thanh toán']);

  // =========================================================================
  // SHEET 1: TỔNG THANH TOÁN
  // ĐỊA ĐIỂM | NGÀY | SỐ ĐƠN HÀNG | TÊN SẢN PHẨM | SỐ LƯỢNG | TRẢ HÀNG | GIÁ | THÀNH TIỀN | THUẾ | TỔNG | ẢNH GIAO HÀNG
  // =========================================================================
  const wsSummary = wb.addWorksheet('Tổng Thanh Toán');
  wsSummary.columns = [
    { key: 'location', width: 30 },
    { key: 'date', width: 15 },
    { key: 'orderCode', width: 15 },
    { key: 'productName', width: 32 },
    { key: 'qtyDelivered', width: 14 },
    { key: 'qtyReturned', width: 14 },
    { key: 'unitPrice', width: 14 },
    { key: 'amountBeforeVat', width: 16 },
    { key: 'vatAmount', width: 14 },
    { key: 'totalAfterVat', width: 16 },
    { key: 'slipImage', width: 18 },
  ];

  // Header Row 1 (A1:K1)
  const headerRow = wsSummary.addRow([
    'ĐỊA ĐIỂM',
    'NGÀY',
    'SỐ ĐƠN HÀNG',
    'TÊN SẢN PHẨM',
    'SỐ LƯỢNG',
    'TRẢ HÀNG',
    'GIÁ',
    'THÀNH TIỀN',
    'THUẾ',
    'TỔNG',
    'ẢNH GIAO HÀNG',
  ]);
  headerRow.height = 24;
  for (let col = 1; col <= 11; col++) {
    const cell = headerRow.getCell(col);
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  }

  let grandDeliveredAll = 0;
  let grandReturnedAll = 0;
  let grandBeforeVatAll = 0;
  let grandVatAll = 0;
  let grandTotalAll = 0;

  locationGroups.forEach((locGroup) => {
    const startRowIdx = wsSummary.rowCount + 1;
    locGroup.days.forEach((day) => {
      grandDeliveredAll += day.dayDeliveredQty;
      grandReturnedAll += day.dayReturnedQty;
      grandBeforeVatAll += day.dayBeforeVat;
      grandVatAll += day.dayVat;
      grandTotalAll += day.dayTotal;

      const dayProducts =
        day.products.length > 0
          ? day.products
          : [
              {
                name: '',
                unit: '',
                qtyDelivered: day.dayDeliveredQty,
                qtyReturned: day.dayReturnedQty,
                unitPrice: 0,
                vatRate: 0,
                amountBeforeVat: day.dayBeforeVat,
                vatAmount: day.dayVat,
                totalAfterVat: day.dayTotal,
              },
            ];

      const dayStartRow = wsSummary.rowCount + 1;
      dayProducts.forEach((prod, pIdx) => {
        const row = wsSummary.addRow([
          locGroup.locationName,
          pIdx === 0 ? day.dateStr : '',
          pIdx === 0 ? day.orderCode : '',
          prod.name,
          Number(prod.qtyDelivered),
          Number(prod.qtyReturned),
          Number(prod.unitPrice),
          Number(prod.amountBeforeVat),
          Number(prod.vatAmount),
          Number(prod.totalAfterVat),
          '',
        ]);
        row.height = 20;

        row.getCell(1).font = { name: 'Calibri', size: 11 };
        row.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        row.getCell(1).border = THIN_BORDER;

        row.getCell(2).font = { name: 'Calibri', size: 11 };
        row.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
        row.getCell(2).border = THIN_BORDER;

        row.getCell(3).font = { name: 'Calibri', size: 11, bold: true };
        row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
        row.getCell(3).border = THIN_BORDER;

        row.getCell(4).font = { name: 'Calibri', size: 11 };
        row.getCell(4).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        row.getCell(4).border = THIN_BORDER;

        row.getCell(5).font = { name: 'Calibri', size: 11 };
        row.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };
        row.getCell(5).numFmt = NUM_FMT_MONEY;
        row.getCell(5).border = THIN_BORDER;

        row.getCell(6).font = {
          name: 'Calibri',
          size: 11,
          color: prod.qtyReturned > 0 ? { argb: 'FFDC2626' } : { argb: 'FF000000' },
        };
        row.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
        row.getCell(6).numFmt = NUM_FMT_MONEY;
        row.getCell(6).border = THIN_BORDER;

        for (let moneyCol = 7; moneyCol <= 10; moneyCol++) {
          const mc = row.getCell(moneyCol);
          mc.font = {
            name: 'Calibri',
            size: 11,
            bold: moneyCol === 10,
          };
          mc.alignment = { vertical: 'middle', horizontal: 'right' };
          mc.numFmt = NUM_FMT_MONEY;
          mc.border = THIN_BORDER;
        }

        const imgCell = row.getCell(11);
        imgCell.border = THIN_BORDER;
        imgCell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (pIdx === 0 && day.slipImageUrls.length > 0) {
          const firstUrl = day.slipImageUrls[0];
          imgCell.value = {
            text:
              day.slipImageUrls.length > 1
                ? `Xem ảnh (${day.slipImageUrls.length})`
                : 'Xem ảnh',
            hyperlink: firstUrl,
            tooltip: firstUrl,
          };
          imgCell.font = {
            name: 'Calibri',
            size: 11,
            color: { argb: 'FF1D4ED8' },
            underline: true,
          };
        } else {
          imgCell.font = { name: 'Calibri', size: 11 };
        }
      });

      const dayEndRow = wsSummary.rowCount;
      if (dayEndRow > dayStartRow) {
        wsSummary.mergeCells(dayStartRow, 2, dayEndRow, 2);
        wsSummary.mergeCells(dayStartRow, 3, dayEndRow, 3);
        wsSummary.mergeCells(dayStartRow, 11, dayEndRow, 11);
        for (let r = dayStartRow; r <= dayEndRow; r++) {
          wsSummary.getCell(r, 2).border = THIN_BORDER;
          wsSummary.getCell(r, 3).border = THIN_BORDER;
          wsSummary.getCell(r, 11).border = THIN_BORDER;
        }
        wsSummary.getCell(dayStartRow, 2).alignment = { vertical: 'middle', horizontal: 'left' };
        wsSummary.getCell(dayStartRow, 3).alignment = { vertical: 'middle', horizontal: 'center' };
        wsSummary.getCell(dayStartRow, 11).alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });

    const endRowIdx = wsSummary.rowCount;
    if (endRowIdx > startRowIdx) {
      wsSummary.mergeCells(startRowIdx, 1, endRowIdx, 1);
      for (let r = startRowIdx; r <= endRowIdx; r++) {
        wsSummary.getCell(r, 1).border = THIN_BORDER;
      }
      wsSummary.getCell(startRowIdx, 1).alignment = {
        vertical: 'middle',
        horizontal: 'left',
        wrapText: true,
      };
    }

    // Dòng Tổng số lượng, trả hàng & tiền của từng địa điểm ngay dưới địa điểm đó
    const locSubRow = wsSummary.addRow([
      '',
      '',
      '',
      '',
      Number(locGroup.locationDeliveredQty),
      Number(locGroup.locationReturnedQty),
      '',
      Number(locGroup.locationBeforeVat),
      Number(locGroup.locationVat),
      Number(locGroup.locationTotal),
      '',
    ]);
    locSubRow.height = 21;
    wsSummary.mergeCells(locSubRow.number, 1, locSubRow.number, 4);
    for (let col = 1; col <= 11; col++) {
      const c = locSubRow.getCell(col);
      c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF5F5F5' },
      };
      c.border = THIN_BORDER;
      if (col === 5 || col === 6 || col === 8 || col === 9 || col === 10) {
        c.alignment = { vertical: 'middle', horizontal: 'right' };
        c.numFmt = NUM_FMT_MONEY;
      } else {
        c.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    }
    locSubRow.getCell(1).value = `Tổng: ${locGroup.locationName}`;
  });

  // Dòng TỔNG nền vàng chữ đỏ đậm
  const summaryTotalRow = wsSummary.addRow([
    'TỔNG',
    '',
    '',
    '',
    Number(grandDeliveredAll),
    Number(grandReturnedAll),
    '',
    Number(grandBeforeVatAll),
    Number(grandVatAll),
    Number(grandTotalAll),
    '',
  ]);
  summaryTotalRow.height = 26;
  wsSummary.mergeCells(summaryTotalRow.number, 1, summaryTotalRow.number, 4);
  for (let col = 1; col <= 11; col++) {
    const cell = summaryTotalRow.getCell(col);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFFF00' },
    };
    cell.font = {
      name: 'Calibri',
      size: 12,
      bold: true,
      color: { argb: 'FFFF0000' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col === 5 || col === 6 || col === 8 || col === 9 || col === 10 ? 'right' : 'left',
    };
    cell.border = THIN_BORDER;
    if (col === 5 || col === 6 || col === 8 || col === 9 || col === 10) {
      cell.numFmt = NUM_FMT_MONEY;
    }
  }

  // =========================================================================
  // SHEET 2+: CHI TIẾT TỪNG ĐỊA ĐIỂM THEO NGÀY
  // =========================================================================
  locationGroups.forEach((locGroup) => {
    const sheetName = makeUniqueSheetName(locGroup.locationName, usedSheetNames);
    const ws = wb.addWorksheet(sheetName);
    ws.columns = [
      { key: 'date', width: 15 },
      { key: 'product', width: 34 },
      { key: 'unit', width: 12 },
      { key: 'qtyDel', width: 16 },
      { key: 'qtyRet', width: 16 },
      { key: 'price', width: 14 },
      { key: 'vat', width: 12 },
      { key: 'total', width: 18 },
    ];

    // Row 1: Tên Địa Điểm (merge A1:H1)
    const titleRow = ws.addRow([locGroup.locationName]);
    titleRow.height = 28;
    ws.mergeCells(1, 1, 1, 8);
    const titleCell = ws.getCell(1, 1);
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF000000' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Row 2: Tiêu đề cột
    const colHeaderRow = ws.addRow([
      'Ngày',
      'Sản phẩm',
      'Đơn vị',
      'Số Lượng Giao',
      'Số Lượng Trả',
      'Đơn giá',
      'VAT',
      'Tổng Tiền',
    ]);
    colHeaderRow.height = 24;
    colHeaderRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });

    // Các ngày của địa điểm
    locGroup.days.forEach((day) => {
      const dayStartRow = ws.rowCount + 1;
      day.products.forEach((prod) => {
        const r = ws.addRow([
          day.dateStr,
          prod.name,
          prod.unit,
          prod.qtyDelivered,
          prod.qtyReturned > 0 ? prod.qtyReturned : null,
          prod.unitPrice,
          prod.vatRate,
          prod.totalAfterVat,
        ]);
        r.height = 20;

        r.getCell(1).font = { name: 'Calibri', size: 11 };
        r.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
        r.getCell(1).border = THIN_BORDER;

        r.getCell(2).font = { name: 'Calibri', size: 11 };
        r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
        r.getCell(2).border = THIN_BORDER;

        r.getCell(3).font = { name: 'Calibri', size: 11 };
        r.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
        r.getCell(3).border = THIN_BORDER;

        r.getCell(4).font = { name: 'Calibri', size: 11 };
        r.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
        r.getCell(4).numFmt = NUM_FMT_MONEY;
        r.getCell(4).border = THIN_BORDER;

        r.getCell(5).font = { name: 'Calibri', size: 11 };
        r.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
        if (prod.qtyReturned > 0) {
          r.getCell(5).numFmt = NUM_FMT_MONEY;
        }
        r.getCell(5).border = THIN_BORDER;

        r.getCell(6).font = { name: 'Calibri', size: 11 };
        r.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
        r.getCell(6).numFmt = NUM_FMT_MONEY;
        r.getCell(6).border = THIN_BORDER;

        r.getCell(7).font = { name: 'Calibri', size: 11 };
        r.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
        r.getCell(7).numFmt = NUM_FMT_MONEY;
        r.getCell(7).border = THIN_BORDER;

        r.getCell(8).font = { name: 'Calibri', size: 11 };
        r.getCell(8).alignment = { vertical: 'middle', horizontal: 'right' };
        r.getCell(8).numFmt = NUM_FMT_MONEY;
        r.getCell(8).border = THIN_BORDER;
      });

      const dayEndRow = ws.rowCount;
      if (dayEndRow > dayStartRow) {
        ws.mergeCells(dayStartRow, 1, dayEndRow, 1);
        for (let rr = dayStartRow; rr <= dayEndRow; rr++) {
          ws.getCell(rr, 1).border = THIN_BORDER;
        }
        ws.getCell(dayStartRow, 1).alignment = {
          vertical: 'middle',
          horizontal: 'center',
        };
      }

      // Dòng tổng từng ngày nền xám nhạt
      const daySubRow = ws.addRow(['', '', '', '', '', '', '', Number(day.dayTotal)]);
      daySubRow.height = 20;
      for (let col = 1; col <= 8; col++) {
        const cell = daySubRow.getCell(col);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFEAEAEA' },
        };
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
        cell.border = THIN_BORDER;
        if (col === 8) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = NUM_FMT_MONEY;
        }
      }
    });

    // Dòng TỔNG cuối sheet nền vàng chữ đỏ đậm
    const locTotalRow = ws.addRow(['TỔNG', '', '', '', '', '', '', Number(locGroup.locationTotal)]);
    locTotalRow.height = 26;
    ws.mergeCells(locTotalRow.number, 1, locTotalRow.number, 7);
    for (let col = 1; col <= 8; col++) {
      const cell = locTotalRow.getCell(col);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFFF00' },
      };
      cell.font = {
        name: 'Calibri',
        size: 13,
        bold: true,
        color: { argb: 'FFFF0000' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col === 8 ? 'right' : 'left',
      };
      cell.border = THIN_BORDER;
      if (col === 8) {
        cell.numFmt = NUM_FMT_MONEY;
      }
    }
  });

  const safeFileName = `Doanh thu ${sanitizeFileSegment(targetCustomer)} ${sanitizeFileSegment(dateRangeFileLabel)}.xlsx`;
  return downloadWorkbook(wb, safeFileName);
}

async function downloadWorkbook(wb: ExcelJS.Workbook, fileName: string): Promise<string> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return fileName;
}

/**
 * Xuất Biên bản đối chiếu công nợ (.xlsx) chuẩn mẫu:
 * - Quốc hiệu, thông tin Bên Bán (Bên A) & Bên Mua (Bên B)
 * - Bảng kê chi tiết hàng hóa giao nhận trong kỳ (merge cột Khách hàng/Điểm giao & Ngày giao)
 * - Cộng tiền hàng chưa VAT, Thuế GTGT (VAT), Tổng cộng tiền thanh toán, Số tiền viết bằng chữ
 * - Mục 4: Xác nhận và chữ ký hai bên
 */
export async function exportDebtReconciliationWorkbook({
  orders,
  customerName,
  locationName,
  dateFrom,
  dateTo,
}: ExportDebtExcelParams): Promise<string> {
  const companyInfo = getCompanyDeliveryInfo();
  const masterCustomers = readMasterList<MasterCustomer>(MASTER_KEYS.customers);

  const uniqueCustomers = Array.from(
    new Set(orders.map((o) => (o.customerName || '').trim()).filter(Boolean)),
  );
  const resolvedCustomerName =
    customerName ||
    (uniqueCustomers.length === 1 ? uniqueCustomers[0] : 'Tất cả khách hàng');

  const matchedCustomer = masterCustomers.find(
    (c) => c.name.trim().toLowerCase() === resolvedCustomerName.trim().toLowerCase(),
  );

  const targetTitleName =
    customerName && locationName
      ? `${customerName} - ${locationName}`
      : locationName || resolvedCustomerName;

  const today = new Date();
  const fromDateObj = dateFrom || today;
  const toDateObj = dateTo || fromDateObj;
  const fromDisplay = formatDisplayDate(fromDateObj);
  const toDisplay = formatDisplayDate(toDateObj);
  const todayDisplay = formatDisplayDate(today);

  const TEAL_DARK = 'FF0F5143';
  const TEAL_LIGHT = 'FFEBF5F3';
  const ROSE_LIGHT = 'FFFEE2E2';
  const RED_DARK = 'FF991B1B';
  const BORDER_SLATE: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF475569' } },
    left: { style: 'thin', color: { argb: 'FF475569' } },
    bottom: { style: 'thin', color: { argb: 'FF475569' } },
    right: { style: 'thin', color: { argb: 'FF475569' } },
  };

  // Sắp xếp theo Điểm giao -> Ngày giao -> Mã phiếu
  const sortedOrders = [...orders].sort((a, b) => {
    const locCmp = (a.locationName || '').localeCompare(b.locationName || '', 'vi');
    if (locCmp !== 0) return locCmp;
    const ta = parseOrderDate(a.dateStr)?.getTime() || 0;
    const tb = parseOrderDate(b.dateStr)?.getTime() || 0;
    if (ta !== tb) return ta - tb;
    return a.code.localeCompare(b.code, 'vi');
  });

  interface ReconLine {
    orderKey: string;
    locationName: string;
    dateStr: string;
    productName: string;
    unit: string;
    qty: number;
    unitPrice: number;
    lineBeforeVat: number;
    lineVat: number;
    vatRate: number;
    slipImageUrl: string;
  }

  const lines: ReconLine[] = [];
  sortedOrders.forEach((ord) => {
    const locLabel = (ord.locationName || ord.customerName || 'Điểm giao').trim();
    const slipImageUrl = (ord.slipImageUrl || '').trim();
    (ord.items || []).forEach((it) => {
      const qtyDel = Number(it.quantity) || 0;
      const qtyRet = Number(it.returnedQty) || 0;
      if (qtyDel <= 0 && qtyRet <= 0) return;
      const netQty = qtyDel - qtyRet;
      const price = Number(it.price) || 0;
      const vatRate = Number(it.vatRate) || 0;
      const lineBeforeVat = netQty * price;
      const lineVat = Math.round((lineBeforeVat * vatRate) / 100);
      const displayProductName =
        qtyRet > 0
          ? `${it.name} (GH: ${qtyDel} / Trả: ${qtyRet})`
          : it.name;
      lines.push({
        orderKey: `${ord.id}_${ord.code}`,
        locationName: locLabel,
        dateStr: ord.dateStr,
        productName: displayProductName,
        unit: it.unit || 'Chai',
        qty: netQty,
        unitPrice: price,
        lineBeforeVat,
        lineVat,
        vatRate,
        slipImageUrl,
      });
    });
  });

  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VietThangFood ERP';
  wb.created = today;

  const ws = wb.addWorksheet('Bien_Ban_Doi_Chieu', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 10 }, // A: STT / Nhãn Bên A
    { width: 13 }, // B: Ngày giao
    { width: 22 }, // C: Khách hàng / Điểm giao
    { width: 28 }, // D: Tên hàng hóa
    { width: 10 }, // E: ĐVT / Nhãn Bên B
    { width: 11 }, // F: Số lượng
    { width: 14 }, // G: Đơn giá
    { width: 17 }, // H: Thành tiền
    { width: 15 }, // I: Ảnh giao hàng (cột ngoài bảng chính)
  ];

  // Row 1: Dải nhấn màu xanh đậm trên cùng (A1:I1)
  const accentRow = ws.addRow(['', '', '', '', '', '', '', '', '']);
  accentRow.height = 6;
  for (let c = 1; c <= 9; c++) {
    accentRow.getCell(c).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: TEAL_DARK },
    };
  }

  // Chèn logo công ty vào góc trên bên trái (Cột A, dòng 2–4)
  try {
    const logoResp = await fetch('/logo-leaf-128.png');
    if (logoResp.ok) {
      const logoBuf = await logoResp.arrayBuffer();
      const logoId = wb.addImage({
        buffer: logoBuf,
        extension: 'png',
      });
      ws.addImage(logoId, {
        tl: { col: 0.12, row: 1.1 },
        ext: { width: 70, height: 70 },
      });
    }
  } catch (err) {
    console.warn('[debtExcelExport] Không thể tải logo để chèn vào Excel:', err);
  }

  // Row 2–5: Thông tin hệ thống công ty (Cột B..D, nhường Cột A cho Logo) & Quốc hiệu (Cột E..I)
  const r2 = ws.addRow([
    null,
    {
      richText: [
        { font: { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } }, text: 'Đơn vị giao hàng: ' },
        { font: { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } }, text: companyInfo.companyName.toUpperCase() },
      ],
    },
    null,
    null,
    'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    null,
    null,
    null,
    null,
  ]);
  r2.height = 18;
  ws.mergeCells(r2.number, 2, r2.number, 4);
  ws.mergeCells(r2.number, 5, r2.number, 9);
  r2.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  r2.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  r2.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  const r3 = ws.addRow([
    null,
    `Địa chỉ: ${companyInfo.address || ''}`,
    null,
    null,
    'Độc lập - Tự do - Hạnh phúc',
    null,
    null,
    null,
    null,
  ]);
  r3.height = 18;
  ws.mergeCells(r3.number, 2, r3.number, 4);
  ws.mergeCells(r3.number, 5, r3.number, 9);
  r3.getCell(2).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF334155' } };
  r3.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  r3.getCell(5).font = { name: 'Calibri', size: 9.5, bold: true, underline: true, color: { argb: 'FF0F172A' } };
  r3.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  const r4 = ws.addRow([
    null,
    `MST: ${companyInfo.taxId || ''}`,
    null,
    null,
    `Hà Nội, ngày ${String(today.getDate()).padStart(2, '0')} tháng ${String(today.getMonth() + 1).padStart(2, '0')} năm ${today.getFullYear()}`,
    null,
    null,
    null,
    null,
  ]);
  r4.height = 18;
  ws.mergeCells(r4.number, 2, r4.number, 4);
  ws.mergeCells(r4.number, 5, r4.number, 9);
  r4.getCell(2).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF334155' } };
  r4.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
  r4.getCell(5).font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  r4.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  const r5 = ws.addRow([null, `Đại diện: ${companyInfo.representative || ''}`, null, null, null, null, null, null, null]);
  r5.height = 17;
  ws.mergeCells(r5.number, 2, r5.number, 4);
  r5.getCell(2).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF334155' } };
  r5.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.addRow([]).height = 8;

  // Row 6–7: Tiêu đề BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ
  const titleRow = ws.addRow(['BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ']);
  titleRow.height = 26;
  ws.mergeCells(titleRow.number, 1, titleRow.number, 9);
  titleRow.getCell(1).font = { name: 'Calibri', size: 15, bold: true, color: { argb: TEAL_DARK } };
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

  const periodRow = ws.addRow([`Kỳ đối chiếu: Từ ngày ${fromDisplay} đến hết ngày ${toDisplay}`]);
  periodRow.height = 19;
  ws.mergeCells(periodRow.number, 1, periodRow.number, 9);
  periodRow.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: TEAL_DARK } };
  periodRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.addRow([]).height = 6;

  // Intro
  const introRow = ws.addRow([
    `Căn cứ vào biên bản giao nhận hàng hóa thực tế giữa hai bên. Hôm nay, ngày ${todayDisplay}, đại diện hai bên gồm có:`,
  ]);
  introRow.height = 18;
  ws.mergeCells(introRow.number, 1, introRow.number, 9);
  introRow.getCell(1).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };

  ws.addRow([]).height = 6;

  // Header 2 Bên (Bên A: A..D & Bên B: E..I)
  const partyHeaderRow = ws.addRow(['1. BÊN BÁN (BÊN A)', '', '', '', '2. BÊN MUA (BÊN B)', '', '', '', '']);
  partyHeaderRow.height = 22;
  ws.mergeCells(partyHeaderRow.number, 1, partyHeaderRow.number, 4);
  ws.mergeCells(partyHeaderRow.number, 5, partyHeaderRow.number, 9);
  for (let c = 1; c <= 9; c++) {
    const cell = partyHeaderRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL_DARK } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }

  const buyerName = (matchedCustomer?.name || resolvedCustomerName).toUpperCase();
  const partyRowsData: Array<[string, string, string, string]> = [
    ['Đơn vị:', companyInfo.companyName.toUpperCase(), 'Đơn vị:', buyerName],
    ['MST:', companyInfo.taxId || '', 'MST:', matchedCustomer?.taxCode || ''],
    ['Liên hệ:', companyInfo.phone || '', 'Liên hệ:', matchedCustomer?.phone || ''],
    ['Địa chỉ:', companyInfo.address || '', 'Địa chỉ:', matchedCustomer?.address || ''],
    ['Đại diện:', companyInfo.representative || '', 'Đại diện:', matchedCustomer?.representative || ''],
  ];

  partyRowsData.forEach(([lA, vA, lB, vB], idx) => {
    const pr = ws.addRow([lA, vA, '', '', lB, vB, '', '', '']);
    pr.height = 19;
    ws.mergeCells(pr.number, 2, pr.number, 4);
    ws.mergeCells(pr.number, 6, pr.number, 9);
    for (let c = 1; c <= 9; c++) {
      const cell = pr.getCell(c);
      cell.border = BORDER_SLATE;
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: c === 1 || c === 5 || (idx === 0 && (c === 2 || c === 6)),
        color: { argb: 'FF0F172A' },
      };
    }
  });

  ws.addRow([]).height = 8;

  // Section 3 Title
  const sec3Row = ws.addRow(['3. BẢNG KÊ CHI TIẾT HÀNG HÓA GIAO NHẬN TRONG KỲ']);
  sec3Row.height = 20;
  ws.mergeCells(sec3Row.number, 1, sec3Row.number, 9);
  sec3Row.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: TEAL_DARK } };

  // Table Header (cột 1..8 là bảng chính, cột 9 là cột Ảnh giao hàng ở ngoài)
  const tblHeaderRow = ws.addRow([
    'STT',
    'Ngày giao',
    'Khách hàng / Điểm giao',
    'Tên hàng hóa',
    'ĐVT',
    'Số lượng',
    'Đơn giá',
    'Thành tiền',
    'Ảnh giao hàng',
  ]);
  tblHeaderRow.height = 24;
  for (let c = 1; c <= 9; c++) {
    const cell = tblHeaderRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL_DARK } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = BORDER_SLATE;
  }

  let totalQty = 0;
  let totalBeforeVat = 0;
  let totalVat = 0;
  const vatByRate = new Map<number, number>();

  const dataStartRow = ws.rowCount + 1;
  lines.forEach((line, idx) => {
    totalQty += line.qty;
    totalBeforeVat += line.lineBeforeVat;
    totalVat += line.lineVat;
    if (line.vatRate > 0) {
      vatByRate.set(line.vatRate, (vatByRate.get(line.vatRate) || 0) + line.lineVat);
    }

    const isFirstOfOrder = idx === 0 || lines[idx - 1].orderKey !== line.orderKey;

    const r = ws.addRow([
      idx + 1,
      line.dateStr,
      line.locationName,
      line.productName,
      line.unit,
      Number(line.qty),
      Number(line.unitPrice),
      Number(line.lineBeforeVat),
      '',
    ]);
    r.height = 20;

    for (let c = 1; c <= 8; c++) {
      const cell = r.getCell(c);
      cell.border = BORDER_SLATE;
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: c === 3 || c === 8,
        color: { argb: 'FF0F172A' },
      };
      if (c === 1 || c === 2 || c === 3 || c === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: c === 3 };
      } else if (c === 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = NUM_FMT_MONEY;
      }
    }

    const imgCell = r.getCell(9);
    imgCell.border = BORDER_SLATE;
    imgCell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (isFirstOfOrder && line.slipImageUrl) {
      imgCell.value = {
        text: 'Xem ảnh',
        hyperlink: line.slipImageUrl,
        tooltip: line.slipImageUrl,
      };
      imgCell.font = {
        name: 'Calibri',
        size: 9.5,
        color: { argb: 'FF1D4ED8' },
        underline: true,
      };
    } else {
      imgCell.font = { name: 'Calibri', size: 9.5 };
    }
  });

  // Merge cột Khách hàng / Điểm giao (Col 3), cột Ngày giao (Col 2) và cột Ảnh giao hàng (Col 9)
  if (lines.length > 0) {
    let i = 0;
    while (i < lines.length) {
      let j = i + 1;
      while (j < lines.length && lines[j].locationName === lines[i].locationName) {
        j++;
      }
      if (j - 1 > i) {
        ws.mergeCells(dataStartRow + i, 3, dataStartRow + j - 1, 3);
      }

      // Trong nhóm Điểm giao [i..j-1], merge Ngày giao (Col 2) & Ảnh giao hàng (Col 9) theo TỪNG PHIẾU
      let dStart = i;
      while (dStart < j) {
        let dEnd = dStart + 1;
        while (dEnd < j && lines[dEnd].orderKey === lines[dStart].orderKey) {
          dEnd++;
        }
        if (dEnd - 1 > dStart) {
          ws.mergeCells(dataStartRow + dStart, 2, dataStartRow + dEnd - 1, 2);
          ws.mergeCells(dataStartRow + dStart, 9, dataStartRow + dEnd - 1, 9);
          for (let r = dataStartRow + dStart; r <= dataStartRow + dEnd - 1; r++) {
            ws.getCell(r, 9).border = BORDER_SLATE;
          }
          ws.getCell(dataStartRow + dStart, 9).alignment = {
            vertical: 'middle',
            horizontal: 'center',
          };
        }
        dStart = dEnd;
      }
      i = j;
    }
  }

  // Chèn logo chìm (watermark mờ 8%) to full bảng và căn đúng giữa bảng chi tiết thanh toán
  try {
    const watermarkBuf = await createWatermarkPngBuffer('/logo-leaf-512.png', 0.08, 512);
    if (watermarkBuf) {
      const wmId = wb.addImage({
        buffer: watermarkBuf,
        extension: 'png',
      });
      const tableEndRow = ws.rowCount;
      const bodyRowCount = Math.max(1, tableEndRow - dataStartRow + 1);
      const rowHeightPx = 26.7; // 20pt ≈ 26.7px
      const tableHeightPx = bodyRowCount * rowHeightPx;
      const colWidths = [10, 13, 22, 28, 10, 11, 14, 17, 15];
      const pxPerChar = 7.2;
      const totalTableWidthPx = colWidths.reduce((s, w) => s + w * pxPerChar, 0);

      // Kích thước logo chìm bám sát chiều cao full bảng (giới hạn trong chiều rộng bảng)
      const wmSize = Math.round(
        Math.min(totalTableWidthPx * 0.85, Math.max(240, tableHeightPx * 0.95)),
      );

      // Tính chính xác vị trí cột bắt đầu để căn giữa ngang toàn bảng
      const targetLeftPx = Math.max(0, (totalTableWidthPx - wmSize) / 2);
      let accPx = 0;
      let startCol = 0;
      for (let i = 0; i < colWidths.length; i++) {
        const wPx = colWidths[i] * pxPerChar;
        if (accPx + wPx >= targetLeftPx) {
          startCol = i + (targetLeftPx - accPx) / wPx;
          break;
        }
        accPx += wPx;
      }

      // Tính chính xác dòng bắt đầu để căn giữa dọc toàn bảng
      const wmRows = wmSize / rowHeightPx;
      const startRow0Based = Math.max(
        dataStartRow - 1,
        dataStartRow - 1 + (bodyRowCount - wmRows) / 2,
      );

      ws.addImage(wmId, {
        tl: { col: startCol, row: startRow0Based },
        ext: { width: wmSize, height: wmSize },
      });
    }
  } catch (err) {
    console.warn('[debtExcelExport] Không thể chèn logo chìm vào bảng:', err);
  }

  const grandTotal = totalBeforeVat + totalVat;
  const vatEntries = Array.from(vatByRate.entries()).sort(([a], [b]) => a - b);

  // Dòng cộng 1: Cộng tiền hàng (chưa bao gồm thuế GTGT)
  const subRow = ws.addRow([
    'Cộng tiền hàng (chưa bao gồm thuế GTGT):',
    '',
    '',
    '',
    '',
    Number(totalQty),
    '',
    Number(totalBeforeVat),
    '',
  ]);
  subRow.height = 22;
  ws.mergeCells(subRow.number, 1, subRow.number, 5);
  for (let c = 1; c <= 9; c++) {
    const cell = subRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL_LIGHT } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: TEAL_DARK } };
    cell.border = {
      ...BORDER_SLATE,
      top: { style: 'medium', color: { argb: TEAL_DARK } },
    };
    if (c === 1) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (c === 6 || c === 8) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = NUM_FMT_MONEY;
    }
  }

  // Dòng cộng 2: Tách riêng từng mức thuế giá trị gia tăng (VAT 8%, VAT 10%...)
  const vatRowsToRender: Array<[number, number]> =
    vatEntries.length > 0 ? vatEntries : [[0, 0]];
  vatRowsToRender.forEach(([rate, vatAmt]) => {
    const label =
      rate > 0
        ? `Thuế giá trị gia tăng (VAT ${rate}%):`
        : 'Thuế giá trị gia tăng (VAT):';
    const vatRow = ws.addRow([
      label,
      '',
      '',
      '',
      '',
      '',
      `${rate}%`,
      Number(vatAmt),
      '',
    ]);
    vatRow.height = 21;
    ws.mergeCells(vatRow.number, 1, vatRow.number, 6);
    for (let c = 1; c <= 9; c++) {
      const cell = vatRow.getCell(c);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = BORDER_SLATE;
      if (c === 1 || c === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (c === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      if (c === 8) {
        cell.numFmt = NUM_FMT_MONEY;
      }
    }
  });

  // Dòng cộng 3: TỔNG CỘNG TIỀN THANH TOÁN (ĐÃ BAO GỒM VAT)
  const grandRow = ws.addRow([
    'TỔNG CỘNG TIỀN THANH TOÁN (ĐÃ BAO GỒM VAT):',
    '',
    '',
    '',
    '',
    '',
    '',
    Number(grandTotal),
    '',
  ]);
  grandRow.height = 24;
  ws.mergeCells(grandRow.number, 1, grandRow.number, 7);
  for (let c = 1; c <= 9; c++) {
    const cell = grandRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSE_LIGHT } };
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: RED_DARK } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
    cell.border = {
      ...BORDER_SLATE,
      bottom: { style: 'medium', color: { argb: RED_DARK } },
    };
    if (c === 8) {
      cell.numFmt = NUM_FMT_MONEY;
    }
  }

  // Số tiền viết bằng chữ
  const wordsRow = ws.addRow([
    `Số tiền viết bằng chữ: ${convertNumberToVietnameseWords(grandTotal)}`,
  ]);
  wordsRow.height = 20;
  ws.mergeCells(wordsRow.number, 1, wordsRow.number, 9);
  wordsRow.getCell(1).font = { name: 'Calibri', size: 9.5, italic: true, bold: true, color: { argb: 'FF1E293B' } };
  wordsRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.addRow([]).height = 8;

  // Section 4: Xác nhận và kết luận đối chiếu
  const sec4Row = ws.addRow(['4. XÁC NHẬN VÀ KẾT LUẬN ĐỐI CHIẾU']);
  sec4Row.height = 20;
  ws.mergeCells(sec4Row.number, 1, sec4Row.number, 9);
  sec4Row.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: TEAL_DARK } };

  const confirmTextRow = ws.addRow([
    `Tính đến hết ngày ${toDisplay}, ${buyerName} (Bên B) xác nhận còn nợ ${companyInfo.companyName.toUpperCase()} (Bên A) tổng số tiền như bảng kê trên. Biên bản được lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản làm cơ sở thanh toán.`,
  ]);
  confirmTextRow.height = 30;
  ws.mergeCells(confirmTextRow.number, 1, confirmTextRow.number, 9);
  confirmTextRow.getCell(1).font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
  confirmTextRow.getCell(1).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  ws.addRow([]).height = 8;

  // Chữ ký 2 bên (A..D & E..I)
  const sigHeaderRow = ws.addRow(['ĐẠI DIỆN BÊN BÁN (BÊN A)', '', '', '', 'ĐẠI DIỆN BÊN MUA (BÊN B)', '', '', '', '']);
  sigHeaderRow.height = 19;
  ws.mergeCells(sigHeaderRow.number, 1, sigHeaderRow.number, 4);
  ws.mergeCells(sigHeaderRow.number, 5, sigHeaderRow.number, 9);
  sigHeaderRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  sigHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  sigHeaderRow.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  sigHeaderRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  const sigSubRow = ws.addRow(['(Ký, ghi rõ họ tên và đóng dấu)', '', '', '', '(Ký, ghi rõ họ tên và đóng dấu)', '', '', '', '']);
  sigSubRow.height = 17;
  ws.mergeCells(sigSubRow.number, 1, sigSubRow.number, 4);
  ws.mergeCells(sigSubRow.number, 5, sigSubRow.number, 9);
  sigSubRow.getCell(1).font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };
  sigSubRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  sigSubRow.getCell(5).font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };
  sigSubRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };

  const fromFile = formatFileDate(fromDateObj);
  const toFile = formatFileDate(toDateObj);
  const rangeFile = fromFile === toFile ? fromFile : `${fromFile} - ${toFile}`;
  const safeFileName = `Bien_Ban_Doi_Chieu_Cong_No_${sanitizeFileSegment(targetTitleName)}_${rangeFile}.xlsx`;
  return downloadWorkbook(wb, safeFileName);
}
