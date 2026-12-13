import { GuideCategory } from '../types';

export const workflowOverviewGuide: GuideCategory = {
  id: 'overview',
  title: 'Quy trình vận hành chuẩn',
  shortTitle: 'Quy trình 1 ngày',
  badge: 'Bắt đầu',
  description:
    'Luồng thao tác chuẩn từ lúc thiết lập dữ liệu gốc đến khi ra đơn, bếp sản xuất, giao hàng và thu công nợ.',
  topics: [
    {
      id: 'daily-workflow',
      title: 'Quy trình vận hành chuẩn trong 1 ngày',
      summary:
        'Tóm tắt 6 bước phối hợp giữa Sale, Điều phối, Bếp và Kế toán trên hệ thống VietThangFood.',
      tags: ['quy trình', 'nhân viên mới', 'bắt đầu', 'tổng quan', '1 ngày'],
      flowChain: [
        '1. Thiết lập Khách / Điểm / Ship',
        '2. Lên Phiếu Giao Hàng (PGH)',
        '3. Bếp chốt Tổng Bếp & Quy đổi mẻ',
        '4. Giao hàng → Xác nhận sinh PXK',
        '5. Thu hồi date (nếu có)',
        '6. Thu công nợ & Đối soát Báo cáo',
      ],
      quickLinks: [
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
        { label: 'Mở Tổng bếp sản xuất', to: '/kitchen/production' },
        { label: 'Mở Báo cáo Doanh thu', to: '/reports/revenue' },
      ],
      steps: [
        {
          title: 'Bước 1 — Thiết lập dữ liệu gốc (chỉ làm 1 lần khi có mới)',
          description:
            'Trước khi lên đơn cho khách mới, cần tạo sẵn Sản phẩm, Khách hàng, Điểm giao hàng, Bảng giá vùng (nếu có giá riêng) và Đơn vị Ship.',
          subSteps: [
            'Vào QL Khách hàng → tạo Khách hàng → tạo Điểm giao hàng tương ứng.',
            'Gán Người phụ trách (Sale) và Khu vực cho từng điểm để báo cáo lọc chính xác.',
          ],
        },
        {
          title: 'Bước 2 — Lên Phiếu Giao Hàng (PGH)',
          description:
            'Khi nhận đơn từ Zalo/điện thoại, tạo PGH theo 1 trong 3 cách: Tạo thủ công (/orders/add), Nhập đơn AI (/orders/ai-import), hoặc Quét ảnh PXK (/orders/pxk-scan).',
          note: 'Trạng thái ban đầu là PGH (chưa ghi nhận doanh thu cho tới khi xác nhận đã giao).',
        },
        {
          title: 'Bước 3 — Bếp xem Tổng Bếp Sản Xuất & Quy đổi mẻ',
          description:
            'Bộ phận bếp mở Tổng Bếp Sản Xuất (/kitchen/production) chọn ngày giao để xem tổng số chai cần làm theo từng mặt hàng (đã tự động cộng cả chai bù đổi date 1-1).',
          subSteps: [
            'Mở Quy đổi mẻ sản xuất (/kitchen/batch) để tính số mẻ nấu & nguyên liệu cần chuẩn bị.',
          ],
        },
        {
          title: 'Bước 4 — Giao hàng & Xác nhận sinh Phiếu Xuất Kho (PXK)',
          description:
            'Mở Danh sách phiếu hàng (/orders/list) → bấm "Bảng giao hàng theo địa điểm" để chia tuyến/in phiếu cho shipper. Sau khi giao xong, bấm "Xác nhận giao" để chuyển PGH thành PXK.',
          note: 'Chỉ các phiếu đã chuyển sang PXK mới được tính vào Doanh thu, Công nợ và Báo cáo Tháng.',
        },
        {
          title: 'Bước 5 — Cập nhật thu hồi date / chênh lệch thực giao (nếu phát sinh)',
          description:
            'Nếu shipper mang về chai hết date hoặc giao thiếu/thừa, sửa trực tiếp trên phiếu (cột Trả hàng) hoặc cập nhật qua tính năng Quét ảnh PXK.',
        },
        {
          title: 'Bước 6 — Thu công nợ & Đối soát cuối tuần / cuối tháng',
          description:
            'Khi khách chuyển khoản hoặc trả tiền mặt, lập Phiếu thu công nợ tại Báo cáo Tháng hoặc Báo cáo Doanh thu. Hai báo cáo tự động đồng bộ 100% số tiền đã thu.',
        },
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Mẹo cho nhân viên mới',
          content:
            'Mọi báo cáo (Doanh thu, Lãi/Lỗ, Báo cáo Tháng) đều lấy nguồn từ Phiếu Xuất Kho (PXK) và Phiếu Thu Công Nợ (PT). Chỉ cần lên đúng PGH → Xác nhận giao thành PXK → Lập Phiếu thu khi tiền về là toàn bộ số liệu tự khớp.',
        },
      ],
    },
  ],
};
