import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';

interface Tab {
  to: string;
  label: string;
}

export const makeModuleView = (crumb: string, tabs: Tab[]): React.FC => {
  const View: React.FC = () => (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-blue-600 font-semibold">Home</span>
          <span className="text-slate-400">/</span>
          <span className="font-extrabold text-slate-800 tracking-wide uppercase">{crumb}</span>
        </div>
        <div className="flex items-center bg-slate-200/80 p-1 rounded-xl text-xs font-bold border border-slate-300/60 gap-0.5">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              className={({ isActive }) =>
                `px-3.5 py-1.5 rounded-lg transition whitespace-nowrap ${
                  isActive ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              {t.label}
            </NavLink>
          ))}
        </div>
      </div>
      <Outlet />
    </div>
  );
  return View;
};

export const CustomersModuleView = makeModuleView('QL KHÁCH HÀNG & GIAO VẬN', [
  { to: '/customers/list', label: 'Khách hàng' },
  { to: '/customers/locations', label: 'Điểm giao hàng' },
  { to: '/customers/regions', label: 'Khu vực' },
  { to: '/customers/shippers', label: 'Đơn vị Ship' },
]);

export const ProductionModuleView = makeModuleView('KẾ HOẠCH SẢN XUẤT', [
  { to: '/kitchen/production', label: 'Tổng bếp sản xuất' },
  { to: '/kitchen/batch', label: 'Quy đổi Mẻ sản xuất' },
]);

export const MaterialsModuleView = makeModuleView('QL NHÀ CUNG CẤP', [
  { to: '/catalog/suppliers', label: 'Danh sách nhà cung cấp' },
  { to: '/materials/list', label: 'Danh sách nguyên vật liệu' },
]);
