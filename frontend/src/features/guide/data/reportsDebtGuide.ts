import { GuideCategory } from '../types';

export const reportsDebtGuide: GuideCategory = {
  id: 'reports-debt',
  title: 'Báo cáo Doanh thu, Tháng & Công nợ',
  shortTitle: 'Báo cáo & Công nợ',
  badge: 'Tài chính',
  description:
    'Hướng dẫn xem doanh thu, xuất Excel / Biên bản công nợ, lập phiếu thu từng phần hoặc thu đủ và theo dõi Lãi/Lỗ tháng.',
  topics: [
    {
      id: 'revenue-report',
      title: 'Xem Báo cáo Doanh thu & Xuất Excel công nợ',
      summary:
        'Theo dõi tổng doanh thu, thực thu, chưa thu theo tháng/tuần/khách hàng/địa điểm và xuất file đối soát gửi khách.',
      tags: ['doanh thu', 'xuất excel', 'biên bản công nợ', 'xem nhanh', 'đã thu', 'chưa thu'],
      quickLinks: [{ label: 'Mở Báo cáo Doanh thu', to: '/reports/revenue' }],
      steps: [
        {
          title: 'Chọn khoảng thời gian & bộ lọc',
          description:
            'Mặc định trang mở cả tháng hiện tại (khớp trực tiếp Báo cáo Tháng). Bạn có thể chọn nhanh 6 nút Tuần, Hôm nay/Ngày mai, hoặc lọc theo Khách hàng / Địa điểm / Người phụ trách.',
        },
        {
          title: 'Bấm xem nhanh 3 ô Tổng Doanh Thu / Đã Thu / Chưa Thu',
          description:
            'Click trực tiếp vào bất kỳ ô nào trong 3 ô tổng để mở popup xem chi tiết từng khách hàng, danh sách phiếu thu trong kỳ và bấm "Thu nợ" ngay trong popup.',
        },
        {
          title: 'Xuất file gửi đối chiếu cho khách hàng',
          description:
            'Bấm "XUẤT EXCEL CÔNG NỢ" (gồm Sheet tổng hợp + chi tiết từng địa điểm có đầy đủ cột Tên sản phẩm, Số lượng, Trả hàng, Ảnh giao hàng) hoặc "XUẤT BIÊN BẢN CÔNG NỢ".',
          note: 'Nếu muốn xuất riêng cho 1 khách hàng hoặc 1 địa điểm, chỉ cần chọn ở ô lọc phía trên rồi bấm nút Xuất Excel.',
        },
      ],
    },
    {
      id: 'collect-debt-receipts',
      title: 'Lập Phiếu thu công nợ (Thu đủ / Thu từng phần)',
      summary:
        'Ghi nhận tiền khách thanh toán bằng chuyển khoản hoặc tiền mặt; tự động đồng bộ giữa Báo cáo Tháng và Báo cáo Doanh thu.',
      tags: ['thu nợ', 'phiếu thu', 'công nợ', 'thu 1 phần', 'chuyển khoản', 'tiền mặt'],
      quickLinks: [
        { label: 'Mở Báo cáo Tháng', to: '/reports/monthly' },
        { label: 'Mở Báo cáo Doanh thu', to: '/reports/revenue' },
      ],
      steps: [
        {
          title: 'Mở popup Lập phiếu thu',
          description:
            'Có thể bấm nút "+ Lập phiếu thu" / "Thu nợ" ở mục C của Báo cáo Tháng (/reports/monthly), hoặc bấm nút "THU CÔNG NỢ" / "THU TIẾP" trên trang Báo cáo Doanh thu (/reports/revenue).',
        },
        {
          title: 'Điền thông tin phiếu thu',
          description:
            'Chọn Khách hàng, Ngày thu, Số tiền thực thu (có thể thu một phần hoặc toàn bộ), Hình thức (CK / Tiền mặt) và Ghi chú.',
          subSteps: [
            'Nếu khách trả riêng cho 1 điểm giao hoặc 1 kỳ cụ thể, chọn thêm Địa điểm & Kỳ công nợ.',
            'Nếu khách trả gộp chung toàn chuỗi hoặc trả kèm nợ cũ, để mặc định "Tất cả điểm".',
          ],
        },
        {
          title: 'Kiểm tra đồng bộ & Hoàn tác khi nhập nhầm',
          description:
            'Sau khi lưu, số ĐÃ THU trên cả Báo cáo Tháng và Báo cáo Doanh thu sẽ tự động cập nhật ngay lập tức (trạng thái tự nhảy ĐÃ THU ĐỦ / THU 1 PHẦN / CHƯA THU). Nếu nhập nhầm, vào mục D. Lịch sử phiếu thu công nợ ở Báo cáo Tháng để xoá.',
        },
      ],
      callouts: [
        {
          type: 'info',
          title: 'Khi khách trả vượt doanh thu tháng này (trả kèm nợ cũ)',
          content:
            'Trên Báo cáo Doanh thu, ô ĐÃ THU vẫn hiển thị đủ tổng số tiền thực thu trong tháng (khớp 100% Báo cáo Tháng) kèm dòng chú thích rõ phần tiền trả cho nợ kỳ trước, còn ô CHƯA THU (TRONG KỲ) không bị âm.',
        },
      ],
    },
    {
      id: 'monthly-report-pnl',
      title: 'Báo cáo Tháng & Báo cáo Lãi / Lỗ',
      summary:
        'Tổng hợp doanh thu, giá vốn sản xuất, chi phí cố định (lương, mặt bằng, ship), phiếu chi phát sinh và lợi nhuận ròng theo tháng.',
      tags: ['báo cáo tháng', 'lãi lỗ', 'chi phí', 'phiếu chi', 'lợi nhuận'],
      quickLinks: [
        { label: 'Mở Báo cáo Tháng', to: '/reports/monthly' },
        { label: 'Mở Báo cáo Lãi / Lỗ', to: '/reports/debts' },
      ],
      steps: [
        {
          title: 'Chọn tháng cần xem trên Báo cáo Tháng (/reports/monthly)',
          description:
            'Hệ thống tự tính Doanh thu sau VAT, Giá vốn sản xuất (tính trên tổng SL thực giao kể cả chai đổi date 1-1) và Lợi nhuận gộp.',
        },
        {
          title: 'Nhập Chi phí cố định & Phiếu chi phát sinh',
          description:
            'Điền lương quản lý, tiền thuê xưởng, điện nước ở bảng Chi phí cố định; bấm "+ Thêm phiếu chi" cho các khoản chi lặt vặt, mua đá, tiền ship ngoài... để ra Lợi nhuận ròng chính xác.',
        },
        {
          title: 'Kiểm tra bảng Tổng hợp công nợ khách hàng (Mục C)',
          description:
            'Theo dõi Dư nợ gốc + Phát sinh tháng − Đã thanh toán = Còn nợ cuối kỳ của từng khách hàng. Có thể bấm icon bút chì ở cột Dư nợ gốc để điều chỉnh số dư đầu kỳ.',
        },
      ],
    },
  ],
};
