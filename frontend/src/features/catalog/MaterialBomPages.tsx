import React from 'react';
import { ExperimentOutlined, ApartmentOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterBomLine,
  MasterMaterial,
  MasterProduct,
  MasterSupplier,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import { formatQuantity, formatCurrencyVnd } from '../../lib/formatters';

export const MaterialListPage: React.FC = () => {
  const mats = useMasterList<MasterMaterial>(MASTER_KEYS.materials);
  const sups = useMasterList<MasterSupplier>(MASTER_KEYS.suppliers);
  const supOptions = sups.list.map((s) => ({ value: s.id, label: s.name }));
  const supName = (id: string) => sups.list.find((s) => s.id === id)?.name ?? '—';

  return (
    <MasterDataListPage<MasterMaterial>
      title="DANH SÁCH NGUYÊN VẬT LIỆU"
      icon={<ExperimentOutlined />}
      entityLabel="nguyên vật liệu"
      createLabel="+ TẠO NGUYÊN VẬT LIỆU"
      rows={mats.list}
      searchPlaceholder="Tìm nhanh theo mã, tên nguyên vật liệu, nhà cung cấp..."
      searchText={(r) => `${r.code} ${r.name} ${supName(r.supplierId)}`}
      filters={[
        { allLabel: 'Chọn nhà cung cấp (Tất cả)', options: supOptions, predicate: (r, v) => r.supplierId === v },
      ]}
      columns={[
        { header: 'Mã NL', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        { header: 'Tên nguyên liệu', render: (r) => <span className="font-bold text-slate-900 uppercase">{r.name}</span> },
        { header: 'ĐVT', align: 'center', render: (r) => <span className="text-slate-600 font-medium">{r.unit}</span> },
        { header: 'Đơn giá nhập', align: 'right', render: (r) => <span className="font-bold text-blue-700">{formatCurrencyVnd(r.price ?? 0)}</span> },
        { header: 'Tồn tối thiểu', align: 'right', render: (r) => <span className="font-semibold text-amber-700">{formatQuantity(r.minStock)}</span> },
        { header: 'NCC mặc định', render: (r) => <span className="text-slate-700">{supName(r.supplierId)}</span> },
      ]}
      fields={[
        { key: 'code', label: 'Mã nguyên liệu', type: 'text', required: true, placeholder: 'VD: NL-TRA-ASSAM' },
        { key: 'name', label: 'Tên nguyên liệu', type: 'text', required: true, placeholder: 'VD: Hồng trà Assam thượng hạng' },
        { key: 'unit', label: 'Đơn vị tính', type: 'text', required: true, placeholder: 'kg / lít / bộ / lon...' },
        { key: 'price', label: 'Đơn giá nhập chuẩn (VNĐ)', type: 'number', placeholder: 'VD: 220000' },
        { key: 'minStock', label: 'Ngưỡng cảnh báo tối thiểu', type: 'number', placeholder: 'VD: 10' },
        { key: 'supplierId', label: 'Nhà cung cấp mặc định', type: 'select', options: supOptions },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        unit: r?.unit ?? '',
        price: String(r?.price ?? 0),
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
