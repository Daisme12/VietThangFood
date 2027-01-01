import React from "react";
import { FormControl, MenuItem, Select } from "@mui/material";
import {
  EnvironmentOutlined,
  SearchOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  DateRangePicker,
  DateRangePickerValue,
} from "../../../../components/ui/DateRangePicker";
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from "../../../../components/ui/SearchableFilterSelect";
import { MasterRegion } from "../../../../lib/masterDataStore";

export interface OrderFilterBarProps {
  filterType: string;
  onChangeFilterType: (val: string) => void;
  dateRange: DateRangePickerValue;
  onChangeDateRange: (val: DateRangePickerValue) => void;
  filterRegion: string;
  onChangeFilterRegion: (val: string) => void;
  activeRegions: MasterRegion[];
  filterCustomer: string;
  onChangeFilterCustomer: (val: string) => void;
  filterLocation: string;
  onChangeFilterLocation: (val: string) => void;
  filterSalesPerson: string;
  onChangeFilterSalesPerson: (val: string) => void;
  customerOptions: FilterSelectOption[];
  locationOptions: FilterSelectOption[];
  salesPeopleOptions: FilterSelectOption[];
  searchKeyword: string;
  onChangeSearchKeyword: (val: string) => void;
  commonSelectSx: any;
  commonMenuProps: any;
}

export const OrderFilterBar: React.FC<OrderFilterBarProps> = ({
  filterType,
  onChangeFilterType,
  dateRange,
  onChangeDateRange,
  filterRegion,
  onChangeFilterRegion,
  activeRegions,
  filterCustomer,
  onChangeFilterCustomer,
  filterLocation,
  onChangeFilterLocation,
  filterSalesPerson,
  onChangeFilterSalesPerson,
  customerOptions,
  locationOptions,
  salesPeopleOptions,
  searchKeyword,
  onChangeSearchKeyword,
  commonSelectSx,
  commonMenuProps,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
      {/* HÀNG 1: Loại phiếu (PGH / PXK), Date range chuẩn, Chọn khu vực */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="w-full">
          <FormControl fullWidth size="small">
            <Select
              value={filterType}
              onChange={(e) => onChangeFilterType(e.target.value)}
              displayEmpty
              renderValue={(val) => {
                if (val === "pgh")
                  return (
                    <span className="font-normal text-slate-800">
                      Phiếu giao hàng (PGH)
                    </span>
                  );
                if (val === "pxk")
                  return (
                    <span className="font-normal text-slate-800">
                      Phiếu xuất kho (PXK)
                    </span>
                  );
                return (
                  <span className="text-slate-600 font-normal">
                    Chọn loại phiếu (Tất cả)
                  </span>
                );
              }}
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              <MenuItem value="all">
                <span className="font-normal">Chọn loại phiếu (Tất cả)</span>
              </MenuItem>
              <MenuItem value="pgh">
                <span className="font-normal">Phiếu giao hàng (PGH)</span>
              </MenuItem>
              <MenuItem value="pxk">
                <span className="font-normal">Phiếu xuất kho (PXK)</span>
              </MenuItem>
            </Select>
          </FormControl>
        </div>

        <div className="w-full">
          <DateRangePicker
            value={dateRange}
            onChange={onChangeDateRange}
            className="w-full"
          />
        </div>

        <div className="w-full">
          <FormControl fullWidth size="small">
            <Select
              value={filterRegion}
              onChange={(e) => onChangeFilterRegion(e.target.value)}
              displayEmpty
              renderValue={(val) => {
                if (!val) {
                  return (
                    <span className="text-slate-600 font-normal">
                      Chọn khu vực (Tất cả)
                    </span>
                  );
                }
                const found = activeRegions.find(
                  (r) => r.id === val || r.code === val || r.name === val,
                );
                return (
                  <span className="font-normal text-slate-800">
                    {found ? found.name : val}
                  </span>
                );
              }}
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              <MenuItem value="">
                <span className="font-normal">Chọn khu vực (Tất cả)</span>
              </MenuItem>
              {activeRegions.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  <div className="flex flex-col py-0.5">
                    <span className="font-semibold text-slate-800 text-[13px]">
                      {r.name}
                    </span>
                    {r.description && (
                      <span className="text-[11px] text-slate-500">
                        {r.description}
                      </span>
                    )}
                  </div>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </div>
      </div>

      {/* HÀNG 2: Chọn khách hàng, Chọn địa điểm, Chọn người phụ trách */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SearchableFilterSelect
          value={filterCustomer}
          onChange={onChangeFilterCustomer}
          options={customerOptions}
          placeholder="Chọn khách hàng (Tất cả)"
          searchPlaceholder="Tìm nhanh khách hàng..."
          emptyText="Chưa có khách hàng nào trong danh mục"
          icon={
            <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <UserOutlined className="text-xs" />
            </div>
          }
        />

        <SearchableFilterSelect
          value={filterLocation}
          onChange={onChangeFilterLocation}
          options={locationOptions}
          placeholder="Chọn địa điểm (Tất cả)"
          searchPlaceholder="Tìm nhanh địa điểm, địa chỉ..."
          emptyText="Chưa có địa điểm nào trong danh mục"
          icon={
            <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500">
              <EnvironmentOutlined className="text-xs" />
            </div>
          }
        />

        <SearchableFilterSelect
          value={filterSalesPerson}
          onChange={onChangeFilterSalesPerson}
          options={salesPeopleOptions}
          placeholder="Người phụ trách (Tất cả)"
          searchPlaceholder="Tìm nhanh người phụ trách..."
          emptyText="Chưa có người phụ trách nào"
          icon={
            <div className="w-5 h-5 rounded-md bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <TeamOutlined className="text-xs" />
            </div>
          }
        />
      </div>

      {/* HÀNG 3: THANH TÌM KIẾM FULL WIDTH */}
      <div className="pt-1">
        <div className="relative">
          <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none" />
          <input
            type="text"
            placeholder="Tìm nhanh theo mã đơn, khách hàng, địa điểm, tên sản phẩm..."
            value={searchKeyword}
            onChange={(e) => onChangeSearchKeyword(e.target.value)}
            className="w-full h-11 pl-11 pr-10 text-[13.5px] font-normal rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
          />
          {searchKeyword && (
            <button
              type="button"
              onClick={() => onChangeSearchKeyword("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm font-bold w-6 h-6 flex items-center justify-center rounded-full hover:bg-slate-100 transition cursor-pointer"
              title="Xóa tìm kiếm"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
