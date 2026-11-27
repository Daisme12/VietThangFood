import React from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  InboxOutlined,
  AuditOutlined,
  BarChartOutlined,
  DashboardOutlined,
  FireOutlined,
} from '@ant-design/icons';

const INVENTORY_TABS: Array<{
  to: string;
  label: string;
  icon: React.ReactNode;
  activeColorClass: string;
}> = [
  {
    to: '/inventory/purchases',
    label: 'Nhập hàng',
    icon: <InboxOutlined />,
    activeColorClass: 'text-emerald-600',
  },
  {
    to: '/inventory/production-receipts',
    label: 'Phiếu Sản Xuất',
    icon: <FireOutlined />,
    activeColorClass: 'text-orange-600',
  },
  {
    to: '/inventory/stocktake',
    label: 'Sản xuất & Kiểm kê',
    icon: <AuditOutlined />,
    activeColorClass: 'text-amber-600',
  },
  {
    to: '/inventory/report',
    label: 'Báo cáo tồn kho',
    icon: <BarChartOutlined />,
    activeColorClass: 'text-blue-600',
  },
  {
    to: '/inventory/overview',
    label: 'Tồn kho tức thời',
    icon: <DashboardOutlined />,
    activeColorClass: 'text-indigo-600',
  },
];

export const InventoryModuleView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const currentTabTitle =
    INVENTORY_TABS.find((t) => location.pathname.startsWith(t.to))?.label ||
    'Quản lý kho';

  const isPurchaseAdd =
    location.pathname.includes('/purchases/add') ||
    location.pathname.includes('/purchases/create');
  const isPurchaseEdit = location.pathname.includes('/purchases/edit');

  return (
    <div className="space-y-4 pb-16">
      {/* HÀNG 1: Breadcrumb + Thanh chuyển đổi tab đồng bộ với trang QL Phiếu hàng */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print-hidden">
        <div className="flex items-center gap-2 text-xs">
          <span
            onClick={() => navigate('/')}
            className="text-blue-600 font-semibold cursor-pointer hover:underline"
          >
            Home
          </span>
          <span className="text-slate-400">/</span>
          <span className="font-extrabold text-slate-800 tracking-wide uppercase">
            QL KHO
          </span>
          <span className="text-slate-300">•</span>
          <span
            onClick={() => (isPurchaseAdd || isPurchaseEdit) && navigate('/inventory/purchases')}
            className={`font-semibold ${
              isPurchaseAdd || isPurchaseEdit
                ? 'text-blue-600 cursor-pointer hover:underline'
                : 'text-slate-600'
            }`}
          >
            {currentTabTitle}
          </span>
          {isPurchaseAdd && (
            <>
              <span className="text-slate-300">/</span>
              <span className="font-bold text-slate-800 uppercase">Tạo phiếu nhập</span>
            </>
          )}
          {isPurchaseEdit && (
            <>
              <span className="text-slate-300">/</span>
              <span className="font-bold text-slate-800 uppercase">Chỉnh sửa phiếu</span>
            </>
          )}
        </div>

        {/* Thanh chuyển đổi giữa các màn hình Kho (Pill Tabs giống QL Phiếu hàng) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center bg-slate-200/80 p-1 rounded-xl text-xs font-bold border border-slate-300/60 gap-0.5">
            {INVENTORY_TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-900 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={isActive ? tab.activeColorClass : 'text-slate-500'}>
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      </div>

      {/* Render Route con tương ứng */}
      <Outlet />
    </div>
  );
};
