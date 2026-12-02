import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { DeliverySlipListPage } from '../features/orders/components/DeliverySlipListPage';
import { OrderAddPage } from '../features/orders/components/OrderAddPage';
import { AiOrderImportPage, OcrExcelOrderImportPage } from '../features/orders/components/AiOrderImportModal';
import { InventoryModuleView } from '../features/inventory/components/InventoryModuleView';
import { PurchaseReceiptPage } from '../features/inventory/components/PurchaseReceiptPage';
import { PurchaseReceiptAddPage } from '../features/inventory/components/PurchaseReceiptAddPage';
import { ProductionReceiptPage } from '../features/inventory/components/ProductionReceiptPage';
import { DailyStocktakePage } from '../features/inventory/components/DailyStocktakePage';
import { InventoryReportPage } from '../features/inventory/components/InventoryReportPage';
import { InventoryOverview } from '../features/inventory/components/InventoryOverview';
import { ReportsModuleView } from '../features/reports/components/ReportsModuleView';
import { RevenueReportPage } from '../features/reports/components/RevenueReportPage';
import { CustomerDebtReportPage } from '../features/reports/components/CustomerDebtReportPage';
import { MonthlyFinancialReportPage } from '../features/reports/components/MonthlyFinancialReportPage';
import { CompanyConfigPage } from '../features/settings/components/CompanyConfigPage';
import { VatConfigPage } from '../features/settings/components/VatConfigPage';
import { KitchenProductionPage } from '../features/kitchen/KitchenProductionPage';
import { KitchenBatchConversionPage } from '../features/kitchen/KitchenBatchConversionPage';
import { CatalogModuleView } from '../features/catalog/CatalogModuleView';
import { ProductListPage } from '../features/catalog/ProductListPage';
import { CategoryListPage } from '../features/catalog/CategoryListPage';
import { SupplierListPage } from '../features/catalog/SupplierListPage';
import {
  CustomersModuleView,
  MaterialsModuleView,
  ProductionModuleView,
} from '../features/catalog/moduleViews';
import { CustomerListPage, LocationListPage } from '../features/catalog/CustomerPages';
import { RegionListPage } from '../features/catalog/RegionListPage';
import { RegionPriceListPage } from '../features/catalog/RegionPriceListPage';
import { ShipperListPage } from '../features/catalog/ShipperListPage';
import { MaterialListPage, BomListPage } from '../features/catalog/MaterialBomPages';
import { UserListPage } from '../features/catalog/UserListPage';
import { ProductionRecordPage } from '../features/catalog/ProductionRecordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { useAuthStore } from '../stores/useAuthStore';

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

export const AppRouter: React.FC = () => {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        {/* Mặc định chuyển thẳng sang Danh sách phiếu hàng */}
        <Route index element={<Navigate to="/orders/list" replace />} />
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
          <Route path="ocr-import" element={<OcrExcelOrderImportPage />} />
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
        </Route>

        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
};
