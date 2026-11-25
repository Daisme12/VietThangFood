import React from 'react';
import { CarOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterShipper,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';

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
        { key: 'phone', label: 'Số điện thoại', type: 'text', placeholder: 'VD: 091.223.3445' },
        { key: 'vehicleType', label: 'Phương tiện / Tuyến đường', type: 'text', placeholder: 'VD: Xe máy / Xe tải xưởng 1.5 tấn...' },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        phone: r?.phone ?? '',
        vehicleType: r?.vehicleType ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('ship'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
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
