import React from 'react';
import { TagsOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterProduct,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';

export const CategoryListPage: React.FC = () => {
  const cats = useMasterList<MasterCategory>(MASTER_KEYS.categories);
  const prods = useMasterList<MasterProduct>(MASTER_KEYS.products);

  return (
    <MasterDataListPage<MasterCategory>
      title="DANH MỤC SẢN PHẨM"
      icon={<TagsOutlined />}
      entityLabel="danh mục"
      createLabel="+ TẠO DANH MỤC"
      rows={cats.list}
      searchPlaceholder="Tìm nhanh theo mã, tên danh mục..."
      searchText={(r) => `${r.code} ${r.name} ${r.note}`}
      columns={[
        { header: 'Mã danh mục', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        { header: 'Tên danh mục', render: (r) => <span className="font-bold text-slate-900 uppercase">{r.name}</span> },
        {
          header: 'Số sản phẩm',
          align: 'center',
          render: (r) => (
            <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              {prods.list.filter((p) => p.categoryId === r.id).length}
            </span>
          ),
        },
        { header: 'Ghi chú', render: (r) => <span className="text-slate-500">{r.note || '—'}</span> },
      ]}
      fields={[
        { key: 'code', label: 'Mã danh mục', type: 'text', required: true, placeholder: 'VD: TOPPING' },
        { key: 'name', label: 'Tên danh mục', type: 'text', required: true, placeholder: 'VD: TOPPING' },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({ code: r?.code ?? '', name: r?.name ?? '', note: r?.note ?? '' })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('cat'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onSave={cats.upsert}
      onDelete={(r) => {
        if (prods.list.some((p) => p.categoryId === r.id)) {
          return 'Danh mục đang có sản phẩm, không thể xóa!';
        }
        cats.remove(r.id);
        return null;
      }}
    />
  );
};
