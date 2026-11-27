import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  AppstoreOutlined,
  ExperimentOutlined,
  PlusCircleOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterMaterial,
  MasterProduct,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import {
  BatchIngredientLine,
  getAllBatchRecipes,
  getBatchRecipeForProduct,
  saveBatchRecipeForProduct,
} from '../../lib/batchConversionStore';
import { formatCurrencyVnd } from '../../lib/formatters';
import { getUnifiedOrdersList } from '../../lib/kitchenProductionStore';
import { commonSelectSx, commonMenuProps } from '../../styles/commonUiTheme';

export const ProductListPage: React.FC = () => {
  const navigate = useNavigate();
  const prods = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const cats = useMasterList<MasterCategory>(MASTER_KEYS.categories);
  const mats = useMasterList<MasterMaterial>(MASTER_KEYS.materials);

  // State công thức 1 mẻ khi Tạo / Sửa sản phẩm
  const [batchSize, setBatchSize] = useState<number>(50);
  const [ingredients, setIngredients] = useState<BatchIngredientLine[]>([]);

  const allRecipes = useMemo(() => getAllBatchRecipes(), [prods.list, mats.list]);

  const catOptions = useMemo(
    () => cats.list.map((c) => ({ value: c.id, label: c.name })),
    [cats.list],
  );
  const catName = (id: string) => cats.list.find((c) => c.id === id)?.name ?? '—';

  // Khởi tạo công thức mẻ khi mở trang Tạo / Sửa sản phẩm
  const handleInitBatchRecipe = (row: MasterProduct | null) => {
    if (row) {
      const recipe = getBatchRecipeForProduct(row.code, row.name, row.unit);
      setBatchSize(recipe.batchSize || 50);
      setIngredients(recipe.ingredients.map((i) => ({ ...i })));
    } else {
      setBatchSize(50);
      const firstMat = mats.list[0];
      if (firstMat) {
        setIngredients([
          {
            materialCode: firstMat.code,
            materialName: firstMat.name,
            unit: firstMat.unit,
            qtyPerBatch: 1,
            unitPrice: firstMat.price || 0,
          },
        ]);
      } else {
        setIngredients([]);
      }
    }
  };

  return (
    <MasterDataListPage<MasterProduct>
      title="DANH SÁCH SẢN PHẨM"
      icon={<AppstoreOutlined />}
      entityLabel="sản phẩm"
      createLabel="+ TẠO SẢN PHẨM"
      rows={prods.list}
      extraBadges={[`${cats.list.length} DANH MỤC`, `${mats.list.length} NGUYÊN LIỆU`]}
      searchPlaceholder="Tìm nhanh theo mã SP, tên sản phẩm, danh mục..."
      searchText={(r) => `${r.code} ${r.name} ${catName(r.categoryId)}`}
      filters={[
        {
          allLabel: 'Chọn danh mục (Tất cả)',
          options: catOptions,
          predicate: (r, v) => r.categoryId === v,
        },
        {
          allLabel: 'Tồn kho (Tất cả)',
          options: [
            { value: 'low', label: 'Dưới tồn an toàn (Cảnh báo)' },
            { value: 'ok', label: 'Đủ tồn kho (>= Tồn an toàn)' },
            { value: 'zero', label: 'Hết / Âm tồn (<= 0)' },
          ],
          predicate: (r, v) => {
            const cur = Number(r.currentStock ?? 0);
            const safe = Number(r.safetyStock ?? 0);
            if (v === 'low') return cur < safe;
            if (v === 'ok') return cur >= safe;
            if (v === 'zero') return cur <= 0;
            return true;
          },
        },
      ]}
      sortOptions={[
        {
          value: 'stock_asc',
          label: 'Tồn kho: Thấp → Cao',
          compare: (a, b) => Number(a.currentStock ?? 0) - Number(b.currentStock ?? 0),
        },
        {
          value: 'stock_desc',
          label: 'Tồn kho: Cao → Thấp',
          compare: (a, b) => Number(b.currentStock ?? 0) - Number(a.currentStock ?? 0),
        },
      ]}
      rowClassName={(r) =>
        Number(r.currentStock ?? 0) < Number(r.safetyStock ?? 0)
          ? 'bg-rose-50/75 hover:bg-rose-100/70'
          : 'hover:bg-slate-50/80'
      }
      columns={[
        {
          header: 'Mã SP',
          render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span>,
        },
        {
          header: 'Tên sản phẩm',
          render: (r) => <span className="font-bold text-slate-900 uppercase">{r.name}</span>,
        },
        {
          header: 'Danh mục',
          render: (r) => (
            <span className="inline-block whitespace-nowrap rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {catName(r.categoryId)}
            </span>
          ),
        },
        {
          header: 'ĐVT',
          align: 'center',
          render: (r) => <span className="font-medium text-slate-600">{r.unit}</span>,
        },
        {
          header: 'Công thức 1 Mẻ',
          align: 'center',
          render: (r) => {
            const rec = allRecipes[r.code] || getBatchRecipeForProduct(r.code, r.name, r.unit);
            return (
              <span className="inline-flex flex-col items-center justify-center rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] leading-tight font-bold text-amber-800 whitespace-nowrap">
                <span>1 Mẻ = {rec.batchSize} {r.unit}</span>
                <span className="text-[10px] text-amber-700/90 font-semibold">
                  ({rec.ingredients.length} NL)
                </span>
              </span>
            );
          },
        },
        {
          header: 'Giá cost',
          align: 'right',
          render: (r) => (
            <span className="font-semibold text-slate-700">
              {formatCurrencyVnd(r.costPrice ?? 0)}
            </span>
          ),
        },
        {
          header: 'Giá bán',
          align: 'right',
          render: (r) => (
            <span className="font-bold text-blue-700">{formatCurrencyVnd(r.price)}</span>
          ),
        },
        {
          header: 'VAT',
          align: 'center',
          render: (r) => (
            <span className="font-semibold text-slate-700">{Number(r.vatRate ?? 0)}%</span>
          ),
        },
        {
          header: 'Tồn kho',
          align: 'center',
          render: (r) => {
            const cur = Number(r.currentStock ?? 0);
            const isLow = cur < Number(r.safetyStock ?? 0);
            return (
              <span className={`font-extrabold ${isLow ? 'text-rose-600' : 'text-emerald-700'}`}>
                {cur.toLocaleString('vi-VN')} {r.unit}
              </span>
            );
          },
        },
        {
          header: 'Tồn an toàn',
          align: 'center',
          render: (r) => (
            <span className="font-semibold text-slate-700">
              {Number(r.safetyStock ?? 0)} {r.unit}
            </span>
          ),
        },
        {
          header: 'Định mức SX',
          align: 'center',
          render: (r) => (
            <span className="font-semibold text-amber-700">
              +{Number(r.productionQuota ?? 0)} {r.unit}
            </span>
          ),
        },
      ]}
      fields={[
        { key: 'code', label: 'Mã sản phẩm', type: 'text', required: true, placeholder: 'VD: TS_HONG_330' },
        { key: 'name', label: 'Tên sản phẩm', type: 'text', required: true, placeholder: 'VD: Hồng Trà Sữa Hàn Châu 330ml' },
        { key: 'categoryId', label: 'Danh mục', type: 'select', required: true, options: catOptions },
        { key: 'unit', label: 'Đơn vị tính', type: 'text', required: true, placeholder: 'Chai / Hũ / Can...' },
        { key: 'costPrice', label: 'Giá cost / 1 SP (Tự tính từ Mẻ hoặc nhập tay)', type: 'number', placeholder: 'VD: 8500' },
        { key: 'price', label: 'Giá bán (VNĐ)', type: 'number', placeholder: 'VD: 20000' },
        { key: 'vatRate', label: 'Thuế VAT (%)', type: 'number', placeholder: 'VD: 0 hoặc 8' },
        { key: 'currentStock', label: 'Tồn kho hiện tại', type: 'number', placeholder: 'VD: 50' },
        { key: 'safetyStock', label: 'Tồn kho an toàn', type: 'number', placeholder: 'VD: 20' },
        { key: 'productionQuota', label: 'Định mức sản xuất', type: 'number', placeholder: 'VD: 10' },
        { key: 'note', label: 'Ghi chú sản phẩm', type: 'textarea' },
      ]}
      onOpenForm={handleInitBatchRecipe}
      renderExtraFormSection={(form, setForm) => {
        const unitLabel = form.unit || 'SP';
        const totalBatchCost = ingredients.reduce(
          (sum, ing) => sum + (Number(ing.qtyPerBatch) || 0) * (Number(ing.unitPrice) || 0),
          0,
        );
        const calcUnitCost = batchSize > 0 ? Math.round(totalBatchCost / batchSize) : 0;

        const syncCostToForm = (newBatchSize: number, newIngs: BatchIngredientLine[]) => {
          const sum = newIngs.reduce(
            (s, i) => s + (Number(i.qtyPerBatch) || 0) * (Number(i.unitPrice) || 0),
            0,
          );
          const uCost = newBatchSize > 0 ? Math.round(sum / newBatchSize) : 0;
          if (uCost > 0) {
            setForm((prev) => ({ ...prev, costPrice: String(uCost) }));
          }
        };

        const handleAddIngredientLine = () => {
          const firstMat = mats.list[0];
          if (!firstMat) return;
          const next = [
            ...ingredients,
            {
              materialCode: firstMat.code,
              materialName: firstMat.name,
              unit: firstMat.unit,
              qtyPerBatch: 1,
              unitPrice: firstMat.price || 0,
            },
          ];
          setIngredients(next);
          syncCostToForm(batchSize, next);
        };

        const handleSelectMaterial = (idx: number, matCode: string) => {
          const found = mats.list.find((m) => m.code === matCode);
          if (!found) return;
          const next = [...ingredients];
          next[idx] = {
            ...next[idx],
            materialCode: found.code,
            materialName: found.name,
            unit: found.unit,
            unitPrice: found.price || 0,
          };
          setIngredients(next);
          syncCostToForm(batchSize, next);
        };

        const handleChangeQty = (idx: number, qty: number) => {
          const next = [...ingredients];
          next[idx] = { ...next[idx], qtyPerBatch: qty };
          setIngredients(next);
          syncCostToForm(batchSize, next);
        };

        const handleChangeUnitPrice = (idx: number, price: number) => {
          const next = [...ingredients];
          next[idx] = { ...next[idx], unitPrice: price };
          setIngredients(next);
          syncCostToForm(batchSize, next);
        };

        const handleRemoveLine = (idx: number) => {
          const next = ingredients.filter((_, i) => i !== idx);
          setIngredients(next);
          syncCostToForm(batchSize, next);
        };

        return (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            {/* Tiêu đề khối Công thức 1 Mẻ */}
            <div className="bg-slate-900 text-white rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ExperimentOutlined className="text-amber-400 text-base" />
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                    CÔNG THỨC NGUYÊN VẬT LIỆU SẢN XUẤT 1 MẺ (LẤY TỪ TRANG NGUYÊN VẬT LIỆU)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Khai báo 1 mẻ nấu ra bao nhiêu {unitLabel} và dùng những nguyên vật liệu nào để tự động quy đổi mẻ & tính giá Cost
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/catalog/materials')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Danh mục Nguyên vật liệu ({mats.list.length}) →
              </button>
            </div>

            {/* Quy cách 1 mẻ & Tổng quan Giá Cost */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-amber-50/50 border border-amber-200/80 rounded-xl p-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-800">
                  Sản lượng 1 Mẻ nấu ({unitLabel} / 1 Mẻ) <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={batchSize}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setBatchSize(val);
                      syncCostToForm(val, ingredients);
                    }}
                    className="w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-sm font-black text-amber-900 focus:border-blue-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
                    {unitLabel} / Mẻ
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-xl p-3 border border-slate-200 flex flex-col justify-center">
                <span className="text-[11px] font-bold text-slate-500 uppercase">
                  Chi phí nguyên liệu 1 Mẻ ({batchSize} {unitLabel})
                </span>
                <span className="text-base font-black text-slate-900 mt-0.5">
                  {formatCurrencyVnd(totalBatchCost)}
                </span>
              </div>

              <div className="bg-white rounded-xl p-3 border border-emerald-200 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-700 uppercase block">
                    Giá Cost tự tính / 1 {unitLabel}
                  </span>
                  <span className="text-base font-black text-emerald-700 mt-0.5 block">
                    {formatCurrencyVnd(calcUnitCost)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, costPrice: String(calcUnitCost) }))}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition"
                >
                  Cập nhật Giá Cost
                </button>
              </div>
            </div>

            {/* Bảng chọn Nguyên vật liệu cho 1 Mẻ */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-slate-700">
                  Danh sách nguyên vật liệu cho 1 Mẻ ({batchSize} {unitLabel}):
                </span>
                <button
                  type="button"
                  onClick={handleAddIngredientLine}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-2xs"
                >
                  <PlusCircleOutlined />
                  <span>Thêm nguyên vật liệu vào mẻ</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase">
                    <tr>
                      <th className="px-3 py-2.5 text-center w-12">STT</th>
                      <th className="px-3 py-2.5 text-left">Nguyên vật liệu (Lấy từ trang Nguyên vật liệu)</th>
                      <th className="px-3 py-2.5 text-center w-24">ĐVT</th>
                      <th className="px-3 py-2.5 text-right w-40">Định lượng / 1 Mẻ</th>
                      <th className="px-3 py-2.5 text-right w-36">Đơn giá NL</th>
                      <th className="px-3 py-2.5 text-right w-36">Thành tiền</th>
                      <th className="px-3 py-2.5 text-center w-16">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {ingredients.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                          Chưa có nguyên vật liệu nào. Bấm "+ Thêm nguyên vật liệu vào mẻ" để chọn.
                        </td>
                      </tr>
                    ) : (
                      ingredients.map((ing, idx) => (
                        <tr key={`${ing.materialCode}-${idx}`} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-center font-bold text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <FormControl fullWidth size="small">
                              <Select
                                value={ing.materialCode}
                                onChange={(e) => handleSelectMaterial(idx, e.target.value)}
                                sx={commonSelectSx}
                                MenuProps={commonMenuProps}
                              >
                                {mats.list.map((m) => (
                                  <MenuItem key={m.code} value={m.code}>
                                    <span className="font-bold text-slate-800">{m.name}</span>
                                    <span className="ml-2 text-xs text-slate-500">
                                      ({m.code} • {formatCurrencyVnd(m.price || 0)}/{m.unit})
                                    </span>
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </td>
                          <td className="px-3 py-2 text-center font-bold text-slate-600">
                            {ing.unit}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={ing.qtyPerBatch}
                              onChange={(e) =>
                                handleChangeQty(idx, parseFloat(e.target.value) || 0)
                              }
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-right font-extrabold text-blue-700 focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="100"
                              min={0}
                              value={ing.unitPrice}
                              onChange={(e) =>
                                handleChangeUnitPrice(idx, parseFloat(e.target.value) || 0)
                              }
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-right font-bold text-slate-800 focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">
                            {formatCurrencyVnd((ing.qtyPerBatch || 0) * (ing.unitPrice || 0))}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(idx)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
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
            </div>
          </div>
        );
      }}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        categoryId: r?.categoryId ?? '',
        unit: r?.unit ?? 'Chai',
        costPrice: String(r?.costPrice ?? 0),
        price: String(r?.price ?? 0),
        vatRate: String(r?.vatRate ?? 0),
        currentStock: String(r?.currentStock ?? 0),
        safetyStock: String(r?.safetyStock ?? 0),
        productionQuota: String(r?.productionQuota ?? 0),
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('p'),
        code: v.code.trim(),
        name: v.name.trim(),
        categoryId: v.categoryId,
        unit: v.unit.trim(),
        costPrice: Number(v.costPrice) || 0,
        price: Number(v.price) || 0,
        vatRate: Math.max(0, Number(v.vatRate) || 0),
        currentStock: Number(v.currentStock) || 0,
        safetyStock: Math.max(0, Number(v.safetyStock) || 0),
        productionQuota: Math.max(0, Number(v.productionQuota) || 0),
        note: v.note.trim(),
        active: old?.active ?? true,
      })}
      onImportMany={prods.upsertMany}
      onSave={(savedProd) => {
        prods.upsert(savedProd);
        // Đồng bộ đơn giá nguyên vật liệu đã chỉnh sửa về Danh mục nguyên vật liệu
        ingredients.forEach((ing) => {
          const foundMat = mats.list.find((m) => m.code === ing.materialCode);
          if (foundMat && ing.unitPrice !== undefined && foundMat.price !== ing.unitPrice) {
            mats.upsert({ ...foundMat, price: ing.unitPrice });
          }
        });
        // Lưu đồng bộ công thức 1 mẻ của sản phẩm này
        saveBatchRecipeForProduct({
          sku: savedProd.code,
          productName: savedProd.name,
          unit: savedProd.unit,
          batchSize: Math.max(1, batchSize),
          roundingStep: 0.5,
          ingredients,
        });
      }}
      onDelete={(r) => {
        let isInOrders = false;
        try {
          const orders = getUnifiedOrdersList();
          isInOrders = orders.some((o) =>
            o.items?.some((it) => it.sku === r.code || it.name === r.name),
          );
        } catch (err) {
          console.error('[ProductListPage] Lỗi kiểm tra sản phẩm trong đơn hàng khi xoá:', err);
        }

        if (!isInOrders) {
          prods.remove(r.id);
          return null;
        }

        if (!r.active) {
          return `Sản phẩm "${r.name}" (${r.code}) đã có trong lịch sử đơn hàng. Muốn xóa vĩnh viễn vui lòng báo Admin!`;
        }

        const choice = window.confirm(
          `Sản phẩm "${r.name}" (${r.code}) đã từng có trong lịch sử đơn hàng!\n\n` +
            `• Bấm [OK] để chuyển sang "NGỪNG SỬ DỤNG".\n` +
            `• Bấm [HỦY] để quay lại.\n` +
            `(Lưu ý: Muốn xóa vĩnh viễn khỏi hệ thống vui lòng báo Admin)`,
        );

        if (choice) {
          prods.upsert({ ...r, active: false });
          return null;
        }
        return '_CANCELLED_';
      }}
    />
  );
};
