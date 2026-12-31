import React, { useMemo, useState } from 'react';
import {
  ContactsOutlined,
  EnvironmentOutlined,
  ShoppingOutlined,
  SyncOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../lib/httpClient';
import { syncOrdersFromBackend } from '../../lib/kitchenProductionStore';
import { showNotify } from '../../lib/notify';
import { MasterDataListPage } from './MasterDataListPage';
import { SalesPeopleManagerModal } from './SalesPeopleManagerModal';
import { CustomerProductsModal } from './CustomerProductsModal';
import { CustomerZaloSourcesModal } from './CustomerZaloSourcesModal';
import { ZaloIcon } from '../../components/ui/ZaloIcon';
import { formatCurrencyVnd } from '../../lib/formatters';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterRegion,
  MasterShipper,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import {
  formatSalesPersonLabel,
  UNASSIGNED_SALES_PERSON_VALUE,
  useSalesPeople,
} from '../../lib/salesPeopleStore';

export const CustomerListPage: React.FC = () => {
  const cus = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const locs = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const [productModalCustomer, setProductModalCustomer] = useState<MasterCustomer | null>(null);
  const [zaloModalCustomer, setZaloModalCustomer] = useState<MasterCustomer | null>(null);

  return (
    <>
    <MasterDataListPage<MasterCustomer>
      title="KHÁCH HÀNG"
      icon={<ContactsOutlined />}
      entityLabel="khách hàng"
      createLabel="+ TẠO KHÁCH HÀNG"
      rows={cus.list}
      searchPlaceholder="Tìm nhanh theo mã, tên khách hàng, SĐT, MST, đại diện..."
      searchText={(r) => `${r.code} ${r.name} ${r.phone} ${r.taxCode} ${r.representative ?? ''} ${r.address}`}
      columns={[
        { header: 'Mã KH', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        {
          header: 'Khách hàng',
          render: (r) => (
            <div>
              <div className="font-bold text-slate-900 uppercase">{r.name}</div>
              <div className="text-[11px] text-slate-400">MST: {r.taxCode || '—'}</div>
            </div>
          ),
        },
        { header: 'Đại diện', render: (r) => <span className="text-slate-700 font-medium">{r.representative || '—'}</span> },
        { header: 'SĐT', render: (r) => <span className="text-slate-600">{r.phone || '—'}</span> },
        { header: 'Địa chỉ', render: (r) => <span className="text-slate-600">{r.address || '—'}</span> },
        {
          header: 'Dư nợ cũ',
          align: 'right',
          render: (r) => {
            const val = Number(r.openingDebt ?? 0);
            return (
              <span className={`font-bold tabular-nums ${val > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                {val > 0 ? formatCurrencyVnd(val) : '0 đ'}
              </span>
            );
          },
        },
        {
          header: 'Số địa điểm',
          align: 'center',
          render: (r) => (
            <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              {locs.list.filter((l) => l.customerId === r.id && l.active).length}
            </span>
          ),
        },
        {
          header: 'SP sử dụng',
          align: 'center',
          render: (r) => {
            const count = r.allowedProductIds?.length ?? 0;
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setProductModalCustomer(r);
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                  count > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
                title="Cài đặt danh sách sản phẩm khách hàng này sử dụng"
              >
                <ShoppingOutlined />
                {count > 0 ? `${count} SP` : 'Tất cả SP'}
              </button>
            );
          },
        },
        {
          header: 'Zalo AI',
          align: 'center',
          render: (r) => (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZaloModalCustomer(r);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 transition hover:bg-sky-100 cursor-pointer"
              title="Gắn nhóm/cá nhân Zalo & xem lịch sử chat đối chiếu"
            >
              <ZaloIcon size={14} />
              Zalo
            </button>
          ),
        },
      ]}
      fields={[
        { key: 'code', label: 'Mã khách hàng', type: 'text', required: true },
        { key: 'name', label: 'Tên khách hàng', type: 'text', required: true },
        { key: 'phone', label: 'Số điện thoại', type: 'text' },
        { key: 'taxCode', label: 'Mã số thuế', type: 'text' },
        { key: 'representative', label: 'Đại diện', type: 'text', placeholder: 'VD: Ông Nguyễn Văn A (Giám đốc)' },
        { key: 'openingDebt', label: 'Dư nợ cũ ban đầu (VNĐ)', type: 'number', placeholder: 'VD: 15000000' },
        { key: 'address', label: 'Địa chỉ', type: 'text' },
        { key: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        phone: r?.phone ?? '',
        taxCode: r?.taxCode ?? '',
        representative: r?.representative ?? '',
        openingDebt: r?.openingDebt ? String(r.openingDebt) : '0',
        address: r?.address ?? '',
        note: r?.note ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('cus'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        phone: v.phone.trim(),
        taxCode: v.taxCode.trim(),
        representative: v.representative.trim(),
        openingDebt: Number(v.openingDebt) || 0,
        address: v.address.trim(),
        note: v.note.trim(),
        allowedProductIds: old?.allowedProductIds ?? [],
        active: old?.active ?? true,
      })}
      onSave={cus.upsert}
      onDelete={(r) => {
        cus.upsert({ ...r, active: false }); // Soft delete
        return null;
      }}
    />
    <CustomerProductsModal
      open={Boolean(productModalCustomer)}
      customer={productModalCustomer}
      onClose={() => setProductModalCustomer(null)}
    />
    <CustomerZaloSourcesModal
      open={Boolean(zaloModalCustomer)}
      customer={zaloModalCustomer}
      onClose={() => setZaloModalCustomer(null)}
    />
    </>
  );
};

export const LocationListPage: React.FC = () => {
  const cus = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const locs = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const regions = useMasterList<MasterRegion>(MASTER_KEYS.regions);
  const shippers = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const salesPeople = useSalesPeople();
  const [salesManagerOpen, setSalesManagerOpen] = useState(false);
  const [syncingDebt, setSyncingDebt] = useState(false);

  const handleSyncDebtCustomers = async () => {
    if (syncingDebt) return;
    const confirmed = window.confirm(
      'Cập nhật lại Khách hàng cho toàn bộ đơn hàng (PGH/PXK), phiếu thu công nợ và nguồn Zalo theo danh sách Địa điểm hiện tại?',
    );
    if (!confirmed) return;
    setSyncingDebt(true);
    try {
      const res = await httpRequest<{
        updatedOrders: number;
        updatedDebtReceipts: number;
        updatedZaloSources: number;
      }>('/customers/locations/sync-customers', { method: 'POST' });
      await syncOrdersFromBackend();
      window.dispatchEvent(new Event('vt-debt-receipts-changed'));
      const total =
        (res?.updatedOrders ?? 0) +
        (res?.updatedDebtReceipts ?? 0) +
        (res?.updatedZaloSources ?? 0);
      if (total > 0) {
        showNotify(
          'success',
          `Đã cập nhật công nợ theo danh sách mới: ${res.updatedOrders} đơn hàng, ${res.updatedDebtReceipts} phiếu thu, ${res.updatedZaloSources} nguồn Zalo.`,
        );
      } else {
        showNotify(
          'info',
          'Toàn bộ đơn hàng và công nợ đã khớp danh sách địa điểm hiện tại (0 mục cần cập nhật).',
        );
      }
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || 'Không thể đồng bộ công nợ theo danh sách địa điểm.',
      );
    } finally {
      setSyncingDebt(false);
    }
  };

  const cusOptions = cus.list.map((c) => ({ value: c.id, label: c.name }));
  const regionOptions = regions.list
    .filter((r) => r.active !== false)
    .map((r) => ({ value: r.id, label: r.name }));
  const shipperOptions = shippers.list
    .filter((s) => s.active !== false)
    .map((s) => ({
      value: s.id,
      label: s.vehicleType ? `${s.name} (${s.vehicleType})` : s.name,
    }));

  const salesPersonOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const sp of salesPeople.list) {
      const label = formatSalesPersonLabel(sp);
      if (label) map.set(label.toLowerCase(), label);
    }
    for (const loc of locs.list) {
      const legacy = (loc.salesPerson || '').trim();
      if (legacy && !map.has(legacy.toLowerCase())) {
        map.set(legacy.toLowerCase(), legacy);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((label) => ({ value: label, label }));
  }, [salesPeople.list, locs.list]);

  const cusName = (id: string) => cus.list.find((c) => c.id === id)?.name ?? '—';
  const regionName = (id?: string) => regions.list.find((r) => r.id === id)?.name ?? '—';
  const shipperName = (id?: string) => shippers.list.find((s) => s.id === id)?.name ?? '—';

  return (
    <>
    <MasterDataListPage<MasterLocation>
      title="ĐIỂM GIAO HÀNG"
      icon={<EnvironmentOutlined />}
      entityLabel="địa điểm"
      createLabel="+ TẠO ĐỊA ĐIỂM"
      rows={locs.list}
      searchPlaceholder="Tìm nhanh theo mã, tên địa điểm, tên kho, khách hàng, địa chỉ, liên hệ..."
      searchText={(r) =>
        `${r.code} ${r.name} ${r.warehouseName ?? ''} ${cusName(r.customerId)} ${regionName(r.regionId)} ${shipperName(r.shipperId)} ${r.address} ${r.contactName} ${r.salesPerson ?? ''}`
      }
      extraHeaderActions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingDebt}
            onClick={handleSyncDebtCustomers}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold tracking-wide flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            title="Cập nhật lại khách hàng cho tất cả đơn hàng và công nợ theo danh sách địa điểm mới"
          >
            <SyncOutlined spin={syncingDebt} />
            {syncingDebt ? 'Đang cập nhật...' : 'Cập nhật công nợ'}
          </button>
          <button
            type="button"
            onClick={() => setSalesManagerOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-blue-600/90 hover:bg-blue-500 text-white text-xs font-extrabold tracking-wide flex items-center gap-1.5 shadow-sm transition cursor-pointer"
          >
            <TeamOutlined />
            Người phụ trách ({salesPeople.list.length})
          </button>
        </div>
      }
      filters={[
        { allLabel: 'Chọn khách hàng (Tất cả)', options: cusOptions, predicate: (r, v) => r.customerId === v },
        { allLabel: 'Chọn khu vực (Tất cả)', options: regionOptions, predicate: (r, v) => r.regionId === v },
        {
          allLabel: 'Người phụ trách (Tất cả)',
          options: [
            ...salesPersonOptions,
            { value: UNASSIGNED_SALES_PERSON_VALUE, label: '— Chưa gắn người phụ trách —' },
          ],
          predicate: (r, v) => {
            const val = (r.salesPerson || '').trim();
            if (v === UNASSIGNED_SALES_PERSON_VALUE) return !val;
            return val.toLowerCase() === v.toLowerCase();
          },
        },
      ]}
      columns={[
        { header: 'Mã ĐĐ', render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span> },
        {
          header: 'Địa điểm',
          render: (r) => (
            <div>
              <div className="font-bold text-slate-900">{r.name}</div>
              <div className="text-[11px] text-slate-400">{r.address || '—'}</div>
            </div>
          ),
        },
        {
          header: 'Tên kho hàng',
          render: (r) => (
            <span className="text-xs font-semibold text-slate-700">
              {r.warehouseName || '—'}
            </span>
          ),
        },
        { header: 'Khách hàng', render: (r) => <span className="font-semibold text-slate-800 uppercase">{cusName(r.customerId)}</span> },
        {
          header: 'Khu vực / Ship',
          render: (r) => {
            const ship = shippers.list.find((s) => s.id === r.shipperId);
            return (
              <div className="text-[11px]">
                <div className="font-semibold text-slate-700">{regionName(r.regionId)}</div>
                <div className="text-slate-500">
                  Ship: {shipperName(r.shipperId)}
                  {ship?.feeType === 'per_qty' ? (
                    <span className="ml-1 text-emerald-700 font-bold">
                      ({formatCurrencyVnd(ship.unitFee ?? 0)}/chai)
                    </span>
                  ) : Number(r.fixedShipFee ?? 0) > 0 ? (
                    <span className="ml-1 text-blue-700 font-bold">
                      (Khoán {formatCurrencyVnd(r.fixedShipFee ?? 0)})
                    </span>
                  ) : null}
                </div>
              </div>
            );
          },
        },
        {
          header: 'Liên hệ & Phụ trách BH',
          render: (r) => (
            <div className="text-[11px]">
              <div className="text-slate-700 font-medium">{r.contactName || '—'}</div>
              {r.salesPerson && <div className="text-blue-700 font-semibold">BH: {r.salesPerson}</div>}
            </div>
          ),
        },
        {
          header: 'Số bản in (Print)',
          align: 'center',
          render: (r) => <span className="font-bold text-slate-700">{r.print ?? r.copies ?? 2} bản</span>,
        },
      ]}
      fields={[
        { key: 'code', label: 'Mã địa điểm', type: 'text', required: true },
        { key: 'name', label: 'Tên địa điểm', type: 'text', required: true },
        { key: 'customerId', label: 'Thuộc khách hàng', type: 'select', required: true, options: cusOptions },
        { key: 'print', label: 'Số bản in (print - Mặc định 2)', type: 'number' },
        {
          key: 'contactName',
          label: 'Người liên hệ & SĐT',
          type: 'text',
          placeholder: 'VD: Chị Mai - 0963456781',
        },
        {
          key: 'salesPerson',
          label: 'Phụ trách bán hàng',
          type: 'select',
          options: salesPersonOptions,
          helperText: 'Thêm/sửa danh sách người phụ trách bằng nút "Người phụ trách" trên thanh tiêu đề.',
        },
        { key: 'regionId', label: 'Khu vực giao hàng', type: 'select', options: regionOptions },
        {
          key: 'shipperId',
          label: 'Đơn vị ship mặc định',
          type: 'select',
          options: shipperOptions,
          helperText: (v) => {
            const ship = shippers.list.find((s) => s.id === v.shipperId);
            if (!ship) return null;
            return ship.feeType === 'per_qty'
              ? `Ship "${ship.name}" tính theo số lượng: ${formatCurrencyVnd(ship.unitFee ?? 0)}/chai (nhân với SL giao trên PXK).`
              : `Ship "${ship.name}" tính theo hình thức Khoán — nhập phí ship cố định cho điểm này ở ô bên cạnh.`;
          },
        },
        {
          key: 'fixedShipFee',
          label: 'Phí ship khoán cố định (VNĐ/chuyến)',
          type: 'number',
          placeholder: 'VD: 35000',
          visibleWhen: (v) => {
            const ship = shippers.list.find((s) => s.id === v.shipperId);
            return !ship || ship.feeType !== 'per_qty';
          },
          helperText: 'Áp dụng khi Ship là loại Khoán (mỗi PXK của điểm này tính 1 chuyến cố định).',
        },
        {
          key: 'warehouseName',
          label: 'Tên kho hàng',
          type: 'text',
          placeholder: 'VD: Kho tổng Cầu Giấy (không bắt buộc)',
        },
        { key: 'address', label: 'Địa chỉ giao hàng', type: 'text' },
      ]}
      toForm={(r) => ({
        code: r?.code ?? '',
        name: r?.name ?? '',
        customerId: r?.customerId ?? '',
        print: String(r?.print ?? r?.copies ?? 2),
        regionId: r?.regionId ?? '',
        shipperId: r?.shipperId ?? '',
        fixedShipFee: String(r?.fixedShipFee ?? 0),
        contactName: r?.contactName ?? '',
        salesPerson: r?.salesPerson ?? '',
        warehouseName: r?.warehouseName ?? '',
        address: r?.address ?? '',
      })}
      fromForm={(v, old) => ({
        id: old?.id ?? newId('loc'),
        code: v.code.trim().toUpperCase(),
        name: v.name.trim(),
        warehouseName: v.warehouseName.trim(),
        customerId: v.customerId,
        print: Number(v.print) || 2,
        copies: Number(v.print) || 2,
        regionId: v.regionId || '',
        shipperId: v.shipperId || '',
        fixedShipFee: Math.max(0, Number(v.fixedShipFee) || 0),
        contactName: v.contactName.trim(),
        phone: '',
        salesPerson: v.salesPerson.trim(),
        address: v.address.trim(),
        applyVat: old?.applyVat ?? true,
        showPriceOnSlip: old?.showPriceOnSlip === true,
        active: old?.active ?? true,
      })}
      onSave={locs.upsert}
      onImportMany={locs.upsertMany}
      onDelete={(r) => {
        locs.upsert({ ...r, active: false });
        return null;
      }}
    />
    <SalesPeopleManagerModal
      open={salesManagerOpen}
      onClose={() => setSalesManagerOpen(false)}
      customers={cus.list}
      locations={locs.list}
      onBulkUpdateLocations={locs.upsertMany}
    />
    </>
  );
};
