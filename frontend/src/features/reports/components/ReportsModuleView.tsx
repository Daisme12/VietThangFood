import React from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LineChartOutlined,
  AccountBookOutlined,
  CalendarOutlined,
} from '@ant-design/icons';

const REPORT_TABS = [
  {
    to: '/reports/revenue',
    label: 'Báo cáo Doanh thu',
    icon: <LineChartOutlined />,
    activeColorClass: 'text-emerald-600',
  },
  {
    to: '/reports/debts',
    label: 'Báo cáo Lãi / Lỗ',
    icon: <AccountBookOutlined />,
    activeColorClass: 'text-blue-600',
  },
  {
    to: '/reports/monthly',
    label: 'Báo cáo Tháng',
    icon: <CalendarOutlined />,
    activeColorClass: 'text-amber-600',
  },
];

export const ReportsModuleView: React.FC = () => {
  const location = useLocation();
  const currentTabTitle =
    REPORT_TABS.find((t) => location.pathname.startsWith(t.to))?.label ||
    'Báo cáo';

  return (
    <div className="space-y-4 pb-16">
      {/* HÀNG 1: Breadcrumb + Thanh chuyển đổi tab đồng bộ với các phân hệ khác */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print-hidden">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-blue-600 font-semibold">Home</span>
          <span className="text-slate-400">/</span>
          <span className="font-extrabold text-slate-800 tracking-wide uppercase">
            BÁO CÁO
          </span>
          <span className="text-slate-300">•</span>
          <span className="font-semibold text-slate-600">{currentTabTitle}</span>
        </div>

        {/* Thanh chuyển đổi giữa các màn hình Báo cáo (Segmented Pill Tabs) */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center bg-slate-200/80 p-1 rounded-xl text-xs font-bold border border-slate-300/60 gap-0.5">
            {REPORT_TABS.map((tab) => (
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
