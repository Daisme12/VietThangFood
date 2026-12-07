import React, { useMemo, useState } from 'react';
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  ImportOutlined,
  PlusOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import {
  formatSalesPersonLabel,
  parseSalesPersonLabel,
  SalesPersonItem,
  useSalesPeople,
} from '../../lib/salesPeopleStore';
import { MasterCustomer, MasterLocation } from '../../lib/masterDataStore';

interface SalesPeopleManagerModalProps {
  open: boolean;
  onClose: () => void;
  customers: MasterCustomer[];
  locations: MasterLocation[];
  onBulkUpdateLocations: (items: MasterLocation[]) => Promise<void> | void;
}

export const SalesPeopleManagerModal: React.FC<SalesPeopleManagerModalProps> = ({
  open,
  onClose,
  customers,
  locations,
  onBulkUpdateLocations,
}) => {
  const { list, addSalesPerson, updateSalesPerson, removeSalesPerson, saveAll } = useSalesPeople();

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Gán nhanh theo khách hàng
  const [bulkCustomerId, setBulkCustomerId] = useState('');
  const [bulkSalesPerson, setBulkSalesPerson] = useState('');

  const legacyValues = useMemo(() => {
    const existingKeys = new Set(list.map((sp) => formatSalesPersonLabel(sp).toLowerCase()));
    const missing = new Map<string, string>();
    for (const loc of locations) {
      const val = (loc.salesPerson || '').trim();
      if (!val) continue;
      const key = val.toLowerCase();
      if (!existingKeys.has(key) && !missing.has(key)) {
        missing.set(key, val);
      }
    }
    return Array.from(missing.values());
  }, [list, locations]);

  const targetCustomerLocations = useMemo(() => {
    if (!bulkCustomerId) return [];
    return locations.filter((l) => l.customerId === bulkCustomerId && l.active !== false);
  }, [bulkCustomerId, locations]);

  const countLocationsForLabel = (label: string) => {
    const norm = label.trim().toLowerCase();
    return locations.filter((l) => (l.salesPerson || '').trim().toLowerCase() === norm).length;
  };

  if (!open) return null;

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await addSalesPerson(newName, newPhone);
      setNewName('');
      setNewPhone('');
      showToast('Đã thêm người phụ trách mới.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: SalesPersonItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditPhone(item.phone);
  };

  const handleSaveEdit = async (item: SalesPersonItem) => {
    if (!editName.trim()) return;
    const oldLabel = formatSalesPersonLabel(item);
    const newLabel = formatSalesPersonLabel({ name: editName, phone: editPhone });
    setSaving(true);
    try {
      await updateSalesPerson(item.id, editName, editPhone);
      if (oldLabel.toLowerCase() !== newLabel.toLowerCase()) {
        const affected = locations.filter(
          (l) => (l.salesPerson || '').trim().toLowerCase() === oldLabel.toLowerCase(),
        );
        if (affected.length > 0) {
          await onBulkUpdateLocations(
            affected.map((l) => ({ ...l, salesPerson: newLabel })),
          );
          showToast(`Đã cập nhật & đồng bộ ${affected.length} địa điểm sang "${newLabel}".`);
        } else {
          showToast('Đã cập nhật người phụ trách.');
        }
      }
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SalesPersonItem) => {
    const label = formatSalesPersonLabel(item);
    const usedCount = countLocationsForLabel(label);
    const msg =
      usedCount > 0
        ? `Xóa "${label}" khỏi danh sách chọn? (${usedCount} địa điểm đang gắn tên này vẫn giữ nguyên dữ liệu cũ cho đến khi bạn chọn lại)`
        : `Xóa "${label}" khỏi danh sách người phụ trách?`;
    if (!window.confirm(msg)) return;
    setSaving(true);
    try {
      await removeSalesPerson(item.id);
      showToast(`Đã xóa "${label}".`);
    } finally {
      setSaving(false);
    }
  };

  const handleImportLegacy = async () => {
    if (legacyValues.length === 0) return;
    setSaving(true);
    try {
      const additions: SalesPersonItem[] = legacyValues.map((raw, idx) => {
        const parsed = parseSalesPersonLabel(raw);
        return {
          id: `sp_imp_${Date.now()}_${idx}`,
          name: parsed.name,
          phone: parsed.phone,
        };
      });
      await saveAll([...list, ...additions]);
      showToast(`Đã gom ${additions.length} người phụ trách từ các địa điểm cũ.`);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAssign = async () => {
    if (!bulkCustomerId || targetCustomerLocations.length === 0) return;
    setSaving(true);
    try {
      await onBulkUpdateLocations(
        targetCustomerLocations.map((l) => ({
          ...l,
          salesPerson: bulkSalesPerson,
        })),
      );
      const cusName = customers.find((c) => c.id === bulkCustomerId)?.name || 'khách hàng';
      showToast(
        bulkSalesPerson
          ? `Đã gán "${bulkSalesPerson}" cho ${targetCustomerLocations.length} điểm của ${cusName}.`
          : `Đã gỡ người phụ trách của ${targetCustomerLocations.length} điểm thuộc ${cusName}.`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-slate-900 px-5 py-3.5 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300">
              <TeamOutlined />
            </div>
            <div>
              <h3 className="text-sm font-extrabold tracking-wide uppercase">
                Quản lý Người phụ trách ({list.length})
              </h3>
              <p className="text-[11px] text-slate-300">
                Đồng bộ MySQL • Dùng để chọn trên Điểm giao hàng &amp; lọc đơn hàng / doanh thu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {feedback && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-700">
              ✓ {feedback}
            </div>
          )}

          {/* Form thêm mới */}
          <form onSubmit={handleAdd} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <UserAddOutlined className="text-blue-600" /> Thêm người phụ trách mới
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Họ tên (VD: Nguyễn Văn A)"
                className="sm:col-span-5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Số điện thoại (tùy chọn)"
                className="sm:col-span-4 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || !newName.trim()}
                className="sm:col-span-3 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <PlusOutlined /> Thêm mới
              </button>
            </div>
          </form>

          {/* Gợi ý gom từ địa điểm cũ nếu có */}
          {legacyValues.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-amber-900">
                Phát hiện <b>{legacyValues.length}</b> tên người phụ trách cũ đang gõ tay trên các địa điểm chưa có trong danh mục.
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleImportLegacy}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <ImportOutlined /> Gom vào danh mục
              </button>
            </div>
          )}

          {/* Danh sách người phụ trách */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Danh sách hiện có
            </div>
            {list.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">
                Chưa có người phụ trách nào. Hãy thêm mới ở phía trên.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {list.map((item) => {
                  const label = formatSalesPersonLabel(item);
                  const count = countLocationsForLabel(label);
                  const isEditing = editingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white hover:bg-slate-50/70"
                    >
                      {isEditing ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-blue-400 text-xs font-medium focus:outline-none"
                            placeholder="Họ tên"
                          />
                          <input
                            type="text"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-blue-400 text-xs font-medium focus:outline-none"
                            placeholder="Số điện thoại"
                          />
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {item.name}
                            {item.phone && (
                              <span className="ml-1.5 font-normal text-slate-500">
                                — {item.phone}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Đang phụ trách <b>{count}</b> địa điểm
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveEdit(item)}
                              className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center text-xs cursor-pointer"
                              title="Lưu"
                            >
                              <CheckOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center text-xs cursor-pointer"
                              title="Hủy"
                            >
                              <CloseOutlined />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="w-7 h-7 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 flex items-center justify-center text-xs cursor-pointer"
                              title="Sửa (tự động đồng bộ địa điểm)"
                            >
                              <EditOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center text-xs cursor-pointer"
                              title="Xóa"
                            >
                              <DeleteOutlined />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Gán nhanh hàng loạt theo Khách hàng */}
          <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
              ⚡ Gán nhanh Người phụ trách hàng loạt theo Khách hàng
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                value={bulkCustomerId}
                onChange={(e) => setBulkCustomerId(e.target.value)}
                className="sm:col-span-5 h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="">-- Chọn Khách hàng --</option>
                {customers
                  .filter((c) => c.active !== false)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <select
                value={bulkSalesPerson}
                onChange={(e) => setBulkSalesPerson(e.target.value)}
                className="sm:col-span-4 h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="">-- Bỏ trống / Gỡ phụ trách --</option>
                {list.map((sp) => {
                  const lbl = formatSalesPersonLabel(sp);
                  return (
                    <option key={sp.id} value={lbl}>
                      {lbl}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                disabled={saving || !bulkCustomerId || targetCustomerLocations.length === 0}
                onClick={handleBulkAssign}
                className="sm:col-span-3 h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
              >
                Áp dụng ({targetCustomerLocations.length} điểm)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
