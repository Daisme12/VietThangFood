import React, { useMemo, useState } from 'react';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  GoogleOutlined,
  UserOutlined,
  UserSwitchOutlined,
} from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterUser,
  newId,
  refreshMasterList,
  useMasterList,
} from '../../lib/masterDataStore';
import { httpRequest } from '../../lib/httpClient';
import { showNotify } from '../../lib/notify';

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'manager', label: 'Quản lý' },
  { value: 'kitchen', label: 'Bếp / Kho' },
  { value: 'staff', label: 'Nhân viên' },
];

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'rejected', label: 'Đã khóa / Từ chối' },
];

function getRoleLabel(role: string): string {
  const found = ROLE_OPTIONS.find((r) => r.value === role || r.label === role);
  return found ? found.label : role;
}

function normalizeRoleValue(role: string): string {
  const found = ROLE_OPTIONS.find((r) => r.value === role || r.label === role);
  return found ? found.value : 'staff';
}

export const UserListPage: React.FC = () => {
  const users = useMasterList<MasterUser>(MASTER_KEYS.users);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  const pendingUsers = useMemo(
    () => users.list.filter((u) => u.status === 'pending'),
    [users.list],
  );

  const handleApprove = async (u: MasterUser) => {
    const roleToAssign = selectedRoles[u.id] || normalizeRoleValue(u.role) || 'staff';
    setProcessingId(u.id);
    try {
      await httpRequest(`/users/${u.id}/approve`, {
        method: 'PATCH',
        body: JSON.stringify({ role: roleToAssign }),
      });
      showNotify(
        'success',
        `Đã duyệt và cấp quyền ${getRoleLabel(roleToAssign)} cho ${u.fullName}`,
      );
      await refreshMasterList<MasterUser>(MASTER_KEYS.users);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể phê duyệt tài khoản.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (u: MasterUser) => {
    setProcessingId(u.id);
    try {
      await httpRequest(`/users/${u.id}/reject`, {
        method: 'PATCH',
      });
      showNotify('warning', `Đã từ chối yêu cầu đăng nhập của ${u.fullName}`);
      await refreshMasterList<MasterUser>(MASTER_KEYS.users);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể từ chối tài khoản.');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-center gap-2 text-xs pt-1">
        <span className="text-blue-600 font-semibold">Home</span>
        <span className="text-slate-400">/</span>
        <span className="font-extrabold text-slate-800 tracking-wide uppercase">
          NGƯỜI DÙNG &amp; PHÂN QUYỀN
        </span>
      </div>

      {/* Khu vực duyệt nhanh tài khoản Google mới */}
      {pendingUsers.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
                <ClockCircleOutlined className="text-lg" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-amber-950">
                  Yêu cầu đăng nhập chờ duyệt ({pendingUsers.length})
                </h2>
                <p className="text-xs text-amber-800">
                  Chọn vai trò và bấm <strong>Duyệt cấp quyền</strong> để cho phép nhân viên vào hệ thống.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {pendingUsers.map((u) => {
              const roleVal = selectedRoles[u.id] || 'staff';
              const busy = processingId === u.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white border border-amber-200/90 px-3.5 py-3 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.fullName}
                        className="h-10 w-10 rounded-full object-cover ring-2 ring-amber-200 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
                        <UserOutlined />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 truncate">
                          {u.fullName}
                        </span>
                        {u.googleId && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                            <GoogleOutlined /> Google
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {u.email || u.username}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <select
                      value={roleVal}
                      onChange={(e) =>
                        setSelectedRoles((prev) => ({
                          ...prev,
                          [u.id]: e.target.value,
                        }))
                      }
                      disabled={busy}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          Vai trò: {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApprove(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
                    >
                      <CheckCircleOutlined />
                      Duyệt cấp quyền
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReject(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-rose-700 transition-colors cursor-pointer"
                    >
                      <CloseCircleOutlined />
                      Từ chối
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <MasterDataListPage<MasterUser>
        title="NGƯỜI DÙNG & PHÂN QUYỀN"
        icon={<UserSwitchOutlined />}
        entityLabel="người dùng"
        createLabel="+ TẠO NGƯỜI DÙNG"
        rows={users.list}
        searchPlaceholder="Tìm nhanh theo tên đăng nhập, email, họ tên, SĐT..."
        searchText={(r) =>
          `${r.username} ${r.email ?? ''} ${r.fullName} ${r.phone} ${getRoleLabel(r.role)}`
        }
        filters={[
          {
            allLabel: 'Chọn vai trò (Tất cả)',
            options: ROLE_OPTIONS,
            predicate: (r, v) => normalizeRoleValue(r.role) === v,
          },
          {
            allLabel: 'Trạng thái duyệt (Tất cả)',
            options: STATUS_OPTIONS,
            predicate: (r, v) => (r.status ?? 'active') === v,
          },
        ]}
        columns={[
          {
            header: 'Tài khoản / Email',
            render: (r) => (
              <div className="flex items-center gap-2.5">
                {r.avatarUrl ? (
                  <img
                    src={r.avatarUrl}
                    alt={r.fullName}
                    className="h-7 w-7 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 text-xs shrink-0">
                    <UserOutlined />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900 text-xs truncate">
                      {r.username}
                    </span>
                    {r.googleId && (
                      <GoogleOutlined className="text-blue-600 text-xs shrink-0" />
                    )}
                  </div>
                  {r.email && r.email !== r.username && (
                    <div className="text-[11px] text-slate-500 truncate">
                      {r.email}
                    </div>
                  )}
                </div>
              </div>
            ),
          },
          {
            header: 'Họ tên',
            render: (r) => (
              <span className="font-bold text-slate-900">{r.fullName}</span>
            ),
          },
          {
            header: 'Vai trò',
            render: (r) => (
              <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                {getRoleLabel(r.role)}
              </span>
            ),
          },
          {
            header: 'Trạng thái',
            render: (r) => {
              const st = r.status ?? 'active';
              if (st === 'pending') {
                return (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    <ClockCircleOutlined /> Chờ duyệt
                  </span>
                );
              }
              if (st === 'rejected' || !r.active) {
                return (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                    <CloseCircleOutlined /> Đã khóa
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  <CheckCircleOutlined /> Hoạt động
                </span>
              );
            },
          },
          {
            header: 'SĐT',
            render: (r) => (
              <span className="text-slate-600">{r.phone || '—'}</span>
            ),
          },
        ]}
        fields={[
          { key: 'username', label: 'Tên đăng nhập / Email', type: 'text', required: true },
          { key: 'fullName', label: 'Họ tên', type: 'text', required: true },
          {
            key: 'role',
            label: 'Vai trò',
            type: 'select',
            required: true,
            options: ROLE_OPTIONS,
          },
          {
            key: 'status',
            label: 'Trạng thái duyệt',
            type: 'select',
            required: true,
            options: STATUS_OPTIONS,
          },
          { key: 'phone', label: 'Số điện thoại', type: 'text' },
        ]}
        toForm={(r) => ({
          username: r?.username ?? '',
          fullName: r?.fullName ?? '',
          role: normalizeRoleValue(r?.role ?? 'staff'),
          status: r?.status ?? 'active',
          phone: r?.phone ?? '',
        })}
        fromForm={(v, old) => ({
          id: old?.id ?? newId('u'),
          username: v.username.trim(),
          fullName: v.fullName.trim(),
          email: old?.email,
          googleId: old?.googleId,
          avatarUrl: old?.avatarUrl,
          role: normalizeRoleValue(v.role),
          status: (v.status as 'pending' | 'active' | 'rejected') || 'active',
          phone: v.phone.trim(),
          active: v.status !== 'rejected',
        })}
        onSave={users.upsert}
        onDelete={(r) => {
          if (r.username === 'admin')
            return 'Không thể vô hiệu hóa tài khoản admin!';
          users.upsert({ ...r, status: 'rejected', active: false });
          return null;
        }}
      />
    </div>
  );
};
