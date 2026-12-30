import React, { useState, useRef, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { notification, Tooltip } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/useAuthStore';
import { bindGlobalNotifyApi, showNotify } from '../../lib/notify';
import {
  KITCHEN_PRODUCTION_EVENT,
  syncOrdersFromBackend,
} from '../../lib/kitchenProductionStore';
import { NETWORK_LOADING_EVENT } from '../../lib/httpClient';
import {
  subscribeRealtimeChanges,
  SseDataChangedPayload,
} from '../../lib/realtimeClient';
import {
  OrderedListOutlined,
  LineChartOutlined,
  TeamOutlined,
  ShoppingOutlined,
  PlusCircleOutlined,
  ThunderboltOutlined,
  MessageOutlined,
  ScanOutlined,
  InboxOutlined,
  AuditOutlined,
  BarChartOutlined,
  SearchOutlined,
  CalendarOutlined,
  AppstoreOutlined,
  TagsOutlined,
  BarsOutlined,
  DollarOutlined,
  ShopOutlined,
  BankOutlined,
  TagOutlined,
  PieChartOutlined,
  AccountBookOutlined,
  SettingOutlined,
  ToolOutlined,
  UserSwitchOutlined,
  LogoutOutlined,
  GlobalOutlined,
  RightOutlined,
  UnorderedListOutlined,
  EnvironmentOutlined,
  ContactsOutlined,
  FireOutlined,
  ReloadOutlined,
  CompassOutlined,
  CarOutlined,
  LoadingOutlined,
  SyncOutlined,
  BugOutlined,
  BookOutlined,
} from '@ant-design/icons';
import {
  ERROR_LOG_UPDATED_EVENT,
  getUnreadErrorCount,
  initGlobalErrorLogger,
} from '../../lib/errorLogger';
import { ErrorReportModal } from './ErrorReportModal';

export interface AppShellProps {
  children?: React.ReactNode;
}

interface SubMenuItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

interface MainMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  items?: SubMenuItem[];
}

const MENU_DATA: MainMenuItem[] = [
  {
    id: 'reports',
    label: 'BÁO CÁO',
    icon: <PieChartOutlined />,
    items: [
      { label: 'BÁO CÁO DOANH THU', to: '/reports/revenue', icon: <LineChartOutlined /> },
      { label: 'BÁO CÁO LÃI / LỖ', to: '/reports/debts', icon: <AccountBookOutlined /> },
      { label: 'BÁO CÁO THÁNG', to: '/reports/monthly', icon: <CalendarOutlined /> },
    ],
  },
  {
    id: 'orders',
    label: 'QL PHIẾU HÀNG',
    icon: <ShoppingOutlined />,
    items: [
      { label: 'DANH SÁCH', to: '/orders/list', icon: <UnorderedListOutlined /> },
      { label: 'TỔNG BẾP SẢN XUẤT', to: '/kitchen/production', icon: <FireOutlined /> },
      { label: 'TẠO PHIẾU GIAO HÀNG', to: '/orders/add', icon: <PlusCircleOutlined /> },
      { label: 'NHẬP ĐƠN AI', to: '/orders/ai-import', icon: <ThunderboltOutlined /> },
      { label: 'DUYỆT ĐƠN ZALO', to: '/orders/zalo-approval', icon: <MessageOutlined /> },
      { label: 'TẠO PXK TỪ ẢNH', to: '/orders/pxk-scan', icon: <ScanOutlined /> },
    ],
  },
  {
    id: 'inventory',
    label: 'QL KHO',
    icon: <InboxOutlined />,
    items: [
      { label: 'TỒN KHO TỨC THỜI', to: '/inventory/overview', icon: <SearchOutlined /> },
      { label: 'SẢN XUẤT & KIỂM KÊ', to: '/inventory/stocktake', icon: <AuditOutlined /> },
      { label: 'NHẬP HÀNG', to: '/inventory/purchases', icon: <ShoppingOutlined /> },
      { label: 'DS BẾP SX', to: '/inventory/production-receipts', icon: <FireOutlined /> },
      { label: 'BÁO CÁO TỒN KHO', to: '/inventory/report', icon: <BarChartOutlined /> },
    ],
  },
  {
    id: 'production',
    label: 'JOB DAYS',
    icon: <CalendarOutlined />,
    items: [
      { label: 'TỔNG BẾP SẢN XUẤT', to: '/kitchen/production', icon: <FireOutlined /> },
      { label: 'QUY ĐỔI MẺ SẢN XUẤT', to: '/kitchen/batch', icon: <AppstoreOutlined /> },
    ],
  },
  {
    id: 'products',
    label: 'DATA SẢN PHẨM',
    icon: <TagsOutlined />,
    items: [
      { label: 'DANH SÁCH SẢN PHẨM', to: '/catalog/products', icon: <BarsOutlined /> },
      { label: 'DANH SÁCH DANH MỤC', to: '/catalog/categories', icon: <DollarOutlined /> },
    ],
  },
  {
    id: 'customers',
    label: 'QL KHÁCH HÀNG',
    icon: <TeamOutlined />,
    items: [
      { label: 'DANH SÁCH KHÁCH HÀNG', to: '/customers/list', icon: <ContactsOutlined /> },
      { label: 'ĐIỂM GIAO HÀNG', to: '/customers/locations', icon: <EnvironmentOutlined /> },
      { label: 'KHU VỰC GIAO HÀNG', to: '/customers/regions', icon: <CompassOutlined /> },
      { label: 'ĐƠN VỊ SHIP / GIAO VẬN', to: '/customers/shippers', icon: <CarOutlined /> },
    ],
  },
  {
    id: 'suppliers',
    label: 'QL NHÀ CUNG CẤP',
    icon: <ShopOutlined />,
    items: [
      { label: 'DANH SÁCH NHÀ CUNG CẤP', to: '/catalog/suppliers', icon: <BankOutlined /> },
      { label: 'DANH SÁCH NGUYÊN VẬT LIỆU', to: '/materials/list', icon: <TagOutlined /> },
    ],
  },
  {
    id: 'system',
    label: 'HỆ THỐNG',
    icon: <SettingOutlined />,
    items: [
      { label: 'HƯỚNG DẪN SỬ DỤNG', to: '/guide', icon: <BookOutlined /> },
      { label: 'CẤU HÌNH XƯỞNG', to: '/settings/config', icon: <ToolOutlined /> },
      { label: 'CẤU HÌNH VAT', to: '/settings/vat', icon: <DollarOutlined /> },
      { label: 'NGƯỜI DÙNG & PHÂN QUYỀN', to: '/settings/users', icon: <UserSwitchOutlined /> },
    ],
  },
];

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const navigate = useNavigate();

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);
  const location = useLocation();
  const [notifyApi, notifyContextHolder] = notification.useNotification({
    placement: 'topRight',
    duration: 3,
    top: 16,
    maxCount: 3,
  });

  useEffect(() => {
    bindGlobalNotifyApi(notifyApi);
    return () => bindGlobalNotifyApi(null);
  }, [notifyApi]);

  // Trạng thái mở menu đa cấp
  const [menuOpen, setMenuOpen] = useState(false);
  // Mục đang hover ở Menu cấp 1
  const [hoveredCategory, setHoveredCategory] = useState<string>('reports');
  const menuContainerRef = useRef<HTMLDivElement>(null);

  // Xử lý làm mới dữ liệu toàn hệ thống & hiệu ứng Spin Load
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isNetworkLoading, setIsNetworkLoading] = useState(false);
  const [pendingRealtimeNotice, setPendingRealtimeNotice] =
    useState<SseDataChangedPayload | null>(null);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [unreadErrorCount, setUnreadErrorCount] = useState(() => getUnreadErrorCount());

  useEffect(() => {
    initGlobalErrorLogger();
    const syncUnread = () => setUnreadErrorCount(getUnreadErrorCount());
    window.addEventListener(ERROR_LOG_UPDATED_EVENT, syncUnread);
    return () => {
      window.removeEventListener(ERROR_LOG_UPDATED_EVENT, syncUnread);
    };
  }, []);

  useEffect(() => {
    const handleNetworkLoading = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ isLoading: boolean }>;
      setIsNetworkLoading(Boolean(customEvt.detail?.isLoading));
    };
    window.addEventListener(NETWORK_LOADING_EVENT, handleNetworkLoading);
    return () => {
      window.removeEventListener(NETWORK_LOADING_EVENT, handleNetworkLoading);
    };
  }, []);

  const executeSyncAllData = async (silent = false) => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries(),
        syncOrdersFromBackend(true),
      ]);
      window.dispatchEvent(new CustomEvent('vietthang_app_global_refresh'));
      window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
      setPendingRealtimeNotice(null);
      if (!silent) {
        showNotify('success', 'Đã làm mới dữ liệu mới nhất thành công!');
      }
    } catch (err) {
      console.error('[AppShell] Lỗi làm mới dữ liệu toàn hệ thống:', err);
      if (!silent) {
        showNotify('error', 'Có lỗi xảy ra khi làm mới dữ liệu!');
      }
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Kết nối SSE Realtime Push từ Backend
  useEffect(() => {
    const unsubscribe = subscribeRealtimeChanges((payload) => {
      const isEditingForm =
        location.pathname.includes('/add') ||
        location.pathname.includes('/edit') ||
        location.pathname.includes('/create');

      if (isEditingForm) {
        // Nếu đang nhập form, chỉ hiện banner nhắc người dùng bấm tải lại để không mất dữ liệu đang gõ
        setPendingRealtimeNotice(payload);
        showNotify('info', `${payload.message}. Bấm cập nhật để lấy dữ liệu mới!`);
      } else {
        // Nếu đang ở trang danh sách / báo cáo / bếp -> tự động tải lại & hiện thông báo
        void executeSyncAllData(true);
        showNotify('info', `🔄 ${payload.message}`);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const handleGlobalRefresh = () => {
    void executeSyncAllData(false);
  };

  // Đóng menu khi click bên ngoài
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen]);

  const activeMainItem = MENU_DATA.find((m) => m.id === hoveredCategory) || MENU_DATA[0];
  const showSpinIndicator = isNetworkLoading || isRefreshing;

  return (
    <div className="min-h-screen bg-[#f3f4f6] text-slate-900 font-sans">
      {notifyContextHolder}

      {/* =========================================================================
          HIỆU ỨNG SPIN LOAD TOÀN HỆ THỐNG (NHẬN BIẾT ĐANG TẢI, KHÔNG BỊ ĐƠ)
          ========================================================================= */}
      {showSpinIndicator && (
        <div className="fixed top-0 left-0 right-0 z-[70] pointer-events-none print:hidden">
          <div className="h-1 w-full bg-emerald-100 overflow-hidden">
            <div className="h-full w-1/2 bg-emerald-600 animate-pulse rounded-r-full" />
          </div>
          <div className="flex justify-center mt-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/95 text-white px-4 py-1.5 text-xs font-extrabold shadow-lg border border-slate-700 backdrop-blur-xs">
              <LoadingOutlined spin className="text-emerald-400 text-sm" />
              <span>Đang tải &amp; đồng bộ dữ liệu...</span>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          BANNER THÔNG BÁO REALTIME KHI NGƯỜI KHÁC CẬP NHẬT DỮ LIỆU (TRONG LÚC ĐANG NHẬP FORM)
          ========================================================================= */}
      {pendingRealtimeNotice && (
        <div className="sticky top-14 z-30 bg-amber-50 border-b border-amber-300 px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-xs font-bold text-amber-950 shadow-xs print:hidden">
          <SyncOutlined spin className="text-amber-600" />
          <span>{pendingRealtimeNotice.message} từ một người dùng khác.</span>
          <button
            type="button"
            onClick={() => void executeSyncAllData(false)}
            className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 text-xs font-extrabold transition cursor-pointer shadow-2xs"
          >
            Tải dữ liệu mới ngay
          </button>
          <button
            type="button"
            onClick={() => setPendingRealtimeNotice(null)}
            className="text-amber-700 hover:text-amber-950 font-bold px-1.5 cursor-pointer"
          >
            Bỏ qua
          </button>
        </div>
      )}
      {/* =========================================================================
          TOP HEADER: NÚT HAMBURGER + CÁC BUTTON CHUYỂN TRANG NHANH (ẨN KHI IN)
          ========================================================================= */}
      <header className="sticky top-0 z-40 h-14 bg-white border-b border-slate-200 px-2.5 sm:px-4 flex items-center justify-between gap-2 shadow-2xs print:hidden print-hidden">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1" ref={menuContainerRef}>
          {/* Nút Hamburger ☰ */}
          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl transition ${
              menuOpen
                ? 'bg-slate-100 text-[#0d5c46]'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Menu hệ thống"
            aria-label="Menu hệ thống"
          >
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          {/* Các nút chuyển trang nhanh trên Header */}
          <nav className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto min-w-0 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* Nút 1: Phiếu hàng */}
            <NavLink
              to="/orders"
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                  isActive
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`
              }
            >
              <OrderedListOutlined className="text-sm" />
              <span>Phiếu hàng</span>
            </NavLink>

            {/* Nút 2: Doanh thu */}
            <NavLink
              to="/reports/revenue"
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                  isActive
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`
              }
            >
              <LineChartOutlined className="text-sm" />
              <span>Doanh thu</span>
            </NavLink>

            {/* Nút 3: Đơn bếp (Tổng bếp sản xuất) */}
            <NavLink
              to="/kitchen/production"
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                  isActive || location.pathname === '/kitchen'
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`
              }
            >
              <FireOutlined className="text-sm" />
              <span>Đơn bếp</span>
            </NavLink>

            {/* Nút 4: Lãi / Lỗ */}
            <NavLink
              to="/reports/debts"
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                  isActive
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`
              }
            >
              <PieChartOutlined className="text-sm" />
              <span>Lãi / Lỗ</span>
            </NavLink>

            {/* Nút 5: Báo cáo Tháng */}
            <NavLink
              to="/reports/monthly"
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                  isActive
                    ? 'bg-[#0f172a] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`
              }
            >
              <CalendarOutlined className="text-sm" />
              <span>Báo cáo tháng</span>
            </NavLink>
          </nav>

          {/* =========================================================================
              CASCADING FLYOUT MENU:
              - Desktop (sm+): 2 cột chuẩn gốc
              - Mobile (< sm): Accordion chạm để mở trang con, vừa khít màn hình điện thoại
              ========================================================================= */}
          {menuOpen && (
            <div className="fixed sm:absolute left-2 right-2 sm:left-4 sm:right-auto top-14 mt-1 flex flex-col sm:flex-row z-50 rounded-2xl bg-white shadow-2xl border border-slate-200 max-h-[calc(100vh-4.5rem)] overflow-y-auto sm:overflow-visible animate-in fade-in zoom-in-95 duration-150">
              {/* CỘT 1: DANH SÁCH MENU CHÍNH (BÊN TRÁI) */}
              <div className="w-full sm:w-64 p-3 sm:border-r border-slate-100 flex flex-col justify-between">
                <div>
                  <div className="mb-3 px-3 pb-2.5 border-b border-slate-100 flex items-center justify-between">
                    <img src="/logo-full.png" alt="VietThangFood" className="h-6 w-auto object-contain" />
                  </div>

                  <div className="space-y-0.5">
                    {MENU_DATA.map((item) => {
                      const isHovered = hoveredCategory === item.id;
                      return (
                        <div key={item.id}>
                          <div
                            onMouseEnter={() => setHoveredCategory(item.id)}
                            onClick={() => {
                              setHoveredCategory(item.id);
                              if (!item.items || item.items.length === 0) {
                                setMenuOpen(false);
                              }
                            }}
                            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                              isHovered
                                ? 'bg-slate-100 text-slate-900'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 text-sm">
                                {item.icon}
                              </span>
                              <span>{item.label}</span>
                            </div>

                            {item.items && item.items.length > 0 && (
                              <RightOutlined
                                className={`text-slate-400 text-[10px] transition-transform sm:rotate-0 ${
                                  isHovered ? 'rotate-90 sm:rotate-0' : ''
                                }`}
                              />
                            )}
                          </div>

                          {/* Submenu dạng Accordion trên điện thoại (< sm) */}
                          {isHovered && item.items && item.items.length > 0 && (
                            <div className="sm:hidden pl-5 pr-1 py-1 space-y-1">
                              {item.items.map((subItem) => (
                                <button
                                  key={subItem.label}
                                  type="button"
                                  onClick={() => {
                                    navigate(subItem.to);
                                    setMenuOpen(false);
                                  }}
                                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition text-left"
                                >
                                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-xs">
                                    {subItem.icon}
                                  </span>
                                  <span>{subItem.label}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Nút Đăng xuất ở dưới cùng */}
                <div className="pt-2 mt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      // xử lý đăng xuất
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 text-sm">
                      <LogoutOutlined />
                    </span>
                    <span>ĐĂNG XUẤT</span>
                  </button>
                </div>
              </div>

              {/* CỘT 2: SUBMENU KHI HOVER (BÊN PHẢI - DESKTOP/TABLET) */}
              {activeMainItem && activeMainItem.items && activeMainItem.items.length > 0 && (
                <div className="hidden sm:block w-72 p-3 bg-white rounded-r-2xl">
                  <div className="mb-2 px-3 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    {activeMainItem.label}
                  </div>

                  <div className="space-y-1">
                    {activeMainItem.items.map((subItem) => (
                      <button
                        key={subItem.label}
                        type="button"
                        onClick={() => {
                          navigate(subItem.to);
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition text-left"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-sm">
                          {subItem.icon}
                        </span>
                        <span>{subItem.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Phía bên phải Header: Tên Gmail, Quyền & Đăng xuất */}
        <div className="flex items-center gap-2.5">
          {(() => {
            const roleMeta =
              user?.role === 'admin'
                ? {
                    label: 'Admin',
                    fullLabel: 'Admin / Quản trị viên',
                    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                  }
                : user?.role === 'manager'
                  ? {
                      label: 'Quản lý',
                      fullLabel: 'Quản lý',
                      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
                    }
                  : user?.role === 'kitchen'
                    ? {
                        label: 'Bếp / Kho',
                        fullLabel: 'Bếp / Kho',
                        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
                      }
                    : {
                        label: 'Nhân viên',
                        fullLabel: 'Nhân viên',
                        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                      };

            const displayName =
              user?.fullName?.trim() || user?.email || user?.username || 'Người dùng';
            const subText = user?.email || roleMeta.fullLabel;

            return (
              <Tooltip
                title={`${displayName}${user?.email ? ` (${user.email})` : ''} — Quyền: ${roleMeta.fullLabel}`}
              >
                <div className="hidden sm:flex items-center gap-2.5 text-right">
                  <div className="min-w-0">
                    <div className="flex items-center justify-end gap-1.5">
                      <p className="text-xs font-bold text-slate-900 leading-tight truncate max-w-[180px]">
                        {displayName}
                      </p>
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-none shrink-0 ${roleMeta.badgeClass}`}
                      >
                        {roleMeta.label}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate max-w-[230px] mt-0.5">
                      {subText}
                    </p>
                  </div>
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-50/80 text-amber-700 font-bold text-xs ring-1 ring-amber-200/80 overflow-hidden shrink-0">
                    {user?.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={displayName}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <img src="/logo-leaf.png" alt="Logo" className="w-5 h-5 object-contain" />
                    )}
                  </div>
                </div>
              </Tooltip>
            );
          })()}
          <Tooltip title="Hướng dẫn sử dụng hệ thống">
            <button
              type="button"
              onClick={() => navigate('/guide')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                location.pathname === '/guide' || location.pathname === '/settings/guide'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-600 hover:text-white hover:border-blue-600'
              }`}
              aria-label="Hướng dẫn sử dụng"
            >
              <BookOutlined className="text-sm" />
              <span className="hidden xl:inline">Hướng dẫn</span>
            </button>
          </Tooltip>
          <Tooltip title="Xem trang giới thiệu thương hiệu (Web khách hàng)">
            <button
              type="button"
              onClick={() => navigate('/trang-chu')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d8c3a0] bg-[#faf6f0] px-2.5 text-xs font-bold text-[#8c6b3b] hover:bg-[#a88450] hover:text-white hover:border-[#a88450] transition-colors cursor-pointer"
              aria-label="Trang giới thiệu"
            >
              <GlobalOutlined className="text-sm" />
              <span className="hidden xl:inline">Trang giới thiệu</span>
            </button>
          </Tooltip>
          <Tooltip title="Đăng xuất tài khoản">
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
              aria-label="Đăng xuất"
            >
              <LogoutOutlined className="text-sm" />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* =========================================================================
          NỘI DUNG CHÍNH (KÍN MÀN HÌNH TRÊN MỌI KÍCH THƯỚC MÀN HÌNH)
          ========================================================================= */}
      <main className="p-3 sm:p-5 lg:p-6 print:p-0">
        {children ?? <Outlet />}
      </main>

      {/* =========================================================================
          CỤM NÚT LÀM MỚI & CẢNH BÁO LỖI CỐ ĐỊNH Ở DƯỚI GÓC TRÁI MÀN HÌNH (ẨN KHI IN)
          ========================================================================= */}
      <div className="fixed bottom-4 left-4 sm:bottom-5 sm:left-5 z-50 flex flex-col items-center gap-2 print:hidden print-hidden">
        <Tooltip placement="right" title="Làm mới dữ liệu mới nhất">
          <button
            type="button"
            onClick={handleGlobalRefresh}
            disabled={isRefreshing}
            className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white hover:bg-slate-50 active:scale-95 text-slate-700 hover:text-emerald-600 border border-slate-200/90 shadow-md hover:shadow-lg transition-all duration-200 cursor-pointer disabled:opacity-60 group"
            aria-label="Làm mới dữ liệu mới nhất"
          >
            <ReloadOutlined
              className={`text-base transition-transform duration-500 ${
                isRefreshing ? 'animate-spin text-emerald-600' : 'group-hover:rotate-180'
              }`}
            />
          </button>
        </Tooltip>

        <Tooltip
          placement="right"
          title={
            unreadErrorCount > 0
              ? `Cảnh báo lỗi & Ghi log gửi Admin (${unreadErrorCount} log mới)`
              : 'Cảnh báo lỗi & Ghi log gửi Admin'
          }
        >
          <button
            type="button"
            onClick={() => setErrorModalOpen(true)}
            className={`relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border shadow-md hover:shadow-lg active:scale-95 transition-all duration-200 cursor-pointer ${
              unreadErrorCount > 0
                ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-500'
                : 'bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border-slate-200/90'
            }`}
            aria-label="Cảnh báo lỗi & Ghi log gửi Admin"
          >
            <BugOutlined className="text-base" />
            {unreadErrorCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-xs">
                {unreadErrorCount > 9 ? '9+' : unreadErrorCount}
              </span>
            )}
          </button>
        </Tooltip>
      </div>

      <ErrorReportModal
        open={errorModalOpen}
        onClose={() => setErrorModalOpen(false)}
        userName={user?.fullName || user?.email || user?.username || 'Người dùng'}
        currentRoute={`${location.pathname}${location.search}`}
      />
    </div>
  );
};
