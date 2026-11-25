import React from 'react';
import { UserSwitchOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import { MASTER_KEYS, MasterUser, newId, useMasterList } from '../../lib/masterDataStore';

const ROLES = ['Admin', 'Quản lý', 'Bếp / Kho', 'Nhân viên'].map((r) => ({ value: r, label: r }));

export const UserListPage: React.FC = () => {
  const users = useMasterList<MasterUser>(MASTER_KEYS.users);

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-center gap-2 text-xs pt-1">
        <span className="text-blue-600 font-semibold">Home</span>
        <span className="text-slate-400">/</span>
        <span className="font-extrabold text-slate-800 tracking-wide uppercase">NGƯỜI DÙNG &amp; PHÂN QUYỀN</span>
      </div>
      <MasterDataListPage<MasterUser>
        title="NGƯỜI DÙNG & PHÂN QUYỀN"
        icon={<UserSwitchOutlined />}
        entityLabel="người dùng"
        createLabel="+ TẠO NGƯỜI DÙNG"
        rows={users.list}
        searchPlaceholder="Tìm nhanh theo tên đăng nhập, họ tên, SĐT..."
        searchText={(r) => `${r.username} ${r.fullName} ${r.phone} ${r.role}`}
        filters={[{ allLabel: 'Chọn vai trò (Tất cả)', options: ROLES, predicate: (r, v) => r.role === v }]}
        columns={[
          { header: 'Tên đăng nhập', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.username}</span> },
          { header: 'Họ tên', render: (r) => <span className="font-bold text-slate-900">{r.fullName}</span> },
          {
            header: 'Vai trò',
            render: (r) => (
              <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                {r.role}
              </span>
            ),
          },
          { header: 'SĐT', render: (r) => <span className="text-slate-600">{r.phone || '—'}</span> },
        ]}
        fields={[
          { key: 'username', label: 'Tên đăng nhập', type: 'text', required: true },
          { key: 'fullName', label: 'Họ tên', type: 'text', required: true },
          { key: 'role', label: 'Vai trò', type: 'select', required: true, options: ROLES },
          { key: 'phone', label: 'Số điện thoại', type: 'text' },
        ]}
        toForm={(r) => ({
          username: r?.username ?? '',
          fullName: r?.fullName ?? '',
          role: r?.role ?? 'Nhân viên',
          phone: r?.phone ?? '',
        })}
        fromForm={(v, old) => ({
          id: old?.id ?? newId('u'),
          username: v.username.trim(),
          fullName: v.fullName.trim(),
          role: v.role,
          phone: v.phone.trim(),
          active: old?.active ?? true,
        })}
        onSave={users.upsert}
        onDelete={(r) => {
          if (r.username === 'admin') return 'Không thể vô hiệu hóa tài khoản admin!';
          users.upsert({ ...r, active: false });
          return null;
        }}
      />
    </div>
  );
};
