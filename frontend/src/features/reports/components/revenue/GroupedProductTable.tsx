import React, { useMemo } from 'react';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { AggregatedProductLine } from './types';

export const GroupedProductTable: React.FC<{
  products: AggregatedProductLine[];
  showAverageHint?: boolean;
}> = ({ products, showAverageHint = false }) => {
  const categorySpans = useMemo(() => {
    const spans: number[] = new Array(products.length).fill(0);
    let i = 0;
    while (i < products.length) {
      let j = i + 1;
      while (j < products.length && products[j].category === products[i].category) {
        j++;
      }
      spans[i] = j - i;
      i = j;
    }
    return spans;
  }, [products]);

  const grandTotalAfterVat = useMemo(
    () => products.reduce((s, p) => s + p.totalAfterVat, 0),
    [products],
  );
  const grandTotalBeforeVat = useMemo(
    () => products.reduce((s, p) => s + p.totalBeforeVat, 0),
    [products],
  );
  const grandTotalQty = useMemo(
    () => products.reduce((s, p) => s + p.qtyDelivered, 0),
    [products],
  );

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse text-xs">
        <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px] tracking-wider">
          <tr>
            <th colSpan={2} className="px-4 py-2.5 text-left">
              SẢN PHẨM
            </th>
            <th className="px-3 py-2.5 text-center">ĐƠN VỊ TÍNH</th>
            <th className="px-3 py-2.5 text-center">SỐ LƯỢNG GIAO</th>
            <th className="px-3 py-2.5 text-center">SỐ LƯỢNG TRẢ</th>
            <th className="px-3 py-2.5 text-right">
              {showAverageHint ? 'GIÁ BÁN (TB)' : 'GIÁ BÁN'}
            </th>
            <th className="px-3 py-2.5 text-right">TỔNG</th>
            <th className="px-3 py-2.5 text-center">VAT</th>
            <th className="px-4 py-2.5 text-right">TỔNG (VAT)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {products.map((prod, idx) => {
            const span = categorySpans[idx];
            return (
              <tr key={`${prod.sku}-${idx}`} className="hover:bg-slate-50/80">
                {span > 0 && (
                  <td
                    rowSpan={span}
                    className="px-3 py-3 text-center font-extrabold text-[11px] uppercase text-slate-700 bg-slate-100/80 border-r border-slate-200 align-middle w-32"
                  >
                    {prod.category}
                  </td>
                )}
                <td className="px-4 py-2.5 font-bold text-slate-900">{prod.name}</td>
                <td className="px-3 py-2.5 text-center text-slate-600">{prod.unit}</td>
                <td className="px-3 py-2.5 text-center font-semibold text-slate-800">
                  {fmtSpace(prod.qtyDelivered)}
                </td>
                <td className="px-3 py-2.5 text-center text-slate-500">
                  {prod.qtyReturned > 0 ? fmtSpace(prod.qtyReturned) : ''}
                </td>
                <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                  <div>{fmtSpace(prod.avgPrice)}</div>
                  {prod.hasMultiplePrices && (
                    <div
                      className="text-[10px] font-bold text-amber-700"
                      title={`Giá các điểm từ ${fmtSpace(prod.minPrice)} đến ${fmtSpace(prod.maxPrice)}`}
                    >
                      Giá TB ({fmtSpace(prod.minPrice)}–{fmtSpace(prod.maxPrice)})
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                  {fmtSpace(prod.totalBeforeVat)}
                </td>
                <td className="px-3 py-2.5 text-center text-slate-600">{prod.vatRate}%</td>
                <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                  {fmtSpace(prod.totalAfterVat)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-slate-50/70 border-t border-slate-200">
          <tr>
            <td colSpan={3} className="px-4 py-2.5 text-right font-bold text-slate-600">
              Tổng SL giao: <strong className="text-slate-900">{fmtSpace(grandTotalQty)}</strong>
            </td>
            <td colSpan={3} className="px-3 py-2.5 text-right font-bold text-slate-600">
              Trước thuế: <strong className="text-slate-900">{fmtSpace(grandTotalBeforeVat)}</strong>
            </td>
            <td colSpan={3} className="px-4 py-2.5 text-right font-extrabold text-blue-600 text-sm">
              Tổng cộng: {fmtSpace(grandTotalAfterVat)} VNĐ
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
