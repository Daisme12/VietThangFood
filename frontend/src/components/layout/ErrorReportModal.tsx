import React, { useEffect, useState } from 'react';
import { Modal } from 'antd';
import {
  BugOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import {
  AdminErrorReport,
  CapturedRuntimeLog,
  clearAdminErrorLogs,
  clearRecentErrorLogs,
  fetchAdminErrorLogs,
  getRecentErrorLogs,
  markErrorsRead,
  resolveAdminErrorLog,
  submitErrorReportToAdmin,
} from '../../lib/errorLogger';
import { showNotify } from '../../lib/notify';

interface ErrorReportModalProps {
  open: boolean;
  onClose: () => void;
  userName: string;
  currentRoute: string;
}

export const ErrorReportModal: React.FC<ErrorReportModalProps> = ({
  open,
  onClose,
  userName,
  currentRoute,
}) => {
  const [activeTab, setActiveTab] = useState<'report' | 'admin'>('report');
  const [userNote, setUserNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recentLogs, setRecentLogs] = useState<CapturedRuntimeLog[]>([]);
  const [adminReports, setAdminReports] = useState<AdminErrorReport[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRecentLogs(getRecentErrorLogs());
    markErrorsRead();
    void loadAdminReports();
  }, [open]);

  const loadAdminReports = async () => {
    setLoadingAdmin(true);
    try {
      const data = await fetchAdminErrorLogs();
      setAdminReports(data);
    } finally {
      setLoadingAdmin(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userNote.trim()) {
      showNotify('warning', 'Vui lòng nhập mô tả lỗi bạn đang gặp để gửi cho Admin!');
      return;
    }
    setIsSubmitting(true);
    try {
      await submitErrorReportToAdmin({
        userNote,
        userName,
        route: currentRoute,
      });
      setUserNote('');
      showNotify('success', 'Đã ghi nhận báo lỗi và lưu log gửi Admin!');
      await loadAdminReports();
      setActiveTab('admin');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyLogs = (report: AdminErrorReport) => {
    const text = [
      `Thời gian: ${new Date(report.createdAt).toLocaleString('vi-VN')}`,
      `Người báo: ${report.userName}`,
      `Trang: ${report.route}`,
      `Mô tả: ${report.userNote}`,
      `Log kỹ thuật (${report.logs.length} dòng):`,
      ...report.logs.map(
        (l) => `[${l.time}] [${l.source.toUpperCase()}] ${l.message}${l.detail ? `\n  ${l.detail}` : ''}`,
      ),
    ].join('\n');
    void navigator.clipboard?.writeText(text);
    showNotify('success', 'Đã sao chép log lỗi!');
  };

  const handleResolve = async (id: string) => {
    await resolveAdminErrorLog(id);
    setAdminReports((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: 'resolved' } : r)),
    );
    showNotify('success', 'Đã đánh dấu xử lý xong!');
  };

  const handleClearAll = async () => {
    if (!window.confirm('Xoá toàn bộ lịch sử log lỗi đã lưu?')) return;
    await clearAdminErrorLogs();
    setAdminReports([]);
    showNotify('success', 'Đã xoá toàn bộ nhật ký lỗi!');
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      destroyOnHidden
      title={null}
      closeIcon={null}
      styles={{ body: { padding: 0 } }}
    >
      <div className="rounded-2xl overflow-hidden bg-white">
        {/* HEADER */}
        <div className="bg-[#0f172a] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400 text-base">
              <BugOutlined />
            </span>
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wide">
                Cảnh báo &amp; Ghi nhận Log Lỗi Hệ Thống
              </h3>
              <p className="text-[11px] text-slate-400">
                Tự động đính kèm log kỹ thuật tại thời điểm lỗi để Admin kiểm tra nhanh
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* TABS */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 pt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className={`px-4 py-2 text-xs font-extrabold rounded-t-xl border-b-2 transition cursor-pointer ${
              activeTab === 'report'
                ? 'border-rose-600 text-rose-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ExclamationCircleOutlined className="mr-1.5" />
            Báo lỗi cho Admin
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`px-4 py-2 text-xs font-extrabold rounded-t-xl border-b-2 transition cursor-pointer ${
              activeTab === 'admin'
                ? 'border-[#0d5c46] text-[#0d5c46] bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Nhật ký lỗi Admin ({adminReports.length})
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 max-h-[70vh] overflow-y-auto">
          {activeTab === 'report' ? (
            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div>
                  <span className="text-slate-500 font-semibold">Người thao tác:</span>{' '}
                  <strong className="text-slate-900">{userName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold">Trang hiện tại:</span>{' '}
                  <code className="font-mono font-bold text-blue-700">{currentRoute}</code>
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                  Mô tả lỗi bạn đang gặp phải <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  placeholder="VD: Bấm lưu phiếu giao hàng bị đứng, hoặc sai đơn giá ở sản phẩm..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-100 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-extrabold text-slate-700">
                    Log hệ thống tự động ghi nhận lúc này ({recentLogs.length} dòng)
                  </span>
                  {recentLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearRecentErrorLogs();
                        setRecentLogs([]);
                      }}
                      className="text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      Xoá log tạm
                    </button>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-950 text-slate-200 p-3 max-h-44 overflow-y-auto font-mono text-[11px] space-y-1.5">
                  {recentLogs.length === 0 ? (
                    <div className="text-slate-400 italic">
                      Chưa ghi nhận lỗi console/API tự động nào gần đây. Hệ thống vẫn sẽ lưu thông tin trang và mô tả của bạn cho Admin.
                    </div>
                  ) : (
                    recentLogs.map((log, idx) => (
                      <div key={idx} className="border-b border-slate-800/80 pb-1 last:border-0">
                        <span className="text-amber-400">
                          [{new Date(log.time).toLocaleTimeString('vi-VN')}]
                        </span>{' '}
                        <span className="text-rose-400 font-bold">[{log.source.toUpperCase()}]</span>{' '}
                        <span className="text-slate-100">{log.message}</span>
                        {log.detail && (
                          <div className="text-slate-400 text-[10px] pl-3 truncate">{log.detail}</div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <CheckOutlined />
                  <span>{isSubmitting ? 'Đang gửi...' : 'Gửi báo lỗi & Lưu Log cho Admin'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-semibold">
                  Danh sách sự cố người dùng đã gửi kèm log hệ thống:
                </span>
                {adminReports.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white transition cursor-pointer"
                  >
                    <DeleteOutlined /> Xoá tất cả
                  </button>
                )}
              </div>

              {loadingAdmin ? (
                <div className="py-10 text-center text-xs text-slate-500">Đang tải nhật ký lỗi...</div>
              ) : adminReports.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Chưa có báo cáo lỗi nào được ghi nhận.
                </div>
              ) : (
                adminReports.map((rep) => (
                  <div
                    key={rep.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      rep.status === 'resolved'
                        ? 'border-slate-200 bg-slate-50/70 opacity-75'
                        : 'border-rose-200 bg-rose-50/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            rep.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {rep.status === 'resolved' ? 'Đã xử lý' : 'Mới'}
                        </span>
                        <strong className="text-slate-900">{rep.userName}</strong>
                        <span className="text-slate-400">•</span>
                        <code className="font-mono text-[11px] text-blue-700">{rep.route}</code>
                        <span className="text-slate-400">•</span>
                        <span className="text-[11px] text-slate-500">
                          {new Date(rep.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLogs(rep)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <CopyOutlined /> Copy log
                        </button>
                        {rep.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => void handleResolve(rep.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                          >
                            <CheckCircleOutlined /> Đã xử lý
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs font-bold text-slate-900 bg-white rounded-lg border border-slate-200 px-3 py-2">
                      {rep.userNote}
                    </p>

                    {rep.logs && rep.logs.length > 0 && (
                      <details className="text-[11px]">
                        <summary className="cursor-pointer font-bold text-slate-600 hover:text-slate-900">
                          Xem {rep.logs.length} dòng log kỹ thuật kèm theo
                        </summary>
                        <div className="mt-1.5 rounded-lg bg-slate-950 text-slate-200 p-2.5 max-h-36 overflow-y-auto font-mono text-[10px] space-y-1">
                          {rep.logs.map((l, idx) => (
                            <div key={idx}>
                              <span className="text-amber-400">[{l.time}]</span>{' '}
                              <span className="text-rose-400">[{l.source}]</span> {l.message}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
