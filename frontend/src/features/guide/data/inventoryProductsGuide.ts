import { GuideCategory } from '../types';

export const inventoryProductsGuide: GuideCategory = {
  id: 'inventory-products',
  title: 'Sản phẩm, Nguyên liệu & Quản lý Kho',
  shortTitle: 'Sản phẩm & Kho',
  badge: 'Kho & Hàng hoá',
  description:
    'Hướng dẫn quản lý danh mục sản phẩm, nhà cung cấp, nguyên vật liệu, nhập kho và kiểm kê tồn kho hằng ngày.',
  topics: [
    {
      id: 'manage-products-categories',
      title: 'Thêm Sản phẩm, Danh mục & Giá vốn',
      summary:
        'Cấu hình tên sản phẩm, mã SKU, đơn vị tính, giá bán chuẩn, giá vốn sản xuất và mức VAT.',
      tags: ['sản phẩm', 'danh mục', 'SKU', 'giá vốn', 'giá bán'],
      quickLinks: [
        { label: 'Mở Danh sách Sản phẩm', to: '/catalog/products' },
        { label: 'Mở Danh sách Danh mục', to: '/catalog/categories' },
      ],
      steps: [
        {
          title: 'Tạo Danh mục sản phẩm (nếu có nhóm mới)',
          description:
            'Vào DATA SẢN PHẨM → DANH SÁCH DANH MỤC (/catalog/categories) để tạo các nhóm (VD: Trà sữa 330ml, Trà trái cây 1000ml, Cà phê...).',
        },
        {
          title: 'Thêm Sản phẩm mới',
          description:
            'Vào DATA SẢN PHẨM → DANH SÁCH SẢN PHẨM (/catalog/products) → bấm "Thêm mới".',
          subSteps: [
            'Nhập Mã SKU, Tên sản phẩm, Đơn vị tính (Chai/Thùng/Hộp) và chọn Danh mục.',
            'Nhập Giá bán mặc định và Giá vốn sản xuất (dùng để tự tính Lãi/Lỗ trên Báo cáo Tháng).',
          ],
        },
      ],
    },
    {
      id: 'suppliers-materials',
      title: 'Quản lý Nhà cung cấp & Nguyên vật liệu',
      summary:
        'Khai báo nhà cung cấp đầu vào và danh mục nguyên vật liệu (trà, sữa, chai nhựa, tem nhãn...) để phục vụ nhập kho.',
      tags: ['nhà cung cấp', 'nguyên vật liệu', 'NVL', 'BOM'],
      quickLinks: [
        { label: 'Mở Danh sách Nhà cung cấp', to: '/catalog/suppliers' },
        { label: 'Mở Danh sách Nguyên vật liệu', to: '/materials/list' },
      ],
      steps: [
        {
          title: 'Tạo Nhà cung cấp',
          description:
            'Vào QL NHÀ CUNG CẤP → DANH SÁCH NHÀ CUNG CẤP (/catalog/suppliers) để lưu thông tin đơn vị cung cấp nguyên liệu và bao bì.',
        },
        {
          title: 'Tạo Danh sách Nguyên vật liệu',
          description:
            'Vào QL NHÀ CUNG CẤP → DANH SÁCH NGUYÊN VẬT LIỆU (/materials/list) để khai báo từng loại nguyên liệu, đơn vị tính và định mức tồn kho tối thiểu.',
        },
      ],
    },
    {
      id: 'inventory-operations',
      title: 'Nhập hàng, Kiểm kê hằng ngày & Báo cáo tồn kho',
      summary:
        'Theo dõi tồn kho tức thời, ghi nhận phiếu nhập nguyên liệu và chốt kiểm kê cuối ngày.',
      tags: ['kho', 'nhập hàng', 'tồn kho', 'kiểm kê', 'hao hụt'],
      quickLinks: [
        { label: 'Mở Tồn kho tức thời', to: '/inventory/overview' },
        { label: 'Mở Nhập hàng', to: '/inventory/purchases' },
        { label: 'Mở Sản xuất & Kiểm kê', to: '/inventory/stocktake' },
        { label: 'Mở Báo cáo tồn kho', to: '/inventory/report' },
      ],
      steps: [
        {
          title: 'Ghi nhận Nhập hàng (/inventory/purchases)',
          description:
            'Khi nhập nguyên liệu/bao bì từ nhà cung cấp, vào QL KHO → NHẬP HÀNG → tạo phiếu nhập, chọn nhà cung cấp, mặt hàng, số lượng và đơn giá nhập.',
        },
        {
          title: 'Sản xuất & Kiểm kê cuối ngày (/inventory/stocktake)',
          description:
            'Cuối ngày nhập số lượng thành phẩm sản xuất thực tế và tồn kho kiểm đếm để hệ thống ghi nhận chênh lệch / hao hụt (nếu có).',
        },
        {
          title: 'Xem Tồn kho tức thời & Báo cáo tồn kho',
          description:
            'Mở Tồn kho tức thời (/inventory/overview) để kiểm tra nhanh mặt hàng sắp hết; mở Báo cáo tồn kho (/inventory/report) để xem nhập – xuất – tồn theo kỳ.',
        },
      ],
    },
  ],
};
