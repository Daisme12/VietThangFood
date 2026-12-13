import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { LoginPage } from '../features/auth/LoginPage';
import { useAuthStore } from '../stores/useAuthStore';
import { ShowcaseLayout } from '../showcase/components/ShowcaseLayout';
import {
  ShowcaseHomeElement,
  showcasePublicRoutes,
} from '../showcase/showcaseRoutes';

// Lazy-load toàn bộ các trang chức năng để giảm ~70% dung lượng tải ban đầu
const DeliverySlipListPage = lazy(() =>
  import('../features/orders/components/DeliverySlipListPage').then((m) => ({ default: m.DeliverySlipListPage })),
);
const OrderAddPage = lazy(() =>
  import('../features/orders/components/OrderAddPage').then((m) => ({ default: m.OrderAddPage })),
);
const AiOrderImportPage = lazy(() =>
  import('../features/orders/components/AiOrderImportModal').then((m) => ({ default: m.AiOrderImportPage })),
);
const PxkSlipScanPage = lazy(() =>
  import('../features/orders/components/PxkSlipScanPage').then((m) => ({ default: m.PxkSlipScanPage })),
);
const InventoryModuleView = lazy(() =>
  import('../features/inventory/components/InventoryModuleView').then((m) => ({ default: m.InventoryModuleView })),
);
const PurchaseReceiptPage = lazy(() =>
  import('../features/inventory/components/PurchaseReceiptPage').then((m) => ({ default: m.PurchaseReceiptPage })),
);
const PurchaseReceiptAddPage = lazy(() =>
  import('../features/inventory/components/PurchaseReceiptAddPage').then((m) => ({ default: m.PurchaseReceiptAddPage })),
);
const ProductionReceiptPage = lazy(() =>
  import('../features/inventory/components/ProductionReceiptPage').then((m) => ({ default: m.ProductionReceiptPage })),
);
const DailyStocktakePage = lazy(() =>
  import('../features/inventory/components/DailyStocktakePage').then((m) => ({ default: m.DailyStocktakePage })),
);
const InventoryReportPage = lazy(() =>
  import('../features/inventory/components/InventoryReportPage').then((m) => ({ default: m.InventoryReportPage })),
);
const InventoryOverview = lazy(() =>
  import('../features/inventory/components/InventoryOverview').then((m) => ({ default: m.InventoryOverview })),
);
const ReportsModuleView = lazy(() =>
  import('../features/reports/components/ReportsModuleView').then((m) => ({ default: m.ReportsModuleView })),
);
const RevenueReportPage = lazy(() =>
  import('../features/reports/components/RevenueReportPage').then((m) => ({ default: m.RevenueReportPage })),
);
const CustomerDebtReportPage = lazy(() =>
  import('../features/reports/components/CustomerDebtReportPage').then((m) => ({ default: m.CustomerDebtReportPage })),
);
const MonthlyFinancialReportPage = lazy(() =>
  import('../features/reports/components/MonthlyFinancialReportPage').then((m) => ({ default: m.MonthlyFinancialReportPage })),
);
const CompanyConfigPage = lazy(() =>
  import('../features/settings/components/CompanyConfigPage').then((m) => ({ default: m.CompanyConfigPage })),
);
const VatConfigPage = lazy(() =>
  import('../features/settings/components/VatConfigPage').then((m) => ({ default: m.VatConfigPage })),
);
const KitchenProductionPage = lazy(() =>
  import('../features/kitchen/KitchenProductionPage').then((m) => ({ default: m.KitchenProductionPage })),
);
const KitchenBatchConversionPage = lazy(() =>
  import('../features/kitchen/KitchenBatchConversionPage').then((m) => ({ default: m.KitchenBatchConversionPage })),
);
const CatalogModuleView = lazy(() =>
  import('../features/catalog/CatalogModuleView').then((m) => ({ default: m.CatalogModuleView })),
);
const ProductListPage = lazy(() =>
  import('../features/catalog/ProductListPage').then((m) => ({ default: m.ProductListPage })),
);
const CategoryListPage = lazy(() =>
  import('../features/catalog/CategoryListPage').then((m) => ({ default: m.CategoryListPage })),
);
const SupplierListPage = lazy(() =>
  import('../features/catalog/SupplierListPage').then((m) => ({ default: m.SupplierListPage })),
);
const CustomersModuleView = lazy(() =>
  import('../features/catalog/moduleViews').then((m) => ({ default: m.CustomersModuleView })),
);
const MaterialsModuleView = lazy(() =>
  import('../features/catalog/moduleViews').then((m) => ({ default: m.MaterialsModuleView })),
);
const ProductionModuleView = lazy(() =>
  import('../features/catalog/moduleViews').then((m) => ({ default: m.ProductionModuleView })),
);
const CustomerListPage = lazy(() =>
  import('../features/catalog/CustomerPages').then((m) => ({ default: m.CustomerListPage })),
);
const LocationListPage = lazy(() =>
  import('../features/catalog/CustomerPages').then((m) => ({ default: m.LocationListPage })),
);
const RegionListPage = lazy(() =>
  import('../features/catalog/RegionListPage').then((m) => ({ default: m.RegionListPage })),
);
const RegionPriceListPage = lazy(() =>
  import('../features/catalog/RegionPriceListPage').then((m) => ({ default: m.RegionPriceListPage })),
);
const ShipperListPage = lazy(() =>
  import('../features/catalog/ShipperListPage').then((m) => ({ default: m.ShipperListPage })),
);
const MaterialListPage = lazy(() =>
  import('../features/catalog/MaterialBomPages').then((m) => ({ default: m.MaterialListPage })),
);
const BomListPage = lazy(() =>
  import('../features/catalog/MaterialBomPages').then((m) => ({ default: m.BomListPage })),
);
const UserListPage = lazy(() =>
  import('../features/catalog/UserListPage').then((m) => ({ default: m.UserListPage })),
);
const ProductionRecordPage = lazy(() =>
  import('../features/catalog/ProductionRecordPage').then((m) => ({ default: m.ProductionRecordPage })),
);
const UserGuidePage = lazy(() =>
  import('../features/guide/UserGuidePage').then((m) => ({ default: m.UserGuidePage })),
);

const PageLoader: React.FC = () => (
  <div className="flex items-center justify-center min-h-[45vh] text-xs font-bold text-slate-400">
    Đang tải trang...
  </div>
);

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = useAuthStore((s) => s.user);
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const GuestOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = useAuthStore((s) => s.user);
  if (user) {
    return <Navigate to="/orders/list" replace />;
  }
  return <>{children}</>;
};

/**
 * Trang gốc "/":
 * - Chưa đăng nhập: hiển thị thẳng Website giới thiệu thương hiệu (public, không cần login)
 * - Đã đăng nhập: tự chuyển thẳng vào Admin ERP (/orders/list) như mặc định
 */
const RootEntry: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  if (user) {
    return <Navigate to="/orders/list" replace />;
  }
  return <ShowcaseLayout />;
};

export const AppRouter: React.FC = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
      {/* Trang gốc thông minh: chưa đăng nhập -> Trang chủ giới thiệu; đã đăng nhập -> Admin ERP */}
      <Route path="/" element={<RootEntry />}>
        <Route index element={<ShowcaseHomeElement />} />
      </Route>

      {/* Bộ trang Website giới thiệu thương hiệu (tĩnh, tách riêng tại src/showcase, không cần đăng nhập) */}
      {showcasePublicRoutes}

      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        {/* Mặc định chuyển thẳng sang Danh sách phiếu hàng */}
        <Route path="dashboard" element={<Navigate to="/orders/list" replace />} />

        {/* Phân hệ Đơn hàng: Gộp thẳng về trang Danh sách đơn hàng (Không cần trang duyệt đơn) */}
        <Route path="orders">
          <Route index element={<DeliverySlipListPage />} />
          <Route path="list" element={<DeliverySlipListPage />} />
          <Route path="approval" element={<Navigate to="/orders/list" replace />} />
          <Route path="pending" element={<Navigate to="/orders/list" replace />} />

          {/* Tạo & Sửa đơn hàng */}
          <Route path="add" element={<OrderAddPage />} />
          <Route path="create" element={<OrderAddPage />} />
          <Route path="edit/:id" element={<OrderAddPage />} />
          <Route path="ai-import" element={<AiOrderImportPage />} />
          <Route path="pxk-scan" element={<PxkSlipScanPage />} />
        </Route>
        <Route path="order/add" element={<Navigate to="/orders/add" replace />} />
        <Route path="order/create" element={<Navigate to="/orders/add" replace />} />
        <Route path="order/edit/:id" element={<OrderAddPage />} />

        {/* Phân hệ Tổng Bếp Sản Xuất & Quy Đổi Mẻ Sản Xuất */}
        <Route path="kitchen">
          <Route index element={<KitchenProductionPage />} />
          <Route path="production" element={<KitchenProductionPage />} />
          <Route path="batch" element={<KitchenBatchConversionPage />} />
          <Route path="batch-conversion" element={<KitchenBatchConversionPage />} />
        </Route>
        <Route path="orders/kitchen" element={<Navigate to="/kitchen/production" replace />} />
        <Route path="orders/kitchen-production" element={<Navigate to="/kitchen/production" replace />} />
        <Route path="production/overview" element={<Navigate to="/kitchen/production" replace />} />

        {/* Phân hệ Kho (Trang 11, 12, 13, 14) */}
        <Route path="inventory" element={<InventoryModuleView />}>
          <Route index element={<Navigate to="purchases" replace />} />
          <Route path="purchases" element={<PurchaseReceiptPage />} />
          <Route path="purchases/add" element={<PurchaseReceiptAddPage />} />
          <Route path="purchases/create" element={<PurchaseReceiptAddPage />} />
          <Route path="purchases/edit/:code" element={<PurchaseReceiptAddPage />} />
          <Route path="production-receipts" element={<ProductionReceiptPage />} />
          <Route path="stocktake" element={<DailyStocktakePage />} />
          <Route path="waste-loss" element={<Navigate to="/inventory/report" replace />} />
          <Route path="report" element={<InventoryReportPage />} />
          <Route path="overview" element={<InventoryOverview />} />
        </Route>

        {/* Phân hệ Hàng hoá: Danh sách sản phẩm & Danh sách danh mục */}
        <Route path="catalog" element={<CatalogModuleView />}>
          <Route index element={<Navigate to="products" replace />} />
          <Route path="products" element={<ProductListPage />} />
          <Route path="products/add" element={<Navigate to="/catalog/products?action=create" replace />} />
          <Route path="categories" element={<CategoryListPage />} />
          <Route path="categories/add" element={<Navigate to="/catalog/categories?action=create" replace />} />
          <Route path="materials" element={<Navigate to="/materials/list" replace />} />
          <Route path="materials/add" element={<Navigate to="/materials/list?action=create" replace />} />
        </Route>

        {/* Phân hệ Nhà cung cấp & Nguyên vật liệu */}
        <Route path="catalog" element={<MaterialsModuleView />}>
          <Route path="suppliers" element={<SupplierListPage />} />
          <Route path="suppliers/add" element={<Navigate to="/catalog/suppliers?action=create" replace />} />
        </Route>
        <Route path="suppliers" element={<Navigate to="/catalog/suppliers" replace />} />

        {/* Khách hàng & Giao vận: Khách hàng, Điểm giao hàng, Khu vực, Đơn vị Ship */}
        <Route path="customers" element={<CustomersModuleView />}>
          <Route index element={<Navigate to="list" replace />} />
          <Route path="list" element={<CustomerListPage />} />
          <Route path="list/add" element={<Navigate to="/customers/list?action=create" replace />} />
          <Route path="locations" element={<LocationListPage />} />
          <Route path="locations/add" element={<Navigate to="/customers/locations?action=create" replace />} />
          <Route path="regions" element={<RegionListPage />} />
          <Route path="regions/:regionId/prices" element={<RegionPriceListPage />} />
          <Route path="regions/add" element={<Navigate to="/customers/regions?action=create" replace />} />
          <Route path="shippers" element={<ShipperListPage />} />
          <Route path="shippers/add" element={<Navigate to="/customers/shippers?action=create" replace />} />
        </Route>

        {/* Nguyên vật liệu */}
        <Route path="materials" element={<MaterialsModuleView />}>
          <Route index element={<Navigate to="list" replace />} />
          <Route path="list" element={<MaterialListPage />} />
        </Route>

        {/* Ghi nhận sản xuất & BOM */}
        <Route path="production" element={<ProductionModuleView />}>
          <Route index element={<Navigate to="record" replace />} />
          <Route path="record" element={<ProductionRecordPage />} />
          <Route path="bom" element={<BomListPage />} />
          <Route path="safety-stock" element={<Navigate to="/kitchen/production" replace />} />
        </Route>

        {/* Phân hệ Báo cáo Doanh thu, Lãi/Lỗ & Báo cáo Tháng */}
        <Route path="reports" element={<ReportsModuleView />}>
          <Route index element={<Navigate to="revenue" replace />} />
          <Route path="revenue" element={<RevenueReportPage />} />
          <Route path="debts" element={<CustomerDebtReportPage />} />
          <Route path="monthly" element={<MonthlyFinancialReportPage />} />
        </Route>

        {/* Cấu hình hệ thống & Đơn vị giao hàng */}
        <Route path="settings">
          <Route index element={<Navigate to="config" replace />} />
          <Route path="config" element={<CompanyConfigPage />} />
          <Route path="vat" element={<VatConfigPage />} />
          <Route path="categories" element={<CompanyConfigPage />} />
          <Route path="users" element={<UserListPage />} />
          <Route path="guide" element={<UserGuidePage />} />
        </Route>

        {/* Hướng dẫn sử dụng hệ thống */}
        <Route path="guide" element={<UserGuidePage />} />

        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      </Routes>
    </Suspense>
  );
};
