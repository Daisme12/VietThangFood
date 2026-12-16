import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tooltip } from 'antd';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  PlusCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  ArrowLeftOutlined,
  CheckOutlined,
  DownloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { showNotify } from '../../lib/notify';
import {
  commonSelectSx,
  commonMenuProps,
} from '../../styles/commonUiTheme';

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'textarea' | 'radio';
  required?: boolean;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  half?: boolean;
  visibleWhen?: (values: Record<string, string>) => boolean;
  helperText?: string | ((values: Record<string, string>) => string | null);
  quickAdd?: {
    title?: string;
    onClick: (selectValue: (val: string) => void) => void;
  };
}

export interface ColumnDef<T> {
  header: string;
  render: (row: T) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
}

export interface FilterDef<T> {
  allLabel: string;
  options: Array<{ value: string; label: string }>;
  predicate: (row: T, value: string) => boolean;
}

interface Props<T extends { id: string; active: boolean }> {
  title: string;
  icon: React.ReactNode;
  entityLabel: string;
  createLabel: string;
  rows: T[];
  columns: ColumnDef<T>[];
  fields: FieldDef[];
  filters?: FilterDef<T>[];
  searchPlaceholder: string;
  searchText: (row: T) => string;
  toForm: (row: T | null) => Record<string, string>;
  fromForm: (values: Record<string, string>, old: T | null) => T;
  onSave: (row: T) => void;
  onDelete: (row: T) => string | null; // trả về thông báo lỗi nếu không xóa được
  extraBadges?: string[];
  extraHeaderActions?: React.ReactNode;
  sortOptions?: Array<{
    value: string;
    label: string;
    compare: (a: T, b: T) => number;
  }>;
  rowClassName?: (row: T) => string;
  onOpenForm?: (row: T | null) => void;
  renderExtraFormSection?: (
    form: Record<string, string>,
    setForm: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    editing: T | null,
  ) => React.ReactNode;
  renderExtraRowActions?: (row: T) => React.ReactNode;
  onImportMany?: (rows: T[]) => Promise<void> | void;
}

function extractExcelCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    if (obj.result !== undefined && obj.result !== null) {
      return String(obj.result).trim();
    }
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((rt: any) => rt?.text ?? '').join('').trim();
    }
    if (typeof obj.text === 'string') {
      return obj.text.trim();
    }
  }
  return String(val).trim();
}

export function MasterDataListPage<T extends { id: string; active: boolean }>(
  p: Props<T>,
) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [keyword, setKeyword] = useState('');
  const [filterVals, setFilterVals] = useState<string[]>(() => (p.filters ?? []).map(() => 'all'));
  const [sortVal, setSortVal] = useState<string>('default');
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [isExcelBusy, setIsExcelBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Ghi nhớ key URL form đang mở (create / edit:<id>) để khi dữ liệu nền (p.rows) refresh từ SSE/API
  // (ví dụ lúc tạo nhanh Nguyên vật liệu ngay trong form Sản phẩm) KHÔNG bị reset toàn bộ form đang nhập!
  const lastOpenedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const action = searchParams.get('action');
    const editId = searchParams.get('edit');
    if (action === 'create' || action === 'add') {
      const key = 'create';
      if (lastOpenedKeyRef.current === key) return;
      lastOpenedKeyRef.current = key;
      setEditing(null);
      setForm(p.toForm(null));
      p.onOpenForm?.(null);
      setOpen(true);
    } else if (editId) {
      const key = `edit:${editId}`;
      if (lastOpenedKeyRef.current === key) return;
      const found = p.rows.find((r) => r.id === editId);
      if (found) {
        lastOpenedKeyRef.current = key;
        setEditing(found);
        setForm(p.toForm(found));
        p.onOpenForm?.(found);
        setOpen(true);
      }
    } else {
      lastOpenedKeyRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, p.rows]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = p.rows.filter((r) => {
      for (let i = 0; i < (p.filters ?? []).length; i++) {
        if (filterVals[i] !== 'all' && !p.filters![i].predicate(r, filterVals[i])) return false;
      }
      return !kw || p.searchText(r).toLowerCase().includes(kw);
    });
    if (sortVal !== 'default' && p.sortOptions) {
      const opt = p.sortOptions.find((s) => s.value === sortVal);
      if (opt) {
        return [...list].sort(opt.compare);
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.rows, keyword, filterVals, sortVal]);

  useEffect(() => setPage(1), [keyword, filterVals, sortVal, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  const openForm = (row: T | null) => {
    lastOpenedKeyRef.current = row ? `edit:${row.id}` : 'create';
    setEditing(row);
    setForm(p.toForm(row));
    p.onOpenForm?.(row);
    setOpen(true);
    if (row) {
      setSearchParams({ edit: row.id });
    } else {
      setSearchParams({ action: 'create' });
    }
  };

  const closeForm = () => {
    lastOpenedKeyRef.current = null;
    setOpen(false);
    setEditing(null);
    setSearchParams({});
  };

  const codeFieldKey = useMemo(
    () => p.fields.find((f) => f.key === 'code' || f.key === 'username')?.key,
    [p.fields],
  );

  const duplicateRow = useMemo(() => {
    if (!open || !codeFieldKey) return null;
    const entered = (form[codeFieldKey] ?? '').trim().toLowerCase();
    if (!entered) return null;
    return (
      p.rows.find((row) => {
        if (editing && row.id === editing.id) return false;
        const rowCode = String((row as any)[codeFieldKey] ?? '').trim().toLowerCase();
        const rowId = String(row.id ?? '').trim().toLowerCase();
        return (rowCode && rowCode === entered) || rowId === entered;
      }) ?? null
    );
  }, [open, codeFieldKey, form, p.rows, editing]);

  const submit = () => {
    for (const f of p.fields) {
      if (f.required && !(form[f.key] ?? '').trim()) {
        showNotify('error', `Vui lòng nhập ${f.label.toLowerCase()}!`);
        return;
      }
    }
    if (duplicateRow && codeFieldKey) {
      const codeVal = (form[codeFieldKey] ?? '').trim();
      showNotify(
        'error',
        `Mã "${codeVal}" đã tồn tại!`,
      );
      return;
    }
    p.onSave(p.fromForm(form, editing));
    showNotify('success', editing ? `Đã cập nhật ${p.entityLabel} thành công!` : `Đã tạo ${p.entityLabel} thành công!`);
    closeForm();
  };

  const handleDelete = (row: T) => {
    if (!window.confirm(`Xóa ${p.entityLabel} này?`)) return;
    const err = p.onDelete(row);
    if (err === '_CANCELLED_') return;
    if (err) showNotify('error', err);
    else showNotify('success', `Đã xóa ${p.entityLabel}!`);
  };

  const toggleActive = (row: T) => {
    p.onSave({ ...row, active: !row.active });
  };

  const handleExportExcel = async () => {
    if (isExcelBusy) return;
    setIsExcelBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = 'VietThangFood ERP';
      wb.created = new Date();

      const sheetName = p.title.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Danh_Muc';
      const ws = wb.addWorksheet(sheetName);

      const headers = [...p.fields.map((f) => f.label), 'Trạng thái'];
      const headerRow = ws.addRow(headers);
      headerRow.height = 26;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0D5C46' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF0F172A' } },
          left: { style: 'thin', color: { argb: 'FF0F172A' } },
          bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
          right: { style: 'thin', color: { argb: 'FF0F172A' } },
        };
      });

      p.rows.forEach((row) => {
        const formVals = p.toForm(row);
        const rowValues = p.fields.map((f) => {
          const rawVal = formVals[f.key] ?? '';
          if (f.type === 'select' && f.options) {
            const matchedOpt = f.options.find((o) => String(o.value) === String(rawVal));
            return matchedOpt ? matchedOpt.label : rawVal;
          }
          if (f.type === 'number') {
            const num = Number(rawVal);
            return Number.isNaN(num) ? 0 : num;
          }
          return rawVal;
        });
        rowValues.push(row.active !== false ? 'Đang dùng' : 'Ngừng');

        const addedRow = ws.addRow(rowValues);
        addedRow.height = 22;
        addedRow.eachCell((cell, colNumber) => {
          const fieldDef = p.fields[colNumber - 1];
          cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF0F172A' } };
          if (fieldDef?.type === 'number') {
            cell.numFmt = '#,##0.##';
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
          } else {
            cell.alignment = { vertical: 'middle', horizontal: 'left' };
          }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        });
      });

      // Tự động căn độ rộng cột vừa đẹp
      ws.columns.forEach((col, i) => {
        const headerLen = (headers[i] || '').length;
        let maxLen = Math.max(14, headerLen + 4);
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          const len = String(cell.value ?? '').length;
          if (len + 4 > maxLen) maxLen = Math.min(48, len + 4);
        });
        col.width = maxLen;
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const dateTag = new Date().toISOString().slice(0, 10);
      const safeTitle = p.entityLabel.replace(/\s+/g, '_');
      anchor.href = url;
      anchor.download = `Danh_sach_${safeTitle}_${dateTag}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      showNotify('success', `Đã xuất file Excel ${p.entityLabel}!`);
    } catch (err) {
      console.error('[MasterDataListPage] Lỗi xuất Excel:', err);
      showNotify('error', 'Không thể xuất file Excel!');
    } finally {
      setIsExcelBusy(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !p.onImportMany) return;

    setIsExcelBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const arrayBuffer = await file.arrayBuffer();
      await wb.xlsx.load(arrayBuffer);

      const ws = wb.worksheets[0];
      if (!ws) {
        showNotify('error', 'File Excel không có dữ liệu!');
        return;
      }

      // Đọc dòng tiêu đề (dòng 1) để ánh xạ cột -> field.key
      const headerRow = ws.getRow(1);
      const colToFieldMap = new Map<number, FieldDef>();
      let statusColIndex = -1;

      headerRow.eachCell((cell, colNumber) => {
        const text = extractExcelCellText(cell.value).toLowerCase();
        if (!text) return;
        if (text === 'trạng thái' || text === 'trang thai' || text === 'status' || text === 'active') {
          statusColIndex = colNumber;
          return;
        }
        const matchedField = p.fields.find(
          (f) =>
            f.label.toLowerCase() === text ||
            f.key.toLowerCase() === text ||
            text.includes(f.label.toLowerCase()),
        );
        if (matchedField) {
          colToFieldMap.set(colNumber, matchedField);
        }
      });

      // Nếu người dùng dùng file cùng thứ tự cột mà đổi tiêu đề
      if (colToFieldMap.size === 0) {
        p.fields.forEach((f, idx) => {
          colToFieldMap.set(idx + 1, f);
        });
      }

      const existingByCode = new Map<string, T>();
      p.rows.forEach((r) => {
        const c = String((r as any).code ?? '').trim().toLowerCase();
        if (c) existingByCode.set(c, r);
      });

      let addedCount = 0;
      let updatedCount = 0;
      const upsertedList: T[] = [];

      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return; // bỏ qua dòng header

        const rawForm: Record<string, string> = {};
        let hasAnyValue = false;

        colToFieldMap.forEach((fieldDef, colIdx) => {
          const cellText = extractExcelCellText(row.getCell(colIdx).value);
          if (cellText !== '') hasAnyValue = true;

          if (fieldDef.type === 'select' && fieldDef.options) {
            const lower = cellText.toLowerCase();
            if (
              !cellText ||
              (!fieldDef.required &&
                ['-', '—', 'không', 'khong', 'none', 'null'].includes(lower))
            ) {
              rawForm[fieldDef.key] = '';
            } else {
              const matchedOpt =
                fieldDef.options.find(
                  (o) =>
                    o.label.toLowerCase() === lower ||
                    String(o.value).toLowerCase() === lower,
                ) ||
                fieldDef.options.find((o) =>
                  o.label.toLowerCase().includes(lower),
                );
              rawForm[fieldDef.key] = matchedOpt
                ? String(matchedOpt.value)
                : fieldDef.required
                  ? String(fieldDef.options[0]?.value ?? '')
                  : cellText;
            }
          } else if (fieldDef.type === 'number') {
            const cleanNum = cellText.replace(/[^\d.-]/g, '');
            rawForm[fieldDef.key] = cleanNum || '0';
          } else {
            rawForm[fieldDef.key] = cellText;
          }
        });

        if (!hasAnyValue) return;

        const incomingCode = (rawForm.code ?? '').trim().toLowerCase();
        const incomingName = (rawForm.name ?? '').trim();
        if (!incomingCode && !incomingName) return;

        const oldRow = incomingCode ? existingByCode.get(incomingCode) ?? null : null;
        const baseDefaults = p.toForm(oldRow);
        const mergedValues: Record<string, string> = { ...baseDefaults };

        for (const f of p.fields) {
          const val = rawForm[f.key];
          // Cho phép xoá trắng (ghi đè bằng rỗng) với các trường không bắt buộc khi cột đó có mặt trong file Excel
          if (val !== undefined && (val !== '' || !oldRow || !f.required)) {
            mergedValues[f.key] = val;
          }
          // Đảm bảo trường select bắt buộc khi tạo mới luôn có giá trị hợp lệ
          if (
            !oldRow &&
            f.required &&
            f.type === 'select' &&
            f.options &&
            f.options.length > 0 &&
            !mergedValues[f.key]
          ) {
            mergedValues[f.key] = String(f.options[0].value);
          }
        }

        // Nếu tạo mới mà bỏ trống mã -> tự sinh mã từ tên hoặc timestamp
        if (!oldRow && !mergedValues.code?.trim()) {
          mergedValues.code = `M-${Date.now().toString(36).toUpperCase()}-${rowNumber}`;
        }

        const builtItem = p.fromForm(mergedValues, oldRow);

        if (statusColIndex > 0) {
          const statusText = extractExcelCellText(row.getCell(statusColIndex).value).toLowerCase();
          if (statusText) {
            builtItem.active = !(
              statusText.includes('ngừng') ||
              statusText.includes('ngung') ||
              statusText.includes('ẩn') ||
              statusText === '0' ||
              statusText === 'false'
            );
          }
        }

        const finalCode = String((builtItem as any).code ?? '').trim().toLowerCase();
        if (finalCode) {
          existingByCode.set(finalCode, builtItem);
        }

        if (oldRow) {
          updatedCount++;
        } else {
          addedCount++;
        }
        upsertedList.push(builtItem);
      });

      if (upsertedList.length === 0) {
        showNotify('warning', 'File Excel không có dòng hợp lệ!');
        return;
      }

      await p.onImportMany(upsertedList);
      showNotify(
        'success',
        `Nhập Excel: +${addedCount} mới, ${updatedCount} cập nhật!`,
      );
    } catch (err) {
      console.error('[MasterDataListPage] Lỗi nhập Excel:', err);
      showNotify('error', 'File Excel không hợp lệ (.xlsx)!');
    } finally {
      setIsExcelBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none transition shadow-2xs placeholder:text-slate-400';

  // =========================================================================
  // GIAO DIỆN TRANG TẠO / SỬA RIÊNG BIỆT (DEDICATED FULL PAGE - KHÔNG DÙNG POPUP)
  // =========================================================================
  if (open) {
    return (
      <div className="space-y-4 w-full pb-16">
        {/* Nút quay lại danh sách */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={closeForm}
            className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-blue-600 transition cursor-pointer bg-white px-4 py-2 rounded-xl border border-slate-200 shadow-2xs hover:border-blue-300"
          >
            <ArrowLeftOutlined />
            <span>QUAY LẠI DANH SÁCH {p.entityLabel.toUpperCase()}</span>
          </button>
        </div>

        {/* Khung giao diện form tạo / sửa */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          {/* Header màu đen slate-900 chuẩn hệ thống */}
          <div className="bg-[#0f172a] text-white px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-blue-400 text-xl">{p.icon}</span>
              <div>
                <h1 className="text-sm font-extrabold uppercase tracking-wide text-white">
                  {editing
                    ? `CHỈNH SỬA ${p.entityLabel.toUpperCase()}: ${form[p.fields[1]?.key] || form[p.fields[0]?.key] || ''}`
                    : `TẠO ${p.entityLabel.toUpperCase()} MỚI`}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editing
                    ? `Cập nhật thông tin chi tiết ${p.entityLabel} trong hệ thống`
                    : `Nhập đầy đủ thông tin để khởi tạo ${p.entityLabel} mới vào hệ thống`}
                </p>
              </div>
            </div>
            {editing && (
              <span className="px-3 py-1 rounded-lg bg-slate-800 text-blue-300 border border-slate-700 text-xs font-bold font-mono">
                MÃ/ID: {form[p.fields[0]?.key] || editing.id}
              </span>
            )}
          </div>

          {/* Form nội dung */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="p-6 md:p-8 space-y-6"
          >
            {duplicateRow && codeFieldKey && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                Đã có mã/ID &ldquo;{(form[codeFieldKey] ?? '').trim()}&rdquo; trong danh sách{' '}
                {p.entityLabel}
                {(duplicateRow as any).name ? ` (${(duplicateRow as any).name})` : ''}. Vui lòng
                nhập mã khác — không thể tạo trùng mã!
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {p.fields.map((f) => {
                if (f.visibleWhen && !f.visibleWhen(form)) return null;
                const isDupField = Boolean(duplicateRow && f.key === codeFieldKey);
                const resolvedHelper =
                  typeof f.helperText === 'function' ? f.helperText(form) : f.helperText;
                return (
                <div key={f.key} className={f.half === false || f.type === 'textarea' ? 'md:col-span-2' : ''}>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-700">
                    {f.label} {f.required && <span className="text-rose-500 font-black">*</span>}
                  </label>
                  {f.type === 'radio' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(f.options ?? []).map((o) => {
                        const checked = (form[f.key] ?? '') === o.value;
                        return (
                          <label
                            key={o.value}
                            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition select-none ${
                              checked
                                ? 'border-blue-600 bg-blue-50/70 text-blue-900 ring-2 ring-blue-100'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name={f.key}
                              value={o.value}
                              checked={checked}
                              onChange={() => setForm((s) => ({ ...s, [f.key]: o.value }))}
                              className="h-4 w-4 accent-blue-600 cursor-pointer shrink-0"
                            />
                            <span>{o.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : f.type === 'select' ? (
                    <div className="flex items-center gap-2">
                      <FormControl fullWidth size="small">
                        <Select
                          value={form[f.key] ?? ''}
                          onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                          displayEmpty
                          sx={commonSelectSx}
                          MenuProps={commonMenuProps}
                        >
                          <MenuItem value="">
                            <em className="text-slate-400 not-italic">-- Chọn {f.label.toLowerCase()} --</em>
                          </MenuItem>
                          {(f.options ?? []).map((o) => (
                            <MenuItem key={o.value} value={o.value}>
                              {o.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      {f.quickAdd && (
                        <Tooltip title={f.quickAdd.title || `Thêm nhanh ${f.label.toLowerCase()}`}>
                          <button
                            type="button"
                            onClick={() =>
                              f.quickAdd!.onClick((val) =>
                                setForm((s) => ({ ...s, [f.key]: val })),
                              )
                            }
                            className="h-10 w-10 shrink-0 rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-xs transition cursor-pointer"
                            aria-label={f.quickAdd.title || `Thêm nhanh ${f.label}`}
                          >
                            <PlusOutlined className="text-sm" />
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  ) : f.type === 'textarea' ? (
                    <textarea
                      rows={4}
                      value={form[f.key] ?? ''}
                      onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                      placeholder={f.placeholder || `Nhập ${f.label.toLowerCase()}...`}
                      className={inputCls}
                    />
                  ) : (
                    <>
                      <input
                        type={f.type}
                        step={f.type === 'number' ? 'any' : undefined}
                        min={f.type === 'number' ? 0 : undefined}
                        value={form[f.key] ?? ''}
                        onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                        placeholder={f.placeholder || `Nhập ${f.label.toLowerCase()}...`}
                        className={
                          isDupField
                            ? 'w-full rounded-xl border-2 border-rose-400 bg-rose-50/40 px-3.5 py-2.5 text-sm text-rose-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-100 focus:outline-none transition shadow-2xs placeholder:text-slate-400'
                            : inputCls
                        }
                      />
                      {isDupField && (
                        <p className="mt-1.5 text-xs font-semibold text-rose-600">
                          Mã/ID này đã tồn tại, vui lòng đổi mã khác.
                        </p>
                      )}
                    </>
                  )}
                  {resolvedHelper && (
                    <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                      {resolvedHelper}
                    </p>
                  )}
                </div>
                );
              })}
            </div>

            {p.renderExtraFormSection?.(form, setForm, editing)}

            {/* Thanh nút bấm chân trang */}
            <div className="pt-6 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={closeForm}
                className="px-6 h-11 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                ✕ HỦY BỎ
              </button>
              <button
                type="submit"
                disabled={Boolean(duplicateRow)}
                className="px-7 h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold tracking-wide uppercase transition flex items-center gap-2 cursor-pointer shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckOutlined />
                <span>{editing ? 'LƯU THAY ĐỔI' : 'TẠO MỚI'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* BANNER */}
      <div className="bg-[#0f172a] text-white rounded-2xl px-5 py-3.5 shadow-md flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-blue-400 text-base">{p.icon}</span>
          <span className="text-sm font-extrabold uppercase tracking-wide">{p.title}</span>
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100">
              TỔNG {p.rows.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300">
              ĐANG DÙNG {p.rows.filter((r) => r.active).length}
            </span>
            {(p.extraBadges ?? []).map((b) => (
              <span key={b} className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300">
                {b}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {p.extraHeaderActions}
          {p.onImportMany && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleImportExcel(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isExcelBusy}
                onClick={() => void handleExportExcel()}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-300 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                title={`Xuất danh sách ${p.entityLabel} ra file Excel (.xlsx) để chỉnh sửa hoặc thêm nhanh`}
              >
                <DownloadOutlined />
                <span>XUẤT EXCEL</span>
              </button>
              <button
                type="button"
                disabled={isExcelBusy}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-50"
                title={`Nhập file Excel (.xlsx) để sửa nhanh hoặc thêm mới hàng loạt ${p.entityLabel}`}
              >
                <UploadOutlined />
                <span>{isExcelBusy ? 'ĐANG XỬ LÝ...' : 'NHẬP EXCEL'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openForm(null)}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>{p.createLabel.replace(/^\+\s*/, '')}</span>
          </button>
        </div>
      </div>

      {/* BỘ LỌC */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        {((p.filters && p.filters.length > 0) || (p.sortOptions && p.sortOptions.length > 0)) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            {(p.filters ?? []).map((f, i) => (
              <FormControl key={f.allLabel} fullWidth size="small">
                <Select
                  value={filterVals[i]}
                  onChange={(e) =>
                    setFilterVals((prev) => prev.map((v, j) => (j === i ? String(e.target.value) : v)))
                  }
                  renderValue={(val) =>
                    val === 'all' ? (
                      <span className="text-slate-600 font-normal">{f.allLabel}</span>
                    ) : (
                      <span className="font-normal text-slate-800">
                        {f.options.find((o) => o.value === val)?.label ?? val}
                      </span>
                    )
                  }
                  sx={commonSelectSx}
                  MenuProps={commonMenuProps}
                >
                  <MenuItem value="all">{f.allLabel}</MenuItem>
                  {f.options.map((o) => (
                    <MenuItem key={o.value} value={o.value}>
                      {o.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ))}
            {p.sortOptions && p.sortOptions.length > 0 && (
              <FormControl fullWidth size="small">
                <Select
                  value={sortVal}
                  onChange={(e) => setSortVal(String(e.target.value))}
                  renderValue={(val) =>
                    val === 'default' ? (
                      <span className="text-slate-600 font-normal">Sắp xếp (Mặc định)</span>
                    ) : (
                      <span className="font-normal text-slate-800">
                        {p.sortOptions?.find((s) => s.value === val)?.label ?? val}
                      </span>
                    )
                  }
                  sx={commonSelectSx}
                  MenuProps={commonMenuProps}
                >
                  <MenuItem value="default">Sắp xếp (Mặc định)</MenuItem>
                  {p.sortOptions.map((s) => (
                    <MenuItem key={s.value} value={s.value}>
                      {s.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          </div>
        )}
        <div className="relative">
          <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={p.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* BẢNG */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 font-medium">
            Không có dữ liệu khớp với điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3.5 w-24 text-center">Thao tác</th>
                  <th className="px-4 py-3.5 w-12 text-center">STT</th>
                  {p.columns.map((c) => (
                    <th
                      key={c.header}
                      className={`px-4 py-3.5 ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : ''}`}
                    >
                      {c.header}
                    </th>
                  ))}
                  <th className="px-4 py-3.5 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {pageRows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`transition ${
                      p.rowClassName?.(row) || 'hover:bg-slate-50/80'
                    } ${row.active ? '' : 'opacity-60'}`}
                  >
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1">
                        <Tooltip title={`Sửa ${p.entityLabel}`}>
                          <button
                            type="button"
                            onClick={() => openForm(row)}
                            className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                            aria-label={`Sửa ${p.entityLabel}`}
                          >
                            <EditOutlined />
                          </button>
                        </Tooltip>
                        {p.renderExtraRowActions?.(row)}
                        <Tooltip title={`Xóa ${p.entityLabel}`}>
                          <button
                            type="button"
                            onClick={() => handleDelete(row)}
                            className="h-8 w-8 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            aria-label={`Xóa ${p.entityLabel}`}
                          >
                            <DeleteOutlined />
                          </button>
                        </Tooltip>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-400 font-semibold">{start + idx + 1}</td>
                    {p.columns.map((c) => (
                      <td
                        key={c.header}
                        className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : ''}`}
                      >
                        {c.render(row)}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleActive(row)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border cursor-pointer ${
                          row.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                        title="Bấm để đổi trạng thái"
                      >
                        {row.active ? 'Đang dùng' : 'Ngừng'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span>
                  Hiển thị <strong className="text-slate-900">{start + 1}–{Math.min(start + pageSize, filtered.length)}</strong>{' '}
                  trên tổng <strong className="text-slate-900">{filtered.length}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Số dòng:</span>
                  <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
                    {([50, 100, 200] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPageSize(s)}
                        className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                          pageSize === s ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <span className="text-slate-400">/ trang</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((x) => Math.max(1, x - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Trước
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={`w-8 h-8 rounded-lg font-bold cursor-pointer ${
                      safePage === n ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((x) => Math.min(totalPages, x + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Sau
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
