import React from 'react';
import { BankOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import { MASTER_KEYS, MasterSupplier, newId, useMasterList } from '../../lib/masterDataStore';

export const SupplierListPage: React.FC = () => {
  const sups = useMasterList<MasterSupplier>(MASTER_KEYS.suppliers);

  return (
    <MasterDataListPage<MasterSupplier>
      title="NHÀ CUNG CẤP"
      icon={<BankOutlined />}
      entityLabel="nhà cung cấp"
      createLabel="+ TẠO NHÀ CUNG CẤP"
      rows={sups.list}
      searchPlaceholder="Tìm nhanh theo mã, tên NCC, người liên hệ, SĐT, địa chỉ..."
      searchText={(r) => `${r.code} ${r.name} ${r.contactName} ${r.phone} ${r.email} ${r.address} ${r.taxCode}`}
      columns={[
        { header: 'Mã NCC', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        {
          header: 'Nhà cung cấp',
          render: (r) => (
            <div>
              <div className="font-bold text-slate-900 uppercase">{r.name}</div>
              <div className="text-[11px] text-slate-400">MST: {r.taxCode || '—'}</div>
            </div>
          ),
        },
        {
          header: 'Liên hệ',
          render: (r) => (
            <div>
              <div className="font-semibold text-slate-800">{r.contactName || '—'}</div>
              <div className="text-[11px] text-slate-500">{r.phone}{r.email ? ` • ${r.email}` : ''}</div>
            </div>
          ),
        },
        { header: 'Địa chỉ', render: (r) => <span className="text-slate-600">{r.address || '—'}</span> },
      ]}
      fields={[
        { key: 'code', label: 'Mã NCC', type: 'text', required: true, placeholder: 'VD: NCC-002' },
        { key: 'name', label: 'Tên nhà cung cấp', type: 'text', required: true },
        { key: 'contactName', label: 'Người liên hệ', type: 'text' },
        { key: 'phone', label: 'Số điện thoại', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'taxCode', label: 'Mã số thuế', type: 'text' },
        { key: 'address', label: 'Địa chỉ', type: 'text', half: false },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        contactName: r?.contactName ?? '',
        phone: r?.phone ?? '',
        email: r?.email ?? '',
        taxCode: r?.taxCode ?? '',
        address: r?.address ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('sup'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        contactName: v.contactName.trim(),
        phone: v.phone.trim(),
        email: v.email.trim(),
        taxCode: v.taxCode.trim(),
        address: v.address.trim(),
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onSave={sups.upsert}
      onImportMany={sups.upsertMany}
      onDelete={(r) => {
        sups.remove(r.id);
        return null;
      }}
    />
  );
};
