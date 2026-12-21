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
      title: 'Trợ lý AI Agent: Ra đơn, Đổi trả, Thu chi (1–10 ảnh cùng lúc) & Quét PXK',
      summary:
        'Dành cho Sale / Điều phối / Kế toán: nhắn tự nhiên hoặc gửi cùng lúc 1–10 ảnh vào nhóm Telegram Agent để ra đơn PGH, báo giao kèm đổi trả, tạo phiếu thu/chi hàng loạt và quét PXK.',
      tags: [
        'telegram',
        'tele',
        'agent',
        'nhiều ảnh',
        '10 ảnh',
        'order',
        'trả hàng',
        'đổi trả',
        'thu tiền',
        'chi tiền',
        'pxk',
        'viettat',
        'ra đơn telegram',
        'dạy AI',
        'nhập đơn',
      ],
      quickLinks: [
        { label: 'Mở Danh sách phiếu hàng', to: '/orders/list' },
        { label: 'Mở Nhập đơn AI trên Web', to: '/orders/ai-import' },
        { label: 'Mở Báo cáo Tháng (Thu / Chi)', to: '/reports/monthly' },
      ],
      steps: [
        {
          title: 'Ra đơn hàng loạt bằng tin nhắn hoặc 1–10 ảnh cùng lúc',
          description:
            'Gửi 1 đến 10 ảnh bảng đơn / ảnh chụp Zalo vào nhóm Telegram Agent kèm chữ "lên đơn" (hoặc gõ /order kèm tin nhắn/ảnh). AI sẽ tự đọc toàn bộ ảnh, lọc theo bộ sản phẩm đã cài của khách hàng, tự áp giá khu vực và gộp thành 1 nút "✅ Duyệt & Tạo PGH".',
        },
        {
          title: 'Báo đơn giao kèm đổi trả / trả hàng bằng ảnh hoặc tin nhắn',
          description:
            'Gửi 1–10 ảnh danh sách hàng đổi trả kèm chữ "trả hàng", "đổi trả" hoặc "đổi date" (hoặc nhắn text như "Umart: 11 macchiato, 13 hồng ts đổi date").',
          subSteps: [
            'Nếu ảnh/tin nhắn ghi rõ cả 2 số (VD: giao 20, trả 5) → hệ thống giữ đúng SL giao = 20, SL trả = 5.',
            'Nếu ảnh chỉ có 1 cột số lượng và ghi "trả hàng" → AI tự hiểu đổi bù 1-1 (SL giao = SL trả, thành tiền = 0 đ, ghi chú "Đổi trả hàng").',
          ],
        },
        {
          title: 'Lập nhiều Phiếu thu / Phiếu chi cùng lúc từ 1–10 ảnh bill chuyển khoản',
          description:
            'Chọn 1 đến 10 ảnh biên lai chuyển khoản gửi 1 lượt vào nhóm Agent kèm lời nhắn tương ứng:',
          subSteps: [
            'Thu nợ khách hàng: kèm chữ "thu tiền" (hoặc ghi thêm tên khách / kỳ công nợ) → AI đọc từng bill, khớp khách hàng và gom vào 1 nút "✅ Duyệt & Lưu N Phiếu Thu".',
            'Chi tiền / mua đồ / thanh toán NCC: kèm chữ "chi tiền" (hoặc nhắn nhiều dòng chi trên 1 tin) → AI đọc từng bill, tự phân vào đúng Loại chi mặc định → bấm "✅ Duyệt & Lưu N Phiếu Chi".',
          ],
        },
        {
          title: 'Quét ảnh tạo PXK hàng loạt & Tự động chuyển đơn cuối ngày',
          description:
            'Thả 1–10 ảnh phiếu giao hàng đã ký nhận rồi nhắn "check PXK" (hoặc gõ /pxk) để đối soát và duyệt tạo PXK hàng loạt.',
          subSteps: [
            'Tự động 21:55 hằng ngày: hệ thống tự chuyển các PGH hôm nay chưa có PXK sang ngày mai (giữ nguyên mã đơn gốc) và báo vào nhóm Agent.',
            'Tự động 22:00 hằng ngày: hệ thống gửi lịch giao hàng ngày mai sang Nhóm Ship.',
          ],
        },
        {
          title: 'Dạy từ viết tắt cho AI nhớ vĩnh viễn bằng lệnh /viettat',
          description:
            'Khi khách hay nhắn tên viết tắt mà AI chưa hiểu, dạy ngay trên Telegram bằng cú pháp: /viettat [từ viết tắt] = [tên món hoặc điểm chuẩn].',
          subSteps: [
            'Ví dụ dạy tên món: /viettat ngô = Sữa Ngô 330ml',
            'Ví dụ xem danh sách từ viết tắt đã dạy: gõ /viettat',
          ],
        },
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Mẹo gửi nhiều ảnh nhanh & không bị sót',
          content:
            'Mỗi lượt AI hỗ trợ tối đa 10 ảnh (đúng giới hạn 1 album của Telegram). Bạn có thể gửi album kèm chú thích ngay trên album, hoặc thả ảnh trước rồi nhắn lệnh sau (hệ thống tự lưu ảnh chờ trong 5 phút).',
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
