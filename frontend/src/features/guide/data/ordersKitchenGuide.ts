import { GuideCategory } from '../types';

export const ordersKitchenGuide: GuideCategory = {
  id: 'orders-kitchen',
  title: 'Ra đơn, AI Import & Bếp sản xuất',
  shortTitle: 'Ra đơn & Bếp',
  badge: 'Vận hành',
  description:
    'Hướng dẫn tạo Phiếu Giao Hàng (thủ công, AI, quét ảnh PXK), xác nhận giao thành PXK và chốt sản xuất tại bếp.',
  topics: [
    {
      id: 'create-order-manual',
      title: 'Cách ra đơn thủ công (Tạo Phiếu Giao Hàng)',
      summary:
        'Tạo mới PGH cho từng điểm giao, tự động lấy đơn giá theo khách/khu vực và thuế VAT.',
      tags: ['ra đơn', 'tạo đơn', 'PGH', 'phiếu giao hàng', 'thủ công', 'sửa đơn'],
      quickLinks: [
        { label: 'Tạo Phiếu Giao Hàng mới', to: '/orders/add' },
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
      ],
      steps: [
        {
          title: 'Mở trang Tạo Phiếu Giao Hàng',
          description:
            'Chọn QL PHIẾU HÀNG → TẠO PHIẾU GIAO HÀNG (/orders/add) hoặc bấm nút "+ Tạo đơn" ở trang Danh sách.',
        },
        {
          title: 'Chọn Ngày giao, Khách hàng, Điểm giao & Shipper',
          description:
            'Chọn đúng Ngày giao hàng (ngày bếp nấu & giao), Khách hàng và Điểm giao hàng. Hệ thống tự điền Địa chỉ, Người phụ trách và Bảng giá tương ứng.',
        },
        {
          title: 'Thêm sản phẩm & nhập số lượng',
          description:
            'Tìm và chọn từng sản phẩm, nhập Số lượng giao. Nếu có hàng khách trả lại / đổi date 1-1, nhập vào cột Trả hàng.',
          subSteps: [
            'Đơn giá và % VAT tự động lấy theo cấu hình; vẫn có thể chỉnh tay nếu đơn có giá đặc biệt.',
            'Kiểm tra lại Tổng trước VAT, VAT và Tổng sau VAT ở chân bảng.',
          ],
        },
        {
          title: 'Lưu Phiếu Giao Hàng (PGH)',
          description:
            'Bấm "Lưu phiếu". Phiếu sẽ xuất hiện trong Danh sách phiếu hàng và tự động cộng sản lượng vào Tổng Bếp Sản Xuất của ngày giao đó.',
        },
      ],
    },
    {
      id: 'ai-order-import',
      title: 'Ra đơn nhanh bằng Nhập đơn AI (từ tin nhắn Zalo)',
      summary:
        'Copy toàn bộ tin nhắn đặt hàng của khách hàng trên Zalo dán vào, AI tự tách đúng khách, điểm giao, sản phẩm và số lượng.',
      tags: ['AI', 'nhập đơn AI', 'Zalo', 'tin nhắn', 'ra đơn nhanh'],
      quickLinks: [{ label: 'Mở Nhập đơn AI', to: '/orders/ai-import' }],
      steps: [
        {
          title: 'Vào QL PHIẾU HÀNG → NHẬP ĐƠN AI',
          description:
            'Mở trang /orders/ai-import, chọn Ngày giao hàng mặc định cho lô đơn sắp dán.',
        },
        {
          title: 'Dán nội dung tin nhắn đặt hàng',
          description:
            'Copy nguyên tin nhắn từ Zalo (có thể gồm nhiều cơ sở / nhiều điểm giao cùng lúc) dán vào ô nhập liệu rồi bấm "Phân tích đơn bằng AI".',
        },
        {
          title: 'Rà soát & xác nhận tạo PGH hàng loạt',
          description:
            'Kiểm tra lại tên Điểm giao, Sản phẩm và Số lượng AI đã nhận diện (có thể sửa trực tiếp trên bảng xem trước), sau đó bấm lưu để tạo đồng loạt các PGH.',
        },
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Mẹo để AI nhận diện chuẩn 100%',
          content:
            'Nếu tin nhắn của khách viết tắt tên điểm hoặc tên món, chỉ cần ghi rõ tên cơ sở ở dòng đầu mỗi nhóm là AI tự khớp chính xác với danh mục trong hệ thống.',
        },
      ],
    },
    {
      id: 'confirm-delivery-pxk',
      title: 'Chia tuyến giao hàng, Xác nhận giao (PGH → PXK) & Quét ảnh PXK',
      summary:
        'In bảng giao hàng theo địa điểm cho shipper và chuyển PGH thành Phiếu Xuất Kho (PXK) sau khi giao thành công.',
      tags: ['PXK', 'xác nhận giao', 'quét ảnh', 'bảng giao hàng', 'in phiếu'],
      quickLinks: [
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
        { label: 'Mở Tạo PXK từ ảnh', to: '/orders/pxk-scan' },
      ],
      steps: [
        {
          title: 'Xem & In Bảng giao hàng theo địa điểm',
          description:
            'Tại Danh sách phiếu hàng (/orders/list), lọc ngày giao rồi bấm nút "Bảng giao hàng theo địa điểm" để xem gộp sản lượng từng điểm, xuất Excel hoặc in cho tài xế.',
        },
        {
          title: 'Xác nhận giao để tạo PXK',
          description:
            'Khi giao xong cho điểm nào, bấm nút "Xác nhận giao" (ngay trong Bảng giao hàng hoặc trên dòng PGH). Hệ thống tự sinh mã PXK và đẩy số liệu sang Báo cáo Doanh thu & Công nợ.',
        },
        {
          title: 'Hoặc dùng Tạo PXK từ ảnh (/orders/pxk-scan)',
          description:
            'Tải ảnh phiếu giao hàng có chữ ký nhận của khách lên, AI đọc số lượng thực giao & số lượng trả hàng, đối chiếu với PGH gốc rồi chốt thành PXK.',
        },
      ],
    },
    {
      id: 'kitchen-production',
      title: 'Tổng Bếp Sản Xuất & Quy đổi mẻ sản xuất',
      summary:
        'Giúp bếp biết chính xác tổng số chai từng loại cần sản xuất trong ngày và quy đổi ra số mẻ nấu.',
      tags: ['bếp', 'tổng bếp', 'sản xuất', 'quy đổi mẻ', 'job days'],
      quickLinks: [
        { label: 'Mở Tổng bếp sản xuất', to: '/kitchen/production' },
        { label: 'Mở Quy đổi mẻ sản xuất', to: '/kitchen/batch' },
      ],
      steps: [
        {
          title: 'Xem Tổng Bếp Sản Xuất theo ngày',
          description:
            'Mở JOB DAYS → TỔNG BẾP SẢN XUẤT (/kitchen/production), chọn ngày sản xuất/giao hàng (Hôm nay / Ngày mai / chọn ngày).',
          subSteps: [
            'Bấm vào từng dòng sản phẩm để xem chi tiết những điểm giao nào đang đặt sản phẩm đó.',
            'Tổng số lượng hiển thị đã bao gồm cả hàng giao mới và chai bù đổi date 1-1.',
          ],
        },
        {
          title: 'Chốt Quy đổi mẻ sản xuất',
          description:
            'Mở JOB DAYS → QUY ĐỔI MẺ SẢN XUẤT (/kitchen/batch) để xem hệ thống quy đổi tổng số chai sang số mẻ nấu và định lượng nguyên liệu tương ứng.',
        },
      ],
    },
  ],
};
