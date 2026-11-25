import React, { useMemo, useState } from 'react';
import { FormOutlined, CheckCircleOutlined, SearchOutlined } from '@ant-design/icons';
import { format } from 'date-fns';
import {
  MASTER_KEYS,
  MasterProduct,
  ProductionRecord,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import { getSystemToday } from '../../lib/formatters';
import { showNotify } from '../../lib/notify';

export const ProductionRecordPage: React.FC = () => {
  const prods = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const records = useMasterList<ProductionRecord>(MASTER_KEYS.productionRecords);

  const [date, setDate] = useState(() => format(getSystemToday(), 'yyyy-MM-dd'));
  const [keyword, setKeyword] = useState('');
  const [qtys, setQtys] = useState<Record<string, string>>({});

  const activeProds = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return prods.list.filter(
      (p) => p.active && (!kw || `${p.code} ${p.name}`.toLowerCase().includes(kw)),
    );
  }, [prods.list, keyword]);

  const doneToday = (id: string) =>
    records.list
      .filter((r) => r.active && r.date === date && r.productId === id)
      .reduce((s, r) => s + r.qty, 0);

  const totalEntered = Object.values(qtys).reduce((s, v) => s + (Number(v) || 0), 0);

  const save = () => {
    const entries = Object.entries(qtys).filter(([, v]) => Number(v) > 0);
    if (entries.length === 0) {
      showNotify('error', 'Vui lòng nhập số lượng thực làm!');
      return;
    }
    entries.forEach(([productId, v]) =>
      records.upsert({ id: newId('rec'), date, productId, qty: Number(v), note: '', active: true }),
    );
    setQtys({});
    showNotify('success', `Đã ghi nhận sản xuất ${entries.length} mặt hàng!`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#0f172a] text-white rounded-2xl px-5 py-3.5 shadow-md flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-2.5 shrink-0">
          <FormOutlined className="text-orange-400 text-base" />
          <span className="text-sm font-extrabold uppercase tracking-wide">GHI NHẬN SẢN XUẤT</span>
          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 text-xs font-bold">
            {activeProds.length} MÓN
          </span>
          <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold">
            ĐANG NHẬP {totalEntered.toLocaleString('vi-VN')} SP
          </span>
        </div>
        <button
          type="button"
          onClick={save}
          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <CheckCircleOutlined />
          <span>XÁC NHẬN GHI NHẬN SẢN XUẤT</span>
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="flex items-center h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs max-w-xs">
          <span className="text-slate-500 font-semibold mr-2 whitespace-nowrap">Ngày sản xuất:</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full bg-transparent text-slate-800 font-semibold focus:outline-none text-[13.5px]"
          />
        </div>
        <div className="relative">
          <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm nhanh theo mã SP, tên sản phẩm..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 py-2 text-xs focus:border-blue-500 focus:bg-white focus:outline-none transition"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3.5 w-12 text-center">STT</th>
                <th className="px-4 py-3.5">Mã SP</th>
                <th className="px-4 py-3.5">Tên sản phẩm</th>
                <th className="px-4 py-3.5 text-center">ĐVT</th>
                <th className="px-4 py-3.5 text-right">Đã ghi nhận trong ngày</th>
                <th className="px-4 py-3.5 text-right">Số thực làm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {activeProds.map((p, i) => (
                <tr key={p.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 text-center text-slate-400 font-semibold">{i + 1}</td>
                  <td className="px-4 py-3 font-mono font-extrabold text-slate-900">{p.code}</td>
                  <td className="px-4 py-3 font-bold text-slate-900 uppercase">{p.name}</td>
                  <td className="px-4 py-3 text-center text-slate-600 font-medium">{p.unit}</td>
                  <td className="px-4 py-3 text-right font-bold text-emerald-700">{doneToday(p.id)}</td>
                  <td className="px-4 py-3 text-right">
                    <input
                      type="number"
                      min="0"
                      value={qtys[p.id] ?? ''}
                      onChange={(e) => setQtys((s) => ({ ...s, [p.id]: e.target.value }))}
                      placeholder="0"
                      className="w-28 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-right text-xs font-extrabold focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
