import { GuideCategory } from '../types';

export const telegramGuide: GuideCategory = {
  id: 'telegram',
  title: 'Thao tác trên Telegram (Bot Ship & Quản trị)',
  shortTitle: 'Thao tác Telegram',
  badge: 'Dùng nhiều',
  description:
    'Hướng dẫn đầy đủ cách Shipper up ảnh đơn lên nhóm Telegram để tính lương tự động, tra lương ship và toàn bộ lệnh quản trị / ra đơn AI ngay trên Telegram.',
  topics: [
    {
      id: 'telegram-ship-upload-salary',
      title: 'Cách Shipper up ảnh đơn lên Telegram để tự động tạo PXK & tính lương',
      summary:
        'Quy trình chuẩn cho tài xế: gắn nick Telegram (/mapship) → giao hàng xong chụp ảnh phiếu thả thẳng vào nhóm Telegram Ship → bấm Duyệt để tự tạo PXK và cộng lương ship.',
      tags: [
        'telegram',
        'tele',
        'ship up đơn',
        'up ảnh',
        'tính lương ship',
        'lương ship',
        'mapship',
        'luongship',
        'nhóm ship',
      ],
      flowChain: [
        '1. Gắn nick /mapship TênShip (1 lần duy nhất)',
        '2. Giao hàng xong chụp ảnh phiếu có chữ ký',
        '3. Gửi thẳng 1 hoặc nhiều ảnh vào nhóm Telegram Ship',
        '4. Bot tự quét AI & gắn đúng tên Shipper',
        '5. Bấm "✅ Duyệt & Tạo PXK" → tự cộng lương ship',
      ],
      quickLinks: [
        { label: 'Xem danh sách Shipper & Telegram đã gắn', to: '/customers/shippers' },
        { label: 'Mở Báo cáo Tháng (Bảng lương Ship)', to: '/reports/monthly' },
      ],
      steps: [
        {
          title: 'Bước 1 — Liên kết nick Telegram với tên Shipper (chỉ làm 1 lần duy nhất)',
          description:
            'Trước khi gửi ảnh đơn lần đầu, tài khoản Telegram của shipper PHẢI được liên kết với tên shipper trên hệ thống:',
          subSteps: [
            'Shipper tự nhắn vào nhóm Telegram Ship: /mapship TênShip (VD: /mapship Shipper A).',
            'Hoặc Admin bấm Trả lời (Reply) một tin nhắn bất kỳ của shipper trong nhóm rồi gõ: /mapship Shipper A.',
            'Kiểm tra đã gắn thành công bằng lệnh /ds_ship (hoặc xem cột "Telegram đã gắn" trên web /customers/shippers).',
          ],
        },
        {
          title: 'Bước 2 — Chụp ảnh phiếu giao hàng rõ nét sau khi giao xong',
          description:
            'Sau khi khách ký nhận (và đã viết số lượng sau khi trừ hàng đổi vào cột SL THỰC nếu có), shipper đặt phiếu phẳng, chụp thẳng góc, đủ sáng và thấy rõ mã PGH + chữ ký.',
        },
        {
          title: 'Bước 3 — Gửi thẳng ảnh vào nhóm Telegram Ship (không cần gõ lệnh)',
          description:
            'Shipper gửi 1 ảnh hoặc chọn gửi 1 lúc nhiều ảnh (album) thẳng vào nhóm Telegram Ship. Bot sẽ tự động nhận ảnh, chạy AI đối soát từng phiếu và trả về kết quả kèm tên Shipper tương ứng.',
          subSteps: [
            'Nếu có dòng chỉnh sửa viết tay / giao thiếu / đổi date, bot sẽ báo cảnh báo rõ để kiểm tra lại.',
            'Bấm nút "✅ Duyệt & Tạo PXK" ngay dưới tin nhắn của bot để hoàn tất.',
          ],
          note: 'Sau khi bấm Duyệt: hệ thống tự sinh PXK trên web, tự gắn link Ảnh giao hàng vào file Excel công nợ, và tự động cộng chuyến / số chai vào bảng lương của shipper đó.',
        },
        {
          title: 'Bước 4 — Shipper tự tra lịch giao & lương ship ngay trên Telegram',
          description:
            'Trong nhóm Telegram Ship, tài xế có thể gõ các lệnh sau bất cứ lúc nào:',
          subSteps: [
            '/donmai — Xem tổng đơn hàng & danh sách điểm giao ngày mai.',
            '/donhang hôm nay | /donhang ngày mai | /donhang 10/12/2026 — Xem đơn cần giao theo ngày.',
            '/luongship — Xem số chuyến, số chai & tiền ship tháng hiện tại của bản thân.',
            '/luongship hôm nay | /luongship tháng trước | /luongship 11/2026 — Tra lương ship theo ngày hoặc tháng cũ.',
            '/mapship huy — Hủy liên kết nick Telegram (khi đổi tài khoản).',
          ],
        },
      ],
      callouts: [
        {
          type: 'warning',
          title: 'Rất quan trọng: Ai giao người đó tự gửi ảnh để được tính lương!',
          content:
            'Hệ thống tính lương ship dựa trên nick Telegram người gửi ảnh. Nếu Admin hoặc người CHƯA được /mapship gửi ảnh hộ vào nhóm Ship, bot vẫn tạo PXK nhưng tự động tính tiền ship = 0 đ. Vì vậy shipper cần tự dùng nick đã /mapship gửi ảnh (hoặc Admin chỉnh lại tên Shipper trên web nếu lỡ gửi hộ).',
        },
        {
          type: 'tip',
          title: 'Có thể gửi gộp nhiều ảnh 1 lần',
          content:
            'Cuối buổi giao xong 5–10 điểm, shipper có thể chọn tất cả ảnh gửi 1 lượt vào nhóm Telegram Ship — bot tự gom album, quét 1 lần và cho duyệt hàng loạt cực nhanh.',
        },
      ],
    },
    {
      id: 'telegram-admin-orders-pxk',
      title: 'Ra đơn AI, Quét ảnh PXK & Dạy từ viết tắt trên nhóm Telegram Quản trị',
      summary:
        'Dành cho Sale / Điều phối: tạo PGH ngay từ tin nhắn Zalo, quét ảnh PXK hàng loạt và dạy AI hiểu các từ viết tắt nội bộ.',
      tags: [
        'telegram',
        'tele',
        'order',
        'pxk',
        'viettat',
        'ra đơn telegram',
        'dạy AI',
        'nhập đơn',
      ],
      quickLinks: [
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
        { label: 'Mở Nhập đơn AI trên Web', to: '/orders/ai-import' },
      ],
      steps: [
        {
          title: 'Ra đơn nhanh bằng lệnh /order',
          description:
            'Gõ /order kèm tin nhắn đặt hàng của khách (hoặc gửi ảnh chụp đơn kèm caption /order). AI sẽ tự tách điểm giao, tên món, số lượng và hiện nút bấm Duyệt để tạo PGH ngay trên hệ thống.',
        },
        {
          title: 'Quét ảnh tạo PXK hàng loạt bằng lệnh /pxk',
          description:
            'Thả 1 hoặc nhiều ảnh phiếu giao hàng vào nhóm quản trị, sau đó gõ /pxk (hoặc nhắn "kiểm tra mấy phiếu này tạo PXK"). Bot sẽ đối chiếu từng phiếu với PGH gốc và hiện nút bấm duyệt tạo PXK.',
        },
        {
          title: 'Dạy từ viết tắt cho AI nhớ vĩnh viễn bằng lệnh /viettat',
          description:
            'Khi khách hay nhắn tên viết tắt mà AI chưa hiểu, dạy ngay trên Telegram bằng cú pháp: /viettat [từ viết tắt] = [tên món hoặc điểm chuẩn].',
          subSteps: [
            'Ví dụ dạy tên món: /viettat ngô = Sữa Ngô 250ml',
            'Ví dụ xem danh sách từ viết tắt đã dạy: gõ /viettat',
          ],
        },
      ],
    },
    {
      id: 'telegram-admin-reports-commands',
      title: 'Tổng hợp các lệnh tra cứu Báo cáo, Bếp, Kho & Duyệt tài khoản trên Telegram',
      summary:
        'Tra cứu nhanh doanh thu, công nợ, sản lượng bếp, tồn kho và phân tích báo cáo tài chính bằng AI ngay trên điện thoại không cần mở máy tính.',
      tags: [
        'telegram',
        'tele',
        'lệnh telegram',
        'doanhthu',
        'congno',
        'sanxuat',
        'mesx',
        'bctc',
        'tonkho',
        'choduyet',
      ],
      quickLinks: [
        { label: 'Mở Báo cáo Doanh thu', to: '/reports/revenue' },
        { label: 'Mở Báo cáo Tháng', to: '/reports/monthly' },
      ],
      steps: [
        {
          title: 'Nhóm lệnh Vận hành, Bếp & Giao hàng',
          description: 'Dùng để theo dõi đơn hàng và sản xuất trong ngày:',
          subSteps: [
            '/donhang — Xem tổng đơn hàng & danh sách địa điểm giao.',
            '/sanxuat — Xem tổng lượng sản xuất cần làm theo từng món.',
            '/mesx — Xem tổng số mẻ sản xuất & thực nấu ra lò.',
            '/ship — Xem phân công giao hàng theo từng Shipper.',
          ],
        },
        {
          title: 'Nhóm lệnh Tài chính, Công nợ & Kho',
          description: 'Dùng cho Quản lý / Kế toán theo dõi số liệu tức thời:',
          subSteps: [
            '/doanhthu — Tổng doanh thu hôm nay & lũy kế tháng.',
            '/congno — Tổng công nợ khách hàng chưa thu (tính theo PXK & Phiếu thu).',
            '/nhapkho — Tổng chi phí nhập kho ngày & tháng.',
            '/tonkho — Cảnh báo nguyên vật liệu sắp hết dưới định mức.',
            '/baocao — Gộp nhanh đầy đủ cả 4 chỉ số chính trong 1 tin nhắn.',
            '/bctc | /bctc 11/2026 | /bctc tháng trước — AI tự đọc số liệu & phân tích Báo cáo Tài chính tháng.',
          ],
        },
        {
          title: 'Nhóm lệnh Quản trị tài khoản & Trợ giúp',
          description: 'Duyệt nhân viên mới đăng ký ngay trên Telegram:',
          subSteps: [
            '/choduyet — Xem danh sách tài khoản đang chờ duyệt & bấm nút duyệt ngay.',
            '/duyet [ID] [role] — Duyệt nhanh bằng lệnh (VD: /duyet 7 staff).',
            '/help — Hiển thị lại toàn bộ danh sách lệnh của bot.',
          ],
        },
      ],
    },
  ],
};
