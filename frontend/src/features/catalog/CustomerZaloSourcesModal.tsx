import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CloseOutlined,
  DeleteOutlined,
  FileTextOutlined,
  LinkOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { getApiBaseUrl, httpRequest } from '../../lib/httpClient';
import { ZaloIcon } from '../../components/ui/ZaloIcon';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  useMasterList,
} from '../../lib/masterDataStore';
import { showNotify } from '../../lib/notify';

interface ZaloSourceRow {
  id: number;
  zaloSourceId: string;
  sourceName: string;
  chatType: 'group' | 'personal' | string;
  groupType: string;
  customerId: number | null;
  locationId: number | null;
  autoReplyZalo: boolean;
  replyDelaySec: number;
  maxWaitSec: number;
  isActive: boolean;
  note: string | null;
  location?: { id: number; name: string } | null;
}

interface ZaloChatLogRow {
  id: string;
  msgId: string;
  zaloSourceId: string;
  sourceName: string;
  senderName: string;
  inputType: string;
  rawContent: string;
  fileName: string | null;
  fileBackupUrl: string | null;
  locationResolved: string | null;
  erpOrderCode: string | null;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

interface CustomerZaloSourcesModalProps {
  open: boolean;
  customer: MasterCustomer | null;
  onClose: () => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft_created: { label: 'Đã tạo đơn nháp', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  approved: { label: 'Đã duyệt', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  queued: { label: 'Đang chờ AI', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  processing: { label: 'Đang đọc AI', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  context_only: { label: 'Ngữ cảnh text (0 token)', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  ignored_non_order: { label: 'Không phải đơn', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
  duplicate: { label: 'Trùng lặp', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  error: { label: 'Cần kiểm tra', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const CustomerZaloSourcesModal: React.FC<CustomerZaloSourcesModalProps> = ({
  open,
  customer,
  onClose,
}) => {
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);

  const [activeTab, setActiveTab] = useState<'sources' | 'logs'>('sources');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sources, setSources] = useState<ZaloSourceRow[]>([]);
  const [unassignedSources, setUnassignedSources] = useState<ZaloSourceRow[]>([]);
  const [logs, setLogs] = useState<ZaloChatLogRow[]>([]);

  // Form thêm nguồn Zalo mới
  const [zaloSourceId, setZaloSourceId] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [chatType, setChatType] = useState<'group' | 'personal'>('group');
  const [locationId, setLocationId] = useState<string>('');
  const [replyDelaySec, setReplyDelaySec] = useState('150');
  const [autoReplyZalo, setAutoReplyZalo] = useState(true);

  const numericCustomerId = useMemo(() => {
    if (!customer) return null;
    const n = Number(customer.id);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [customer]);

  const customerLocations = useMemo(() => {
    if (!customer) return [];
    return locations.list.filter(
      (l) =>
        l.active !== false &&
        (l.customerId === customer.id ||
          (numericCustomerId && Number(l.customerId) === numericCustomerId)),
    );
  }, [locations.list, customer, numericCustomerId]);

  const loadData = useCallback(async () => {
    if (!numericCustomerId) return;
    setLoading(true);
    try {
      const [cusSources, pendingSources, allLogs] = await Promise.all([
        httpRequest<ZaloSourceRow[]>(`/zalo/sources?customerId=${numericCustomerId}`),
        httpRequest<ZaloSourceRow[]>('/zalo/sources?groupType=unassigned'),
        httpRequest<ZaloChatLogRow[]>('/zalo/logs?limit=100'),
      ]);
      const cusList = Array.isArray(cusSources) ? cusSources : [];
      setSources(cusList);
      setUnassignedSources(Array.isArray(pendingSources) ? pendingSources : []);

      const mySourceIds = new Set(cusList.map((s) => s.zaloSourceId));
      const logList = Array.isArray(allLogs) ? allLogs : [];
      setLogs(logList.filter((l) => mySourceIds.has(l.zaloSourceId)));
    } catch (err) {
      showNotify(
        'error',
        err instanceof Error ? err.message : 'Không tải được cấu hình Zalo từ máy chủ.',
      );
    } finally {
      setLoading(false);
    }
  }, [numericCustomerId]);

  useEffect(() => {
    if (open && numericCustomerId) {
      setActiveTab('sources');
      void loadData();
    }
  }, [open, numericCustomerId, loadData]);

  if (!open || !customer) return null;

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!numericCustomerId) {
      showNotify('error', 'Khách hàng chưa đồng bộ ID máy chủ.');
      return;
    }
    if (!zaloSourceId.trim()) {
      showNotify('error', 'Vui lòng nhập Group ID hoặc UID Zalo.');
      return;
    }
    setSaving(true);
    try {
      await httpRequest('/zalo/sources', {
        method: 'POST',
        body: JSON.stringify({
          zaloSourceId: zaloSourceId.trim(),
          sourceName: sourceName.trim() || `${customer.name} (${chatType === 'group' ? 'Nhóm' : 'Cá nhân'})`,
          chatType,
          groupType: 'customer_order',
          customerId: numericCustomerId,
          locationId: locationId ? Number(locationId) : null,
          autoReplyZalo,
          replyDelaySec: Math.max(15, Number(replyDelaySec) || 150),
          maxWaitSec: Math.max(60, (Number(replyDelaySec) || 150) * 2),
          isActive: true,
        }),
      });
      setZaloSourceId('');
      setSourceName('');
      setLocationId('');
      showNotify('success', 'Đã gắn nguồn Zalo cho khách hàng.');
      await loadData();
    } catch (err) {
      showNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu nguồn Zalo.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignUnassigned = async (row: ZaloSourceRow) => {
    if (!numericCustomerId) return;
    setSaving(true);
    try {
      await httpRequest(`/zalo/sources/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          groupType: 'customer_order',
          customerId: numericCustomerId,
          isActive: true,
        }),
      });
      showNotify('success', `Đã gán "${row.sourceName || row.zaloSourceId}" vào ${customer.name}.`);
      await loadData();
    } catch (err) {
      showNotify('error', err instanceof Error ? err.message : 'Không gán được nhóm Zalo.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoReply = async (row: ZaloSourceRow) => {
    try {
      await httpRequest(`/zalo/sources/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ autoReplyZalo: !row.autoReplyZalo }),
      });
      await loadData();
    } catch (err) {
      showNotify('error', err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
    }
  };

  const handleDeleteSource = async (row: ZaloSourceRow) => {
    if (!window.confirm(`Gỡ liên kết nguồn Zalo "${row.sourceName || row.zaloSourceId}"?`)) return;
    try {
      await httpRequest(`/zalo/sources/${row.id}`, { method: 'DELETE' });
      showNotify('success', 'Đã gỡ nguồn Zalo.');
      await loadData();
    } catch (err) {
      showNotify('error', err instanceof Error ? err.message : 'Lỗi khi gỡ nguồn Zalo.');
    }
  };

  const resolveFileHref = (url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const base = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
    return `${base}${url}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-sky-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ZaloIcon size={28} />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Cấu hình Nhóm / Cá nhân Zalo — {customer.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                Khi nguồn Zalo này nhắn đơn, AI chỉ đọc đúng danh sách SP sử dụng của khách hàng này.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              title="Tải lại"
            >
              <ReloadOutlined spin={loading} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <CloseOutlined />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-white px-5">
          <button
            type="button"
            onClick={() => setActiveTab('sources')}
            className={`border-b-2 px-4 py-2.5 text-xs font-bold transition ${
              activeTab === 'sources'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Nguồn Zalo đã gắn ({sources.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`border-b-2 px-4 py-2.5 text-xs font-bold transition ${
              activeTab === 'logs'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <FileTextOutlined className="mr-1" />
            Lịch sử chat đối chiếu ({logs.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'sources' ? (
            <>
              {/* Nhóm mới phát hiện (Chờ gán) */}
              {unassignedSources.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <div className="mb-2 text-xs font-bold text-amber-900">
                    Nhóm / Khách Zalo mới phát hiện (Chờ gán — bấm 1 nút để gán vào {customer.name}):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {unassignedSources.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleAssignUnassigned(u)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <PlusOutlined />
                        {u.sourceName || u.zaloSourceId}
                        <span className="font-mono text-[10px] text-slate-500">
                          ({u.zaloSourceId})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Form thêm thủ công */}
              <form
                onSubmit={handleAddSource}
                className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Group ID / UID Zalo *
                  </label>
                  <input
                    type="text"
                    value={zaloSourceId}
                    onChange={(e) => setZaloSourceId(e.target.value)}
                    placeholder="VD: 979624756890604765"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Tên nhóm / người nhắn
                  </label>
                  <input
                    type="text"
                    value={sourceName}
                    onChange={(e) => setSourceName(e.target.value)}
                    placeholder="VD: Nhóm đặt hàng Aladdin"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Loại chat
                  </label>
                  <select
                    value={chatType}
                    onChange={(e) => setChatType(e.target.value as 'group' | 'personal')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="group">Nhóm (type 1)</option>
                    <option value="personal">Cá nhân (type 0)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Cơ sở cố định
                  </label>
                  <select
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="">Cả chuỗi (AI tự nhận)</option>
                    {customerLocations.map((loc) => (
                      <option key={loc.id} value={String(loc.id)}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Chờ gom (giây)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={replyDelaySec}
                    onChange={(e) => setReplyDelaySec(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between sm:col-span-12">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoReplyZalo}
                      onChange={(e) => setAutoReplyZalo(e.target.checked)}
                    />
                    Tự động nhắn xác nhận tổng hợp địa điểm lại Zalo sau khi gom xong
                  </label>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <PlusOutlined />
                    Gắn nguồn Zalo
                  </button>
                </div>
              </form>

              {/* Bảng danh sách đã gắn */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Tên nguồn</th>
                      <th className="px-3 py-2">Zalo ID</th>
                      <th className="px-3 py-2">Loại</th>
                      <th className="px-3 py-2">Cơ sở mặc định</th>
                      <th className="px-3 py-2 text-center">Chờ gom</th>
                      <th className="px-3 py-2 text-center">Tự trả lời Zalo</th>
                      <th className="px-3 py-2 text-right">Xoá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sources.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                          Chưa gắn nhóm/cá nhân Zalo nào cho khách hàng này.
                        </td>
                      </tr>
                    ) : (
                      sources.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {s.sourceName || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                            {s.zaloSourceId}
                          </td>
                          <td className="px-3 py-2">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {s.chatType === 'personal' ? 'Cá nhân' : 'Nhóm'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {s.location?.name || 'Cả chuỗi (AI tự nhận)'}
                          </td>
                          <td className="px-3 py-2 text-center font-mono">
                            {s.replyDelaySec}s
                          </td>
                          <td className="px-3 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => void handleToggleAutoReply(s)}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                s.autoReplyZalo
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {s.autoReplyZalo ? 'Bật' : 'Tắt'}
                            </button>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteSource(s)}
                              className="rounded p-1 text-rose-500 hover:bg-rose-50"
                              title="Gỡ liên kết"
                            >
                              <DeleteOutlined />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Thời gian</th>
                    <th className="px-3 py-2">Người gửi</th>
                    <th className="px-3 py-2">Loại</th>
                    <th className="px-3 py-2">Nội dung / File gốc</th>
                    <th className="px-3 py-2">Địa điểm / Mã đơn</th>
                    <th className="px-3 py-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                        Chưa có lịch sử chat Zalo nào cho khách hàng này.
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => {
                      const badge = STATUS_BADGE[l.status] || {
                        label: l.status,
                        cls: 'bg-slate-100 text-slate-600 border-slate-200',
                      };
                      return (
                        <tr key={l.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-500">
                            {new Date(l.createdAt).toLocaleString('vi-VN')}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {l.senderName}
                          </td>
                          <td className="px-3 py-2 uppercase text-[10px] font-bold text-slate-600">
                            {l.inputType}
                          </td>
                          <td className="max-w-[260px] px-3 py-2">
                            {l.rawContent && (
                              <div className="truncate text-slate-700" title={l.rawContent}>
                                {l.rawContent}
                              </div>
                            )}
                            {l.fileBackupUrl && (
                              <a
                                href={resolveFileHref(l.fileBackupUrl)}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline"
                              >
                                <LinkOutlined />
                                {l.fileName || 'Xem file gốc'}
                              </a>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {l.erpOrderCode && (
                              <div className="font-mono font-bold text-emerald-700">
                                #{l.erpOrderCode}
                              </div>
                            )}
                            {l.locationResolved && (
                              <div className="text-[11px] text-slate-600">{l.locationResolved}</div>
                            )}
                            {l.errorMessage && (
                              <div className="text-[11px] text-rose-600">{l.errorMessage}</div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
