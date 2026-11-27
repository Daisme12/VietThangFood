import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
  { to: '/catalog/products', label: 'Danh sách sản phẩm' },
  { to: '/catalog/categories', label: 'Danh sách danh mục' },
];

export const CatalogModuleView: React.FC = () => (
  <div className="space-y-4 pb-16">
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <div className="flex items-center gap-2 text-xs">
        <span className="text-blue-600 font-semibold">Home</span>
        <span className="text-slate-400">/</span>
        <span className="font-extrabold text-slate-800 tracking-wide uppercase">DATA SẢN PHẨM</span>
      </div>
      <div className="flex items-center bg-slate-200/80 p-1 rounded-xl text-xs font-bold border border-slate-300/60 gap-0.5">
        {TABS.map((t) => (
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
