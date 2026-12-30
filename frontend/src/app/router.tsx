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

const CHUNK_RELOAD_KEY = 'vietthang_chunk_reload_at';

function tryReloadForStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < 15_000) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
  return true;
}

/**
 * Bọc React.lazy cho named export:
 * - Khi tab cũ gọi file chunk hash đã bị thay sau đợt deploy mới, Vite `vite:preloadError`
 *   có thể resolve `undefined` trước khi trình duyệt kịp reload.
 * - Tránh lỗi `Cannot read properties of undefined (reading '...')` bằng cách reload sạch
 *   và giữ Suspense chờ trang tải lại.
 */
function lazyNamed<T extends Record<string, any>, K extends keyof T>(
  importer: () => Promise<T | undefined>,
  exportName: K,
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (mod && mod[exportName]) {
        return { default: mod[exportName] };
      }
      if (tryReloadForStaleChunk()) {
        return new Promise<{ default: T[K] }>(() => {});
      }
      throw new Error(
        `Không thể tải module "${String(exportName)}" do phiên bản mới vừa được cập nhật. Vui lòng tải lại trang (F5).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
          msg,
        ) &&
        tryReloadForStaleChunk()
      ) {
        return new Promise<{ default: T[K] }>(() => {});
      }
      throw err;
    }
  });
}

// Lazy-load toàn bộ các trang chức năng để giảm ~70% dung lượng tải ban đầu
const DeliverySlipListPage = lazyNamed(
  () => import('../features/orders/components/DeliverySlipListPage'),
  'DeliverySlipListPage',
);
const OrderAddPage = lazyNamed(
  () => import('../features/orders/components/OrderAddPage'),
  'OrderAddPage',
);
const AiOrderImportPage = lazyNamed(
  () => import('../features/orders/components/AiOrderImportModal'),
  'AiOrderImportPage',
);
const PxkSlipScanPage = lazyNamed(
  () => import('../features/orders/components/PxkSlipScanPage'),
  'PxkSlipScanPage',
);
const ZaloOrderApprovalPage = lazyNamed(
  () => import('../features/orders/components/ZaloOrderApprovalPage'),
  'ZaloOrderApprovalPage',
);
const InventoryModuleView = lazyNamed(
  () => import('../features/inventory/components/InventoryModuleView'),
  'InventoryModuleView',
);
const PurchaseReceiptPage = lazyNamed(
  () => import('../features/inventory/components/PurchaseReceiptPage'),
  'PurchaseReceiptPage',
);
const PurchaseReceiptAddPage = lazyNamed(
  () => import('../features/inventory/components/PurchaseReceiptAddPage'),
  'PurchaseReceiptAddPage',
);
const ProductionReceiptPage = lazyNamed(
  () => import('../features/inventory/components/ProductionReceiptPage'),
  'ProductionReceiptPage',
);
const DailyStocktakePage = lazyNamed(
  () => import('../features/inventory/components/DailyStocktakePage'),
  'DailyStocktakePage',
);
const InventoryReportPage = lazyNamed(
  () => import('../features/inventory/components/InventoryReportPage'),
  'InventoryReportPage',
);
const InventoryOverview = lazyNamed(
  () => import('../features/inventory/components/InventoryOverview'),
  'InventoryOverview',
);
const ReportsModuleView = lazyNamed(
  () => import('../features/reports/components/ReportsModuleView'),
  'ReportsModuleView',
);
const RevenueReportPage = lazyNamed(
  () => import('../features/reports/components/RevenueReportPage'),
  'RevenueReportPage',
);
const CustomerDebtReportPage = lazyNamed(
  () => import('../features/reports/components/CustomerDebtReportPage'),
  'CustomerDebtReportPage',
);
const MonthlyFinancialReportPage = lazyNamed(
  () => import('../features/reports/components/MonthlyFinancialReportPage'),
  'MonthlyFinancialReportPage',
);
const CompanyConfigPage = lazyNamed(
  () => import('../features/settings/components/CompanyConfigPage'),
  'CompanyConfigPage',
);
const VatConfigPage = lazyNamed(
  () => import('../features/settings/components/VatConfigPage'),
  'VatConfigPage',
);
const KitchenProductionPage = lazyNamed(
  () => import('../features/kitchen/KitchenProductionPage'),
  'KitchenProductionPage',
);
const KitchenBatchConversionPage = lazyNamed(
  () => import('../features/kitchen/KitchenBatchConversionPage'),
  'KitchenBatchConversionPage',
);
const CatalogModuleView = lazyNamed(
  () => import('../features/catalog/CatalogModuleView'),
  'CatalogModuleView',
);
const ProductListPage = lazyNamed(
  () => import('../features/catalog/ProductListPage'),
  'ProductListPage',
);
const CategoryListPage = lazyNamed(
  () => import('../features/catalog/CategoryListPage'),
  'CategoryListPage',
);
const SupplierListPage = lazyNamed(
  () => import('../features/catalog/SupplierListPage'),
  'SupplierListPage',
);
const CustomersModuleView = lazyNamed(
  () => import('../features/catalog/moduleViews'),
  'CustomersModuleView',
);
const MaterialsModuleView = lazyNamed(
  () => import('../features/catalog/moduleViews'),
  'MaterialsModuleView',
);
const ProductionModuleView = lazyNamed(
  () => import('../features/catalog/moduleViews'),
  'ProductionModuleView',
);
const CustomerListPage = lazyNamed(
  () => import('../features/catalog/CustomerPages'),
  'CustomerListPage',
);
const LocationListPage = lazyNamed(
  () => import('../features/catalog/CustomerPages'),
  'LocationListPage',
);
const RegionListPage = lazyNamed(
  () => import('../features/catalog/RegionListPage'),
  'RegionListPage',
);
const RegionPriceListPage = lazyNamed(
  () => import('../features/catalog/RegionPriceListPage'),
  'RegionPriceListPage',
);
const ShipperListPage = lazyNamed(
  () => import('../features/catalog/ShipperListPage'),
  'ShipperListPage',
);
const MaterialListPage = lazyNamed(
  () => import('../features/catalog/MaterialBomPages'),
  'MaterialListPage',
);
const BomListPage = lazyNamed(
  () => import('../features/catalog/MaterialBomPages'),
  'BomListPage',
);
const UserListPage = lazyNamed(
  () => import('../features/catalog/UserListPage'),
  'UserListPage',
);
const ProductionRecordPage = lazyNamed(
  () => import('../features/catalog/ProductionRecordPage'),
  'ProductionRecordPage',
);
const UserGuidePage = lazyNamed(
  () => import('../features/guide/UserGuidePage'),
  'UserGuidePage',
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
          <Route path="zalo-approval" element={<ZaloOrderApprovalPage />} />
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
