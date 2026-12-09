import React, { useState, useMemo } from 'react';
import { Select, MenuItem, FormControl, ListSubheader } from '@mui/material';
import { commonSelectSx, commonMenuProps } from '../../styles/commonUiTheme';
import { SearchOutlined, PlusOutlined } from '@ant-design/icons';
import {
  DateRangePicker,
  DateRangePickerValue,
  SingleDatePicker,
} from './DateRangePicker';
import { getSystemToday } from '../../lib/formatters';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterShipper,
  useMasterList,
} from '../../lib/masterDataStore';

export interface CustomerOption {
  id: string;
  name: string;
  location: string;
  address?: string;
  code?: string;
}

export interface LocationOption {
  id: string;
  name: string;
  note: string;
  address?: string;
  customerId?: string;
  customerName?: string;
}

export interface ShippingOption {
  id: string;
  label: string;
}

export function useOperationalOptions(): {
  customers: CustomerOption[];
  locations: LocationOption[];
  shippers: ShippingOption[];
} {
  const { list: masterCustomers } = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const { list: masterShippers } = useMasterList<MasterShipper>(MASTER_KEYS.shippers);

  const customers = useMemo(
    () =>
      masterCustomers
        .filter((c) => c.active !== false)
        .map((c) => ({
          id: c.id,
          name: c.name,
          location: c.address || '',
          address: c.address || '',
          code: c.code,
        })),
    [masterCustomers],
  );

  const locations = useMemo(() => {
    const custMap = new Map(masterCustomers.map((c) => [c.id, c.name]));
    return masterLocations
      .filter((l) => l.active !== false)
      .map((l) => ({
        id: l.id,
        name: l.name,
        note: l.address || '',
        address: l.address || '',
        customerId: l.customerId,
        customerName: custMap.get(l.customerId) || '',
      }));
  }, [masterLocations, masterCustomers]);

  const shippers = useMemo(
    () =>
      masterShippers
        .filter((s) => s.active !== false)
        .map((s) => ({
          id: s.id,
          label: s.vehicleType ? `${s.name} (${s.vehicleType})` : s.name,
        })),
    [masterShippers],
  );

  return { customers, locations, shippers };
}

export interface OperationalFilterBarProps {
  // Bộ chọn ngày
  dateRange: DateRangePickerValue;
  onDateRangeChange: (val: DateRangePickerValue) => void;
  singleDateMode?: boolean;

  // Preset Tabs
  activeDateTab?: string;
  onDateTabChange?: (tabId: string) => void;
  showDateTabs?: boolean;

  // Khách hàng
  customer: string;
  onCustomerChange: (val: string) => void;
  customersList?: CustomerOption[];

  // Địa điểm
  location: string;
  onLocationChange: (val: string) => void;
  locationsList?: LocationOption[];

  // Ship / Giao vận
  shippingMethod: string;
  onShippingMethodChange: (val: string) => void;
  shippingList?: ShippingOption[];

  // Bố cục số cột (4 cột trên 1 hàng hoặc chia 2 hàng x 2 cột)
  columns?: 2 | 4;

  // Tùy chỉnh hiển thị
  className?: string;
  customerLabel?: string;
  locationLabel?: string;
  shippingLabel?: string;

  // Nút dấu cộng (+) thêm nhanh cạnh ô tìm kiếm trong dropdown
  onQuickAddCustomer?: () => void;
  onQuickAddLocation?: () => void;
  onQuickAddShipper?: () => void;
}

export const OperationalFilterBar: React.FC<OperationalFilterBarProps> = ({
  dateRange,
  onDateRangeChange,
  singleDateMode = false,
  activeDateTab = 'today',
  onDateTabChange,
  showDateTabs = true,
  columns = 4,
  customer,
  onCustomerChange,
  customersList,
  location,
  onLocationChange,
  locationsList,
  shippingMethod,
  onShippingMethodChange,
  shippingList,
  className = '',
  customerLabel = 'Chọn khách hàng',
  locationLabel = 'Chọn địa điểm',
  shippingLabel = 'Chọn ship / Giao vận',
  onQuickAddCustomer,
  onQuickAddLocation,
  onQuickAddShipper,
}) => {
  const fallbackOptions = useOperationalOptions();

  const effectiveCustomers: CustomerOption[] =
    customersList && customersList.length > 0 ? customersList : fallbackOptions.customers;

  const effectiveLocations: LocationOption[] =
    locationsList && locationsList.length > 0 ? locationsList : fallbackOptions.locations;

  const effectiveShipping: ShippingOption[] =
    shippingList && shippingList.length > 0 ? shippingList : fallbackOptions.shippers;

  const [customerSearch, setCustomerSearch] = useState('');
  const [locationSearch, setLocationSearch] = useState('');
  const [shipperSearch, setShipperSearch] = useState('');

  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [shipperMenuOpen, setShipperMenuOpen] = useState(false);

  // Lọc real-time khách hàng & địa điểm
  const filteredCustomers = effectiveCustomers.filter(
    (c) =>
      c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      c.location.toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.address && c.address.toLowerCase().includes(customerSearch.toLowerCase()))
  );

  // Khi đã chọn khách hàng: ưu tiên đưa các địa điểm của khách hàng đó lên đầu, nhưng vẫn giữ các địa điểm khác bên dưới để có thể đổi sang bất kỳ địa điểm nào khi sửa phiếu
  const locationsForCustomer = useMemo(() => {
    if (!customer) return effectiveLocations;
    const custObj = effectiveCustomers.find((c) => c.id === customer || c.name === customer);
    const targetName = (custObj ? custObj.name : customer).toLowerCase();

    const matched: LocationOption[] = [];
    const others: LocationOption[] = [];

    effectiveLocations.forEach((l) => {
      const isMatch =
        Boolean(
          l.customerId &&
            (l.customerId === customer ||
              l.customerId.toLowerCase() === customer.toLowerCase()),
        ) ||
        Boolean(
          l.customerName &&
            (l.customerName.toLowerCase().includes(targetName) ||
              targetName.includes(l.customerName.toLowerCase())),
        ) ||
        Boolean(
          custObj &&
            custObj.location &&
            (l.note.toLowerCase().includes(custObj.location.toLowerCase()) ||
              custObj.location.toLowerCase().includes(l.note.toLowerCase())),
        );
      if (isMatch) {
        matched.push(l);
      } else {
        others.push(l);
      }
    });

    return [...matched, ...others];
  }, [effectiveLocations, customer, effectiveCustomers]);

  const filteredLocations = locationsForCustomer.filter(
    (l) =>
      l.name.toLowerCase().includes(locationSearch.toLowerCase()) ||
      l.note.toLowerCase().includes(locationSearch.toLowerCase()) ||
      (l.address && l.address.toLowerCase().includes(locationSearch.toLowerCase()))
  );

  const filteredShipping = effectiveShipping.filter((s) =>
    s.label.toLowerCase().includes(shipperSearch.toLowerCase()),
  );

  const fmtShort = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

  const sysToday = getSystemToday();
  const sysYesterday = new Date(sysToday);
  sysYesterday.setDate(sysToday.getDate() - 1);
  const sysTomorrow = new Date(sysToday);
  sysTomorrow.setDate(sysToday.getDate() + 1);

  const dayOfWeek = sysToday.getDay() || 7;
  const thisMonday = new Date(sysToday);
  thisMonday.setDate(sysToday.getDate() - dayOfWeek + 1);
  const thisSunday = new Date(thisMonday);
  thisSunday.setDate(thisMonday.getDate() + 6);

  const nextMonday = new Date(thisMonday);
  nextMonday.setDate(thisMonday.getDate() + 7);
  const nextSunday = new Date(nextMonday);
  nextSunday.setDate(nextMonday.getDate() + 6);

  // Danh sách preset 6 tabs thời gian theo thời gian thực
  const dateTabs = [
    { id: 'yesterday', label: 'HÔM QUA', sub: fmtShort(sysYesterday) },
    { id: 'today', label: 'HÔM NAY', sub: fmtShort(sysToday) },
    { id: 'tomorrow', label: 'NGÀY MAI', sub: fmtShort(sysTomorrow) },
    { id: 'this_week', label: 'TUẦN NÀY', sub: `${String(thisMonday.getDate()).padStart(2, '0')}–${fmtShort(thisSunday)}` },
    { id: 'next_week', label: 'TUẦN TỚI', sub: `${String(nextMonday.getDate()).padStart(2, '0')}–${fmtShort(nextSunday)}` },
    { id: 'this_month', label: 'THÁNG NÀY', sub: `Thg ${sysToday.getMonth() + 1}` },
  ];

  const handleSelectTab = (tabId: string) => {
    if (onDateTabChange) {
      onDateTabChange(tabId);
    }
    if (tabId === 'yesterday') {
      onDateRangeChange({
        from: new Date(sysYesterday.getFullYear(), sysYesterday.getMonth(), sysYesterday.getDate(), 0, 0, 0),
        to: new Date(sysYesterday.getFullYear(), sysYesterday.getMonth(), sysYesterday.getDate(), 23, 59, 59),
      });
    } else if (tabId === 'today') {
      onDateRangeChange({
        from: new Date(sysToday.getFullYear(), sysToday.getMonth(), sysToday.getDate(), 0, 0, 0),
        to: new Date(sysToday.getFullYear(), sysToday.getMonth(), sysToday.getDate(), 23, 59, 59),
      });
    } else if (tabId === 'tomorrow') {
      onDateRangeChange({
        from: new Date(sysTomorrow.getFullYear(), sysTomorrow.getMonth(), sysTomorrow.getDate(), 0, 0, 0),
        to: new Date(sysTomorrow.getFullYear(), sysTomorrow.getMonth(), sysTomorrow.getDate(), 23, 59, 59),
      });
    } else if (tabId === 'this_week') {
      onDateRangeChange({
        from: new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate(), 0, 0, 0),
        to: new Date(thisSunday.getFullYear(), thisSunday.getMonth(), thisSunday.getDate(), 23, 59, 59),
      });
    } else if (tabId === 'next_week') {
      onDateRangeChange({
        from: new Date(nextMonday.getFullYear(), nextMonday.getMonth(), nextMonday.getDate(), 0, 0, 0),
        to: new Date(nextSunday.getFullYear(), nextSunday.getMonth(), nextSunday.getDate(), 23, 59, 59),
      });
    } else if (tabId === 'this_month') {
      onDateRangeChange({
        from: new Date(sysToday.getFullYear(), sysToday.getMonth(), 1, 0, 0, 0),
        to: new Date(sysToday.getFullYear(), sysToday.getMonth() + 1, 0, 23, 59, 59),
      });
    }
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3 ${className}`}
    >
      {/* Bộ chọn ngày + 3 Dropdowns MUI Select (Hỗ trợ 4 cột 1 hàng hoặc chia 2 hàng x 2 cột) */}
      <div
        className={`grid grid-cols-1 ${
          columns === 2 ? 'md:grid-cols-2 gap-4' : 'sm:grid-cols-2 lg:grid-cols-4 gap-3'
        } items-center`}
      >
        {/* Ô 1: Chọn ngày */}
        <div className="w-full">
          {singleDateMode ? (
            <SingleDatePicker
              value={
                dateRange.from
                  ? `${dateRange.from.getFullYear()}-${String(dateRange.from.getMonth() + 1).padStart(2, '0')}-${String(dateRange.from.getDate()).padStart(2, '0')}`
                  : undefined
              }
              onChange={(nextIso) => {
                const [y, m, d] = nextIso.split('-').map(Number);
                if (y && m && d) {
                  onDateRangeChange({
                    from: new Date(y, m - 1, d, 0, 0, 0),
                    to: new Date(y, m - 1, d, 23, 59, 59),
                  });
                }
              }}
              className="w-full"
            />
          ) : (
            <DateRangePicker
              value={dateRange}
              onChange={onDateRangeChange}
              className="w-full"
            />
          )}
        </div>

        {/* Ô 2: Chọn khách hàng MUI Select có Search nhanh */}
        <div className="w-full">
          <FormControl fullWidth size="small">
            <Select
              open={customerMenuOpen}
              onOpen={() => setCustomerMenuOpen(true)}
              value={customer}
              onChange={(e) => {
                const newCust = e.target.value;
                onCustomerChange(newCust);
                if (onLocationChange) {
                  onLocationChange('');
                }
              }}
              onClose={() => {
                setCustomerMenuOpen(false);
                setCustomerSearch('');
              }}
              displayEmpty
              renderValue={(selected) => {
                if (!selected) {
                  return (
                    <span className="text-slate-500 font-normal">
                      {customerLabel}
                    </span>
                  );
                }
                const found = effectiveCustomers.find((c) => c.id === selected || c.name === selected);
                return (
                  <span className="font-semibold text-slate-800 truncate">
                    {found ? `${found.name}${found.location ? ` (${found.location})` : ''}` : selected}
                  </span>
                );
              }}
              startAdornment={
                <div className="w-6 h-6 rounded-md bg-blue-50 border border-blue-100/80 flex items-center justify-center text-blue-600 mr-2 shrink-0">
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
              }
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              {/* Search nhanh khách hàng */}
              <ListSubheader
                disableSticky={false}
                sx={{
                  p: 1.5,
                  pb: 1,
                  backgroundColor: '#ffffff',
                  borderBottom: '1px solid #f1f5f9',
                  lineHeight: 'normal',
                }}
              >
                <div
                  className="flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <div className="relative flex-1">
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm nhanh khách hàng (tên, trường)..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {customerSearch && (
                      <button
                        type="button"
                        onClick={() => setCustomerSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {onQuickAddCustomer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCustomerMenuOpen(false);
                        setCustomerSearch('');
                        onQuickAddCustomer();
                      }}
                      title="Thêm nhanh khách hàng mới"
                      className="h-8 w-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 cursor-pointer transition shadow-2xs"
                    >
                      <PlusOutlined className="text-xs font-bold" />
                    </button>
                  )}
                </div>
              </ListSubheader>

              <MenuItem
                value=""
                sx={{
                  py: 1.25,
                  px: 2,
                  my: 0.75,
                  mx: 1,
                  borderRadius: '8px',
                  bgcolor: '#f1f5f9',
                  fontWeight: 600,
                  color: '#334155',
                  fontSize: '13px',
                  '&:hover': { bgcolor: '#e2e8f0' },
                  '&.Mui-selected': { bgcolor: '#e2e8f0' },
                }}
              >
                Chọn khách hàng (Tất cả)
              </MenuItem>

              {filteredCustomers.length > 0 ? (
                filteredCustomers.map((c) => (
                  <MenuItem
                    key={c.id}
                    value={c.id}
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      justifyContent: 'center',
                      py: 1.25,
                      px: 2,
                      mx: 0.5,
                      my: 0.25,
                      borderRadius: '6px',
                      whiteSpace: 'normal',
                      borderBottom: '1px solid #f8fafc',
                      '&:last-child': { borderBottom: 'none' },
                      '&:hover': { bgcolor: '#f8fafc' },
                      '&.Mui-selected': {
                        bgcolor: '#eff6ff',
                        '&:hover': { bgcolor: '#dbeafe' },
                      },
                    }}
                  >
                    <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                      {c.name}
                    </div>
                    <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                      {c.address || (c.location ? `Cơ sở: ${c.location}` : '') || 'Khách hàng'}
                    </div>
                  </MenuItem>
                ))
              ) : (
                <div className="py-4 text-center text-xs text-slate-400">
                  Không tìm thấy khách hàng phù hợp
                </div>
              )}
            </Select>
          </FormControl>
        </div>

        {/* Ô 3: Chọn địa điểm MUI Select có Search nhanh */}
        <div className="w-full">
          <FormControl fullWidth size="small">
            <Select
              open={locationMenuOpen}
              onOpen={() => setLocationMenuOpen(true)}
              value={location}
              onChange={(e) => onLocationChange(e.target.value)}
              onClose={() => {
                setLocationMenuOpen(false);
                setLocationSearch('');
              }}
              displayEmpty
              renderValue={(selected) => {
                if (!selected) {
                  return (
                    <span className="text-slate-500 font-normal">
                      {locationLabel}
                    </span>
                  );
                }
                const found = effectiveLocations.find((l) => l.id === selected || l.name === selected);
                return (
                  <span className="font-semibold text-slate-800 truncate">
                    {found ? `${found.name}${found.note && found.note !== found.name ? ` (${found.note})` : ''}` : selected}
                  </span>
                );
              }}
              startAdornment={
                <div className="w-6 h-6 rounded-md bg-rose-50 border border-rose-100/80 flex items-center justify-center text-rose-500 mr-2 shrink-0">
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                </div>
              }
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              {/* Search nhanh địa điểm */}
              <ListSubheader
                disableSticky={false}
                sx={{
                  p: 1.5,
                  pb: 1,
                  backgroundColor: '#ffffff',
                  borderBottom: '1px solid #f1f5f9',
                  lineHeight: 'normal',
                }}
              >
                <div
                  className="flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <div className="relative flex-1">
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm địa điểm..."
                      value={locationSearch}
                      onChange={(e) => setLocationSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {locationSearch && (
                      <button
                        type="button"
                        onClick={() => setLocationSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {onQuickAddLocation && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLocationMenuOpen(false);
                        setLocationSearch('');
                        onQuickAddLocation();
                      }}
                      title="Thêm nhanh địa điểm mới"
                      className="h-8 w-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 cursor-pointer transition shadow-2xs"
                    >
                      <PlusOutlined className="text-xs font-bold" />
                    </button>
                  )}
                </div>
              </ListSubheader>

              <MenuItem
                value=""
                sx={{
                  py: 1.25,
                  px: 2,
                  my: 0.75,
                  mx: 1,
                  borderRadius: '8px',
                  bgcolor: '#f1f5f9',
                  fontWeight: 600,
                  color: '#334155',
                  fontSize: '13px',
                  '&:hover': { bgcolor: '#e2e8f0' },
                  '&.Mui-selected': { bgcolor: '#e2e8f0' },
                }}
              >
                Chọn địa điểm (Tất cả)
              </MenuItem>

              {filteredLocations.length > 0 ? (
                filteredLocations.map((l) => (
                  <MenuItem
                    key={l.id}
                    value={l.id}
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      justifyContent: 'center',
                      py: 1.25,
                      px: 2,
                      mx: 0.5,
                      my: 0.25,
                      borderRadius: '6px',
                      whiteSpace: 'normal',
                      borderBottom: '1px solid #f8fafc',
                      '&:last-child': { borderBottom: 'none' },
                      '&:hover': { bgcolor: '#f8fafc' },
                      '&.Mui-selected': {
                        bgcolor: '#eff6ff',
                        '&:hover': { bgcolor: '#dbeafe' },
                      },
                    }}
                  >
                    <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                      {l.name}
                      {l.note && l.note !== l.name && (
                        <span className="font-semibold text-slate-700 ml-1">({l.note})</span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                      {l.address || l.note || 'Địa chỉ đang cập nhật'}
                    </div>
                  </MenuItem>
                ))
              ) : (
                <div className="py-4 text-center text-xs text-slate-400">
                  Không tìm thấy địa điểm phù hợp
                </div>
              )}
            </Select>
          </FormControl>
        </div>

        {/* Ô 4: Chọn ship / Giao vận */}
        <div className="w-full">
          <FormControl fullWidth size="small">
            <Select
              open={shipperMenuOpen}
              onOpen={() => setShipperMenuOpen(true)}
              value={shippingMethod}
              onChange={(e) => onShippingMethodChange(e.target.value)}
              onClose={() => {
                setShipperMenuOpen(false);
                setShipperSearch('');
              }}
              displayEmpty
              renderValue={(selected) => {
                if (!selected) {
                  return (
                    <span className="text-slate-500 font-normal">
                      {shippingLabel}
                    </span>
                  );
                }
                const found = effectiveShipping.find((s) => s.id === selected || s.label === selected);
                return (
                  <span className="font-normal text-slate-800">
                    {found ? found.label : selected}
                  </span>
                );
              }}
              startAdornment={
                <svg
                  className="w-4 h-4 mr-2 text-emerald-600 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="1" y="3" width="15" height="13" />
                  <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                  <circle cx="5.5" cy="18.5" r="2.5" />
                  <circle cx="18.5" cy="18.5" r="2.5" />
                </svg>
              }
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              {/* Search nhanh ship / giao vận + nút (+) thêm nhanh */}
              <ListSubheader
                disableSticky={false}
                sx={{
                  p: 1.5,
                  pb: 1,
                  backgroundColor: '#ffffff',
                  borderBottom: '1px solid #f1f5f9',
                  lineHeight: 'normal',
                }}
              >
                <div
                  className="flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <div className="relative flex-1">
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm ship / giao vận..."
                      value={shipperSearch}
                      onChange={(e) => setShipperSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {shipperSearch && (
                      <button
                        type="button"
                        onClick={() => setShipperSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {onQuickAddShipper && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShipperMenuOpen(false);
                        setShipperSearch('');
                        onQuickAddShipper();
                      }}
                      title="Thêm nhanh đơn vị ship / giao vận"
                      className="h-8 w-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 cursor-pointer transition shadow-2xs"
                    >
                      <PlusOutlined className="text-xs font-bold" />
                    </button>
                  )}
                </div>
              </ListSubheader>

              <MenuItem value="">
                <em className="text-slate-400">Tất cả giao vận</em>
              </MenuItem>
              {filteredShipping.length > 0 ? (
                filteredShipping.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.label}
                  </MenuItem>
                ))
              ) : (
                <div className="py-4 text-center text-xs text-slate-400">
                  Không tìm thấy đơn vị ship phù hợp
                </div>
              )}
            </Select>
          </FormControl>
        </div>
      </div>

      {/* Hàng 2: Dải 6 nút preset thời gian căn đều tăm tắp (bo tròn 14px) */}
      {showDateTabs && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 pt-1">
          {dateTabs.map((tab) => {
            const isActive = activeDateTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`h-11 rounded-[14px] text-xs font-bold tracking-wide transition-all shadow-xs flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  isActive
                    ? 'border-2 border-blue-500 bg-blue-50 text-blue-700 font-extrabold shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="leading-tight">{tab.label}</span>
                <span
                  className={`text-[10px] font-medium leading-none ${
                    isActive ? 'text-blue-600 font-bold' : 'text-slate-400'
                  }`}
                >
                  {tab.sub}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

