import { GuideCategory } from '../types';

export const customersShipGuide: GuideCategory = {
  id: 'customers-ship',
  title: 'Khách hàng, Điểm giao & Ship',
  shortTitle: 'Khách & Ship',
  badge: 'Dữ liệu gốc',
  description:
    'Hướng dẫn thêm khách hàng, điểm giao hàng, phân khu vực, cấu hình bảng giá và quản lý đơn vị ship.',
  topics: [
    {
      id: 'add-customer',
      title: 'Thêm Khách hàng mới & nhập Dư nợ gốc',
      summary:
        'Tạo hồ sơ khách hàng/chuỗi đại lý, gán mã khách và số dư nợ cũ chuyển sang từ trước.',
      tags: ['thêm khách', 'khách hàng', 'dư nợ gốc', 'công nợ cũ'],
      quickLinks: [
        { label: 'Mở Danh sách Khách hàng', to: '/customers/list' },
        { label: 'Mở Điểm giao hàng', to: '/customers/locations' },
      ],
      steps: [
        {
          title: 'Vào mục QL Khách hàng → Danh sách khách hàng',
          description:
            'Trên thanh menu chọn QL KHÁCH HÀNG → DANH SÁCH KHÁCH HÀNG (/customers/list), sau đó bấm nút "Thêm mới".',
        },
        {
          title: 'Điền thông tin khách hàng',
          description:
            'Nhập Tên khách hàng (VD: Khách hàng A, NPP Khu vực B...), số điện thoại, ghi chú và trạng thái hoạt động.',
          subSteps: [
            'Nếu khách đang có công nợ tồn từ trước khi dùng hệ thống, nhập số tiền vào ô Dư nợ gốc (có thể sửa lại sau ngay trên Báo cáo Tháng).',
            'Chọn Khu vực / Bảng giá mặc định nếu khách áp dụng bảng giá riêng.',
          ],
        },
        {
          title: 'Lưu & tạo Điểm giao hàng cho khách',
          description:
            'Sau khi lưu khách hàng, chuyển sang tab Điểm giao hàng (/customers/locations) để tạo ít nhất 1 địa điểm giao nhận cho khách đó.',
          note: 'Một khách hàng chuỗi (VD: Khách hàng A) có thể có nhiều Điểm giao hàng (Cơ sở 1, Cơ sở 2...) nhưng công nợ vẫn được gộp chung về 1 khách hàng.',
        },
      ],
    },
    {
      id: 'add-location-region',
      title: 'Thêm Điểm giao hàng, Khu vực & Bảng giá',
      summary:
        'Cài đặt địa chỉ giao hàng, người phụ trách (Sale), khu vực và giá bán riêng theo vùng.',
      tags: ['điểm giao', 'địa điểm', 'khu vực', 'bảng giá', 'người phụ trách', 'sale'],
      quickLinks: [
        { label: 'Mở Điểm giao hàng', to: '/customers/locations' },
        { label: 'Mở Khu vực giao hàng', to: '/customers/regions' },
      ],
      steps: [
        {
          title: 'Tạo Khu vực & Bảng giá (nếu cần giá riêng theo vùng)',
          description:
            'Vào QL KHÁCH HÀNG → KHU VỰC GIAO HÀNG (/customers/regions) để tạo các khu vực (VD: Nội thành Hà Nội, Hồ Chí Minh, Kênh NPP...) và cấu hình bảng giá sản phẩm riêng cho khu vực đó.',
        },
        {
          title: 'Thêm Điểm giao hàng',
          description:
            'Vào QL KHÁCH HÀNG → ĐIỂM GIAO HÀNG (/customers/locations) → bấm "Thêm mới".',
          subSteps: [
            'Chọn Khách hàng chủ quản.',
            'Nhập Tên điểm giao hàng (VD: Cơ sở 1 - Khách hàng A) và Địa chỉ chi tiết.',
            'Chọn Người phụ trách (Sale) để lọc doanh thu theo nhân viên trên Báo cáo Doanh thu.',
            'Chọn Khu vực giao hàng để tự động áp dụng đơn giá đúng khi lên đơn.',
          ],
        },
      ],
      callouts: [
        {
          type: 'info',
          title: 'Mẹo quản lý Người phụ trách',
          content:
            'Bạn có thể thêm/sửa nhanh danh sách Người phụ trách ngay trong trang Điểm giao hàng bằng nút quản lý Sale.',
        },
      ],
    },
    {
      id: 'add-shipper',
      title: 'Thêm Đơn vị Ship / Tài xế, cấu hình phí ship & Gán Telegram',
      summary:
        'Tạo shipper nội bộ hoặc đơn vị vận chuyển, chọn hình thức tính lương ship và liên kết nick Telegram (/mapship) để tự động tính công ship khi gửi ảnh giao hàng.',
      tags: [
        'thêm ship',
        'shipper',
        'tài xế',
        'giao vận',
        'phí ship',
        'lương ship',
        'telegram',
        'tele',
        'mapship',
        'gán ship',
      ],
      quickLinks: [{ label: 'Mở Đơn vị Ship / Giao vận', to: '/customers/shippers' }],
      steps: [
        {
          title: 'Mở trang Đơn vị Ship / Giao vận',
          description:
            'Trên menu chọn QL KHÁCH HÀNG → ĐƠN VỊ SHIP / GIAO VẬN (/customers/shippers) và bấm "Thêm mới".',
        },
        {
          title: 'Nhập thông tin tài xế / đơn vị ship',
          description:
            'Điền Tên shipper, Số điện thoại, Biển số / Ghi chú tuyến chạy.',
        },
        {
          title: 'Chọn hình thức tính công ship',
          description:
            'Hệ thống hỗ trợ 3 kiểu tính chi phí ship tự động đổ sang Báo cáo Tháng:',
          subSteps: [
            'Theo SL (chai/đơn vị): tự nhân tổng số lượng giao với mức phí từng sản phẩm (cấu hình trong nút Phí ship theo sản phẩm).',
            'Theo chuyến: tính theo số chuyến/điểm giao đã hoàn thành.',
            'Khoán: nhập mức lương khoán cố định theo tháng.',
          ],
        },
        {
          title: 'Gán tài khoản Telegram cho Shipper (trong nhóm Telegram Ship)',
          description:
            'Để hệ thống tự nhận diện đúng tài xế khi shipper gửi ảnh giao hàng và cho phép tự tra lương, cần liên kết nick Telegram với tên Shipper đã tạo:',
          subSteps: [
            'Cách 1 (Shipper tự gán): Shipper nhắn trong nhóm Telegram Ship theo cú pháp: /mapship TênShipper (VD: /mapship Shipper A).',
            'Cách 2 (Admin gán hộ): Admin trả lời (Reply) 1 tin nhắn bất kỳ của shipper trong nhóm rồi gõ: /mapship TênShipper.',
            'Kiểm tra trạng thái gắn: vào lại trang Đơn vị Ship (/customers/shippers) → xem cột "Telegram đã gắn" (bấm icon tải lại nếu vừa mới gán), hoặc gõ /ds_ship trong nhóm Telegram.',
            'Gỡ liên kết khi đổi nick/nghỉ việc: gõ /mapship huy trong nhóm Telegram, hoặc bấm dấu × ở cột "Telegram đã gắn" trên web.',
            'Tra lương ship trên Telegram: shipper đã gắn nick chỉ cần gõ /luongship để xem tổng chuyến & lương ship của mình.',
          ],
          note: 'Chỉ cần gán 1 lần duy nhất cho mỗi shipper. Mọi ảnh giao hàng shipper gửi sau đó sẽ tự động gắn đúng tên shipper.',
        },
        {
          title: 'Gán Shipper khi ra đơn hoặc chia tuyến',
          description:
            'Khi tạo PGH hoặc sửa phiếu trên web, chọn đúng Shipper phụ trách (hoặc dùng lệnh /ship trên Telegram) để cuối tháng Báo cáo Tháng tự động tổng hợp công ship chính xác.',
        },
      ],
      callouts: [
        {
          type: 'warning',
          title: 'Lưu ý quan trọng khi gửi ảnh giao hàng trên Telegram',
          content:
            'Nếu người gửi ảnh trong nhóm Telegram Ship CHƯA được /mapship (ví dụ Admin tự đi giao hoặc gửi ảnh hộ), hệ thống sẽ tự đặt tiền ship = 0 đ để tránh tính nhầm lương. Luôn /mapship cho shipper mới trước khi gửi ảnh!',
        },
      ],
    },
  ],
};
