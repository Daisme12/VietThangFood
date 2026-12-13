import { GuideCategory } from '../types';

export const dateRecallGuide: GuideCategory = {
  id: 'date-recall',
  title: 'Quy trình Thu hồi & Đổi Date',
  shortTitle: 'Thu hồi Date',
  badge: 'Quan trọng',
  description:
    'Hướng dẫn xử lý chuẩn khi khách hàng báo thu hồi hàng hết date / cận date: đổi bù 1-1 hoặc trừ thẳng vào công nợ, đảm bảo khớp Bếp, Kho và Lãi/Lỗ.',
  topics: [
    {
      id: 'date-recall-workflow',
      title: 'Quy trình xử lý khi khách hàng báo thu hồi date',
      summary:
        'Phân biệt rõ 3 tình huống thu hồi date (đổi bù 1-1 kèm đơn mới, đổi 1-1 riêng không đặt thêm, và thu hồi trừ công nợ không giao bù).',
      tags: [
        'thu hồi date',
        'đổi date',
        'hết date',
        'trả hàng',
        '1-1',
        'bù hàng',
        'hàng hủy',
      ],
      flowChain: [
        '1. Khách báo số chai hết/cận date + ảnh xác nhận',
        '2. Xác định hình thức (Đổi bù 1-1 hay Trừ công nợ)',
        '3. Nhập SL Giao & cột Trả hàng trên PGH/PXK',
        '4. Bếp nấu đủ SL Giao • Ship giao mới & thu chai cũ về hủy',
        '5. Kế toán đối chiếu cột Trả hàng trên Báo cáo & Excel công nợ',
      ],
      quickLinks: [
        { label: 'Tạo Phiếu Giao Hàng (có cột Trả hàng)', to: '/orders/add' },
        { label: 'Mở Quét ảnh PXK', to: '/orders/pxk-scan' },
        { label: 'Mở Báo cáo Doanh thu', to: '/reports/revenue' },
      ],
      steps: [
        {
          title: 'Bước 1 — Tiếp nhận & xác nhận thông tin từ khách hàng',
          description:
            'Khi điểm bán/khách hàng báo thu hồi date (qua Zalo hoặc trực tiếp với shipper), cần ghi rõ 4 thông tin: Tên điểm giao, Tên sản phẩm, Số lượng chai thu hồi, và Ảnh chụp hạn sử dụng / xác nhận của cửa hàng.',
        },
        {
          title: 'Bước 2 — Nhập phiếu theo đúng 1 trong 3 trường hợp sau',
          description:
            'Mở Tạo Phiếu Giao Hàng (/orders/add) hoặc Sửa phiếu giao hàng trong ngày của điểm đó và điền đúng cột SL Giao & cột Trả hàng:',
          subSteps: [
            'Trường hợp A — Đổi date 1-1 KÈM ĐƠN ĐẶT MỚI (VD: khách đặt 20 chai mới + đổi 4 chai hết date): Nhập SL Giao = 24, Trả hàng = 4. Hệ thống tự tính: Bếp nấu đủ 24 chai, nhưng chỉ tính tiền khách 24 - 4 = 20 chai.',
            'Trường hợp B — Chỉ đổi bù 1-1, KHÔNG đặt thêm (VD: đổi 5 chai hết date lấy 5 chai mới): Nhập SL Giao = 5, Trả hàng = 5. Thành tiền tự động = 0 đ, Bếp vẫn nhận lệnh làm 5 chai giao bù.',
            'Trường hợp C — Khách chỉ trả thu hồi date, KHÔNG lấy bù (trừ thẳng công nợ): Nhập SL Giao = 0, Trả hàng = số chai thu hồi (VD: 5). Thành tiền tự động thành số âm (-5 × đơn giá) để giảm trừ trực tiếp vào công nợ kỳ này.',
          ],
          note: 'Luôn ghi rõ ở ô Ghi chú của phiếu: "Đổi date 1-1 ngày ..." hoặc "Thu hồi date trừ công nợ" để kế toán và khách dễ tra soát.',
        },
        {
          title: 'Bước 3 — Trường hợp shipper báo thu hồi tại lúc giao hàng',
          description:
            'Nếu lúc tạo PGH chưa biết có hàng thu hồi, khi shipper giao xong chụp ảnh phiếu có ghi tay số chai thu hồi:',
          subSteps: [
            'Cách 1: Vào Danh sách phiếu hàng (/orders/list) → bấm nút Sửa trên phiếu đó → nhập số chai vào cột Trả hàng rồi lưu lại.',
            'Cách 2: Nếu dùng Tạo PXK từ ảnh (/orders/pxk-scan), nhập trực tiếp số chai thu hồi vào cột "Trả hàng" ngay trên bảng đối chiếu trước khi bấm Lưu PXK.',
          ],
        },
        {
          title: 'Bước 4 — Xử lý hàng thu hồi về xưởng & Kiểm tra Lãi/Lỗ',
          description:
            'Hàng thu hồi hết date được phân loại là hàng hủy (không nhập lại kho bán). Trên hệ thống:',
          subSteps: [
            'Báo cáo Doanh thu & File Excel công nợ: tự động tách rõ cột SỐ LƯỢNG giao và cột TRẢ HÀNG, thành tiền chỉ tính trên (SL Giao - Trả hàng).',
            'Báo cáo Tháng / Lãi Lỗ: Giá vốn sản xuất tự động tính trên toàn bộ SL thực giao (kể cả chai bù đổi date 1-1) để phản ánh đúng chi phí thực tế của xưởng.',
          ],
        },
      ],
      callouts: [
        {
          type: 'warning',
          title: 'Tuyệt đối KHÔNG trừ thẳng vào cột SL Giao!',
          content:
            'Ví dụ khách đặt 20 chai + đổi 4 chai: nếu bạn chỉ nhập SL Giao = 20 và bỏ trống cột Trả hàng thì Bếp sẽ nấu thiếu 4 chai, đồng thời Báo cáo Lãi/Lỗ bị sai giá vốn. Luôn nhập SL Giao = 24 và Trả hàng = 4.',
        },
        {
          type: 'tip',
          title: 'Đối chiếu minh bạch với khách hàng',
          content:
            'Khi xuất Excel công nợ ở trang Báo cáo Doanh thu, hệ thống tự xuất sẵn cột "TRẢ HÀNG" ngay cạnh cột "SỐ LƯỢNG" giúp gửi đối soát cho chuỗi/đại lý cực kỳ rõ ràng.',
        },
      ],
    },
    {
      id: 'customer-deduct-on-slip-for-ai',
      title: 'Cách ghi SL THỰC & Hàng trả đổi date trên Phiếu Giao Hàng để AI đọc chuẩn',
      summary:
        'Quy tắc thống nhất: cột SL THỰC luôn ghi đúng SỐ LƯỢNG THỰC TẾ GIAO; còn hàng trả / đổi date chỉ cần viết bên cạnh (cột Ghi chú / lề phải) hoặc viết xuống dưới đáy phiếu.',
      tags: [
        'thu hồi date',
        'đổi date',
        'phiếu giao hàng',
        'trả hàng',
        'AI',
        'quét ảnh PXK',
        'SL thực',
        'viết tay',
      ],
      flowChain: [
        '1. Ship giao đủ hàng mới + nhận chai đổi date tại điểm',
        '2. Cột SL THỰC = số lượng thực tế giao (đủ thì tích ✓ / để trống)',
        '3. Hàng trả: viết "Trả X" bên cạnh hoặc "Trả X [Tên món]" ở dưới phiếu',
        '4. Quét ảnh PXK → AI tự tính: Tiền = SL THỰC − SL TRẢ',
      ],
      visualExample: 'date-recall-slips',
      quickLinks: [
        { label: 'Mở Tạo PXK từ ảnh (AI)', to: '/orders/pxk-scan' },
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
      ],
      steps: [
        {
          title: 'Quy tắc 1 — Cột SL THỰC luôn là SỐ LƯỢNG THỰC TẾ GIAO',
          description:
            'Cột "SL THỰC" chỉ dùng để xác nhận số chai thực tế giao tới tay khách (không trừ hàng đổi date vào cột này):',
          subSteps: [
            'Giao đủ đúng như SL GIAO in trên phiếu (VD: in 20, giao đủ 20 chai): để trống hoặc đánh dấu tích ✓.',
            'Giao thiếu hoặc giao thêm so với phiếu in (VD: in 20, chỉ giao 18 chai): viết 1 con số duy nhất "18" rõ nét vào cột SL THỰC.',
            'Món hoàn toàn không giao: gạch ngang 1 đường rõ ràng qua cả dòng đó (không ghi số bên cạnh) → AI tự hiểu SL thực giao = 0.',
          ],
          note: 'Giữ đúng SL thực tế giao giúp Tổng Bếp & Báo cáo Lãi/Lỗ tính chuẩn 100% giá vốn sản xuất thực tế.',
        },
        {
          title: 'Quy tắc 2 — Hàng trả / đổi date viết bên cạnh hoặc viết xuống dưới đáy phiếu',
          description:
            'Khi có chai thu hồi / đổi date khách trả lại, chỉ cần ghi rõ số lượng trả theo 1 trong 2 vị trí sau:',
          subSteps: [
            'Viết bên cạnh cùng dòng (dùng cho PGH không tiền có cột GHI CHÚ, hoặc viết ở lề trống bên phải PGH có tiền): ghi ngắn gọn "Trả 4" hoặc "Đổi date 4".',
            'Viết xuống dưới đáy phiếu (tiện nhất cho PGH có tiền): ghi rõ số lượng + tên món, VD: "Trả 4 chai Hồng Trà Sữa" hoặc "Đổi date 4 Matcha".',
            'AI tự động khớp đúng dòng món, giữ SL thực giao = 20 và điền SL Trả = 4 → Thành tiền tự tính 20 − 4 = 16 chai, đồng thời tách rõ cột TRẢ HÀNG trên Excel công nợ.',
          ],
        },
        {
          title: 'Quy tắc 3 — Chụp ảnh phiếu rõ nét & kiểm tra nhanh trước khi duyệt PXK',
          description:
            'Nhắc shipper chụp ảnh phiếu ký nhận ngay khi khách ký xong:',
          subSteps: [
            'Đặt phiếu phẳng, chụp thẳng góc từ trên xuống, đủ sáng, không che mất cột SL GIAO – SL THỰC và phần ghi chú trả hàng ở dưới.',
            'Trên màn hình Quét ảnh PXK (/orders/pxk-scan) hoặc bot Telegram Ship, các dòng có giao thiếu hoặc có hàng trả sẽ được tô nổi bật/cảnh báo để kiểm tra nhanh 3 giây trước khi bấm Duyệt.',
          ],
        },
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Dễ nhớ nhất cho khách & shipper',
          content:
            'Cứ nhớ đúng 2 ý: (1) SL THỰC = số chai thực tế giao tới (đủ thì tích ✓); (2) Có hàng trả/đổi date thì viết "Trả X [Tên món]" bên cạnh hoặc xuống dưới đáy phiếu. KHÔNG viết phép tính dài dòng kiểu "20 - 4 = 16".',
        },
      ],
    },
  ],
};
