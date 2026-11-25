import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Tooltip } from 'antd';
import { CompassOutlined, DollarOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterRegion,
  MasterRegionPrice,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';

export const RegionListPage: React.FC = () => {
  const navigate = useNavigate();
  const regions = useMasterList<MasterRegion>(MASTER_KEYS.regions);
  const { list: regionPrices } = useMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);

  return (
    <MasterDataListPage<MasterRegion>
      title="KHU VỰC GIAO HÀNG"
      icon={<CompassOutlined />}
      entityLabel="khu vực"
      createLabel="+ TẠO KHU VỰC"
      rows={regions.list}
      searchPlaceholder="Tìm nhanh theo mã, tên khu vực, mô tả..."
      searchText={(r) => `${r.code} ${r.name} ${r.description} ${r.note}`}
      renderExtraRowActions={(r) => {
        const customCount = regionPrices.filter((rp) => rp.regionId === r.id).length;
        const tooltipText =
          customCount > 0 ? `Bảng giá (${customCount} SP giá riêng)` : 'Bảng giá';
        return (
          <Tooltip title={tooltipText}>
            <button
              type="button"
              onClick={() => navigate(`/customers/regions/${r.id}/prices`)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
              aria-label={tooltipText}
            >
              <DollarOutlined />
            </button>
          </Tooltip>
        );
      }}
      columns={[
        {
          header: 'Mã KV',
          render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span>,
        },
        {
          header: 'Tên khu vực',
          render: (r) => <span className="font-bold text-slate-900 uppercase">{r.name}</span>,
        },
        {
          header: 'Phạm vi / Mô tả',
          render: (r) => <span className="text-slate-700">{r.description || '—'}</span>,
        },
        {
          header: 'Ghi chú',
          render: (r) => <span className="text-slate-500">{r.note || '—'}</span>,
        },
      ]}
      fields={[
        { key: 'code', label: 'Mã khu vực', type: 'text', required: true, placeholder: 'VD: KV-HN' },
        { key: 'name', label: 'Tên khu vực', type: 'text', required: true, placeholder: 'VD: Hà Nội' },
        { key: 'description', label: 'Phạm vi / Mô tả', type: 'text', half: false, placeholder: 'Khu vực áp dụng giao hàng...' },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        description: r?.description ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('reg'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        description: v.description.trim(),
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onSave={regions.upsert}
      onDelete={(r) => {
        regions.upsert({ ...r, active: false });
        return null;
      }}
    />
  );
};
