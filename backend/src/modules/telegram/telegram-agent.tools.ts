export function buildAgentToolDeclarations() {
  return [
    {
      functionDeclarations: [
        {
          name: 'query_orders',
          description:
            'Tra cứu danh sách đơn hàng (PGH/PXK), số lượng đơn, danh sách điểm giao hoặc các PGH chưa tạo PXK theo ngày/khoảng ngày và tên khách hàng.',
          parameters: {
            type: 'OBJECT',
            properties: {
              dateFrom: {
                type: 'STRING',
                description: 'Ngày bắt đầu YYYY-MM-DD (mặc định hôm nay)',
              },
              dateTo: {
                type: 'STRING',
                description: 'Ngày kết thúc YYYY-MM-DD (mặc định bằng dateFrom)',
              },
              customerSearch: {
                type: 'STRING',
                description: 'Tên khách hàng hoặc địa điểm cần lọc (VD: Aladdin, GenZ, LW 21)',
              },
              onlyUnfulfilledPgh: {
                type: 'BOOLEAN',
                description: 'True nếu chỉ muốn xem các PGH chưa tạo PXK',
              },
            },
          },
        },
        {
          name: 'query_revenue_and_debt',
          description:
            'Tra cứu tổng doanh thu (PXK và PGH) và công nợ khách hàng chưa thu theo khoảng ngày hoặc tháng.',
          parameters: {
            type: 'OBJECT',
            properties: {
              dateFrom: {
                type: 'STRING',
                description: 'YYYY-MM-DD (mặc định đầu tháng hiện tại)',
              },
              dateTo: { type: 'STRING', description: 'YYYY-MM-DD (mặc định hôm nay)' },
              customerSearch: {
                type: 'STRING',
                description: 'Tên khách hàng cần lọc (tùy chọn)',
              },
            },
          },
        },
        {
          name: 'query_shipper_salary',
          description:
            'Tính tổng lương ship theo từng anh Ship trong 1 tháng (từ các PXK hiệu lực: Khoán theo chuyến & Theo SL giao).',
          parameters: {
            type: 'OBJECT',
            properties: {
              monthKey: {
                type: 'STRING',
                description: 'Tháng cần xem dạng YYYY-MM (mặc định tháng hiện tại)',
              },
            },
          },
        },
        {
          name: 'query_kitchen_and_stock',
          description:
            'Xem tổng bếp sản xuất theo từng món trong ngày và danh sách nguyên vật liệu sắp hết dưới mức tồn tối thiểu.',
          parameters: {
            type: 'OBJECT',
            properties: {
              date: { type: 'STRING', description: 'Ngày sản xuất YYYY-MM-DD (mặc định hôm nay)' },
            },
          },
        },
        {
          name: 'create_order_draft',
          description:
            'Khi người dùng muốn lên đơn / tạo phiếu giao hàng mới HOẶC báo giao kèm đổi trả / trả hàng / đổi date (từ tin nhắn hoặc 1 đến 10 ảnh vừa gửi, VD: gửi ảnh + ghi "trả hàng" hoặc "lên đơn"). Hệ thống sẽ tách đơn từ tất cả ảnh/tin nhắn (tự áp bộ SP khách hàng, giá khu vực, SL trả/đổi date) và hiện nút Xác nhận.',
          parameters: {
            type: 'OBJECT',
            properties: {
              orderText: {
                type: 'STRING',
                description: 'Nội dung đơn hàng hoặc ghi chú đi kèm người dùng yêu cầu',
              },
              isReturnExchange: {
                type: 'BOOLEAN',
                description:
                  'True nếu người dùng ghi rõ trả hàng, đổi trả, đổi date, hàng trả, thu hồi hoặc bù date (đặc biệt khi gửi ảnh kèm chữ trả hàng/đổi trả).',
              },
            },
          },
        },
        {
          name: 'scan_pxk_photos',
          description:
            'Khi người dùng yêu cầu kiểm tra / đối soát / đọc 1 đến 10 ảnh Phiếu Giao Hàng (đã giao xong có ký nhận) vừa gửi trong nhóm để tạo PXK.',
          parameters: {
            type: 'OBJECT',
            properties: {},
          },
        },
        {
          name: 'preview_rollover_pgh',
          description:
            'Khi người dùng muốn chuyển / clone các PGH chưa có PXK của 1 ngày sang ngày hôm sau và ẩn phiếu cũ. Hệ thống sẽ hiện danh sách kèm nút xác nhận.',
          parameters: {
            type: 'OBJECT',
            properties: {
              sourceDate: {
                type: 'STRING',
                description: 'Ngày nguồn YYYY-MM-DD (mặc định hôm nay)',
              },
            },
          },
        },
        {
          name: 'create_debt_receipt_draft',
          description:
            'Khi người dùng muốn lập 1 hoặc nhiều phiếu thu nợ / ghi nhận khách hàng hoặc địa điểm thanh toán công nợ (từ tin nhắn hoặc 1 đến 10 ảnh chụp biên lai chuyển khoản vừa gửi). Hệ thống sẽ đọc toàn bộ ảnh (nếu có), đối chiếu khách hàng/địa điểm và hiện nút Duyệt.',
          parameters: {
            type: 'OBJECT',
            properties: {
              customerQuery: {
                type: 'STRING',
                description: 'Tên khách hàng (VD: Aladdin, GenZ Cinema, Chú Hùng)',
              },
              locationQuery: {
                type: 'STRING',
                description: 'Tên địa điểm cụ thể nếu có (VD: Tân Khai, LW 21, Bếp trung tâm HCM)',
              },
              periodFrom: {
                type: 'STRING',
                description: 'Ngày bắt đầu kỳ công nợ YYYY-MM-DD (nếu người dùng nhắc từ ngày nào)',
              },
              periodTo: {
                type: 'STRING',
                description: 'Ngày kết thúc kỳ công nợ YYYY-MM-DD (nếu người dùng nhắc đến ngày nào)',
              },
              receiptDate: {
                type: 'STRING',
                description: 'Ngày thu tiền YYYY-MM-DD (mặc định hôm nay)',
              },
              amount: {
                type: 'NUMBER',
                description:
                  'Số tiền thu bằng VNĐ nếu người dùng có ghi rõ trong tin nhắn (bỏ trống nếu cần đọc từ ảnh bill CK)',
              },
              paymentMethod: {
                type: 'STRING',
                description: 'transfer (chuyển khoản, mặc định) hoặc cash (tiền mặt)',
              },
              noteText: {
                type: 'STRING',
                description: 'Ghi chú ngắn gọn kèm theo phiếu thu',
              },
            },
          },
        },
        {
          name: 'create_expense_voucher_draft',
          description:
            'Khi người dùng muốn tạo 1 hoặc NHIỀU PHIẾU CHI cùng lúc từ tin nhắn nhiều dòng (VD: "Đã cọc 1 triệu nồi đun đường / Mua máy in 3 triệu 6") HOẶC từ 1 đến 10 ảnh bill chuyển khoản / hóa đơn mua đồ vừa gửi. Phải tách ĐẦY ĐỦ tất cả các khoản chi vào mảng items.',
          parameters: {
            type: 'OBJECT',
            properties: {
              items: {
                type: 'ARRAY',
                description:
                  'Danh sách TẤT CẢ các khoản chi có trong tin nhắn (1 phần tử nếu chỉ có 1 khoản, nhiều phần tử nếu tin nhắn có nhiều dòng chi)',
                items: {
                  type: 'OBJECT',
                  properties: {
                    title: {
                      type: 'STRING',
                      description: 'Tên khoản chi ngắn gọn, rõ ràng (VD: Cọc nồi đun đường, Mua máy in)',
                    },
                    category: {
                      type: 'STRING',
                      description:
                        'BẮT BUỘC chọn đúng 1 tên loại chi trong danh sách loại chi mặc định đã cấu hình của hệ thống. Tuyệt đối KHÔNG tự bịa hay tạo tên loại chi mới.',
                    },
                    amount: {
                      type: 'NUMBER',
                      description:
                        'Số tiền chi bằng VNĐ (VD: 1000000, 3600000; bỏ trống nếu cần đọc từ ảnh bill CK)',
                    },
                    expenseDate: {
                      type: 'STRING',
                      description: 'Ngày chi YYYY-MM-DD (mặc định hôm nay)',
                    },
                    paymentMethod: {
                      type: 'STRING',
                      description: 'transfer (chuyển khoản, mặc định) hoặc cash (tiền mặt)',
                    },
                    note: {
                      type: 'STRING',
                      description: 'Ghi chú thêm nếu có',
                    },
                  },
                },
              },
            },
          },
        },
        {
          name: 'query_expenses',
          description:
            'Tra cứu tổng tiền chi và danh sách các phiếu chi theo khoảng ngày hoặc theo loại chi (VD: "Tháng này đã chi bao nhiêu?", "Chi sửa máy hết bao nhiêu?").',
          parameters: {
            type: 'OBJECT',
            properties: {
              dateFrom: {
                type: 'STRING',
                description: 'YYYY-MM-DD (mặc định đầu tháng hiện tại)',
              },
              dateTo: { type: 'STRING', description: 'YYYY-MM-DD (mặc định hôm nay)' },
              category: { type: 'STRING', description: 'Lọc theo loại chi (tùy chọn)' },
            },
          },
        },
        {
          name: 'analyze_financial_report',
          description:
            'Đọc toàn bộ thông số Báo cáo Tài chính Tháng (Doanh thu, Giá vốn, Lãi gộp, Chi phí cố định, Phiếu chi theo loại, Lợi nhuận ròng, Công nợ, Dòng tiền & so sánh tháng trước) để phân tích tài chính.',
          parameters: {
            type: 'OBJECT',
            properties: {
              month: { type: 'NUMBER', description: 'Tháng 1-12 (mặc định tháng hiện tại)' },
              year: { type: 'NUMBER', description: 'Năm YYYY (mặc định năm hiện tại)' },
            },
          },
        },
      ],
    },
  ];
}

export function buildOpenAiAgentTools() {
  const decls = buildAgentToolDeclarations()[0].functionDeclarations;
  const convertSchema = (schema: any): any => {
    if (!schema || typeof schema !== 'object') return schema;
    const out: any = { ...schema };
    if (typeof out.type === 'string') out.type = out.type.toLowerCase();
    if (out.properties) {
      const props: Record<string, any> = {};
      for (const [k, v] of Object.entries(out.properties)) {
        props[k] = convertSchema(v);
      }
      out.properties = props;
    }
    if (out.items) {
      out.items = convertSchema(out.items);
    }
    return out;
  };
  return decls.map((d) => ({
    type: 'function',
    function: {
      name: d.name,
      description: d.description,
      parameters: convertSchema(d.parameters),
    },
  }));
}
