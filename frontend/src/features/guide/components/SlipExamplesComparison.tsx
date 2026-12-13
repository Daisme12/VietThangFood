import React from 'react';
import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons';

interface SlipRowSample {
  stt: number;
  name: string;
  unit: string;
  slGiao: string;
  slThuc?: React.ReactNode;
  gia?: string;
  thanhTien?: string;
  ghiChu?: React.ReactNode;
  crossedOut?: boolean;
}

interface SlipCardProps {
  variant: 'correct' | 'wrong';
  slipMode: 'with-price' | 'no-price';
  badge: string;
  title: string;
  subtitle: string;
  code: string;
  location: string;
  rows: SlipRowSample[];
  footerNote?: string;
  aiResult: string;
}

const SlipCard: React.FC<SlipCardProps> = ({
  variant,
  slipMode,
  badge,
  title,
  subtitle,
  code,
  location,
  rows,
  footerNote,
  aiResult,
}) => {
  const isCorrect = variant === 'correct';
  const hasPrice = slipMode === 'with-price';

  return (
    <div
      className={`rounded-2xl border-2 overflow-hidden bg-white shadow-2xs flex flex-col ${
        isCorrect ? 'border-emerald-300' : 'border-rose-300'
      }`}
    >
      {/* Header thẻ Đúng / Sai */}
      <div
        className={`px-4 py-2.5 flex items-center justify-between gap-2 ${
          isCorrect
            ? 'bg-emerald-50 border-b border-emerald-200'
            : 'bg-rose-50 border-b border-rose-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isCorrect ? (
            <CheckCircleFilled className="text-emerald-600 text-base shrink-0" />
          ) : (
            <CloseCircleFilled className="text-rose-600 text-base shrink-0" />
          )}
          <div className="min-w-0">
            <div
              className={`text-xs font-black uppercase tracking-wide ${
                isCorrect ? 'text-emerald-800' : 'text-rose-800'
              }`}
            >
              {badge}
            </div>
            <div className="text-[11px] font-bold text-slate-800 truncate">
              {title}
            </div>
          </div>
        </div>
      </div>

      {/* Mô phỏng tờ Phiếu Giao Hàng in giấy */}
      <div className="p-3.5 bg-slate-100/80 flex-1 flex flex-col justify-between gap-3">
        <div className="rounded-xl bg-[#fffdf8] border border-slate-300 shadow-xs p-3 space-y-2 relative overflow-hidden">
          {/* Tiêu đề phiếu giấy */}
          <div className="flex items-start justify-between gap-2 border-b border-dashed border-slate-300 pb-2">
            <div>
              <div className="text-[10px] font-black tracking-wider text-slate-900 uppercase">
                PHIẾU GIAO HÀNG
              </div>
              <div className="text-[10px] text-slate-600 font-medium">
                Điểm giao: <strong className="text-slate-900">{location}</strong>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-[10px] font-bold text-slate-800">
                {code}
              </div>
              <div className="text-[9px] text-slate-500">Ngày: 13/12/2026</div>
            </div>
          </div>

          {/* Bảng hàng hoá in trên giấy */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[10.5px]">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[9.5px]">
                  <th className="border border-slate-300 px-1.5 py-1 text-center w-7">
                    STT
                  </th>
                  <th className="border border-slate-300 px-2 py-1 text-left">
                    TÊN SẢN PHẨM
                  </th>
                  <th className="border border-slate-300 px-1.5 py-1 text-center w-12">
                    SL GIAO
                  </th>
                  <th className="border border-slate-300 px-1.5 py-1 text-center w-16 bg-blue-50/70 text-blue-900">
                    SL THỰC
                  </th>
                  {hasPrice ? (
                    <>
                      <th className="border border-slate-300 px-1.5 py-1 text-right w-14">
                        GIÁ
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1 text-right w-20">
                        THÀNH TIỀN
                      </th>
                    </>
                  ) : (
                    <th className="border border-slate-300 px-2 py-1 text-left w-24">
                      GHI CHÚ
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.stt}
                    className={r.crossedOut ? 'relative bg-slate-50/60' : 'bg-white'}
                  >
                    <td className="border border-slate-300 px-1.5 py-1.5 text-center text-slate-500">
                      {r.stt}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 font-medium text-slate-900 ${
                        r.crossedOut
                          ? 'line-through decoration-blue-700 decoration-2 text-slate-400'
                          : ''
                      }`}
                    >
                      {r.name}
                    </td>
                    <td
                      className={`border border-slate-300 px-1.5 py-1.5 text-center font-bold text-slate-800 ${
                        r.crossedOut
                          ? 'line-through decoration-blue-700 decoration-2 text-slate-400'
                          : ''
                      }`}
                    >
                      {r.slGiao}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-center bg-blue-50/20">
                      {r.slThuc}
                    </td>
                    {hasPrice ? (
                      <>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right text-slate-600">
                          {r.gia || ''}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right font-semibold text-slate-800">
                          {r.thanhTien || ''}
                        </td>
                      </>
                    ) : (
                      <td className="border border-slate-300 px-2 py-1.5 text-left">
                        {r.ghiChu}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {footerNote && (
            <div className="pt-1 border-t border-dashed border-slate-200 font-serif italic text-[11px] font-bold text-blue-700">
              {footerNote}
            </div>
          )}

          <div className="flex items-center justify-between pt-1 text-[9.5px] text-slate-500">
            <span>Người giao: Shipper</span>
            <span className="italic font-serif text-blue-700 font-bold">
              Khách ký nhận: ✓
            </span>
          </div>
        </div>

        {/* Chú thích & Kết quả AI đọc */}
        <div className="space-y-1.5">
          <p className="text-[11.5px] text-slate-600 leading-relaxed">{subtitle}</p>
          <div
            className={`rounded-xl px-3 py-2 text-[11px] font-bold border ${
              isCorrect
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {aiResult}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SlipExamplesComparison: React.FC = () => {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
            HÌNH ẢNH MẪU PHIẾU GIAO HÀNG ĐÚNG &amp; SAI KHI VIẾT TAY
          </div>
          <div className="text-[11px] text-slate-500">
            Chữ màu <span className="text-blue-700 font-bold italic">xanh mực bút bi</span> mô phỏng nét viết tay của khách hàng / thu ngân trên phiếu giấy
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* MẪU ĐÚNG 1 — PGH CÓ TIỀN: SL THỰC = THỰC GIAO, TRẢ VIẾT DƯỚI PHIẾU */}
        <SlipCard
          variant="correct"
          slipMode="with-price"
          badge="MẪU ĐÚNG 1 — PGH CÓ TIỀN (VIẾT TRẢ Ở DƯỚI)"
          title="SL THỰC = số thực tế giao • Hàng trả viết xuống dưới phiếu"
          subtitle="Giao đủ 20 Hồng trà sữa tích ✓, Matcha thực giao thiếu còn 12 thì viết 12, Trà đào không giao gạch ngang. Hàng đổi date viết rõ xuống dưới: 'Trả 4 chai Hồng Trà Sữa'."
          code="PGH-202612-088"
          location="Khách hàng A"
          rows={[
            {
              stt: 1,
              name: 'Hồng Trà Sữa 330ml',
              unit: 'Chai',
              slGiao: '20',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  ✓
                </span>
              ),
              gia: '18 000',
              thanhTien: '360 000',
            },
            {
              stt: 2,
              name: 'Trà Sữa Matcha 330ml',
              unit: 'Chai',
              slGiao: '15',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  12
                </span>
              ),
              gia: '20 000',
              thanhTien: '300 000',
            },
            {
              stt: 3,
              name: 'Trà Đào Chanh Sả 1L',
              unit: 'Chai',
              slGiao: '10',
              crossedOut: true,
              slThuc: null,
              gia: '45 000',
              thanhTien: '450 000',
            },
          ]}
          footerNote="Trả 4 chai Hồng Trà Sữa (đổi date)"
          aiResult="✅ AI đọc chuẩn 100%: Hồng Trà Sữa giao 20, Trả 4 (tính tiền 16) • Matcha = 12 • Trà Đào = 0."
        />

        {/* MẪU ĐÚNG 2 — PGH KHÔNG TIỀN: SL THỰC = THỰC GIAO, TRẢ VIẾT BÊN CẠNH */}
        <SlipCard
          variant="correct"
          slipMode="no-price"
          badge="MẪU ĐÚNG 2 — PGH KHÔNG TIỀN (VIẾT TRẢ BÊN CẠNH)"
          title="SL THỰC = số thực tế giao • Hàng trả viết ở cột GHI CHÚ"
          subtitle="Trên phiếu không tiền có sẵn cột GHI CHÚ: giao đủ tích ✓ ở SL THỰC và ghi ngắn gọn 'Trả 4' ngay bên cạnh cùng dòng sản phẩm."
          code="PGH-202612-089"
          location="Khách hàng B"
          rows={[
            {
              stt: 1,
              name: 'Hồng Trà Sữa 330ml',
              unit: 'Chai',
              slGiao: '20',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  ✓
                </span>
              ),
              ghiChu: (
                <span className="font-serif italic text-[11px] font-bold text-blue-700">
                  Trả 4
                </span>
              ),
            },
            {
              stt: 2,
              name: 'Trà Sữa Ô Long 330ml',
              unit: 'Chai',
              slGiao: '12',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  ✓
                </span>
              ),
              ghiChu: null,
            },
          ]}
          aiResult="✅ AI đọc chuẩn 100%: Hồng Trà Sữa giao 20, Trả 4 (tính tiền 16) • Ô Long = 12."
        />

        {/* MẪU SAI 1 */}
        <SlipCard
          variant="wrong"
          slipMode="with-price"
          badge="MẪU SAI 1 — GHI TRẢ KHÔNG RÕ TÊN MÓN"
          title="Chỉ ghi 'Trả 4' ở cuối phiếu khi đơn có nhiều món"
          subtitle="Phiếu có 2–3 món mà dưới đáy phiếu chỉ ghi chung chung 'Trả 4' không ghi tên món → AI và kế toán không biết trừ 4 chai vào món nào!"
          code="PGH-202612-090"
          location="Khách hàng C"
          rows={[
            {
              stt: 1,
              name: 'Hồng Trà Sữa 330ml',
              unit: 'Chai',
              slGiao: '20',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  ✓
                </span>
              ),
              gia: '18 000',
              thanhTien: '360 000',
            },
            {
              stt: 2,
              name: 'Trà Sữa Matcha 330ml',
              unit: 'Chai',
              slGiao: '15',
              slThuc: (
                <span className="font-serif italic text-sm font-black text-blue-700">
                  ✓
                </span>
              ),
              gia: '20 000',
              thanhTien: '300 000',
            },
          ]}
          footerNote="Trả 4 chai (không ghi rõ món nào!)"
          aiResult="❌ AI không biết trừ món nào: Khi viết trả ở dưới phiếu, luôn ghi kèm tên món (VD: Trả 4 Hồng Trà Sữa)."
        />

        {/* MẪU SAI 2 */}
        <SlipCard
          variant="wrong"
          slipMode="with-price"
          badge="MẪU SAI 2 — VIẾT PHÉP TÍNH & GẠCH ĐÈ"
          title="Viết phép tính '20-4=16' hoặc sửa đè nhiều nét vào SL THỰC"
          subtitle="Viết cả phép tính dài tràn cột hoặc tẩy xoá đè nhiều nét lên nhau khiến AI rất dễ đọc sai số lượng thực tế giao."
          code="PGH-202612-091"
          location="Khách hàng D"
          rows={[
            {
              stt: 1,
              name: 'Hồng Trà Sữa 330ml',
              unit: 'Chai',
              slGiao: '20',
              slThuc: (
                <span className="font-serif italic text-[10px] font-bold text-rose-600 whitespace-nowrap">
                  20-4=16
                </span>
              ),
              gia: '18 000',
              thanhTien: '360 000',
            },
            {
              stt: 2,
              name: 'Trà Sữa Matcha 330ml',
              unit: 'Chai',
              slGiao: '15',
              slThuc: (
                <span className="font-serif italic text-[11px] font-black text-rose-600">
                  <span className="line-through">14</span> 13
                </span>
              ),
              gia: '20 000',
              thanhTien: '300 000',
            },
          ]}
          aiResult="❌ AI dễ đọc nhầm: Không viết phép tính vào SL THỰC — chỉ tích ✓ nếu giao đủ, và viết 'Trả 4 Hồng Trà Sữa' ở dưới."
        />
      </div>
    </div>
  );
};
