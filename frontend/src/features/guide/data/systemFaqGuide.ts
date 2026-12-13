import { GuideCategory } from '../types';

export const systemFaqGuide: GuideCategory = {
  id: 'system-faq',
  title: 'Cài đặt Hệ thống & Câu hỏi thường gặp',
  shortTitle: 'Hệ thống & FAQ',
  badge: 'Cấu hình',
  description:
    'Thiết lập thông tin xưởng, thuế VAT, phân quyền tài khoản và cách xử lý nhanh các tình huống thường gặp.',
  topics: [
    {
      id: 'system-settings',
      title: 'Cấu hình Xưởng, VAT & Phân quyền Người dùng',
      summary:
        'Cập nhật thông tin in trên phiếu xuất kho, mức thuế VAT mặc định và tạo tài khoản cho nhân viên.',
      tags: ['cấu hình', 'VAT', 'phân quyền', 'tài khoản', 'người dùng', 'xưởng'],
      quickLinks: [
        { label: 'Mở Cấu hình Xưởng', to: '/settings/config' },
        { label: 'Mở Cấu hình VAT', to: '/settings/vat' },
        { label: 'Mở Người dùng & Phân quyền', to: '/settings/users' },
      ],
      steps: [
        {
          title: 'Cấu hình Xưởng (/settings/config)',
          description:
            'Cập nhật Tên công ty, Địa chỉ xưởng, Số điện thoại, Số tài khoản ngân hàng (hiển thị trên Phiếu giao hàng / Biên bản công nợ in ra).',
        },
        {
          title: 'Cấu hình VAT (/settings/vat)',
          description:
            'Thiết lập % VAT mặc định hoặc mức thuế riêng cho từng nhóm/khách hàng.',
        },
        {
          title: 'Người dùng & Phân quyền (/settings/users)',
          description:
            'Tạo tài khoản cho Admin, Kế toán, Sale, Điều phối hoặc Bếp để mỗi bộ phận thao tác đúng quyền hạn.',
        },
      ],
    },
    {
      id: 'common-faq',
      title: 'Câu hỏi thường gặp & Mẹo xử lý nhanh',
      summary:
        'Giải đáp nhanh các thắc mắc hay gặp khi đối chiếu số liệu hoặc gặp sự cố trong quá trình sử dụng.',
      tags: ['FAQ', 'lỗi', 'hỏi đáp', 'lệch số', 'báo lỗi', 'làm mới'],
      steps: [
        {
          title: 'Tại sao tổng Đã thu ở Doanh thu khác với Báo cáo Tháng?',
          description:
            'Kiểm tra lại ô chọn ngày trên trang Báo cáo Doanh thu. Nếu đang bấm "Tuần này" thì trang chỉ cộng phiếu thu trong tuần đó; chọn đúng cả tháng (01 → cuối tháng) sẽ khớp 100% với Báo cáo Tháng.',
        },
        {
          title: 'Tại sao tạo đơn xong mà chưa thấy lên Báo cáo Doanh thu?',
          description:
            'Phiếu mới tạo đang ở trạng thái PGH (Phiếu Giao Hàng). Bạn cần bấm "Xác nhận giao" để chuyển thành PXK (Phiếu Xuất Kho) thì doanh thu mới được ghi nhận.',
        },
        {
          title: 'Dữ liệu vừa được người khác sửa nhưng máy mình chưa hiện?',
          description:
            'Hệ thống tự đồng bộ realtime, nhưng nếu mạng bị gián đoạn bạn có thể bấm nút icon mũi tên xoay (Làm mới dữ liệu) ở góc phải trên cùng thanh menu.',
        },
        {
          title: 'Gặp lỗi hiển thị hoặc lỗi lưu phiếu thì làm thế nào?',
          description:
            'Bấm icon con bọ (Báo lỗi) ở góc dưới bên trái màn hình để xem log lỗi chi tiết và gửi cho kỹ thuật kiểm tra nhanh.',
        },
      ],
    },
  ],
};
