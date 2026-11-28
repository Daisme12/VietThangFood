import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FireOutlined,
  PlusCircleOutlined,
  SearchOutlined,
  DeleteOutlined,
  EditOutlined,
  DownOutlined,
  RightOutlined,
  ReloadOutlined,
  ExperimentOutlined,
  CheckOutlined,
  CloseOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import { httpRequest } from '../../../lib/httpClient';
import { formatQuantity, parseOrderDate } from '../../../lib/formatters';
import { getThisWeekRange } from './inventoryUiShared';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { showNotify } from '../../../lib/notify';
import {
  MASTER_KEYS,
  MasterMaterial,
  MasterProduct,
  refreshMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';

interface ProductionReceiptLine {
  id: string;
  productId: number;
  productCode: string;
  productName: string;
  unit: string;
  qty: string;
  note: string | null;
}

interface ProductionReceiptMaterialDeduction {
  materialId: number;
  materialCode: string;
  materialName: string;
  unit: string;
  qty: string;
}

interface ProductionReceiptGroup {
  id: string;
  receiptCode: string;
  productionDate: string;
  note: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  totalQty: string;
  lineCount: number;
  lines: ProductionReceiptLine[];
  materialDeductions: ProductionReceiptMaterialDeduction[];
}

interface EditLineDraft {
  productId: number;
  productCode: string;
  productName: string;
  unit: string;
  qty: string;
  note: string;
}

export const ProductionReceiptPage: React.FC = () => {
  const navigate = useNavigate();
  const { list: masterProducts } = useMasterList<MasterProduct>(MASTER_KEYS.products);

  const defaultWeek = useMemo(() => {
    const { from, to } = getThisWeekRange();
    return {
      fromStr: format(from, 'yyyy-MM-dd'),
      toStr: format(to, 'yyyy-MM-dd'),
    };
  }, []);
  const [receipts, setReceipts] = useState<ProductionReceiptGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState(defaultWeek.fromStr);
  const [toDate, setToDate] = useState(defaultWeek.toStr);
  const [keyword, setKeyword] = useState('');
  const [expandedCodes, setExpandedCodes] = useState<Record<string, boolean>>({});
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  // Modal Sửa Phiếu Sản Xuất
  const [editingReceipt, setEditingReceipt] = useState<ProductionReceiptGroup | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editLines, setEditLines] = useState<EditLineDraft[]>([]);
  const [addProdId, setAddProdId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [syncingPxk, setSyncingPxk] = useState(false);

  const loadReceipts = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (keyword.trim()) params.set('keyword', keyword.trim());
      const qs = params.toString();
      const data = await httpRequest<ProductionReceiptGroup[]>(
        `/inventory/production-receipts${qs ? `?${qs}` : ''}`,
      );
      setReceipts(
        Array.isArray(data)
          ? data.filter((r) => r.receiptCode.startsWith('PB-'))
          : [],
      );
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || 'Không thể tải danh sách Phiếu sản xuất.',
      );
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, keyword]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const summary = useMemo(() => {
    return receipts.reduce(
      (acc, r) => {
        acc.totalReceipts += 1;
        acc.totalProducts += Number(r.totalQty) || 0;
        acc.totalMaterialLines += r.materialDeductions.length;
        return acc;
      },
      { totalReceipts: 0, totalProducts: 0, totalMaterialLines: 0 },
    );
  }, [receipts]);

  const toggleExpand = (code: string) => {
    setExpandedCodes((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const openEditModal = (r: ProductionReceiptGroup) => {
    setEditingReceipt(r);
    setEditDate(r.productionDate);
    setEditNote(r.note ?? '');
    setEditLines(
      r.lines.map((l) => ({
        productId: l.productId,
        productCode: l.productCode,
        productName: l.productName,
        unit: l.unit,
        qty: String(Number(l.qty) || 0),
        note: l.note ?? '',
      })),
    );
    setAddProdId('');
  };

  const handleAddLineInEdit = () => {
    if (!addProdId) return;
    const found = masterProducts.find((p) => p.id === addProdId);
    if (!found) return;
    const numId = Number(found.id);
    if (editLines.some((l) => l.productId === numId)) {
      showNotify('warning', `Sản phẩm "${found.name}" đã có trong phiếu.`);
      return;
    }
    setEditLines((prev) => [
      ...prev,
      {
        productId: numId,
        productCode: found.code,
        productName: found.name,
        unit: found.unit,
        qty: '1',
        note: '',
      },
    ]);
    setAddProdId('');
  };

  const handleSaveEdit = async () => {
    if (!editingReceipt || savingEdit) return;
    const valid = editLines
      .map((l) => ({
        productId: l.productId,
        qty: Number(l.qty) || 0,
        note: l.note.trim() || undefined,
      }))
      .filter((l) => l.qty > 0);

    if (valid.length === 0) {
      showNotify('warning', 'Phiếu sản xuất phải có ít nhất 1 sản phẩm có số lượng > 0.');
      return;
    }

    try {
      setSavingEdit(true);
      await httpRequest(
        `/inventory/production-receipts?code=${encodeURIComponent(editingReceipt.receiptCode)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            productionDate: editDate,
            note: editNote.trim(),
            items: valid,
          }),
        },
      );
      await Promise.all([
        loadReceipts(),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);
      showNotify(
        'success',
        `Đã cập nhật Phiếu sản xuất ${editingReceipt.receiptCode} & đồng bộ tồn kho!`,
      );
      setEditingReceipt(null);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể cập nhật Phiếu sản xuất.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteReceipt = async (receipt: ProductionReceiptGroup) => {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa Phiếu sản xuất ${receipt.receiptCode}?\n\n` +
        `Hệ thống sẽ tự động hoàn trả tồn kho nguyên vật liệu (và tồn thành phẩm nếu là phiếu nhập cuối ngày).`,
    );
    if (!confirmed) return;

    try {
      setDeletingCode(receipt.receiptCode);
      await httpRequest(
        `/inventory/production-receipts?code=${encodeURIComponent(receipt.receiptCode)}`,
        { method: 'DELETE' },
      );
      await Promise.all([
        loadReceipts(),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);
      showNotify(
        'success',
        `Đã xóa Phiếu sản xuất ${receipt.receiptCode} và hoàn trả tồn kho thành công!`,
      );
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || `Không thể xóa phiếu ${receipt.receiptCode}.`,
      );
    } finally {
      setDeletingCode(null);
    }
  };

  const handleSyncFromPxk = async () => {
    if (syncingPxk) return;
    try {
      setSyncingPxk(true);
      const res = await httpRequest<{ message?: string; syncedDays?: number }>(
        '/inventory/production-receipts/sync-pxk',
        {
          method: 'POST',
          body: JSON.stringify({
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          }),
        },
      );
      await Promise.all([
        loadReceipts(),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
      ]);
      showNotify(
        'success',
        res?.message || 'Đã đồng bộ lại phiếu bếp (PB) từ PXK thành công!',
      );
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || 'Không thể đồng bộ lại phiếu bếp từ PXK.',
      );
    } finally {
      setSyncingPxk(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* BANNER ĐEN ĐỒNG BỘ VỚI PHIẾU NHẬP HÀNG */}
      <div className="bg-[#0f172a] text-white rounded-2xl px-5 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <FireOutlined className="text-amber-400 text-base" />
          <span className="text-sm font-extrabold uppercase tracking-wide">
            DS BẾP SX
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 text-xs font-bold">
            TỔNG {summary.totalReceipts} PHIẾU
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold">
            SẢN LƯỢNG: {formatQuantity(summary.totalProducts)} SP
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncingPxk}
            onClick={() => void handleSyncFromPxk()}
            title="Khôi phục phiếu PB bị xóa nhầm hoặc tính lại BOM từ các phiếu PXK trong khoảng ngày đang lọc"
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ReloadOutlined spin={syncingPxk} />
            <span>{syncingPxk ? 'Đang đồng bộ...' : 'Đồng bộ lại từ PXK'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadReceipts()}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            <ReloadOutlined />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/inventory/stocktake')}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <PlusCircleOutlined />
            <span>NHẬP SX CUỐI NGÀY</span>
          </button>
        </div>
      </div>

      {/* BỘ LỌC */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <DateRangePicker
            value={{
              from: fromDate ? (parseOrderDate(fromDate) ?? undefined) : undefined,
              to: toDate ? (parseOrderDate(toDate) ?? undefined) : undefined,
            }}
            onChange={(val: DateRangePickerValue) => {
              setFromDate(val.from ? format(val.from, 'yyyy-MM-dd') : '');
              setToDate(val.to ? format(val.to, 'yyyy-MM-dd') : '');
            }}
            className="w-full"
          />
          <div className="relative">
            <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm mã phiếu PSX, tên thành phẩm, ghi chú..."
              className="w-full h-[42px] rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BẢNG DANH SÁCH PHIẾU SẢN XUẤT */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500 font-medium">
            Đang tải danh sách Phiếu sản xuất...
          </div>
        ) : receipts.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="text-xs text-slate-500 font-medium">
              Chưa có Phiếu sản xuất nào (khi tạo PXK trong ngày hoặc nhập sản xuất cuối ngày, phiếu sẽ tự động xuất hiện tại đây).
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory/stocktake')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircleOutlined />
              <span>Nhập tổng sản xuất cuối ngày</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3.5 w-10 text-center"></th>
                  <th className="px-4 py-3.5 w-40">Mã phiếu</th>
                  <th className="px-4 py-3.5 w-28 text-center">Ngày SX</th>
                  <th className="px-4 py-3.5">Thành phẩm sản xuất</th>
                  <th className="px-4 py-3.5 w-32 text-right">Tổng SL</th>
                  <th className="px-4 py-3.5 w-32 text-center">NL đã xuất</th>
                  <th className="px-3 py-3.5 w-24 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {receipts.map((r) => {
                  const isOpen = !!expandedCodes[r.receiptCode];
                  const isAutoPxk =
                    r.receiptCode.startsWith('PSX-PXK-') ||
                    /^(?:PSX|PB)-\d{6}$/.test(r.receiptCode);
                  const displayCode = r.receiptCode.replace(/^PSX-(?:PXK-)?/, 'PB-');
                  return (
                    <React.Fragment key={r.receiptCode}>
                      <tr
                        onClick={() => toggleExpand(r.receiptCode)}
                        className={`cursor-pointer transition ${
                          isOpen ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3 py-3 text-center text-slate-400">
                          {isOpen ? <DownOutlined /> : <RightOutlined />}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-extrabold text-blue-700">
                            {displayCode}
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              isAutoPxk
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {isAutoPxk ? 'Tự động từ PXK' : 'Nhập cuối ngày'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold text-slate-700 whitespace-nowrap">
                          {r.productionDate.split('-').reverse().join('/')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {r.lines
                              .slice(0, 3)
                              .map(
                                (l) =>
                                  `${l.productName} (${formatQuantity(l.qty)} ${l.unit})`,
                              )
                              .join(' • ')}
                            {r.lines.length > 3 && ` +${r.lines.length - 3} món`}
                          </div>
                          {r.note && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {r.note}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-emerald-700 text-sm whitespace-nowrap">
                          {formatQuantity(r.totalQty)} SP
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                            <ExperimentOutlined />
                            <span>{r.materialDeductions.length} NL</span>
                          </span>
                        </td>
                        <td
                          className="px-3 py-3 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              title="Chỉnh sửa phiếu sản xuất"
                              className="h-8 w-8 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-600 transition cursor-pointer"
                            >
                              <EditOutlined />
                            </button>
                            <button
                              type="button"
                              disabled={deletingCode === r.receiptCode}
                              onClick={() => void handleDeleteReceipt(r)}
                              title="Xóa phiếu sản xuất & hoàn trả tồn kho"
                              className="h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer disabled:opacity-40"
                            >
                              <DeleteOutlined />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                                <div className="bg-emerald-50 border-b border-emerald-200 px-3.5 py-2 text-[11px] font-extrabold uppercase text-emerald-900">
                                  Thành phẩm trong phiếu ({r.lines.length} món)
                                </div>
                                <table className="w-full text-xs">
                                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                                    <tr>
                                      <th className="px-3 py-2 text-left">Mã SP</th>
                                      <th className="px-3 py-2 text-left">Tên thành phẩm</th>
                                      <th className="px-3 py-2 text-right">Số lượng</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {r.lines.map((l) => (
                                      <tr key={l.id}>
                                        <td className="px-3 py-2 font-mono font-bold text-slate-600">
                                          {l.productCode}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-900">
                                          {l.productName}
                                          {l.note && (
                                            <span className="block text-[10.5px] font-normal text-slate-400">
                                              {l.note}
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-3 py-2 text-right font-extrabold text-emerald-700">
                                          {formatQuantity(l.qty)} {l.unit}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                                <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-2 text-[11px] font-extrabold uppercase text-amber-900">
                                  Nguyên vật liệu đã trừ theo BOM (− Tồn NL)
                                </div>
                                {r.materialDeductions.length === 0 ? (
                                  <div className="p-4 text-center text-[11px] text-slate-400 italic">
                                    Các thành phẩm trong phiếu này chưa khai báo công thức BOM.
                                  </div>
                                ) : (
                                  <table className="w-full text-xs">
                                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                                      <tr>
                                        <th className="px-3 py-2 text-left">Mã NL</th>
                                        <th className="px-3 py-2 text-left">Tên nguyên liệu</th>
                                        <th className="px-3 py-2 text-right">Đã trừ kho</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {r.materialDeductions.map((m) => (
                                        <tr key={m.materialId}>
                                          <td className="px-3 py-2 font-mono font-bold text-slate-600">
                                            {m.materialCode}
                                          </td>
                                          <td className="px-3 py-2 font-semibold text-slate-900">
                                            {m.materialName}
                                          </td>
                                          <td className="px-3 py-2 text-right font-extrabold text-rose-600">
                                            −{formatQuantity(m.qty)} {m.unit}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL CHỈNH SỬA PHIẾU SẢN XUẤT */}
      {editingReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => setEditingReceipt(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="bg-[#0f172a] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider">
                  CHỈNH SỬA PHIẾU SẢN XUẤT: {editingReceipt.receiptCode}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Khi lưu, hệ thống tự động tính lại và cập nhật tồn kho nguyên vật liệu theo BOM
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReceipt(null)}
                className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </header>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                    Ngày sản xuất
                  </label>
                  <DateRangePicker
                    value={(() => {
                      const d = parseOrderDate(editDate) ?? new Date();
                      return { from: d, to: d };
                    })()}
                    onChange={(val) => {
                      if (val.from) setEditDate(format(val.from, 'yyyy-MM-dd'));
                    }}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-600">
                    Ghi chú phiếu
                  </label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Thêm sản phẩm vào phiếu */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <select
                  value={addProdId}
                  onChange={(e) => setAddProdId(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">-- Chọn sản phẩm thêm vào phiếu --</option>
                  {masterProducts
                    .filter((p) => p.active !== false)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({p.unit})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddLineInEdit}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <PlusOutlined /> Thêm
                </button>
              </div>

              {/* Danh sách dòng */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="px-3 py-2 text-left">Sản phẩm</th>
                      <th className="px-3 py-2 text-right w-32">Số lượng</th>
                      <th className="px-3 py-2 text-left">Ghi chú</th>
                      <th className="px-2 py-2 text-center w-12">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {editLines.map((line, idx) => (
                      <tr key={line.productId}>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900">{line.productName}</div>
                          <div className="text-[10.5px] font-mono text-slate-400">
                            {line.productCode} • {line.unit}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={line.qty}
                            onChange={(e) => {
                              const next = [...editLines];
                              next[idx] = { ...next[idx], qty: e.target.value };
                              setEditLines(next);
                            }}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-right font-black text-blue-700 focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={line.note}
                            onChange={(e) => {
                              const next = [...editLines];
                              next[idx] = { ...next[idx], note: e.target.value };
                              setEditLines(next);
                            }}
                            placeholder="Ghi chú..."
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setEditLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                          >
                            <DeleteOutlined />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <footer className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingReceipt(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEdit()}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckOutlined />
                <span>{savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
};
