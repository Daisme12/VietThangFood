import React from 'react';
import { CarOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterShipper,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import { formatCurrencyVnd } from '../../lib/formatters';

export const ShipperListPage: React.FC = () => {
  const shippers = useMasterList<MasterShipper>(MASTER_KEYS.shippers);

  return (
    <MasterDataListPage<MasterShipper>
      title="ĐƠN VỊ SHIP & GIAO VẬN"
      icon={<CarOutlined />}
      entityLabel="đơn vị ship"
      createLabel="+ TẠO ĐƠN VỊ SHIP"
      rows={shippers.list}
      searchPlaceholder="Tìm nhanh theo mã, tên shipper, SĐT, phương tiện..."
      searchText={(r) => `${r.code} ${r.name} ${r.phone} ${r.vehicleType} ${r.note}`}
      columns={[
        {
          header: 'Mã Ship',
          render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span>,
        },
        {
          header: 'Tên đơn vị / Shipper',
          render: (r) => (
            <div>
              <span className="font-bold text-slate-900 uppercase">{r.name}</span>
              {r.vehicleType && <span className="block text-[11px] text-slate-400">{r.vehicleType}</span>}
            </div>
          ),
        },
        {
          header: 'SĐT liên hệ',
          render: (r) => <span className="text-slate-700 font-medium">{r.phone || '—'}</span>,
        },
        {
          header: 'Hình thức tính phí',
          align: 'center',
          render: (r) =>
            r.feeType === 'per_qty' ? (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Theo SL • {formatCurrencyVnd(r.unitFee ?? 0)}/chai
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                Khoán theo điểm
              </span>
            ),
        },
        {
          header: 'Phương tiện / Tuyến',
          render: (r) => <span className="text-slate-600">{r.vehicleType || '—'}</span>,
        },
        {
          header: 'Ghi chú',
          render: (r) => <span className="text-slate-500">{r.note || '—'}</span>,
        },
      ]}
      fields={[
        { key: 'code', label: 'Mã đơn vị ship', type: 'text', required: true, placeholder: 'VD: SHIP-01' },
        { key: 'name', label: 'Tên đơn vị / Shipper', type: 'text', required: true, placeholder: 'VD: A Lương / Xe xưởng 01...' },
        {
          key: 'feeType',
          label: 'Hình thức tính lương ship',
          type: 'radio',
          required: true,
          options: [
            { value: 'fixed', label: 'Khoán theo điểm (cố định/chuyến)' },
            { value: 'per_qty', label: 'Theo số lượng (VNĐ / 1 chai)' },
          ],
          helperText: (v) =>
            v.feeType === 'per_qty'
              ? 'Khi tạo PXK sẽ tự tính = Đơn giá/chai × Tổng SL giao (không trừ SL trả).'
              : 'Khi gắn vào Điểm giao hàng sẽ cài đặt mức phí khoán cố định cho từng điểm.',
        },
        {
          key: 'unitFee',
          label: 'Giá ship theo 1 chai (VNĐ)',
          type: 'number',
          placeholder: 'VD: 2000',
          visibleWhen: (v) => v.feeType === 'per_qty',
          helperText: 'Áp dụng cho toàn bộ đơn PXK mà anh ship này giao (nhân với tổng số lượng giao).',
        },
        { key: 'phone', label: 'Số điện thoại', type: 'text', placeholder: 'VD: 091.223.3445' },
        { key: 'vehicleType', label: 'Phương tiện / Tuyến đường', type: 'text', placeholder: 'VD: Xe máy / Xe tải xưởng 1.5 tấn...' },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        feeType: r?.feeType === 'per_qty' ? 'per_qty' : 'fixed',
        unitFee: String(r?.unitFee ?? 0),
        phone: r?.phone ?? '',
        vehicleType: r?.vehicleType ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('ship'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        feeType: v.feeType === 'per_qty' ? 'per_qty' : 'fixed',
        unitFee: v.feeType === 'per_qty' ? Math.max(0, Number(v.unitFee) || 0) : 0,
        phone: v.phone.trim(),
        vehicleType: v.vehicleType.trim(),
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onSave={shippers.upsert}
      onDelete={(r) => {
        shippers.upsert({ ...r, active: false });
        return null;
      }}
    />
  );
};
