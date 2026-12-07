import React, { useEffect, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import { commonSelectSx, commonMenuProps } from '../../../styles/commonUiTheme';
import {
  CheckOutlined,
  CloseOutlined,
  ContactsOutlined,
  EnvironmentOutlined,
  CarOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../../lib/httpClient';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterRegion,
  MasterShipper,
  refreshMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';
import { showNotify } from '../../../lib/notify';
import {
  formatSalesPersonLabel,
  useSalesPeople,
} from '../../../lib/salesPeopleStore';

export type QuickCreateEntityMode = 'customer' | 'location' | 'shipper';

interface QuickCreateEntityModalProps {
  mode: QuickCreateEntityMode | null;
  onClose: () => void;
  defaultCustomerId?: string;
  onCreatedCustomer?: (customerId: string) => void;
  onCreatedLocation?: (
    locationId: string,
    customerId: string,
    shipperId?: string,
  ) => void;
  onCreatedShipper?: (shipperId: string) => void;
}

export const QuickCreateEntityModal: React.FC<QuickCreateEntityModalProps> = ({
  mode,
  onClose,
  defaultCustomerId = '',
  onCreatedCustomer,
  onCreatedLocation,
  onCreatedShipper,
}) => {
  const { list: masterCustomers } = useMasterList<MasterCustomer>(
    MASTER_KEYS.customers,
  );
  const { list: salesPeopleList } = useSalesPeople();
  const { list: masterRegions } = useMasterList<MasterRegion>(
    MASTER_KEYS.regions,
  );
  const { list: masterShippers } = useMasterList<MasterShipper>(
    MASTER_KEYS.shippers,
  );

  const [activeMode, setActiveMode] = useState<QuickCreateEntityMode>('location');
  const [submitting, setSubmitting] = useState(false);

  // Customer form
  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custTaxCode, setCustTaxCode] = useState('');
  const [custRepresentative, setCustRepresentative] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custNote, setCustNote] = useState('');

  // Location form
  const [locCode, setLocCode] = useState('');
  const [locName, setLocName] = useState('');
  const [locCustomerId, setLocCustomerId] = useState('');
  const [locWarehouseName, setLocWarehouseName] = useState('');
  const [locAddress, setLocAddress] = useState('');
  const [locContactName, setLocContactName] = useState('');
  const [locSalesPerson, setLocSalesPerson] = useState('');
  const [locRegionId, setLocRegionId] = useState('');
  const [locShipperId, setLocShipperId] = useState('');
  const [locPrintCopies, setLocPrintCopies] = useState('2');

  // Shipper form
  const [shipCode, setShipCode] = useState('');
  const [shipName, setShipName] = useState('');
  const [shipPhone, setShipPhone] = useState('');
  const [shipVehicleType, setShipVehicleType] = useState('');
  const [shipNote, setShipNote] = useState('');

  useEffect(() => {
    if (!mode) return;
    setActiveMode(mode);
    setSubmitting(false);

    // Reset forms
    setCustCode('');
    setCustName('');
    setCustPhone('');
    setCustTaxCode('');
    setCustRepresentative('');
    setCustAddress('');
    setCustNote('');

    setLocCode('');
    setLocName('');
    setLocCustomerId(defaultCustomerId || '');
    setLocWarehouseName('');
    setLocAddress('');
    setLocContactName('');
    setLocSalesPerson('');
    setLocRegionId('');
    setLocShipperId('');
    setLocPrintCopies('2');

    setShipCode('');
    setShipName('');
    setShipPhone('');
    setShipVehicleType('');
    setShipNote('');
  }, [mode, defaultCustomerId]);

  if (!mode) return null;

  const activeCustomers = masterCustomers.filter((c) => c.active !== false);
  const activeRegions = masterRegions.filter((r) => r.active !== false);
  const activeShippers = masterShippers.filter((s) => s.active !== false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    try {
      setSubmitting(true);

      if (activeMode === 'customer') {
        if (!custCode.trim() || !custName.trim()) {
          showNotify('warning', 'Vui lòng nhập Mã khách hàng và Tên khách hàng!');
          return;
        }
        const created = await httpRequest<any>('/customers', {
          method: 'POST',
          body: JSON.stringify({
            code: custCode.trim().toUpperCase(),
            name: custName.trim(),
            phone: custPhone.trim(),
            taxCode: custTaxCode.trim(),
            representative: custRepresentative.trim(),
            address: custAddress.trim(),
            note: custNote.trim(),
          }),
        });
        await refreshMasterList<MasterCustomer>(MASTER_KEYS.customers);
        const createdId = created?.id ? String(created.id) : '';
        showNotify('success', `Đã tạo khách hàng "${custName.trim()}" thành công!`);
        if (createdId && onCreatedCustomer) {
          onCreatedCustomer(createdId);
        }
        onClose();
        return;
      }

      if (activeMode === 'location') {
        if (!locCode.trim() || !locName.trim() || !locCustomerId) {
          showNotify(
            'warning',
            'Vui lòng nhập Mã địa điểm, Tên địa điểm và chọn Khách hàng!',
          );
          return;
        }
        const created = await httpRequest<any>(
          `/customers/${Number(locCustomerId)}/locations`,
          {
            method: 'POST',
            body: JSON.stringify({
              code: locCode.trim().toUpperCase(),
              name: locName.trim(),
              warehouseName: locWarehouseName.trim(),
              address: locAddress.trim(),
              receiverName: locContactName.trim(),
              receiverPhone: '',
              salesPerson: locSalesPerson.trim(),
              regionId: locRegionId ? Number(locRegionId) : null,
              shipperId: locShipperId ? Number(locShipperId) : null,
              printCopies: Math.max(1, Number(locPrintCopies) || 2),
              applyVat: true,
            }),
          },
        );
        await refreshMasterList(MASTER_KEYS.locations);
        const createdId = created?.id ? String(created.id) : '';
        showNotify('success', `Đã tạo địa điểm "${locName.trim()}" thành công!`);
        if (createdId && onCreatedLocation) {
          onCreatedLocation(
            createdId,
            String(locCustomerId),
            locShipperId || undefined,
          );
        }
        onClose();
        return;
      }

      if (activeMode === 'shipper') {
        if (!shipCode.trim() || !shipName.trim()) {
          showNotify('warning', 'Vui lòng nhập Mã ship và Tên đơn vị ship!');
          return;
        }
        const created = await httpRequest<any>('/customers/shippers', {
          method: 'POST',
          body: JSON.stringify({
            code: shipCode.trim().toUpperCase(),
            name: shipName.trim(),
            phone: shipPhone.trim(),
            vehicleType: shipVehicleType.trim(),
            note: shipNote.trim(),
          }),
        });
        await refreshMasterList<MasterShipper>(MASTER_KEYS.shippers);
        const createdId = created?.id ? String(created.id) : '';
        showNotify('success', `Đã tạo đơn vị ship "${shipName.trim()}" thành công!`);
        if (createdId && onCreatedShipper) {
          onCreatedShipper(createdId);
        }
        onClose();
      }
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || 'Không thể lưu dữ liệu lên hệ thống. Vui lòng thử lại!',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titleMap: Record<QuickCreateEntityMode, string> = {
    customer: 'TẠO NHANH KHÁCH HÀNG',
    location: 'TẠO NHANH ĐỊA ĐIỂM GIAO HÀNG',
    shipper: 'TẠO NHANH ĐƠN VỊ SHIP / GIAO VẬN',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <header className="bg-[#0f172a] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {activeMode === 'customer' && (
              <ContactsOutlined className="text-blue-400 text-base" />
            )}
            {activeMode === 'location' && (
              <EnvironmentOutlined className="text-rose-400 text-base" />
            )}
            {activeMode === 'shipper' && (
              <CarOutlined className="text-emerald-400 text-base" />
            )}
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider">
                {titleMap[activeMode]}
              </h3>
              <p className="text-[11px] text-slate-400">
                Lưu trực tiếp vào hệ thống và tự động chọn vào đơn hàng hiện tại
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer transition"
          >
            <CloseOutlined />
          </button>
        </header>

        {/* TABS CHUYỂN NHANH GIỮA KHÁCH HÀNG / ĐỊA ĐIỂM / SHIP */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex items-center gap-2">
          {(
            [
              { key: 'customer', label: 'Khách hàng', icon: <ContactsOutlined /> },
              { key: 'location', label: 'Địa điểm', icon: <EnvironmentOutlined /> },
              { key: 'shipper', label: 'Ship / Giao vận', icon: <CarOutlined /> },
            ] as const
          ).map((tab) => {
            const isActive = activeMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveMode(tab.key)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* BODY FORM */}
        <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
          {activeMode === 'customer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Mã khách hàng <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={custCode}
                  onChange={(e) => setCustCode(e.target.value)}
                  placeholder="VD: KH-001"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Tên khách hàng <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="VD: Công ty TNHH ABC"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Số điện thoại
                </label>
                <input
                  type="text"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="VD: 0912345678"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Mã số thuế
                </label>
                <input
                  type="text"
                  value={custTaxCode}
                  onChange={(e) => setCustTaxCode(e.target.value)}
                  placeholder="VD: 0109969184"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Đại diện
                </label>
                <input
                  type="text"
                  value={custRepresentative}
                  onChange={(e) => setCustRepresentative(e.target.value)}
                  placeholder="VD: Ông Nguyễn Văn A"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Địa chỉ
                </label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="VD: Cầu Giấy, Hà Nội"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={custNote}
                  onChange={(e) => setCustNote(e.target.value)}
                  placeholder="Ghi chú thêm..."
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none resize-none"
                />
              </div>
            </div>
          )}

          {activeMode === 'location' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Mã địa điểm <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={locCode}
                  onChange={(e) => setLocCode(e.target.value)}
                  placeholder="VD: LOC-01"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Tên địa điểm <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="VD: Keangnam Landmark 72"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Thuộc khách hàng <span className="text-rose-500">*</span>
                </label>
                <FormControl fullWidth size="small">
                  <Select
                    displayEmpty
                    value={locCustomerId}
                    onChange={(e) => setLocCustomerId(String(e.target.value))}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                    renderValue={(val) => {
                      if (!val) {
                        return (
                          <span className="text-slate-400 font-normal">
                            -- Chọn khách hàng --
                          </span>
                        );
                      }
                      const found = activeCustomers.find((c) => c.id === val);
                      return (
                        <span className="font-semibold text-slate-900">
                          {found ? `${found.name} (${found.code})` : val}
                        </span>
                      );
                    }}
                  >
                    <MenuItem value="">
                      <span className="text-slate-400">-- Chọn khách hàng --</span>
                    </MenuItem>
                    {activeCustomers.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        <span className="font-semibold text-slate-800">{c.name}</span>
                        <span className="ml-1.5 text-xs text-slate-400">({c.code})</span>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Tên kho hàng (Không bắt buộc)
                </label>
                <input
                  type="text"
                  value={locWarehouseName}
                  onChange={(e) => setLocWarehouseName(e.target.value)}
                  placeholder="VD: Kho Tổng Hà Nội"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Người liên hệ &amp; SĐT
                </label>
                <input
                  type="text"
                  value={locContactName}
                  onChange={(e) => setLocContactName(e.target.value)}
                  placeholder="VD: Chị Mai - 0963456781"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Phụ trách bán hàng
                </label>
                <FormControl fullWidth size="small">
                  <Select
                    displayEmpty
                    value={locSalesPerson}
                    onChange={(e) => setLocSalesPerson(String(e.target.value))}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                    renderValue={(val) => {
                      if (!val) {
                        return (
                          <span className="text-slate-400 font-normal">
                            -- Chọn người phụ trách --
                          </span>
                        );
                      }
                      return <span className="font-medium text-slate-800">{val}</span>;
                    }}
                  >
                    <MenuItem value="">
                      <span className="text-slate-400">-- Không chọn --</span>
                    </MenuItem>
                    {salesPeopleList.map((sp) => {
                      const label = formatSalesPersonLabel(sp);
                      return (
                        <MenuItem key={sp.id} value={label}>
                          {label}
                        </MenuItem>
                      );
                    })}
                  </Select>
                </FormControl>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Khu vực giao hàng
                </label>
                <FormControl fullWidth size="small">
                  <Select
                    displayEmpty
                    value={locRegionId}
                    onChange={(e) => setLocRegionId(String(e.target.value))}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                    renderValue={(val) => {
                      if (!val) {
                        return (
                          <span className="text-slate-400 font-normal">
                            -- Chọn khu vực --
                          </span>
                        );
                      }
                      const found = activeRegions.find((r) => r.id === val);
                      return (
                        <span className="font-semibold text-slate-900">
                          {found ? found.name : val}
                        </span>
                      );
                    }}
                  >
                    <MenuItem value="">
                      <span className="text-slate-400">-- Chọn khu vực --</span>
                    </MenuItem>
                    {activeRegions.map((r) => (
                      <MenuItem key={r.id} value={r.id}>
                        {r.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Đơn vị ship mặc định
                </label>
                <FormControl fullWidth size="small">
                  <Select
                    displayEmpty
                    value={locShipperId}
                    onChange={(e) => setLocShipperId(String(e.target.value))}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                    renderValue={(val) => {
                      if (!val) {
                        return (
                          <span className="text-slate-400 font-normal">
                            -- Chọn đơn vị ship mặc định --
                          </span>
                        );
                      }
                      const found = activeShippers.find((s) => s.id === val);
                      return (
                        <span className="font-semibold text-slate-900">
                          {found
                            ? found.vehicleType
                              ? `${found.name} (${found.vehicleType})`
                              : found.name
                            : val}
                        </span>
                      );
                    }}
                  >
                    <MenuItem value="">
                      <span className="text-slate-400">
                        -- Chọn đơn vị ship mặc định --
                      </span>
                    </MenuItem>
                    {activeShippers.map((s) => (
                      <MenuItem key={s.id} value={s.id}>
                        {s.vehicleType ? `${s.name} (${s.vehicleType})` : s.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Số bản in (Mặc định 2)
                </label>
                <input
                  type="number"
                  min={1}
                  value={locPrintCopies}
                  onChange={(e) => setLocPrintCopies(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Địa chỉ giao hàng
                </label>
                <input
                  type="text"
                  value={locAddress}
                  onChange={(e) => setLocAddress(e.target.value)}
                  placeholder="VD: Phạm Hùng, Nam Từ Liêm, Hà Nội"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {activeMode === 'shipper' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Mã đơn vị ship <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={shipCode}
                  onChange={(e) => setShipCode(e.target.value)}
                  placeholder="VD: SHIP-01"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Tên đơn vị / Nhân viên ship <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={shipName}
                  onChange={(e) => setShipName(e.target.value)}
                  placeholder="VD: Anh Hùng / Grab / Xe tải 1"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Số điện thoại
                </label>
                <input
                  type="text"
                  value={shipPhone}
                  onChange={(e) => setShipPhone(e.target.value)}
                  placeholder="VD: 0987654321"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Phương tiện / Loại xe
                </label>
                <input
                  type="text"
                  value={shipVehicleType}
                  onChange={(e) => setShipVehicleType(e.target.value)}
                  placeholder="VD: Xe máy / Xe tải 500kg"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={shipNote}
                  onChange={(e) => setShipNote(e.target.value)}
                  placeholder="Ghi chú thêm..."
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none resize-none"
                />
              </div>
            </div>
          )}

          {/* FOOTER */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
            >
              <CheckOutlined />
              <span>{submitting ? 'Đang lưu...' : 'Lưu & Chọn ngay'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
