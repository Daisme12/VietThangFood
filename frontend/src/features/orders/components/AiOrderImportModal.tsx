import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FormControl, ListSubheader, MenuItem, Select } from '@mui/material';
import { SingleDatePicker } from '../../../components/ui/DateRangePicker';
import {
  AppstoreOutlined,
  BookOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  FileExcelOutlined,
  FireOutlined,
  InfoCircleOutlined,
  PictureOutlined,
  PlusCircleOutlined,
  PlusOutlined,
  RollbackOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import { httpRequest } from '../../../lib/httpClient';
import { showNotify } from '../../../lib/notify';
import { formatCurrencyVnd, getSystemToday } from '../../../lib/formatters';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterRegionPrice,
  MasterShipper,
  useMasterList,
} from '../../../lib/masterDataStore';
import { syncOrdersFromBackend } from '../../../lib/kitchenProductionStore';
import { commonMenuProps, commonSelectSx } from '../../../styles/commonUiTheme';

interface ParsedAiItem {
  rawText: string;
  productId: number | null;
  productCode: string | null;
  productName: string | null;
  unit: string | null;
  qty: number;
  returnedQty?: number;
  unitPrice: number;
  vatRate: number;
  confidence: 'high' | 'needs_review';
  warning?: string | null;
  editedByUser?: boolean;
  initialProductId?: number | null;
  initialProductName?: string | null;
}

interface ParsedAiOrderCard {
  rawLocationText: string;
  locationId: number | null;
  locationName: string | null;
  locationAddress: string | null;
  customerId: number | null;
  customerName: string | null;
  regionId: number | null;
  regionName: string | null;
  shipperName: string | null;
  applyVat: boolean;
  orderDate: string;
  note: string;
  needsReview: boolean;
  warning?: string | null;
  items: ParsedAiItem[];
  subtotal: number;
  totalVat: number;
  totalAmount: number;
  editedLocationByUser?: boolean;
  initialLocationId?: number | null;
  initialLocationName?: string | null;
  skipped?: boolean;
}

interface AliasItem {
  kind: 'product' | 'location';
  phrase: string;
  targetId: number;
  targetName: string;
  targetCode: string | null;
}

const SEARCHABLE_MENU_PROPS = {
  ...commonMenuProps,
  autoFocus: false,
  sx: { zIndex: 1700 },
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

const SearchListSubheader: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  inputName: string;
}> = ({ value, onChange, placeholder, inputName }) => (
  <ListSubheader
    disableSticky={false}
    sx={{
      p: 1.25,
      backgroundColor: '#ffffff',
      borderBottom: '1px solid #e2e8f0',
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
        name={inputName}
        autoComplete="new-password"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
        autoFocus
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2.5 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
        >
          ×
        </button>
      )}
    </div>
  </ListSubheader>
);

function normalizeSearch(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function cleanPhraseForAlias(raw: string): string {
  return (raw || '')
    .replace(/\b\d+\s*(chai|cốc|ly|hộp|túi|bịch|kg|lít|ml|l)?\b/gi, ' ')
    .replace(/[+\-:,.;()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// DROPDOWN ĐỊA ĐIỂM CÓ SEARCH RIÊNG (KHÔNG BỊ TRẮNG KHI TÌM, GIỐNG CÁC TRANG)
// ============================================================================
interface SearchableLocationSelectProps {
  value: string;
  locations: MasterLocation[];
  customersMap: Map<string, string>;
  placeholder: string;
  highlightWarning?: boolean;
  disabled?: boolean;
  onChange: (nextId: string) => void;
}

const SearchableLocationSelect: React.FC<SearchableLocationSelectProps> = ({
  value,
  locations,
  customersMap,
  placeholder,
  highlightWarning,
  disabled,
  onChange,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const kw = normalizeSearch(search);
    if (!kw) return locations;
    return locations.filter((l) => {
      const custName = customersMap.get(String(l.customerId)) || '';
      return (
        normalizeSearch(l.name).includes(kw) ||
        normalizeSearch(l.address || '').includes(kw) ||
        normalizeSearch(custName).includes(kw)
      );
    });
  }, [locations, customersMap, search]);

  return (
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
            return (
              <span
                className={
                  highlightWarning
                    ? 'text-amber-700 font-semibold text-xs'
                    : 'text-slate-400 font-normal text-xs'
                }
              >
                {placeholder}
              </span>
            );
          }
          const found = locations.find((l) => String(l.id) === String(selected));
          if (!found) return <span className="text-slate-700 font-bold text-xs">{selected}</span>;
          const custName = customersMap.get(String(found.customerId));
          return (
            <span className="font-bold text-slate-900 text-xs truncate">
              {found.name}
              {custName ? <span className="text-slate-400 font-medium"> — {custName}</span> : null}
            </span>
          );
        }}
        startAdornment={
          <div className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-100/80 flex items-center justify-center text-emerald-600 mr-2 shrink-0">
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
        sx={{
          ...commonSelectSx,
          height: '40px',
          bgcolor: highlightWarning ? '#fffbeb' : '#ffffff',
        }}
        MenuProps={SEARCHABLE_MENU_PROPS}
      >
        <SearchListSubheader
          value={search}
          onChange={setSearch}
          inputName="vt_loc_filter_nofill"
          placeholder="Tìm địa điểm, khách hàng, địa chỉ..."
        />

        <MenuItem value="">
          <span className="text-slate-500 font-semibold text-xs">{placeholder}</span>
        </MenuItem>

        {filtered.length === 0 ? (
          <MenuItem disabled>
            <span className="text-slate-400 text-xs italic">Không tìm thấy địa điểm phù hợp</span>
          </MenuItem>
        ) : (
          filtered.map((l) => {
            const custName = customersMap.get(String(l.customerId));
            return (
              <MenuItem key={l.id} value={String(l.id)} sx={{ py: 1, px: 2 }}>
                <div className="flex flex-col min-w-0">
                  <span className="font-bold text-slate-900 text-xs">{l.name}</span>
                  {(custName || l.address) && (
                    <span className="text-[11px] text-slate-500 truncate">
                      {[custName, l.address].filter(Boolean).join(' • ')}
                    </span>
                  )}
                </div>
              </MenuItem>
            );
          })
        )}
      </Select>
    </FormControl>
  );
};

// ============================================================================
// DROPDOWN SẢN PHẨM CÓ SEARCH RIÊNG TỪNG DÒNG (KHÔNG ẢNH HƯỞNG DÒNG KHÁC)
// ============================================================================
interface SearchableProductSelectProps {
  value: string;
  products: MasterProduct[];
  preferredProductIds?: Set<string>;
  highlightWarning?: boolean;
  disabled?: boolean;
  onChange: (nextId: string) => void;
}

const SearchableProductSelect: React.FC<SearchableProductSelectProps> = ({
  value,
  products,
  preferredProductIds,
  highlightWarning,
  disabled,
  onChange,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const kw = normalizeSearch(search);
    const list = !kw
      ? products
      : products.filter(
          (p) =>
            normalizeSearch(p.name).includes(kw) ||
            normalizeSearch(p.code).includes(kw),
        );
    if (!preferredProductIds || preferredProductIds.size === 0) return list;
    return [...list].sort((a, b) => {
      const aPref = preferredProductIds.has(String(a.id)) ? 0 : 1;
      const bPref = preferredProductIds.has(String(b.id)) ? 0 : 1;
      return aPref - bPref;
    });
  }, [products, search, preferredProductIds]);

  return (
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
            return (
              <span className="text-amber-700 font-semibold text-xs">
                -- Chọn sản phẩm --
              </span>
            );
          }
          const found = products.find((p) => String(p.id) === String(selected));
          if (!found) return <span className="font-bold text-slate-800 text-xs">{selected}</span>;
          return (
            <span className="font-bold text-slate-900 text-xs truncate">
              {found.name}{' '}
              <span className="text-[11px] font-medium text-slate-400">({found.code})</span>
            </span>
          );
        }}
        sx={{
          ...commonSelectSx,
          height: '38px',
          bgcolor: highlightWarning ? '#fffbeb' : '#ffffff',
        }}
        MenuProps={SEARCHABLE_MENU_PROPS}
      >
        <SearchListSubheader
          value={search}
          onChange={setSearch}
          inputName="vt_prod_filter_nofill"
          placeholder="Gõ tên sản phẩm hoặc mã (VD: mận, thái xanh, cafe)..."
        />

        <MenuItem value="">
          <span className="text-amber-700 font-semibold text-xs">-- Chọn sản phẩm --</span>
        </MenuItem>

        {filtered.length === 0 ? (
          <MenuItem disabled>
            <span className="text-slate-400 text-xs italic">Không tìm thấy sản phẩm nào</span>
          </MenuItem>
        ) : (
          filtered.map((p) => {
            const isPreferred = Boolean(preferredProductIds?.has(String(p.id)));
            return (
              <MenuItem key={p.id} value={String(p.id)} sx={{ py: 0.9, px: 2 }}>
                <div className="flex items-center justify-between gap-3 w-full">
                  <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                    {isPreferred && (
                      <span className="rounded bg-emerald-100 text-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold">
                        ★ SP khách
                      </span>
                    )}
                    <span>{p.name}</span>
                    <span className="text-[11px] font-medium text-slate-400">({p.code})</span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                    {p.unit || 'Chai'}
                  </span>
                </div>
              </MenuItem>
            );
          })
        )}
      </Select>
    </FormControl>
  );
};

// ============================================================================
// TRANG CHÍNH: NHẬP ĐƠN HÀNG BẰNG AI
// ============================================================================
export const AiOrderImportPage: React.FC = () => {
  const navigate = useNavigate();
  const productsMaster = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const locationsMaster = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const customersMaster = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const regionPricesMaster = useMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);
  const shippersMaster = useMasterList<MasterShipper>(MASTER_KEYS.shippers);

  const activeProducts = useMemo(
    () => productsMaster.list.filter((p) => p.active !== false),
    [productsMaster.list],
  );
  const activeLocations = useMemo(
    () => locationsMaster.list.filter((l) => l.active !== false),
    [locationsMaster.list],
  );
  const activeShippers = useMemo(
    () => shippersMaster.list.filter((s) => s.active !== false),
    [shippersMaster.list],
  );
  const customersMap = useMemo(
    () => new Map(customersMaster.list.map((c) => [String(c.id), c.name])),
    [customersMaster.list],
  );
  const activeCustomers = useMemo(
    () =>
      customersMaster.list
        .filter((c) => c.active !== false)
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [customersMaster.list],
  );
  const customerAllowedSetById = useMemo(() => {
    const map = new Map<string, Set<string>>();
    customersMaster.list.forEach((c) => {
      if (c.allowedProductIds && c.allowedProductIds.length > 0) {
        map.set(String(c.id), new Set(c.allowedProductIds.map((pid) => String(pid))));
      }
    });
    return map;
  }, [customersMaster.list]);

  const todayIso = useMemo(() => format(getSystemToday(), 'yyyy-MM-dd'), []);
  const tomorrowIso = useMemo(() => {
    const d = getSystemToday();
    d.setDate(d.getDate() + 1);
    return format(d, 'yyyy-MM-dd');
  }, []);

  const [activeView, setActiveView] = useState<'import' | 'aliases'>('import');
  const [step, setStep] = useState<'input' | 'preview'>('input');

  // Input state
  const [orderDate, setOrderDate] = useState<string>(todayIso);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [defaultLocationId, setDefaultLocationId] = useState<string>('');
  const [rawText, setRawText] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [lastAiModel, setLastAiModel] = useState<string>('');

  // Preview state
  const [parsedOrders, setParsedOrders] = useState<ParsedAiOrderCard[]>([]);
  const [autoLearnAliases, setAutoLearnAliases] = useState<boolean>(true);
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Alias manager state
  const [aliases, setAliases] = useState<{ products: AliasItem[]; locations: AliasItem[] }>({
    products: [],
    locations: [],
  });
  const [newAliasKind, setNewAliasKind] = useState<'product' | 'location'>('product');
  const [newAliasPhrase, setNewAliasPhrase] = useState<string>('');
  const [newAliasTargetId, setNewAliasTargetId] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const parseAbortRef = useRef<AbortController | null>(null);

  const loadAliases = async () => {
    try {
      const data = await httpRequest<{ products: AliasItem[]; locations: AliasItem[] }>(
        '/orders/ai-aliases',
      );
      setAliases({
        products: Array.isArray(data?.products) ? data.products : [],
        locations: Array.isArray(data?.locations) ? data.locations : [],
      });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadAliases();
    return () => {
      if (parseAbortRef.current) {
        parseAbortRef.current.abort();
        parseAbortRef.current = null;
      }
    };
  }, []);

  const resolvePriceAndVat = (prodId: number | null, locId: number | null) => {
    const prod = activeProducts.find((p) => Number(p.id) === Number(prodId));
    const loc = activeLocations.find((l) => Number(l.id) === Number(locId));
    if (!prod) return { unitPrice: 0, vatRate: 0, prod: null, loc };

    let unitPrice = Number(prod.price) || 0;
    if (loc?.regionId) {
      const rp = regionPricesMaster.list.find(
        (r) =>
          String(r.productId) === String(prod.id) &&
          String(r.regionId) === String(loc.regionId),
      );
      if (rp && Number(rp.unitPrice) > 0) {
        unitPrice = Number(rp.unitPrice);
      }
    }
    const vatRate = loc?.applyVat ? Number(prod.vatRate ?? 0) : 0;
    return { unitPrice, vatRate, prod, loc };
  };

  const recalcOrderTotals = (ord: ParsedAiOrderCard): ParsedAiOrderCard => {
    let subtotal = 0;
    let totalVat = 0;
    let anyNeedsReview = false;
    for (const it of ord.items) {
      const billableQty = Math.max(
        0,
        (Number(it.qty) || 0) - (Number(it.returnedQty) || 0),
      );
      const lineSub = Math.round((Number(it.unitPrice) || 0) * billableQty);
      const lineVat = Math.round(lineSub * ((Number(it.vatRate) || 0) / 100));
      subtotal += lineSub;
      totalVat += lineVat;
      if (!it.productId || it.confidence === 'needs_review') {
        anyNeedsReview = true;
      }
    }
    return {
      ...ord,
      subtotal,
      totalVat,
      totalAmount: subtotal + totalVat,
      needsReview: !ord.locationId || anyNeedsReview,
    };
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        e.preventDefault();
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          setImageBase64(result);
          setImageMimeType(file.type || 'image/png');
          setUploadedFileName('Ảnh vừa dán (Clipboard)');
          showNotify('info', 'Đã nhận ảnh chụp từ Clipboard — bấm "Phân tích đơn bằng AI"!');
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        setImageBase64(String(reader.result || ''));
        setImageMimeType(file.type || 'image/jpeg');
        setUploadedFileName(file.name);
      };
      reader.readAsDataURL(file);
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.csv')) {
      try {
        if (lowerName.endsWith('.csv')) {
          const txt = await file.text();
          setRawText((prev) => (prev ? `${prev}\n\n${txt}` : txt));
          setUploadedFileName(file.name);
          showNotify('success', `Đã đọc file CSV "${file.name}"!`);
          return;
        }
        const ExcelJS = await import('exceljs');
        const wb = new ExcelJS.Workbook();
        const buf = await file.arrayBuffer();
        await wb.xlsx.load(buf);
        const ws = wb.worksheets[0];
        if (!ws) {
          showNotify('error', 'File Excel không có sheet dữ liệu.');
          return;
        }
        const lines: string[] = [];
        ws.eachRow((row) => {
          const cells: string[] = [];
          row.eachCell({ includeEmpty: true }, (cell) => {
            const val = cell.value;
            let textVal = '';
            if (val === null || val === undefined) {
              textVal = '';
            } else if (typeof val === 'object' && 'richText' in val) {
              textVal = (val as any).richText.map((r: any) => r.text).join('');
            } else if (typeof val === 'object' && 'result' in val) {
              textVal = String((val as any).result ?? '');
            } else {
              textVal = String(val);
            }
            cells.push(textVal.trim());
          });
          if (cells.some((c) => c !== '')) {
            lines.push(cells.join(' | '));
          }
        });
        const extracted = lines.join('\n');
        setRawText((prev) => (prev ? `${prev}\n\n${extracted}` : extracted));
        setUploadedFileName(file.name);
        showNotify('success', `Đã trích xuất ${lines.length} dòng từ Excel "${file.name}"!`);
      } catch (err: any) {
        showNotify('error', err?.message || 'Không thể đọc file Excel này.');
      }
    } else {
      showNotify('warning', 'Chỉ hỗ trợ file Ảnh (.png, .jpg, .webp) hoặc Excel (.xlsx, .csv).');
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (isParsing) return;
    if (!rawText.trim() && !imageBase64) {
      showNotify('warning', 'Vui lòng dán tin nhắn Zalo, dán ảnh (Cmd+V) hoặc tải file Excel trước!');
      return;
    }

    const controller = new AbortController();
    parseAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 60_000);

    try {
      setIsParsing(true);
      const res = await httpRequest<{
        model: string;
        orders: ParsedAiOrderCard[];
        rawSummary: string;
      }>('/orders/parse-ai', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          text: rawText.trim() || undefined,
          imageBase64: imageBase64 || undefined,
          mimeType: imageBase64 ? imageMimeType : undefined,
          customerId: selectedCustomerId ? Number(selectedCustomerId) : undefined,
          defaultLocationId: defaultLocationId ? Number(defaultLocationId) : undefined,
          orderDate,
        }),
      });

      const list = Array.isArray(res?.orders) ? res.orders : [];
      if (list.length === 0) {
        showNotify('warning', 'AI không tìm thấy đơn hàng nào trong nội dung vừa gửi.');
        return;
      }

      // Lưu snapshot tên AI chọn ban đầu để hiện "Trước khi đổi: ..." khi user chỉnh sửa
      const enriched = list.map((ord) => ({
        ...ord,
        initialLocationId: ord.locationId ?? null,
        initialLocationName: ord.locationName ?? null,
        skipped: false,
        items: (ord.items || []).map((it) => ({
          ...it,
          initialProductId: it.productId ?? null,
          initialProductName: it.productName ?? null,
        })),
      }));

      setLastAiModel(res.model || '');
      setParsedOrders(enriched);
      setStep('preview');
      showNotify('success', res.rawSummary || `Đã tách được ${enriched.length} phiếu giao hàng!`);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        if (timedOut) {
          showNotify('error', 'AI phản hồi quá chậm (quá 40 giây). Vui lòng thử lại!');
        }
      } else {
        showNotify('error', err?.message || 'Không thể phân tích đơn bằng AI!');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (parseAbortRef.current === controller) {
        parseAbortRef.current = null;
      }
      setIsParsing(false);
    }
  };

  const handleChangeOrderLocation = (ordIdx: number, nextLocIdStr: string) => {
    const nextLocId = Number(nextLocIdStr) || null;
    const loc = activeLocations.find((l) => Number(l.id) === nextLocId) || null;
    const cust = loc
      ? customersMaster.list.find((c) => String(c.id) === String(loc.customerId))
      : null;
    const ship = loc?.shipperId
      ? shippersMaster.list.find((s) => String(s.id) === String(loc.shipperId))
      : null;

    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        const updatedItems = ord.items.map((it) => {
          const { unitPrice, vatRate } = resolvePriceAndVat(it.productId, nextLocId);
          return { ...it, unitPrice, vatRate };
        });
        return recalcOrderTotals({
          ...ord,
          locationId: nextLocId,
          locationName: loc?.name ?? null,
          locationAddress: loc?.address ?? null,
          customerId: loc ? Number(loc.customerId) : null,
          customerName: cust?.name ?? null,
          regionId: loc?.regionId ? Number(loc.regionId) : null,
          shipperName: ship?.name ?? null,
          applyVat: Boolean(loc?.applyVat),
          editedLocationByUser: nextLocId !== ord.initialLocationId,
          items: updatedItems,
        });
      }),
    );
  };

  const handleChangeLineProduct = (ordIdx: number, lineIdx: number, nextProdIdStr: string) => {
    const nextProdId = Number(nextProdIdStr) || null;
    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        const updatedItems = ord.items.map((it, j) => {
          if (j !== lineIdx) return it;
          const { unitPrice, vatRate, prod } = resolvePriceAndVat(nextProdId, ord.locationId);
          return {
            ...it,
            productId: nextProdId,
            productCode: prod?.code ?? null,
            productName: prod?.name ?? null,
            unit: prod?.unit ?? 'Chai',
            unitPrice,
            vatRate,
            confidence: nextProdId ? ('high' as const) : ('needs_review' as const),
            warning: nextProdId ? null : 'Vui lòng chọn sản phẩm',
            editedByUser: nextProdId !== it.initialProductId,
          };
        });
        return recalcOrderTotals({ ...ord, items: updatedItems });
      }),
    );
  };

  const handleChangeLineQty = (ordIdx: number, lineIdx: number, val: string) => {
    const qty = Math.max(0, Number(val) || 0);
    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        const updatedItems = ord.items.map((it, j) => (j === lineIdx ? { ...it, qty } : it));
        return recalcOrderTotals({ ...ord, items: updatedItems });
      }),
    );
  };

  const handleChangeLineReturnedQty = (
    ordIdx: number,
    lineIdx: number,
    val: string,
  ) => {
    const returnedQty = Math.max(0, Number(val) || 0);
    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        const updatedItems = ord.items.map((it, j) => {
          if (j !== lineIdx) return it;
          // Quy tắc đổi bù 1-1: đảm bảo SL giao tối thiểu >= SL trả/đổi date
          const nextQty = Math.max(Number(it.qty) || 0, returnedQty);
          return { ...it, qty: nextQty, returnedQty };
        });
        return recalcOrderTotals({ ...ord, items: updatedItems });
      }),
    );
  };

  const handleRemoveLine = (ordIdx: number, lineIdx: number) => {
    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        return recalcOrderTotals({
          ...ord,
          items: ord.items.filter((_, j) => j !== lineIdx),
        });
      }),
    );
  };

  const handleAddLine = (ordIdx: number) => {
    setParsedOrders((prev) =>
      prev.map((ord, i) => {
        if (i !== ordIdx) return ord;
        return recalcOrderTotals({
          ...ord,
          items: [
            ...ord.items,
            {
              rawText: 'Thêm tay',
              productId: null,
              productCode: null,
              productName: null,
              unit: 'Chai',
              qty: 1,
              returnedQty: 0,
              unitPrice: 0,
              vatRate: 0,
              confidence: 'needs_review',
              warning: 'Chọn sản phẩm',
              initialProductId: null,
              initialProductName: null,
            },
          ],
        });
      }),
    );
  };

  const handleToggleSkipOrder = (ordIdx: number) => {
    setParsedOrders((prev) =>
      prev.map((ord, i) => (i === ordIdx ? { ...ord, skipped: !ord.skipped } : ord)),
    );
  };

  const handleCreateAllOrders = async () => {
    if (isCreating) return;
    const validOrders = parsedOrders.filter(
      (o) =>
        !o.skipped &&
        o.locationId &&
        o.customerId &&
        o.items.some((it) => it.productId && it.qty > 0),
    );
    if (validOrders.length === 0) {
      showNotify('warning', 'Vui lòng chọn đầy đủ Địa điểm và Sản phẩm cho ít nhất 1 phiếu!');
      return;
    }

    try {
      setIsCreating(true);
      let createdCount = 0;

      // 1. Tự học từ điển viết tắt (Lớp 2) từ các dòng người dùng vừa chỉnh sửa
      if (autoLearnAliases) {
        const learnedEntries: Array<{
          kind: 'product' | 'location';
          phrase: string;
          targetId: number;
        }> = [];
        for (const ord of validOrders) {
          if (ord.editedLocationByUser && ord.locationId && ord.rawLocationText.trim().length >= 2) {
            learnedEntries.push({
              kind: 'location',
              phrase: ord.rawLocationText.trim(),
              targetId: ord.locationId,
            });
          }
          for (const it of ord.items) {
            if (it.editedByUser && it.productId && it.rawText && it.rawText !== 'Thêm tay') {
              const phrase = cleanPhraseForAlias(it.rawText);
              if (phrase.length >= 2) {
                learnedEntries.push({
                  kind: 'product',
                  phrase,
                  targetId: it.productId,
                });
              }
            }
          }
        }
        if (learnedEntries.length > 0) {
          void httpRequest('/orders/ai-aliases', {
            method: 'POST',
            body: JSON.stringify({ entries: learnedEntries }),
          }).catch(() => {});
        }
      }

      // 2. Tạo từng Phiếu Giao Hàng lên MySQL
      for (const ord of validOrders) {
        const validItems = ord.items.filter((it) => it.productId && it.qty > 0);
        const matchedShipper = ord.shipperName
          ? activeShippers.find((s) => s.name === ord.shipperName)
          : undefined;
        await httpRequest('/orders', {
          method: 'POST',
          body: JSON.stringify({
            customerId: ord.customerId,
            locationId: ord.locationId,
            orderDate: ord.orderDate,
            deliveryAt: `${ord.orderDate}T08:00:00.000Z`,
            shipperId: matchedShipper ? Number(matchedShipper.id) : undefined,
            shipperName: ord.shipperName || undefined,
            note: ord.note || undefined,
            items: validItems.map((it) => ({
              productId: it.productId,
              qtyOrdered: String(it.qty),
              qtyReturned: String(it.returnedQty || 0),
              unitPrice: String(it.unitPrice),
              vatRate: String(it.vatRate),
            })),
          }),
        });
        createdCount++;
      }

      await syncOrdersFromBackend(true);
      showNotify('success', `Đã tạo thành công ${createdCount} Phiếu Giao Hàng từ AI!`);
      setRawText('');
      setImageBase64('');
      setUploadedFileName('');
      setParsedOrders([]);
      setStep('input');
      navigate('/orders/list');
    } catch (err: any) {
      showNotify('error', err?.message || 'Lỗi khi tạo phiếu giao hàng!');
    } finally {
      setIsCreating(false);
    }
  };

  const handleAddManualAlias = async () => {
    const phrase = newAliasPhrase.trim();
    const targetId = Number(newAliasTargetId);
    if (!phrase || !targetId) {
      showNotify('warning', 'Nhập đủ từ viết tắt và chọn sản phẩm / địa điểm đích!');
      return;
    }
    try {
      await httpRequest('/orders/ai-aliases', {
        method: 'POST',
        body: JSON.stringify({
          entries: [{ kind: newAliasKind, phrase, targetId }],
        }),
      });
      setNewAliasPhrase('');
      setNewAliasTargetId('');
      await loadAliases();
      showNotify('success', `Đã lưu quy ước "${phrase}" vào MySQL!`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể lưu từ viết tắt!');
    }
  };

  const handleDeleteAlias = async (kind: 'product' | 'location', phrase: string) => {
    try {
      await httpRequest(
        `/orders/ai-aliases?kind=${encodeURIComponent(kind)}&phrase=${encodeURIComponent(phrase)}`,
        { method: 'DELETE' },
      );
      await loadAliases();
      showNotify('success', `Đã xóa từ viết tắt "${phrase}".`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể xóa từ viết tắt!');
    }
  };

  const readyOrderCount = parsedOrders.filter(
    (o) =>
      !o.skipped &&
      o.locationId &&
      o.customerId &&
      o.items.some((it) => it.productId && it.qty > 0),
  ).length;

  const grandTotalAll = parsedOrders
    .filter((o) => !o.skipped)
    .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

  return (
    <div className="space-y-3.5">
      {/* BREADCRUMB + THANH CHUYỂN TRANG NHANH ĐỒNG BỘ CÁC TRANG */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <span
            onClick={() => navigate('/orders/list')}
            className="text-blue-600 hover:underline cursor-pointer"
          >
            Home
          </span>
          <span>/</span>
          <span
            onClick={() => navigate('/orders/list')}
            className="hover:text-slate-800 cursor-pointer font-semibold"
          >
            QL PHIẾU HÀNG
          </span>
          <span>/</span>
          <span className="font-bold text-slate-800">
            NHẬP ĐƠN AI
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl text-xs border border-slate-300/60 overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => navigate('/orders/list')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCircleOutlined className="text-emerald-600" />
              <span>Danh sách đơn hàng</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/kitchen/production')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FireOutlined className="text-rose-500" />
              <span>Tổng bếp sản xuất</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/kitchen/batch')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <AppstoreOutlined className="text-blue-600" />
              <span>Quy đổi Mẻ &amp; Nguyên liệu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/orders/add')}
            className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      <div className="w-full min-h-[calc(100vh-145px)] bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
        {/* HEADER FULL WIDTH (MÀU ĐEN #0b1329 ĐỒNG BỘ CÁC TRANG) */}
        <header className="bg-[#0b1329] text-white px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 bg-indigo-500/20 border-indigo-400/40 text-amber-300">
              <ThunderboltOutlined className="text-lg" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black tracking-wide">
                Nhập Phiếu Giao Hàng bằng AI
              </h3>
              <p className="text-[11px] text-slate-300">
                Dán tin nhắn Zalo, dán ảnh chụp (Cmd+V) hoặc tải Excel — tự áp giá khu vực &amp; tự học từ viết tắt
                {lastAiModel ? (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-white/10 text-emerald-300 font-mono text-[10px]">
                    {lastAiModel}
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center rounded-xl bg-white/10 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveView('import')}
                className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                  activeView === 'import'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Tách đơn AI
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('aliases');
                  void loadAliases();
                }}
                className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
                  activeView === 'aliases'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <BookOutlined />
                <span>
                  Từ điển viết tắt ({aliases.products.length + aliases.locations.length})
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50 space-y-4">
          {activeView === 'aliases' ? (
            <div className="space-y-4 w-full">
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 space-y-3">
                <div className="text-xs font-extrabold uppercase text-indigo-900">
                  Thêm quy ước viết tắt mới (lưu vĩnh viễn vào MySQL — AI luôn đọc trước khi tách đơn)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-2">
                    <FormControl fullWidth size="small">
                      <Select
                        value={newAliasKind}
                        onChange={(e) => {
                          setNewAliasKind(e.target.value as 'product' | 'location');
                          setNewAliasTargetId('');
                        }}
                        sx={{ ...commonSelectSx, height: '40px' }}
                        MenuProps={{ ...commonMenuProps, sx: { zIndex: 1700 } }}
                      >
                        <MenuItem value="product">Sản phẩm</MenuItem>
                        <MenuItem value="location">Địa điểm</MenuItem>
                      </Select>
                    </FormControl>
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      value={newAliasPhrase}
                      onChange={(e) => setNewAliasPhrase(e.target.value)}
                      placeholder="VD: ngô, nướng, fpt..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    {newAliasKind === 'product' ? (
                      <SearchableProductSelect
                        value={newAliasTargetId}
                        products={activeProducts}
                        onChange={setNewAliasTargetId}
                      />
                    ) : (
                      <SearchableLocationSelect
                        value={newAliasTargetId}
                        locations={activeLocations}
                        customersMap={customersMap}
                        placeholder="-- Chọn địa điểm đích --"
                        onChange={setNewAliasTargetId}
                      />
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => void handleAddManualAlias()}
                      className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <PlusOutlined />
                      <span>Lưu từ</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { title: 'Từ viết tắt Sản phẩm', list: aliases.products },
                  { title: 'Từ viết tắt Địa điểm', list: aliases.locations },
                ].map((group) => (
                  <div
                    key={group.title}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs font-extrabold text-slate-700 uppercase">
                      {group.title} ({group.list.length})
                    </div>
                    {group.list.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Chưa có quy ước nào. Khi bạn sửa món trên bảng Preview, hệ thống sẽ tự động học!
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
                        {group.list.map((a) => (
                          <div
                            key={`${a.kind}-${a.phrase}`}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                          >
                            <div>
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-mono font-bold">
                                {a.phrase}
                              </span>
                              <span className="mx-2 text-slate-400">→</span>
                              <span className="font-bold text-slate-800">{a.targetName}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAlias(a.kind, a.phrase)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                            >
                              <DeleteOutlined />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : step === 'input' ? (
            <div className="w-full space-y-4">
              {/* HÀNG 1: NGÀY GIAO + ĐỊA ĐIỂM MẶC ĐỊNH (DÙNG COMPONENT CHUẨN NHƯ CÁC TRANG) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
                <div className="md:col-span-5 space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Ngày giao hàng mặc định
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <SingleDatePicker value={orderDate} onChange={setOrderDate} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setOrderDate(todayIso)}
                      className={`h-10 px-3 rounded-xl text-xs font-bold cursor-pointer border transition shrink-0 ${
                        orderDate === todayIso
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Hôm nay
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderDate(tomorrowIso)}
                      className={`h-10 px-3 rounded-xl text-xs font-bold cursor-pointer border transition shrink-0 ${
                        orderDate === tomorrowIso
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Ngày mai
                    </button>
                  </div>
                </div>

                <div className="md:col-span-3 space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Khách hàng (khóa bộ SP cho AI)
                  </label>
                  <FormControl fullWidth size="small">
                    <Select
                      displayEmpty
                      value={selectedCustomerId}
                      onChange={(e) => {
                        const nextCus = String(e.target.value);
                        setSelectedCustomerId(nextCus);
                        if (nextCus && defaultLocationId) {
                          const curLoc = activeLocations.find(
                            (l) => String(l.id) === String(defaultLocationId),
                          );
                          if (curLoc && String(curLoc.customerId) !== nextCus) {
                            setDefaultLocationId('');
                          }
                        }
                      }}
                      sx={{ ...commonSelectSx, height: '40px', bgcolor: '#ffffff' }}
                      MenuProps={SEARCHABLE_MENU_PROPS}
                    >
                      <MenuItem value="">
                        <span className="text-slate-400 text-xs">-- Tất cả khách hàng --</span>
                      </MenuItem>
                      {activeCustomers.map((c) => {
                        const allowedCount = c.allowedProductIds?.length ?? 0;
                        return (
                          <MenuItem key={c.id} value={String(c.id)} sx={{ py: 0.9, px: 2 }}>
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="font-bold text-slate-900 text-xs truncate">
                                {c.name}
                              </span>
                              {allowedCount > 0 && (
                                <span className="rounded bg-emerald-100 text-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold shrink-0">
                                  {allowedCount} SP
                                </span>
                              )}
                            </div>
                          </MenuItem>
                        );
                      })}
                    </Select>
                  </FormControl>
                </div>

                <div className="md:col-span-4 space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Địa điểm mặc định (Bỏ trống nếu nhiều điểm)
                  </label>
                  <SearchableLocationSelect
                    value={defaultLocationId}
                    locations={
                      selectedCustomerId
                        ? activeLocations.filter(
                            (l) => String(l.customerId) === String(selectedCustomerId),
                          )
                        : activeLocations
                    }
                    customersMap={customersMap}
                    placeholder="-- Để AI tự nhận diện từ tin nhắn / ảnh --"
                    onChange={setDefaultLocationId}
                  />
                </div>
              </div>

              {/* HÀNG 2: Ô DÁN ĐA NĂNG (TEXT / ẢNH / EXCEL) */}
              <div
                onPaste={handlePaste}
                className="rounded-2xl border-2 border-dashed border-indigo-200 bg-white p-5 space-y-3 focus-within:border-indigo-500 transition shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    Dán tin nhắn Zalo, bấm{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-slate-200 font-mono text-[11px]">
                      Cmd+V
                    </kbd>{' '}
                    dán ảnh chụp bảng, hoặc tải file lên:
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.xlsx,.xls,.csv"
                      onChange={(e) => void handleFileUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <PictureOutlined className="text-blue-600" />
                      <FileExcelOutlined className="text-emerald-600" />
                      <span>Chọn Ảnh / File Excel</span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={11}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={`Ví dụ:\n- Trà sữa thái xanh 330ml, lài, nướng, matcha, hồng trà sữa — lấy 50 chia đều 5 loại\n- + 20 cà phê muối 250ml, 15 bạc xỉu 250ml\n- Giao sáng mai trước 8h tại FPT\n- Hoặc bấm Cmd+V trực tiếp để dán ảnh chụp bảng Excel nhiều siêu thị...`}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/40 focus:bg-white p-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none leading-relaxed"
                />

                {imageBase64 && (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                    <img
                      src={imageBase64}
                      alt="Preview"
                      className="h-24 w-36 object-cover rounded-lg border border-slate-200 bg-white"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-emerald-900 truncate">
                        {uploadedFileName || 'Ảnh đơn hàng đã sẵn sàng'}
                      </div>
                      <div className="text-[11px] text-emerald-700 mt-0.5">
                        AI Vision sẽ tự đọc bảng gộp ô &amp; tách từng địa điểm giao hàng.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageBase64('');
                        setUploadedFileName('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                    >
                      Xóa ảnh
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* BƯỚC 2: BẢNG PREVIEW FULL MÀN HÌNH GIỐNG MẪU */
            <div className="space-y-4">
              {/* Banner hướng dẫn màu xanh nhạt giống ảnh mẫu */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50/90 border border-blue-200 px-4 py-3 text-xs text-blue-950">
                <div className="flex items-center gap-2">
                  <InfoCircleOutlined className="text-blue-600 text-sm shrink-0" />
                  <span>
                    Kiểm tra lại <strong>{parsedOrders.length} Địa Điểm</strong> (sẽ tạo{' '}
                    <strong className="text-emerald-700">{readyOrderCount} Phiếu Giao Hàng</strong>
                    ). Sửa Địa điểm / Ngày giao / Sản phẩm nếu chưa khớp đúng, rồi bấm{' '}
                    <strong>Xác nhận &amp; Lưu tất cả</strong>.
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-slate-800 font-bold select-none">
                  <input
                    type="checkbox"
                    checked={autoLearnAliases}
                    onChange={(e) => setAutoLearnAliases(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-blue-600 cursor-pointer"
                  />
                  <span>Tự lưu chỉnh sửa vào Từ điển viết tắt AI</span>
                </label>
              </div>

              {parsedOrders.map((ord, ordIdx) => {
                const locationChanged =
                  Boolean(ord.initialLocationName) &&
                  ord.locationId !== ord.initialLocationId;

                return (
                  <div
                    key={`ai-ord-${ordIdx}`}
                    className={`rounded-2xl border bg-white shadow-xs transition overflow-hidden border-l-4 ${
                      ord.skipped
                        ? 'border-slate-200 border-l-slate-300 bg-slate-50/40'
                        : ord.needsReview
                          ? 'border-amber-200 border-l-amber-500'
                          : 'border-slate-200 border-l-emerald-500'
                    }`}
                  >
                    {ord.skipped ? (
                      /* TRẠNG THÁI THU GỌN KHI TÍCH "BỎ QUA PGH NÀY" */
                      <div className="px-4 sm:px-5 py-3.5 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2 py-0.5 rounded-md bg-slate-400 text-white font-black">
                            PGH #{ordIdx + 1}
                          </span>
                          <span className="text-slate-500 font-medium">
                            Địa điểm (Gốc):{' '}
                            <strong className="text-slate-700">
                              {ord.rawLocationText || '(Không ghi trong tin nhắn)'}
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <div className="flex-1 min-w-0 opacity-70">
                            <SearchableLocationSelect
                              value={ord.locationId ? String(ord.locationId) : ''}
                              locations={activeLocations}
                              customersMap={customersMap}
                              placeholder="-- Chọn địa điểm giao --"
                              disabled
                              onChange={(val) => handleChangeOrderLocation(ordIdx, val)}
                            />
                          </div>
                          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none shrink-0">
                            <input
                              type="checkbox"
                              checked
                              onChange={() => handleToggleSkipOrder(ordIdx)}
                              className="h-4 w-4 rounded border-slate-300 accent-rose-600 cursor-pointer"
                            />
                            <span>Bỏ qua PGH này</span>
                          </label>
                        </div>
                      </div>
                    ) : (
                      <>
                    {/* Header của từng PGH */}
                    <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-black">
                            PGH #{ordIdx + 1}
                          </span>
                          <span className="text-slate-600 font-medium">
                            Địa điểm (Gốc):{' '}
                            <strong className="text-slate-900">
                              {ord.rawLocationText || '(Không ghi trong tin nhắn)'}
                            </strong>
                          </span>
                          {ord.customerName && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 font-bold text-[11px]">
                              KH: {ord.customerName}
                            </span>
                          )}
                          {ord.regionName && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100 font-bold text-[11px]">
                              Giá KV: {ord.regionName}
                            </span>
                          )}
                          {ord.needsReview && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-bold flex items-center gap-1">
                              <WarningOutlined />
                              <span>Cần kiểm tra dòng màu vàng</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={false}
                              onChange={() => handleToggleSkipOrder(ordIdx)}
                              className="h-4 w-4 rounded border-slate-300 accent-rose-600 cursor-pointer"
                            />
                            <span>Bỏ qua PGH này</span>
                          </label>
                          <span className="text-sm font-black text-emerald-700">
                            {formatCurrencyVnd(ord.totalAmount)}
                          </span>
                        </div>
                      </div>

                      {/* Hàng chọn Địa điểm / Ngày giao / Ghi chú */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                        <div className="md:col-span-5">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-500">
                            Địa điểm giao hàng *
                          </label>
                          <SearchableLocationSelect
                            value={ord.locationId ? String(ord.locationId) : ''}
                            locations={activeLocations}
                            customersMap={customersMap}
                            placeholder="-- Chọn địa điểm giao --"
                            highlightWarning={!ord.locationId}
                            disabled={ord.skipped}
                            onChange={(val) => handleChangeOrderLocation(ordIdx, val)}
                          />
                          {locationChanged && (
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                              <span>
                                Trước khi đổi:{' '}
                                <span className="line-through text-slate-600 font-semibold">
                                  {ord.initialLocationName}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeOrderLocation(
                                    ordIdx,
                                    ord.initialLocationId ? String(ord.initialLocationId) : '',
                                  )
                                }
                                className="text-blue-600 hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <RollbackOutlined />
                                <span>Hoàn tác</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="md:col-span-3">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-500">
                            Ngày giao
                          </label>
                          <SingleDatePicker
                            value={ord.orderDate}
                            disabled={ord.skipped}
                            onChange={(nextIso) =>
                              setParsedOrders((prev) =>
                                prev.map((o, idx) =>
                                  idx === ordIdx ? { ...o, orderDate: nextIso } : o,
                                ),
                              )
                            }
                          />
                        </div>

                        <div className="md:col-span-4">
                          <label className="mb-1 block text-[10.5px] font-bold uppercase text-slate-500">
                            Ship / Giao vận
                          </label>
                          <FormControl fullWidth size="small" disabled={ord.skipped}>
                            <Select
                              displayEmpty
                              value={ord.shipperName || ''}
                              onChange={(e) => {
                                const val = String(e.target.value);
                                setParsedOrders((prev) =>
                                  prev.map((o, idx) =>
                                    idx === ordIdx ? { ...o, shipperName: val || null } : o,
                                  ),
                                );
                              }}
                              renderValue={(selected) => {
                                if (!selected) {
                                  return (
                                    <span className="text-slate-400 font-normal text-xs">
                                      -- Chọn ship giao hàng --
                                    </span>
                                  );
                                }
                                const found = activeShippers.find((s) => s.name === selected);
                                return (
                                  <span className="font-bold text-slate-900 text-xs truncate">
                                    {found?.vehicleType
                                      ? `${found.name} (${found.vehicleType})`
                                      : selected}
                                  </span>
                                );
                              }}
                              startAdornment={
                                <div className="w-6 h-6 rounded-md bg-amber-50 border border-amber-100/80 flex items-center justify-center text-amber-600 mr-2 shrink-0">
                                  <svg
                                    className="w-3.5 h-3.5"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.2"
                                  >
                                    <rect x="1" y="3" width="15" height="13" />
                                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                                    <circle cx="5.5" cy="18.5" r="2.5" />
                                    <circle cx="18.5" cy="18.5" r="2.5" />
                                  </svg>
                                </div>
                              }
                              sx={{
                                ...commonSelectSx,
                                height: '40px',
                                bgcolor: '#ffffff',
                              }}
                              MenuProps={{
                                ...commonMenuProps,
                                sx: { zIndex: 1700 },
                              }}
                            >
                              <MenuItem value="">
                                <span className="text-slate-400 text-xs">-- Để trống --</span>
                              </MenuItem>
                              {activeShippers.map((s) => (
                                <MenuItem key={s.id} value={s.name} sx={{ py: 0.9, px: 2 }}>
                                  <span className="font-bold text-slate-900 text-xs">
                                    {s.name}
                                    {s.vehicleType ? (
                                      <span className="ml-1.5 text-[11px] font-medium text-slate-400">
                                        ({s.vehicleType})
                                      </span>
                                    ) : null}
                                  </span>
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </div>
                      </div>
                    </div>

                    {/* Bảng danh sách sản phẩm thoáng, đầy đủ cột */}
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-extrabold uppercase text-[10.5px]">
                          <tr>
                            <th className="px-4 py-2.5 text-left w-[22%]">Tên HH (Tin nhắn gốc)</th>
                            <th className="px-4 py-2.5 text-left w-[34%]">Sản phẩm khớp MySQL</th>
                            <th className="px-3 py-2.5 text-center w-22">SL giao</th>
                            <th className="px-3 py-2.5 text-center w-24 text-rose-600">SL trả/đổi</th>
                            <th className="px-3 py-2.5 text-center w-18">ĐVT</th>
                            <th className="px-3 py-2.5 text-right w-26">Giá</th>
                            <th className="px-4 py-2.5 text-right w-28">Tổng</th>
                            <th className="px-3 py-2.5 text-center w-14">Xóa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {ord.items.map((it, lineIdx) => {
                            const isWarn = !it.productId || it.confidence === 'needs_review';
                            const productChanged =
                              Boolean(it.initialProductName) &&
                              it.productId !== it.initialProductId;

                            return (
                              <tr
                                key={`line-${ordIdx}-${lineIdx}`}
                                className={isWarn ? 'bg-amber-50/70' : 'hover:bg-slate-50/70'}
                              >
                                <td className="px-4 py-2.5 align-top">
                                  <div className="font-semibold text-slate-700 leading-snug">
                                    {it.rawText || '—'}
                                  </div>
                                  {it.warning && (
                                    <div className="mt-0.5 text-[10.5px] text-amber-700 font-semibold">
                                      ⚠ {it.warning}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 align-top min-w-[300px]">
                                  <SearchableProductSelect
                                    value={it.productId ? String(it.productId) : ''}
                                    products={activeProducts}
                                    preferredProductIds={
                                      ord.customerId
                                        ? customerAllowedSetById.get(String(ord.customerId))
                                        : undefined
                                    }
                                    highlightWarning={isWarn}
                                    disabled={ord.skipped}
                                    onChange={(val) =>
                                      handleChangeLineProduct(ordIdx, lineIdx, val)
                                    }
                                  />
                                  {productChanged && (
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                      <span>
                                        Trước khi đổi:{' '}
                                        <span className="line-through text-slate-600 font-semibold">
                                          {it.initialProductName}
                                        </span>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleChangeLineProduct(
                                            ordIdx,
                                            lineIdx,
                                            it.initialProductId
                                              ? String(it.initialProductId)
                                              : '',
                                          )
                                        }
                                        className="text-blue-600 hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                                      >
                                        <RollbackOutlined />
                                        <span>Hoàn tác</span>
                                      </button>
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 align-top text-center">
                                  <input
                                    type="number"
                                    min={1}
                                    step="any"
                                    disabled={ord.skipped}
                                    value={it.qty}
                                    onChange={(e) =>
                                      handleChangeLineQty(ordIdx, lineIdx, e.target.value)
                                    }
                                    className="w-20 h-9 px-2 rounded-lg border border-slate-300 text-center font-black text-blue-700 focus:border-blue-500 focus:outline-none"
                                  />
                                </td>
                                <td className="px-3 py-2.5 align-top text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    disabled={ord.skipped}
                                    value={it.returnedQty || ''}
                                    placeholder="0"
                                    onChange={(e) =>
                                      handleChangeLineReturnedQty(
                                        ordIdx,
                                        lineIdx,
                                        e.target.value,
                                      )
                                    }
                                    className={`w-20 h-9 px-2 rounded-lg border text-center font-bold focus:outline-none ${
                                      (it.returnedQty || 0) > 0
                                        ? 'border-rose-300 bg-rose-50/70 text-rose-700 focus:border-rose-500'
                                        : 'border-slate-200 bg-white text-slate-600 focus:border-rose-400'
                                    }`}
                                  />
                                </td>
                                <td className="px-3 py-2.5 align-top text-center pt-4 font-semibold text-slate-600">
                                  {it.unit || 'Chai'}
                                </td>
                                <td className="px-3 py-2.5 align-top text-right pt-4 font-semibold text-slate-700 whitespace-nowrap">
                                  {formatCurrencyVnd(it.unitPrice)}
                                </td>
                                <td className="px-4 py-2.5 align-top text-right pt-4 font-extrabold text-slate-900 whitespace-nowrap">
                                  {formatCurrencyVnd(
                                    Math.round(
                                      it.unitPrice *
                                        Math.max(0, it.qty - (it.returnedQty || 0)),
                                    ),
                                  )}
                                </td>
                                <td className="px-3 py-2.5 align-top text-center pt-3">
                                  <button
                                    type="button"
                                    disabled={ord.skipped}
                                    onClick={() => handleRemoveLine(ordIdx, lineIdx)}
                                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                                    title="Xóa dòng này"
                                  >
                                    <DeleteOutlined />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Footer từng card: Thêm dòng món + Ghi chú giao hàng + Tổng phiếu */}
                    <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 flex-1 min-w-[260px]">
                        <button
                          type="button"
                          disabled={ord.skipped}
                          onClick={() => handleAddLine(ordIdx)}
                          className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <PlusOutlined />
                          <span>Thêm dòng món</span>
                        </button>
                        <input
                          type="text"
                          disabled={ord.skipped}
                          value={ord.note}
                          onChange={(e) =>
                            setParsedOrders((prev) =>
                              prev.map((o, idx) =>
                                idx === ordIdx ? { ...o, note: e.target.value } : o,
                              ),
                            )
                          }
                          placeholder="Ghi chú giao hàng (VD: Giao sáng mai trước 8h...)"
                          className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </div>
                      <div className="text-slate-600 flex items-center gap-4 shrink-0">
                        {ord.applyVat && (
                          <span>
                            VAT: <strong className="text-slate-800">{formatCurrencyVnd(ord.totalVat)}</strong>
                          </span>
                        )}
                        <span>
                          Tổng phiếu:{' '}
                          <strong className="text-emerald-700 text-sm">
                            {formatCurrencyVnd(ord.totalAmount)}
                          </strong>
                        </span>
                      </div>
                    </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER STICKY DƯỚI CÙNG */}
        {activeView === 'import' && (
          <footer className="bg-white border-t border-slate-200 px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            {step === 'preview' ? (
              <>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('input')}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    ← Quay lại nhập
                  </button>
                  <span className="text-xs text-slate-500 hidden sm:inline">
                    Tổng cộng tất cả phiếu:{' '}
                    <strong className="text-slate-900 text-sm">
                      {formatCurrencyVnd(grandTotalAll)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isCreating || readyOrderCount === 0}
                    onClick={() => void handleCreateAllOrders()}
                    className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <CheckCircleOutlined />
                    <span>
                      {isCreating
                        ? 'Đang lưu phiếu...'
                        : `Xác nhận & Lưu tất cả (${readyOrderCount} PGH)`}
                    </span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div />
                <button
                  type="button"
                  disabled={isParsing || (!rawText.trim() && !imageBase64)}
                  onClick={() => void handleAnalyzeWithAi()}
                  className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <ThunderboltOutlined />
                  <span>{isParsing ? 'AI đang phân tích...' : 'Phân tích đơn bằng AI'}</span>
                </button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  );
};
