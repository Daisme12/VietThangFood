import React, { useMemo, useState } from 'react';
import { FormControl, ListSubheader, MenuItem, Select } from '@mui/material';
import { SearchOutlined } from '@ant-design/icons';
import { commonMenuProps, commonSelectSx } from '../../styles/commonUiTheme';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterRegion,
  MasterShipper,
  useMasterList,
} from '../../lib/masterDataStore';
import {
  formatSalesPersonLabel,
  UNASSIGNED_SALES_PERSON_VALUE,
  useSalesPeople,
} from '../../lib/salesPeopleStore';

export interface FilterSelectOption {
  value: string;
  label: string;
  subLabel?: string;
}

export function normalizeVnSearch(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Hook dùng chung: Lấy TOÀN BỘ danh mục Khách hàng / Khu vực / Địa điểm / Ship / Người phụ trách đang hoạt động từ Master Store
 * (khi đã chọn Khách hàng hoặc Khu vực → tự thu gọn Địa điểm tương ứng; nếu để trống → hiện tất cả địa điểm).
 */
export function useMasterFilterOptions(
  selectedCustomer?: string,
  selectedRegionId?: string,
): {
  customers: FilterSelectOption[];
  regions: FilterSelectOption[];
  locations: FilterSelectOption[];
  shippers: FilterSelectOption[];
  salesPeople: FilterSelectOption[];
  locationSalesPersonMap: Map<string, string>;
  regionNameById: Map<string, string>;
  locationRegionByName: Map<string, string>;
  locationRegionById: Map<string, string>;
  customerRegions: Map<string, Set<string>>;
} {
  const { list: masterCustomers } = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const { list: masterRegions } = useMasterList<MasterRegion>(MASTER_KEYS.regions);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const { list: masterShippers } = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const { list: configuredSalesPeople } = useSalesPeople();

  return useMemo(() => {
    const sortByVi = (a: FilterSelectOption, b: FilterSelectOption) =>
      a.label.localeCompare(b.label, 'vi');

    const activeCustomers = masterCustomers.filter((c) => c.active !== false);
    const custIdToName = new Map(activeCustomers.map((c) => [String(c.id), c.name]));
    const allCustIdToName = new Map(masterCustomers.map((c) => [String(c.id), c.name]));

    const customers: FilterSelectOption[] = activeCustomers
      .map((c) => ({
        value: c.name,
        label: c.name,
        subLabel: c.address || undefined,
      }))
      .sort(sortByVi);

    const regions: FilterSelectOption[] = masterRegions
      .filter((r) => r.active !== false)
      .map((r) => ({
        value: String(r.id),
        label: r.name,
        subLabel: r.code || undefined,
      }))
      .sort(sortByVi);

    const regionNameById = new Map<string, string>();
    masterRegions.forEach((r) => regionNameById.set(String(r.id), r.name));

    const locationRegionByName = new Map<string, string>();
    const locationRegionById = new Map<string, string>();
    const customerRegions = new Map<string, Set<string>>();

    for (const loc of masterLocations) {
      const rId = loc.regionId ? String(loc.regionId) : '';
      if (!rId) continue;
      locationRegionById.set(String(loc.id), rId);
      if (loc.name) {
        locationRegionByName.set(loc.name.trim().toLowerCase(), rId);
      }
      const cName = (allCustIdToName.get(String(loc.customerId)) || '').trim().toLowerCase();
      if (cName) {
        const set = customerRegions.get(cName) || new Set<string>();
        set.add(rId);
        customerRegions.set(cName, set);
      }
    }

    const targetCust = (selectedCustomer || '').trim().toLowerCase();
    const targetRegion = (selectedRegionId || '').trim();
    const matchedCustObj = targetCust
      ? activeCustomers.find(
          (c) =>
            c.name.trim().toLowerCase() === targetCust ||
            String(c.id).toLowerCase() === targetCust,
        )
      : undefined;

    const locations: FilterSelectOption[] = masterLocations
      .filter((l) => {
        if (l.active === false) return false;
        if (targetRegion && String(l.regionId || '') !== targetRegion) {
          return false;
        }
        if (!targetCust) return true;
        if (matchedCustObj && String(l.customerId) === String(matchedCustObj.id)) {
          return true;
        }
        const cName = (custIdToName.get(String(l.customerId)) || '').trim().toLowerCase();
        return cName === targetCust || cName.includes(targetCust);
      })
      .map((l) => ({
        value: l.name,
        label: l.name,
        subLabel: l.address || undefined,
      }))
      .sort(sortByVi);

    const shippers: FilterSelectOption[] = masterShippers
      .filter((s) => s.active !== false)
      .map((s) => ({
        value: String(s.id),
        label: s.name,
        subLabel: s.vehicleType || s.code || undefined,
      }))
      .sort(sortByVi);

    const locationSalesPersonMap = new Map<string, string>();
    const spMap = new Map<string, FilterSelectOption>();
    for (const sp of configuredSalesPeople) {
      const label = formatSalesPersonLabel(sp);
      if (label) {
        spMap.set(label.toLowerCase(), {
          value: label,
          label: sp.name,
          subLabel: sp.phone || undefined,
        });
      }
    }
    for (const loc of masterLocations) {
      const spVal = (loc.salesPerson || '').trim();
      if (loc.name && spVal) {
        locationSalesPersonMap.set(loc.name.trim().toLowerCase(), spVal);
      }
      if (spVal && !spMap.has(spVal.toLowerCase())) {
        spMap.set(spVal.toLowerCase(), { value: spVal, label: spVal });
      }
    }
    const salesPeople: FilterSelectOption[] = [
      ...Array.from(spMap.values()).sort(sortByVi),
      {
        value: UNASSIGNED_SALES_PERSON_VALUE,
        label: 'Chưa gắn người phụ trách',
      },
    ];

    return {
      customers,
      regions,
      locations,
      shippers,
      salesPeople,
      locationSalesPersonMap,
      regionNameById,
      locationRegionByName,
      locationRegionById,
      customerRegions,
    };
  }, [
    masterCustomers,
    masterRegions,
    masterLocations,
    masterShippers,
    configuredSalesPeople,
    selectedCustomer,
    selectedRegionId,
  ]);
}

export interface OrderLikeForFilter {
  customerName?: string;
  locationName?: string;
  locationAddress?: string;
  shipperName?: string;
}

/**
 * Gom danh sách Khách hàng / Địa điểm / Ship đang thực sự có phiếu trong danh sách đơn hiện tại
 * (hỗ trợ lọc liên hoàn: khi chọn Khách hàng thì danh sách Địa điểm tự thu gọn theo Khách hàng đó).
 */
export function buildOrderFilterOptions(
  orders: OrderLikeForFilter[],
  selectedCustomer?: string,
): {
  customers: FilterSelectOption[];
  locations: FilterSelectOption[];
  shippers: FilterSelectOption[];
} {
  const customerSet = new Map<string, FilterSelectOption>();
  const locationMap = new Map<string, FilterSelectOption>();
  const shipperSet = new Map<string, FilterSelectOption>();

  const targetCust = (selectedCustomer || '').trim().toLowerCase();

  for (const ord of orders) {
    const cName = (ord.customerName || '').trim();
    if (cName) {
      const cKey = cName.toLowerCase();
      if (!customerSet.has(cKey)) {
        customerSet.set(cKey, { value: cName, label: cName });
      }
    }

    const matchCust = !targetCust || cName.toLowerCase() === targetCust;
    if (matchCust) {
      const lName = (ord.locationName || '').trim();
      const lAddr = (ord.locationAddress || '').trim();
      if (lName) {
        const lKey = lName.toLowerCase();
        const existing = locationMap.get(lKey);
        if (!existing) {
          locationMap.set(lKey, {
            value: lName,
            label: lName,
            subLabel: lAddr || undefined,
          });
        } else if (!existing.subLabel && lAddr) {
          existing.subLabel = lAddr;
        }
      }
    }

    const sName = (ord.shipperName || '').trim();
    if (sName) {
      const sKey = sName.toLowerCase();
      if (!shipperSet.has(sKey)) {
        shipperSet.set(sKey, { value: sName, label: sName });
      }
    }
  }

  const sortByVi = (a: FilterSelectOption, b: FilterSelectOption) =>
    a.label.localeCompare(b.label, 'vi');

  return {
    customers: Array.from(customerSet.values()).sort(sortByVi),
    locations: Array.from(locationMap.values()).sort(sortByVi),
    shippers: Array.from(shipperSet.values()).sort(sortByVi),
  };
}

interface SearchableFilterSelectProps {
  value: string;
  onChange: (nextVal: string) => void;
  options: FilterSelectOption[];
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

const FILTER_MENU_PROPS = {
  ...commonMenuProps,
  autoFocus: false,
  slotProps: {
    ...(commonMenuProps.slotProps || {}),
    paper: {
      ...(commonMenuProps.slotProps?.paper || {}),
      sx: {
        ...(commonMenuProps.slotProps?.paper?.sx || {}),
        maxHeight: 360,
      },
    },
  },
};

export const SearchableFilterSelect: React.FC<SearchableFilterSelectProps> = ({
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder = 'Tìm kiếm nhanh...',
  emptyText = 'Không có dữ liệu phù hợp',
  icon,
  disabled,
  className = '',
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const kw = normalizeVnSearch(search);
    if (!kw) return options;
    return options.filter(
      (opt) =>
        normalizeVnSearch(opt.label).includes(kw) ||
        normalizeVnSearch(opt.subLabel || '').includes(kw),
    );
  }, [options, search]);

  return (
    <div className={`w-full ${className}`}>
      <FormControl fullWidth size="small" disabled={disabled}>
        <Select
          displayEmpty
          value={value}
          onChange={(e) => {
            onChange(String(e.target.value));
            setSearch('');
          }}
          onClose={() => setSearch('')}
          renderValue={(selected) => {
            if (!selected) {
              return <span className="text-slate-500 font-normal">{placeholder}</span>;
            }
            const found = options.find((o) => o.value === selected);
            const displayLabel = found?.label || selected;
            return (
              <span className="font-semibold text-slate-900 truncate">
                {displayLabel}
                {found?.subLabel ? (
                  <span className="text-slate-400 font-normal ml-1">({found.subLabel})</span>
                ) : null}
              </span>
            );
          }}
          startAdornment={icon ? <div className="mr-2 shrink-0 flex items-center">{icon}</div> : undefined}
          sx={commonSelectSx}
          MenuProps={FILTER_MENU_PROPS}
        >
          <ListSubheader
            disableSticky={false}
            sx={{
              p: 1.25,
              backgroundColor: '#ffffff',
              borderBottom: '1px solid #f1f5f9',
              lineHeight: 'normal',
            }}
          >
            <div
              className="relative flex items-center"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <SearchOutlined className="absolute left-3 text-slate-400 text-xs pointer-events-none" />
              <input
                type="search"
                name="vt_filter_search_nofill"
                autoComplete="new-password"
                autoCorrect="off"
                spellCheck={false}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>
          </ListSubheader>

          <MenuItem
            value=""
            sx={{
              py: 1,
              px: 2,
              my: 0.5,
              mx: 1,
              borderRadius: '8px',
              bgcolor: '#f1f5f9',
              fontWeight: 600,
              color: '#334155',
              fontSize: '13px',
              '&:hover': { bgcolor: '#e2e8f0' },
            }}
          >
            {placeholder}
          </MenuItem>

          {filtered.length === 0 ? (
            <MenuItem disabled>
              <span className="text-slate-400 text-xs italic">{emptyText}</span>
            </MenuItem>
          ) : (
            filtered.map((opt) => (
              <MenuItem
                key={opt.value}
                value={opt.value}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  py: 1,
                  px: 2,
                  mx: 0.5,
                  my: 0.25,
                  borderRadius: '8px',
                }}
              >
                <span className="font-semibold text-slate-900 text-[13px] leading-snug">
                  {opt.label}
                </span>
                {opt.subLabel && (
                  <span className="text-[11px] text-slate-500 leading-tight mt-0.5">
                    {opt.subLabel}
                  </span>
                )}
              </MenuItem>
            ))
          )}
        </Select>
      </FormControl>
    </div>
  );
};
