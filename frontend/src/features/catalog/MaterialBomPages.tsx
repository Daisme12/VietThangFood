import React, { useEffect, useState } from 'react';
import { ExperimentOutlined, ApartmentOutlined, ReloadOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterBomLine,
  MasterMaterial,
  MasterProduct,
  MasterSupplier,
  newId,
  refreshMasterList,
  useMasterList,
} from '../../lib/masterDataStore';
import { httpRequest } from '../../lib/httpClient';
import { showNotify } from '../../lib/notify';
import { formatQuantity, formatCurrencyVnd } from '../../lib/formatters';

const InlineStockInput: React.FC<{
  row: MasterMaterial;
  onUpdated: () => Promise<void>;
}> = ({ row, onUpdated }) => {
  const currentVal = Number(row.currentStock ?? 0);
  const [draft, setDraft] = useState<string>(String(currentVal));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(String(Number(row.currentStock ?? 0)));
  }, [row.currentStock, row.id]);

  const commit = async () => {
    const normalized = draft.trim().replace(',', '.');
    if (normalized === '' || normalized === '-') {
      setDraft(String(currentVal));
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      setDraft(String(currentVal));
      return;
    }
    const rounded = Math.max(0, Math.round(parsed * 1000) / 1000);
    if (Math.abs(rounded - currentVal) < 0.0001) {
      setDraft(String(currentVal));
      return;
    }

    try {
      setSaving(true);
      await httpRequest(`/materials/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ currentStock: rounded }),
      });
      await onUpdated();
      showNotify('success', `Đã cập nhật tồn kho ${row.name}: ${formatQuantity(rounded)} ${row.unit}`);
    } catch (err: any) {
      setDraft(String(currentVal));
      showNotify('error', err?.message || 'Không thể cập nhật tồn kho!');
    } finally {
      setSaving(false);
    }
  };

  const parsedPreview = Number(draft.trim().replace(',', '.'));
  const displayVal = Number.isFinite(parsedPreview) ? parsedPreview : currentVal;
  const isLow = displayVal < Number(row.minStock ?? 0);

  return (
    <div
      className="inline-flex items-center justify-end"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        disabled={saving}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const val = e.target.value;
          if (/^-?\d*[.,]?\d*$/.test(val)) {
            setDraft(val);
          }
        }}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(currentVal));
            e.currentTarget.blur();
          }
        }}
        title="Bấm vào để sửa tồn kho trực tiếp (Enter hoặc bấm ra ngoài để lưu)"
        className={`w-24 px-2 py-1 text-right text-xs font-extrabold rounded-lg border transition outline-none ${
          saving
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-wait'
            : 'bg-white/70 border-slate-200 hover:border-blue-400 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100'
        } ${isLow ? 'text-rose-600' : 'text-emerald-700'}`}
      />
    </div>
  );
};

export const MaterialListPage: React.FC = () => {
  const mats = useMasterList<MasterMaterial>(MASTER_KEYS.materials);
  const sups = useMasterList<MasterSupplier>(MASTER_KEYS.suppliers);
  const [isResettingStock, setIsResettingStock] = useState(false);
  const supOptions = sups.list.map((s) => ({ value: s.id, label: s.name }));
  const supName = (id: string) => sups.list.find((s) => s.id === id)?.name ?? '—';

  const handleResetAllStock = async () => {
    const confirmed = window.confirm(
      'Bạn có chắc muốn reset Tồn kho của toàn bộ nguyên vật liệu về 0 không?',
    );
    if (!confirmed) return;

    try {
      setIsResettingStock(true);
      await httpRequest('/materials/reset-stock', { method: 'POST' });
      await refreshMasterList<MasterMaterial>(MASTER_KEYS.materials);
      showNotify('success', 'Đã reset tồn kho toàn bộ nguyên vật liệu về 0!');
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể reset tồn kho nguyên vật liệu!');
    } finally {
      setIsResettingStock(false);
    }
  };

  return (
    <MasterDataListPage<MasterMaterial>
      title="DANH SÁCH NGUYÊN VẬT LIỆU"
      icon={<ExperimentOutlined />}
      entityLabel="nguyên vật liệu"
      createLabel="+ TẠO NGUYÊN VẬT LIỆU"
      rows={mats.list}
      searchPlaceholder="Tìm nhanh theo mã, tên nguyên vật liệu, nhà cung cấp..."
      searchText={(r) => `${r.code} ${r.name} ${supName(r.supplierId)}`}
      rowClassName={(r) =>
        Number(r.currentStock ?? 0) < Number(r.minStock ?? 0)
          ? 'bg-rose-50/80 hover:bg-rose-100/70'
          : 'hover:bg-slate-50/80'
      }
      extraHeaderActions={
        <button
          type="button"
          disabled={isResettingStock}
          onClick={() => void handleResetAllStock()}
          className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-50"
          title="Đưa tồn kho của toàn bộ nguyên vật liệu về 0"
        >
          <ReloadOutlined />
          <span>{isResettingStock ? 'ĐANG RESET...' : 'RESET TỒN VỀ 0'}</span>
        </button>
      }
      filters={[
        { allLabel: 'Chọn nhà cung cấp (Tất cả)', options: supOptions, predicate: (r, v) => r.supplierId === v },
        {
          allLabel: 'Tồn kho (Tất cả)',
          options: [
            { value: 'low', label: 'Dưới tồn tối thiểu (Cảnh báo)' },
            { value: 'ok', label: 'Đủ tồn kho (>= Tối thiểu)' },
            { value: 'zero', label: 'Hết tồn kho (= 0)' },
          ],
          predicate: (r, v) => {
            const cur = Number(r.currentStock ?? 0);
            const min = Number(r.minStock ?? 0);
            if (v === 'low') return cur < min;
            if (v === 'ok') return cur >= min;
            if (v === 'zero') return cur <= 0;
            return true;
          },
        },
      ]}
      sortOptions={[
        {
          value: 'stock_asc',
          label: 'Tồn kho: Thấp → Cao',
          compare: (a, b) => Number(a.currentStock ?? 0) - Number(b.currentStock ?? 0),
        },
        {
          value: 'stock_desc',
          label: 'Tồn kho: Cao → Thấp',
          compare: (a, b) => Number(b.currentStock ?? 0) - Number(a.currentStock ?? 0),
        },
      ]}
      columns={[
        { header: 'Mã NL', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        { header: 'Tên nguyên liệu', render: (r) => <span className="font-bold text-slate-900 uppercase">{r.name}</span> },
        { header: 'ĐVT', align: 'center', render: (r) => <span className="text-slate-600 font-medium">{r.unit}</span> },
        { header: 'Đơn giá nhập', align: 'right', render: (r) => <span className="font-bold text-blue-700">{formatCurrencyVnd(r.price ?? 0)}</span> },
        {
          header: 'Tồn kho',
          align: 'right',
          render: (r) => (
            <InlineStockInput
              row={r}
              onUpdated={async () => {
                await refreshMasterList<MasterMaterial>(MASTER_KEYS.materials);
              }}
            />
          ),
        },
        { header: 'Tồn tối thiểu', align: 'right', render: (r) => <span className="font-semibold text-amber-700">{formatQuantity(r.minStock)}</span> },
        { header: 'NCC mặc định', render: (r) => <span className="text-slate-700">{supName(r.supplierId)}</span> },
      ]}
      fields={[
        { key: 'code', label: 'Mã nguyên liệu', type: 'text', required: true, placeholder: 'VD: NL-TRA-ASSAM' },
        { key: 'name', label: 'Tên nguyên liệu', type: 'text', required: true, placeholder: 'VD: Hồng trà Assam thượng hạng' },
        { key: 'unit', label: 'Đơn vị tính', type: 'text', required: true, placeholder: 'kg / lít / bộ / lon...' },
        { key: 'price', label: 'Đơn giá nhập chuẩn (VNĐ)', type: 'number', placeholder: 'VD: 220000' },
        { key: 'currentStock', label: 'Tồn kho hiện tại', type: 'number', placeholder: 'VD: 25' },
        { key: 'minStock', label: 'Ngưỡng cảnh báo tối thiểu', type: 'number', placeholder: 'VD: 10' },
        { key: 'supplierId', label: 'Nhà cung cấp mặc định', type: 'select', options: supOptions },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        unit: r?.unit ?? '',
        price: String(r?.price ?? 0),
        currentStock: String(r?.currentStock ?? 0),
        minStock: String(r?.minStock ?? 0),
        supplierId: r?.supplierId ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('mat'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        unit: v.unit.trim(),
        price: Number(v.price) || 0,
        currentStock: Math.max(0, Number(v.currentStock) || 0),
        minStock: Number(v.minStock) || 0,
        supplierId: v.supplierId,
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onSave={mats.upsert}
      onImportMany={mats.upsertMany}
      onDelete={(r) => {
        mats.remove(r.id);
        return null;
      }}
    />
  );
};

export const BomListPage: React.FC = () => {
  const boms = useMasterList<MasterBomLine>(MASTER_KEYS.boms);
  const prods = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const mats = useMasterList<MasterMaterial>(MASTER_KEYS.materials);
  const prodOptions = prods.list.map((p) => ({ value: p.id, label: p.name }));
  const matOptions = mats.list.map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` }));
  const prodName = (id: string) => prods.list.find((p) => p.id === id)?.name ?? '—';
  const mat = (id: string) => mats.list.find((m) => m.id === id);

  return (
    <MasterDataListPage<MasterBomLine>
      title="ĐỊNH MỨC NGUYÊN LIỆU (BOM)"
      icon={<ApartmentOutlined />}
      entityLabel="dòng định mức"
      createLabel="+ THÊM ĐỊNH MỨC"
      rows={boms.list}
      searchPlaceholder="Tìm nhanh theo thành phẩm, nguyên liệu..."
      searchText={(r) => `${prodName(r.productId)} ${mat(r.materialId)?.name ?? ''}`}
      filters={[
        { allLabel: 'Chọn thành phẩm (Tất cả)', options: prodOptions, predicate: (r, v) => r.productId === v },
      ]}
      columns={[
        { header: 'Thành phẩm', render: (r) => <span className="font-bold text-slate-900 uppercase">{prodName(r.productId)}</span> },
        { header: 'Nguyên liệu', render: (r) => <span className="font-semibold text-slate-800">{mat(r.materialId)?.name ?? '—'}</span> },
        {
          header: 'Định mức / 1 thành phẩm',
          align: 'right',
          render: (r) => (
            <span className="font-extrabold text-emerald-700">
              {formatQuantity(r.qtyPerUnit)} {mat(r.materialId)?.unit ?? ''}
            </span>
          ),
        },
      ]}
      fields={[
        { key: 'productId', label: 'Thành phẩm', type: 'select', required: true, options: prodOptions },
        { key: 'materialId', label: 'Nguyên liệu', type: 'select', required: true, options: matOptions },
        { key: 'qtyPerUnit', label: 'Định mức cho 1 thành phẩm (hỗ trợ số thập phân)', type: 'number', required: true, half: false },
      ]}
      toForm={(r) => ({
        productId: r?.productId ?? '',
        materialId: r?.materialId ?? '',
        qtyPerUnit: String(r?.qtyPerUnit ?? ''),
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('bom'),
        productId: v.productId,
        materialId: v.materialId,
        qtyPerUnit: Number(v.qtyPerUnit) || 0,
        active: old?.active ?? true,
      })}
      onSave={boms.upsert}
      onDelete={(r) => {
        boms.upsert({ ...r, active: false });
        return null;
      }}
    />
  );
};
