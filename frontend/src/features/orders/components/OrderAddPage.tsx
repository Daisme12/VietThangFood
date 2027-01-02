import React, { useState, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import {
  PlusCircleOutlined,
  UnorderedListOutlined,
  SearchOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EyeOutlined,
  SlidersOutlined,
} from '@ant-design/icons';
import {
  OperationalFilterBar,
  CustomerOption,
  LocationOption,
  ShippingOption,
} from '../../../components/ui/OperationalFilterBar';
import { DateRangePickerValue } from '../../../components/ui/DateRangePicker';
import {
  convertNumberToVietnameseWords,
  getSystemTomorrow,
  getTomorrowDateStr,
} from '../../../lib/formatters';
import {
  getUnifiedOrdersList,
  syncOrdersFromBackend,
} from '../../../lib/kitchenProductionStore';
import { showNotify } from '../../../lib/notify';
import { httpRequest } from '../../../lib/httpClient';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterRegionPrice,
  MasterShipper,
  readMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';
import {
  DeliverySlipModal,
  DeliverySlipData,
} from './DeliverySlipModal';
import {
  QuickCreateEntityModal,
  QuickCreateEntityMode,
} from './QuickCreateEntityModal';

export interface ProductMaster {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  stock: number;
  price: number;
  vatRate: number; // Mặc định % VAT của sản phẩm (ví dụ 8%, 10%)
}

export interface SelectedProductItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  quantity: number;
  returnedQty?: number;
  price: number;
  vatRate: number;
}

const formatMoneyNoUnit = (amount: number): string => {
  return Math.round(amount).toLocaleString('vi-VN').replace(/\./g, ' ');
};

interface ExistingOrderInfo {
  locationId: string;
  locationName: string;
  address: string;
  contactPerson: string;
  salesPerson?: string;
  dateStr: string;
  orderCode: string;
  itemCount: number;
}

function parseDateStr(str?: string): DateRangePickerValue {
  // Mặc định (khi không có ngày cụ thể): lấy NGÀY MAI của thời gian thực
  const tomorrow = getSystemTomorrow();
  if (!str) {
    return {
      from: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 0, 0, 0),
      to: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 23, 59, 59),
    };
  }
  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      const d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
      return {
        from: d,
        to: new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]), 23, 59, 59),
      };
    }
  } else if (str.includes('-')) {
    const parts = str.split('-');
    if (parts.length === 3) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return {
        from: d,
        to: new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 23, 59, 59),
      };
    }
  }
  return {
    from: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 0, 0, 0),
    to: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 23, 59, 59),
  };
}

export const OrderAddPage: React.FC = () => {
  const navigate = useNavigate();
  const [quickAddMode, setQuickAddMode] = useState<QuickCreateEntityMode | null>(null);
  const locationState = useLocation();
  const params = useParams<{ id: string }>();

  // Nhận thông tin đơn hàng nếu từ nút SỬA đơn HOẶC nút SAO CHÉP đơn chuyển sang
  const editOrder = useMemo(() => {
    const fromState = (locationState.state as any)?.order;
    if (fromState) return fromState;
    if (params.id) {
      return getUnifiedOrdersList().find(
        (o) => String(o.id) === String(params.id) || o.code === params.id,
      );
    }
    return undefined;
  }, [locationState.state, params.id]);
  const copyOrder = (locationState.state as any)?.copyOrder;
  const isCopyMode = Boolean(copyOrder);
  const sourceOrder = editOrder || copyOrder;
  const isEditMode = Boolean((editOrder || params.id) && !isCopyMode);
  const editCode = editOrder?.code || (params.id ? `Đơn ${params.id}` : '');
  const copyCode = copyOrder?.code || '';
  const isPXK = !isCopyMode && (editOrder?.kind === 'pxk' || editCode.startsWith('PXK'));

  // Master inputs:
  // - Khi Sao chép đơn (isCopyMode) HOẶC Ra đơn mới (!isEditMode): Mặc định là NGÀY MAI của thời gian thực!
  // - Khi Sửa đơn (isEditMode): Giữ nguyên ngày của đơn đang sửa.
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    if (isEditMode) {
      return parseDateStr(editOrder?.dateStr || editOrder?.orderDate);
    }
    const tomorrow = getSystemTomorrow();
    return {
      from: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 0, 0, 0),
      to: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 23, 59, 59),
    };
  });

  React.useEffect(() => {
    if (isEditMode) {
      setDateRange(parseDateStr(editOrder?.dateStr || editOrder?.orderDate));
    } else {
      const tomorrow = getSystemTomorrow();
      setDateRange({
        from: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 0, 0, 0),
        to: new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 23, 59, 59),
      });
    }
  }, [isEditMode, isCopyMode, editOrder?.id, copyOrder?.id]);
  const { list: masterCategories } = useMasterList<MasterCategory>(MASTER_KEYS.categories);
  const { list: rawMasterProducts } = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const { list: masterCustomers } = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const { list: masterShippers } = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const { list: masterRegionPrices } = useMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);

  const customersList: CustomerOption[] = useMemo(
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

  const locationsList: LocationOption[] = useMemo(() => {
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

  const shippingList: ShippingOption[] = useMemo(
    () =>
      masterShippers
        .filter((s) => s.active !== false)
        .map((s) => ({
          id: s.id,
          label: s.vehicleType ? `${s.name} (${s.vehicleType})` : s.name,
        })),
    [masterShippers],
  );

  const milkTeaCategories = useMemo(() => {
    const activeCats = masterCategories
      .filter((c) => c.active !== false)
      .map((c) => c.name);
    return ['Tất cả', ...Array.from(new Set(activeCats))];
  }, [masterCategories]);

  const masterProducts: ProductMaster[] = useMemo(() => {
    const catMap = new Map(masterCategories.map((c) => [c.id, c.name]));
    return rawMasterProducts
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.code,
        category: catMap.get(p.categoryId) || 'Sản phẩm',
        unit: p.unit || 'Chai',
        stock: Number(p.currentStock ?? 0),
        price: Number(p.price || 0),
        vatRate: Number(p.vatRate ?? 0),
      }));
  }, [rawMasterProducts, masterCategories]);

  const [customer, setCustomer] = useState(() => {
    if (sourceOrder?.customerName) {
      const target = sourceOrder.customerName.toLowerCase();
      const found = readMasterList<MasterCustomer>(MASTER_KEYS.customers).find(
        (c) => c.name.toLowerCase() === target,
      );
      if (found) return found.id;
    }
    return '';
  });
  const [location, setLocation] = useState(() => {
    if (sourceOrder?.locationName) {
      const target = sourceOrder.locationName.toLowerCase();
      const found = readMasterList<MasterLocation>(MASTER_KEYS.locations).find(
        (l) => l.name.toLowerCase() === target,
      );
      if (found) return found.id;
    }
    return '';
  });
  const [shipper, setShipper] = useState(() => {
    if (sourceOrder?.shipperName) {
      const target = sourceOrder.shipperName.toLowerCase();
      const found = readMasterList<MasterShipper>(MASTER_KEYS.shippers).find(
        (s) => target.includes(s.name.toLowerCase()),
      );
      if (found) return found.id;
    }
    return '';
  });
  const [note, setNote] = useState(() => {
    if (isCopyMode) {
      return copyOrder?.note || '';
    }
    return editOrder?.note || '';
  });

  // Tự động đồng bộ customer / location / shipper khi danh mục master tải xong (nếu ban đầu chưa khớp ID)
  const didSyncSourceMetaRef = React.useRef(false);
  React.useEffect(() => {
    if (!sourceOrder || didSyncSourceMetaRef.current) return;
    if (
      masterCustomers.length === 0 &&
      masterLocations.length === 0 &&
      masterShippers.length === 0
    ) {
      return;
    }
    if (!location && sourceOrder.locationName) {
      const targetLoc = sourceOrder.locationName.toLowerCase();
      const foundLoc = masterLocations.find(
        (l) => l.name.toLowerCase() === targetLoc,
      );
      if (foundLoc) {
        setLocation(foundLoc.id);
        if (!customer && foundLoc.customerId) {
          setCustomer(foundLoc.customerId);
        }
      }
    }
    if (!customer && sourceOrder.customerName) {
      const targetCus = sourceOrder.customerName.toLowerCase();
      const foundCus = masterCustomers.find(
        (c) => c.name.toLowerCase() === targetCus,
      );
      if (foundCus) {
        setCustomer(foundCus.id);
      }
    }
    if (!shipper && sourceOrder.shipperName) {
      const targetShip = sourceOrder.shipperName.toLowerCase();
      const foundShip = masterShippers.find((s) =>
        targetShip.includes(s.name.toLowerCase()),
      );
      if (foundShip) {
        setShipper(foundShip.id);
      }
    }
    didSyncSourceMetaRef.current = true;
  }, [
    sourceOrder,
    masterCustomers,
    masterLocations,
    masterShippers,
    customer,
    location,
    shipper,
  ]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('Tất cả');
  const [showAllProducts, setShowAllProducts] = useState<boolean>(false);

  // Danh sách sản phẩm đã chọn (rỗng khi tạo mới, chỉ nạp nếu từ Sửa đơn hoặc Sao chép đơn)
  const [selectedList, setSelectedList] = useState<SelectedProductItem[]>(() => {
    if (sourceOrder && Array.isArray(sourceOrder.items) && sourceOrder.items.length > 0) {
      return sourceOrder.items.map((it: any, idx: number) => ({
        id: it.id ? String(it.id) : (it.sku || it.productCode || `p_source_${idx}`),
        name: it.name || it.productName || 'Sản phẩm',
        sku: it.sku || it.productCode || '',
        category: it.category || 'TRÀ SỮA 330ML',
        unit: it.unit || 'Chai',
        quantity:
          it.quantity !== undefined && it.quantity !== null
            ? Number(it.quantity)
            : it.qtyOrdered !== undefined && it.qtyOrdered !== null
              ? Number(it.qtyOrdered)
              : 1,
        returnedQty: isCopyMode ? 0 : (it.returnedQty !== undefined ? Number(it.returnedQty) : 0),
        price: Number(it.price) || Number(it.unitPrice) || 0,
        vatRate: it.vatRate !== undefined ? Number(it.vatRate) : 0,
      }));
    }
    return [];
  });

  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [slipModalData, setSlipModalData] = useState<DeliverySlipData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Kiểm tra địa điểm hiện tại thuộc khu vực nào và có lấy VAT không
  const selectedLocationObj = useMemo(() => {
    if (!location) return null;
    return (
      masterLocations.find(
        (l) => l.id === location || l.name.toLowerCase() === location.toLowerCase(),
      ) ?? null
    );
  }, [location, masterLocations]);

  const selectedLocationRegionId = useMemo(
    () => (selectedLocationObj?.regionId ? String(selectedLocationObj.regionId) : ''),
    [selectedLocationObj],
  );

  // Bộ sản phẩm cấu hình riêng theo khách hàng (từ bảng customer_products)
  const selectedCustomerObj = useMemo(() => {
    const targetCustomerId = customer || selectedLocationObj?.customerId || '';
    if (!targetCustomerId) return null;
    return (
      masterCustomers.find(
        (c) =>
          c.id === targetCustomerId ||
          c.name.toLowerCase() === targetCustomerId.toLowerCase(),
      ) ?? null
    );
  }, [customer, selectedLocationObj, masterCustomers]);

  const customerAllowedIdSet = useMemo(() => {
    const ids = selectedCustomerObj?.allowedProductIds ?? [];
    return new Set<string>(ids.map((id) => String(id)));
  }, [selectedCustomerObj]);

  const hasCustomerProductList = customerAllowedIdSet.size > 0;

  React.useEffect(() => {
    setShowAllProducts(false);
  }, [selectedCustomerObj?.id]);

  const regionPriceByProductId = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedLocationRegionId) return map;
    for (const rp of masterRegionPrices) {
      if (String(rp.regionId) === selectedLocationRegionId) {
        map.set(String(rp.productId), Number(rp.unitPrice));
      }
    }
    return map;
  }, [selectedLocationRegionId, masterRegionPrices]);

  const isVatDisabledForLocation = useMemo(
    () => (selectedLocationObj ? selectedLocationObj.applyVat === false : false),
    [selectedLocationObj],
  );

  // Khi chuyển sang địa điểm không lấy VAT -> tự động đặt VAT sản phẩm về 0%
  React.useEffect(() => {
    if (isVatDisabledForLocation) {
      setSelectedList((prev) =>
        prev.some((it) => it.vatRate !== 0)
          ? prev.map((it) => ({ ...it, vatRate: 0 }))
          : prev,
      );
    }
  }, [isVatDisabledForLocation]);

  // Chỉ khi TẠO ĐƠN MỚI (!isEditMode): tự động áp dụng bảng giá theo khu vực của địa điểm đã chọn
  // (Các hoá đơn cũ đang sửa ở chế độ isEditMode giữ nguyên đơn giá cũ, không bị ảnh hưởng)
  React.useEffect(() => {
    if (isEditMode) return;
    if (rawMasterProducts.length === 0) return;
    setSelectedList((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((it) => {
        const matchedProd = rawMasterProducts.find(
          (p) =>
            String(p.id) === String(it.id) ||
            (it.sku && p.code === it.sku) ||
            p.name === it.name,
        );
        if (!matchedProd) return it;
        const targetPrice = regionPriceByProductId.has(String(matchedProd.id))
          ? regionPriceByProductId.get(String(matchedProd.id))!
          : Number(matchedProd.price || 0);
        if (Number(it.price) !== targetPrice) {
          changed = true;
          return { ...it, price: targetPrice };
        }
        return it;
      });
      return changed ? next : prev;
    });
  }, [isEditMode, selectedLocationRegionId, regionPriceByProductId, rawMasterProducts]);

  // Set các ID đã chọn để tra cứu O(1)
  const selectedIdSet = useMemo(
    () => new Set(selectedList.map((item) => item.id)),
    [selectedList]
  );

  // Lọc danh sách sản phẩm theo khách hàng, tìm kiếm và nhóm trà sữa (kèm áp giá theo khu vực khi tạo đơn mới)
  const filteredProducts = useMemo(() => {
    const q = productSearch.toLowerCase().trim();
    return masterProducts
      .filter((p) => {
        if (hasCustomerProductList && !showAllProducts && !customerAllowedIdSet.has(String(p.id))) {
          return false;
        }
        const matchCat =
          selectedCategoryTab === 'Tất cả' || p.category === selectedCategoryTab;
        if (!matchCat) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      })
      .map((p) => {
        if (!isEditMode && regionPriceByProductId.has(String(p.id))) {
          return {
            ...p,
            price: regionPriceByProductId.get(String(p.id))!,
          };
        }
        return p;
      });
  }, [
    masterProducts,
    hasCustomerProductList,
    showAllProducts,
    customerAllowedIdSet,
    productSearch,
    selectedCategoryTab,
    isEditMode,
    regionPriceByProductId,
  ]);

  const handleAddAllCustomerProducts = () => {
    if (!hasCustomerProductList) return;
    const toAdd = masterProducts.filter(
      (p) => customerAllowedIdSet.has(String(p.id)) && !selectedIdSet.has(p.id),
    );
    if (toAdd.length === 0) {
      showNotify('info', 'Tất cả sản phẩm trong bộ của khách hàng đã có trong đơn.');
      return;
    }
    setSelectedList((prev) => [
      ...prev,
      ...toAdd.map((product) => {
        const effectivePrice =
          !isEditMode && regionPriceByProductId.has(String(product.id))
            ? regionPriceByProductId.get(String(product.id))!
            : product.price;
        return {
          id: product.id,
          name: product.name,
          sku: product.sku,
          category: product.category,
          unit: product.unit,
          quantity: 1,
          price: effectivePrice,
          vatRate: isVatDisabledForLocation ? 0 : product.vatRate,
        };
      }),
    ]);
    showNotify('success', `Đã thêm ${toAdd.length} sản phẩm trong bộ của ${selectedCustomerObj?.name}.`);
  };

  // Toggle tick chọn sản phẩm
  const handleToggleProduct = (product: ProductMaster) => {
    if (selectedIdSet.has(product.id)) {
      // Bỏ chọn
      setSelectedList((prev) => prev.filter((item) => item.id !== product.id));
    } else {
      const effectivePrice =
        !isEditMode && regionPriceByProductId.has(String(product.id))
          ? regionPriceByProductId.get(String(product.id))!
          : product.price;
      // Chọn mới -> thêm xuống danh sách dưới
      setSelectedList((prev) => [
        ...prev,
        {
          id: product.id,
          name: product.name,
          sku: product.sku,
          category: product.category,
          unit: product.unit,
          quantity: 1,
          price: effectivePrice,
          vatRate: isVatDisabledForLocation ? 0 : product.vatRate,
        },
      ]);
    }
  };

  // Cập nhật số lượng giao (cho phép = 0)
  const handleUpdateQuantity = (id: string, qty: number) => {
    setSelectedList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, quantity: Math.max(0, qty) } : item))
    );
  };

  // Cập nhật số lượng trả (khi sửa phiếu)
  const handleUpdateReturnedQty = (id: string, qty: number) => {
    setSelectedList((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, returnedQty: Math.max(0, qty) } : item
      )
    );
  };

  // Cập nhật giá bán
  const handleUpdatePrice = (id: string, price: number) => {
    setSelectedList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, price: Math.max(0, price) } : item))
    );
  };

  // Cập nhật VAT
  const handleUpdateVat = (id: string, vat: number) => {
    setSelectedList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, vatRate: Math.max(0, vat) } : item))
    );
  };

  // Xóa khỏi danh sách đã chọn
  const handleRemoveItem = (id: string) => {
    setSelectedList((prev) => prev.filter((item) => item.id !== id));
  };

  // Tính tổng (SL tính tiền = SL giao - SL trả/đổi date; tổng SL bếp nấu vẫn tính đủ item.quantity)
  const totalQuantity = selectedList.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalPrice = selectedList.reduce((sum, item) => {
    const effectiveQty = item.quantity - (item.returnedQty || 0);
    return sum + item.price * effectiveQty;
  }, 0);
  const totalVat = selectedList.reduce((sum, item) => {
    const effectiveQty = item.quantity - (item.returnedQty || 0);
    return sum + Math.round(item.price * effectiveQty * (item.vatRate / 100));
  }, 0);
  const grandTotal = subtotalPrice + totalVat;
  const amountInWords = convertNumberToVietnameseWords(grandTotal);

  // Format ngày đã chọn DD/MM/YYYY
  const selectedDateStr = useMemo(() => {
    if (!dateRange.from) return getTomorrowDateStr();
    const d = dateRange.from;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  }, [dateRange.from]);

  // Kiểm tra cảnh báo phiếu đã tồn tại theo ĐỊA ĐIỂM vào ngày giao
  const existingOrderWarning = useMemo<ExistingOrderInfo | null>(() => {
    if (!location) return null;
    const locObj = locationsList.find((l) => l.id === location || l.name === location);
    if (!locObj) return null;
    const found = getUnifiedOrdersList().find(
      (o) =>
        o.dateStr === selectedDateStr &&
        o.locationName.toLowerCase() === locObj.name.toLowerCase(),
    );
    if (!found) return null;
    return {
      locationId: locObj.id,
      locationName: found.locationName,
      address: found.locationAddress,
      contactPerson: found.contactPerson || '',
      dateStr: found.dateStr,
      orderCode: found.code,
      itemCount: found.items.length,
    };
  }, [location, selectedDateStr, locationsList]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (selectedList.length === 0) {
      showNotify('warning', 'Vui lòng chọn ít nhất 1 sản phẩm!');
      return;
    }

    if (isEditMode && editOrder) {
      const shipperObj = shipper
        ? shippingList.find((s) => s.id === shipper || s.label === shipper)
        : undefined;
      // Khi người dùng xóa chọn Ship (shipper = ''), để rỗng để gửi null lên backend (không giữ lại editOrder.shipperName cũ)
      const nextShipperName = shipper ? shipperObj?.label || '' : '';

      const numEditOrderId = Number(editOrder.id);
      if (Number.isNaN(numEditOrderId) || numEditOrderId <= 0) {
        showNotify('error', 'Phiếu không tồn tại trên cơ sở dữ liệu, không thể cập nhật!');
        return;
      }

      const masterProds = readMasterList<MasterProduct>(MASTER_KEYS.products);
      const activeProds = masterProds.filter((p) => p.active !== false);
      const [dd, mm, yyyy] = selectedDateStr.split('/');
      const isoDate =
        dd && mm && yyyy ? `${yyyy}-${mm}-${dd}` : new Date().toISOString().slice(0, 10);
      const mappedItems = selectedList
        .map((it) => {
          const matched =
            activeProds.find((p) => p.code === it.sku) ||
            activeProds.find((p) => p.name === it.name) ||
            masterProds.find((p) => p.code === it.sku) ||
            masterProds.find((p) => p.name === it.name);
          const numProdId = matched ? Number(matched.id) : Number(it.id);
          if (!Number.isNaN(numProdId) && numProdId > 0) {
            return {
              productId: numProdId,
              qtyOrdered: String(it.quantity),
              qtyReturned: String(it.returnedQty || 0),
              unitPrice: String(it.price ?? 0),
              vatRate: String(it.vatRate ?? 0),
            };
          }
          return null;
        })
        .filter(Boolean);

      if (mappedItems.length === 0) {
        showNotify('error', 'Không khớp được sản phẩm với cơ sở dữ liệu. Vui lòng tải lại trang!');
        return;
      }

      const numCustomerId = Number(customer) || undefined;
      const numLocationId = Number(location) || undefined;
      const numShipperId =
        shipper && !Number.isNaN(Number(shipper)) && Number(shipper) > 0
          ? Number(shipper)
          : undefined;

      setIsSubmitting(true);
      try {
        await httpRequest(`/orders/${numEditOrderId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...(numCustomerId ? { customerId: numCustomerId } : {}),
            ...(numLocationId ? { locationId: numLocationId } : {}),
            shipperId: numShipperId ?? null,
            shipperName: nextShipperName || null,
            orderDate: isoDate,
            deliveryAt: `${isoDate}T07:30:00.000Z`,
            note: note || '',
            items: mappedItems,
          }),
        });
        await syncOrdersFromBackend(true);
      } catch (err: any) {
        console.error(`[OrderAddPage] Lỗi lưu thay đổi phiếu ${editOrder.code} (PATCH /orders):`, err);
        showNotify(
          'error',
          `Không lưu được phiếu ${editOrder.code}: ${err?.message || 'Lỗi kết nối cơ sở dữ liệu'}`,
        );
        return;
      } finally {
        setIsSubmitting(false);
      }

      showNotify('success', `Đã lưu thay đổi phiếu ${editOrder.code} thành công!`);
      navigate('/orders/list');
    } else {
      if (!customer) {
        showNotify('error', 'Vui lòng chọn Khách hàng trước khi tạo phiếu!');
        return;
      }
      const customerHasLocations = locationsList.some((l) => l.customerId === customer);
      if (!location && customerHasLocations) {
        showNotify('error', 'Vui lòng chọn Địa điểm giao hàng trước khi tạo phiếu!');
        return;
      }

      const masterProds = readMasterList<MasterProduct>(MASTER_KEYS.products);
      const activeProds = masterProds.filter((p) => p.active !== false);
      const [dd, mm, yyyy] = selectedDateStr.split('/');
      const isoDate =
        dd && mm && yyyy ? `${yyyy}-${mm}-${dd}` : new Date().toISOString().slice(0, 10);
      const mappedItems = selectedList
        .map((it) => {
          const matched =
            activeProds.find((p) => p.code === it.sku) ||
            activeProds.find((p) => p.name === it.name) ||
            masterProds.find((p) => p.code === it.sku) ||
            masterProds.find((p) => p.name === it.name);
          const numProdId = matched ? Number(matched.id) : Number(it.id);
          if (!Number.isNaN(numProdId) && numProdId > 0) {
            return {
              productId: numProdId,
              qtyOrdered: String(it.quantity),
              qtyReturned: String(it.returnedQty || 0),
              unitPrice: String(it.price ?? 0),
            };
          }
          return null;
        })
        .filter(Boolean);

      if (mappedItems.length === 0) {
        console.error(
          '[OrderAddPage] Không khớp được sản phẩm nào với danh mục máy chủ -> không gửi POST /orders',
          selectedList.map((it) => ({ sku: it.sku, name: it.name, id: it.id })),
        );
        showNotify('error', 'Không khớp được sản phẩm với cơ sở dữ liệu. Vui lòng tải lại trang và thử lại!');
        return;
      }

      const shipperObj = shippingList.find((s) => s.id === shipper);
      const numCustomerId = Number(customer) || 1;
      const numLocationId = Number(location) || 1;
      const numShipperId =
        shipper && !Number.isNaN(Number(shipper)) && Number(shipper) > 0
          ? Number(shipper)
          : undefined;

      setIsSubmitting(true);
      try {
        const createdServerOrder = await httpRequest<any>('/orders', {
          method: 'POST',
          body: JSON.stringify({
            customerId: numCustomerId,
            locationId: numLocationId,
            ...(numShipperId ? { shipperId: numShipperId } : {}),
            ...(shipperObj?.label ? { shipperName: shipperObj.label } : {}),
            orderDate: isoDate,
            deliveryAt: `${isoDate}T07:30:00.000Z`,
            note: note || undefined,
            items: mappedItems,
          }),
        });

        if (!createdServerOrder?.code) {
          showNotify('error', 'Máy chủ không trả về mã phiếu hợp lệ. Dữ liệu CHƯA được lưu!');
          return;
        }

        await syncOrdersFromBackend(true);
        showNotify('success', `Đã tạo phiếu ${createdServerOrder.code} thành công!`);
        navigate('/orders/list', {
          state: {
            newlyCreatedOrderCode: createdServerOrder.code,
            createdDateStr: selectedDateStr,
          },
        });
      } catch (err: any) {
        console.error('[OrderAddPage] Lỗi đẩy đơn mới lên Backend POST /orders:', err);
        showNotify(
          'error',
          `Không lưu được phiếu lên cơ sở dữ liệu: ${err?.message || 'Lỗi kết nối máy chủ'}`,
        );
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="space-y-4 w-full pb-16">
      {/* Breadcrumb đầu trang */}
      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 pb-0.5 px-0.5">
        <span
          onClick={() => navigate('/')}
          className="text-blue-600 hover:underline cursor-pointer font-medium"
        >
          Home
        </span>
        <span className="text-slate-300">/</span>
        <span
          onClick={() => navigate('/orders/list')}
          className="text-blue-600 hover:underline cursor-pointer font-medium"
        >
          QL PHIẾU HÀNG
        </span>
        <span className="text-slate-300">/</span>
        <span className="text-slate-800 font-bold uppercase tracking-wide">
          {isEditMode
            ? `CHỈNH SỬA ${isPXK ? 'PHIẾU XUẤT KHO' : 'PHIẾU GIAO HÀNG'}`
            : isCopyMode
              ? `SAO CHÉP ĐƠN (${copyCode})`
              : 'TẠO PHIẾU GIAO HÀNG'}
        </span>
      </div>

      {/* CARD FORM CHÍNH */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
      >
        {/* THANH HEADER ĐEN TRÊN CÙNG */}
        <div className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PlusCircleOutlined className="text-base text-slate-200" />
            <h1 className="text-sm font-extrabold uppercase tracking-wider text-white">
              {isEditMode
                ? `CHỈNH SỬA ${isPXK ? 'PHIẾU XUẤT KHO' : 'PHIẾU GIAO HÀNG'}: ${editCode}`
                : isCopyMode
                  ? `TẠO PHIẾU GIAO HÀNG (SAO CHÉP TỪ ĐƠN ${copyCode})`
                  : 'TẠO PHIẾU GIAO HÀNG'}
            </h1>
          </div>
          {selectedList.length > 0 && (
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>
                Đã chọn <strong className="text-white">{selectedList.length}</strong> món ({totalQuantity} cái/chai)
              </span>
              <span>•</span>
              <span>
                Tổng: <strong className="text-emerald-400">{grandTotal.toLocaleString('vi-VN')} đ</strong>
              </span>
            </div>
          )}
        </div>

        {/* NỘI DUNG FORM */}
        <div className="p-5 sm:p-6 space-y-6">
          {/* KHỐI 1: BỘ LỌC ĐIỀU HÀNH DÙNG CHUNG (ẨN DẢI NÚT THỜI GIAN THEO YÊU CẦU) */}
          <OperationalFilterBar
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            singleDateMode={true}
            showDateTabs={false}
            columns={2}
            customer={customer}
            customersList={customersList}
            locationsList={locationsList}
            shippingList={shippingList}
            onCustomerChange={(newCust) => {
              setCustomer(newCust);
              const matchedLoc = locationsList.find((l) =>
                (l.customerId && (l.customerId === newCust || l.customerId.toLowerCase() === newCust.toLowerCase())) ||
                (l.customerName && l.customerName.toLowerCase().includes(newCust.toLowerCase()))
              );
              if (matchedLoc) {
                setLocation(matchedLoc.id);
                const locMaster = masterLocations.find((ml) => ml.id === matchedLoc.id);
                if (locMaster?.shipperId) {
                  setShipper(locMaster.shipperId);
                }
              } else {
                setLocation('');
              }
            }}
            location={location}
            onLocationChange={(newLoc) => {
              setLocation(newLoc);
              if (newLoc) {
                const locObj = locationsList.find(
                  (l) => l.id === newLoc || l.name === newLoc,
                );
                if (locObj?.customerId) {
                  setCustomer(locObj.customerId);
                }
                const locMaster = masterLocations.find(
                  (ml) => ml.id === newLoc || ml.name === newLoc,
                );
                if (locMaster?.shipperId) {
                  setShipper(locMaster.shipperId);
                }
              }
            }}
            shippingMethod={shipper}
            onShippingMethodChange={setShipper}
            onQuickAddCustomer={() => setQuickAddMode('customer')}
            onQuickAddLocation={() => setQuickAddMode('location')}
            onQuickAddShipper={() => setQuickAddMode('shipper')}
          />

          {/* CẢNH BÁO ĐÃ CÓ PHIẾU GIAO HÀNG TRÙNG NGÀY THEO ĐỊA ĐIỂM (CHUẨN THEO ẢNH MẪU) */}
          {existingOrderWarning && (
            <div className="rounded-xl border border-amber-200/90 bg-[#fff8ea] px-4 py-2.5 flex items-center justify-between text-xs text-amber-900 shadow-2xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-amber-600 font-bold shrink-0 text-sm">⚠️</span>
                <span>
                  {existingOrderWarning.locationName} đã có 1 phiếu ngày{' '}
                  {existingOrderWarning.dateStr} — kiểm tra kẻo tạo trùng:{' '}
                  <span
                    onClick={() => {
                      setSlipModalData({
                        orderCode: existingOrderWarning.orderCode,
                        createdDate: existingOrderWarning.dateStr,
                        customerName: existingOrderWarning.locationName,
                        address: existingOrderWarning.address,
                        contactPerson: existingOrderWarning.contactPerson,
                        salesPerson: existingOrderWarning.salesPerson,
                        shipperName: '',
                        items: [
                          {
                            id: 'p1',
                            sku: 'TS_NUONG_330',
                            name: 'Trà Sữa Nướng Hàn Châu 330ml',
                            category: 'TRÀ SỮA 330ML',
                            unit: 'Chai',
                            quantity: 50,
                            price: 22000,
                            vatRate: 8,
                          },
                          {
                            id: 'p2',
                            sku: 'TS_HONG_330',
                            name: 'Hồng Trà Sữa Hàn Châu 330ml',
                            category: 'TRÀ SỮA 330ML',
                            unit: 'Chai',
                            quantity: 40,
                            price: 20000,
                            vatRate: 8,
                          },
                          {
                            id: 'p3',
                            sku: 'PC_DAU',
                            name: 'Panna Cotta Dâu Tây',
                            category: 'PANNA COTTA',
                            unit: 'Hũ',
                            quantity: 30,
                            price: 15000,
                            vatRate: 8,
                          },
                        ],
                      });
                      setIsSlipModalOpen(true);
                    }}
                    className="text-blue-600 underline font-semibold hover:text-blue-800 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>
                      {existingOrderWarning.orderCode} · {existingOrderWarning.dateStr} ({existingOrderWarning.itemCount} SP)
                    </span>
                    <EyeOutlined className="text-xs" />
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* KHỐI 2: CHỌN SẢN PHẨM (KÉO CUỘN GỌN GÀNG, CHỈ HIỆN 1 ÍT SẢN PHẨM) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            {/* Thanh tiêu đề con Chọn sản phẩm */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UnorderedListOutlined className="text-slate-300 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Chọn sản phẩm
                </span>
              </div>
              <span className="text-[11px] font-medium text-slate-300">
                Hiển thị {filteredProducts.length} sản phẩm (cuộn để xem thêm)
              </span>
            </div>

            <div className="p-4 space-y-3 bg-white">
              {hasCustomerProductList && selectedCustomerObj && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-900">
                    <span className="inline-flex h-5 items-center rounded-md bg-emerald-600 px-1.5 text-[10px] font-extrabold text-white">
                      BỘ SP KHÁCH
                    </span>
                    <span>
                      Đang lọc theo <strong>{customerAllowedIdSet.size} sản phẩm</strong> của{' '}
                      <strong className="uppercase">{selectedCustomerObj.name}</strong>
                      {selectedLocationRegionId ? ' (đã áp giá theo khu vực)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddAllCustomerProducts}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold transition cursor-pointer"
                    >
                      + Thêm hết bộ SP
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAllProducts((prev) => !prev)}
                      className="rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100/60 text-emerald-800 px-2.5 py-1 text-[11px] font-bold transition cursor-pointer"
                    >
                      {showAllProducts
                        ? `Chỉ hiện ${customerAllowedIdSet.size} SP của khách`
                        : `Hiện tất cả (${masterProducts.length} SP)`}
                    </button>
                  </div>
                </div>
              )}

              {/* Ô TÌM KIẾM SẢN PHẨM */}
              <div className="relative">
                <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm kiếm sản phẩm..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="w-full h-10 pl-10 pr-8 text-sm font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              {/* BỘ LỌC CHIP PHÂN LOẠI NHÓM TRÀ SỮA & NƯỚC (THEO ĐÚNG ẢNH MẪU) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                {milkTeaCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategoryTab(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      selectedCategoryTab === cat
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* DANH SÁCH SẢN PHẨM CÓ SCROLLBAR GỌN GÀNG (max-h-[220px]) */}
              <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 pr-1">
                {filteredProducts.length > 0 ? (
                  filteredProducts.map((p) => {
                    const isChecked = selectedIdSet.has(p.id);

                    return (
                      <div
                        key={p.id}
                        onClick={() => handleToggleProduct(p)}
                        className={`flex items-center justify-between p-3 transition cursor-pointer ${
                          isChecked
                            ? 'bg-blue-50/40 hover:bg-blue-50/70'
                            : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        {/* Cột trái: Tên sản phẩm & các nhãn tags */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm min-w-[140px]">
                            {p.name}
                          </span>

                          {/* Badge Mã SKU */}
                          <span className="rounded bg-blue-100 text-blue-700 px-1.5 py-0.5 text-[11px] font-bold">
                            {p.sku}
                          </span>

                          {/* Badge Phân Loại */}
                          <span className="rounded bg-blue-50 text-blue-600 px-1.5 py-0.5 text-[11px] font-medium border border-blue-200/50">
                            {p.category}
                          </span>

                          {/* Badge ĐVT */}
                          <span className="rounded bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[11px] font-medium">
                            {p.unit}
                          </span>

                          {/* Badge Tồn kho SL */}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              p.stock < 0
                                ? 'bg-amber-50 text-amber-900 border border-amber-200/60'
                                : p.stock === 0
                                ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            SL: {p.stock.toLocaleString('vi-VN')}
                          </span>

                          {/* Badge Giá bán chuẩn (GBC) */}
                          <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[11px] font-extrabold border border-emerald-200/60">
                            GBC: {p.price.toLocaleString('vi-VN')}
                          </span>

                          {/* Badge Thuế VAT mặc định */}
                          <span className="rounded bg-sky-50 text-sky-700 px-1.5 py-0.5 text-[11px] font-bold border border-sky-200/60">
                            VAT: {p.vatRate}%
                          </span>
                        </div>

                        {/* Cột phải: Checkbox màu hồng cánh sen chuẩn ảnh */}
                        <div
                          className="pl-3"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleProduct(p);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleProduct(p)}
                            className="h-4.5 w-4.5 rounded border-slate-300 text-rose-500 focus:ring-rose-400 cursor-pointer accent-rose-500"
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-slate-400 text-xs font-semibold">
                    Không tìm thấy sản phẩm phù hợp với từ khóa "{productSearch}"
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* KHỐI 3: SẢN PHẨM ĐÃ CHỌN (TỰ ĐỘNG XUỐNG DƯỚI ĐÂY) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-xs">
            {/* Header phân đoạn: Sản phẩm đã chọn */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersOutlined className="text-slate-300 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Sản phẩm đã chọn ({selectedList.length})
                </span>
              </div>
              {selectedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedList([])}
                  className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 underline cursor-pointer"
                >
                  Xóa tất cả
                </button>
              )}
            </div>

            <div className="p-4 space-y-3">
              {selectedList.length > 0 ? (
                selectedList.map((item, index) => (
                  <div
                    key={item.id}
                    className="flex flex-col md:flex-row md:items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition"
                  >
                    {/* Số thứ tự tròn đen ❶, ❷, ❸ */}
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white text-xs font-black shadow-xs">
                      {index + 1}
                    </div>

                    {/* Cột 1: Tên sản phẩm */}
                    <div className="flex-1 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 z-10">
                        Tên sản phẩm
                      </span>
                      <div className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 flex items-center text-sm font-normal text-slate-700 shadow-2xs">
                        <span className="truncate">{item.name}</span>
                        <span className="ml-1.5 text-xs font-normal text-slate-400 shrink-0">
                          ({item.sku} - {item.unit})
                        </span>
                      </div>
                    </div>

                    {/* Cột 2: SỐ LƯỢNG * */}
                    <div className={`w-full ${isEditMode ? 'md:w-36' : 'md:w-44'} relative`}>
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        {isEditMode ? 'SL GIAO' : 'SỐ LƯỢNG'} <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={item.quantity}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = raw === '' ? 0 : parseInt(raw, 10);
                          handleUpdateQuantity(item.id, Number.isNaN(num) ? 0 : Math.max(0, num));
                        }}
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800 focus:border-blue-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* CỘT TRẢ / ĐỔI DATE (hiển thị cả khi tạo mới & sửa phiếu) */}
                    <div className="w-full md:w-28 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-semibold text-rose-600 uppercase z-10">
                        SL TRẢ/ĐỔI
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={item.returnedQty !== undefined && item.returnedQty !== 0 ? item.returnedQty : ''}
                        placeholder="0"
                        onChange={(e) =>
                          handleUpdateReturnedQty(item.id, parseInt(e.target.value) || 0)
                        }
                        className="h-11 w-full rounded-xl border border-rose-200 bg-rose-50/30 px-3 text-sm font-bold text-rose-600 focus:border-rose-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* Cột 3: Giá bán * */}
                    <div className="w-full md:w-36 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        GIÁ BÁN <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={item.price}
                        onChange={(e) =>
                          handleUpdatePrice(item.id, parseInt(e.target.value) || 0)
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      />
                    </div>

                    {/* Cột 4: VAT (%) mặc định sản phẩm */}
                    <div className={`w-full ${isEditMode ? 'md:w-24' : 'md:w-28'} relative`}>
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        VAT (%)
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.vatRate}
                        onChange={(e) =>
                          handleUpdateVat(item.id, parseInt(e.target.value) || 0)
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800 focus:border-blue-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* Nút Xóa thùng rác */}
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      title="Xóa món này"
                      className="h-11 w-11 shrink-0 rounded-xl border border-rose-200/80 bg-white text-rose-500 hover:bg-rose-50 hover:border-rose-300 transition flex items-center justify-center cursor-pointer shadow-2xs"
                    >
                      <DeleteOutlined className="text-base" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-slate-400 text-xs font-semibold border border-dashed border-slate-200 rounded-xl">
                  Chưa có sản phẩm nào được chọn. Hãy tích chọn sản phẩm ở ô phía trên!
                </div>
              )}
            </div>
          </div>

          {/* KHỐI 4: XEM TRƯỚC PHIẾU GIAO HÀNG */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs bg-white">
            {/* Header đen của Bảng Xem trước */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <EyeOutlined className="text-slate-300 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  XEM TRƯỚC PHIẾU GIAO HÀNG
                </span>
              </div>
              {selectedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const custObj = customersList.find((c) => c.id === customer);
                    const locObj = locationsList.find(
                      (l) => l.id === location || l.name === location
                    );
                    const shipObj = shippingList.find((s) => s.id === shipper);
                    setSlipModalData({
                      orderCode: isEditMode ? editCode : 'PGH-MỚI',
                      createdDate: selectedDateStr,
                      customerName: custObj?.name || locObj?.customerName || 'Chưa chọn khách hàng',
                      address: locObj?.address || locObj?.note || custObj?.address || '—',
                      contactPerson: locObj?.name || '—',
                      locationName: locObj?.name || undefined,
                      hideVat: isVatDisabledForLocation,
                      shipperName: shipObj?.label || '',
                      note: note,
                      items: selectedList.map((item) => ({
                        id: item.id,
                        sku: item.sku,
                        name: item.name,
                        category: item.category,
                        unit: item.unit,
                        quantity: item.quantity,
                        returnedQty: item.returnedQty || 0,
                        price: item.price,
                        vatRate: item.vatRate,
                      })),
                    });
                    setIsSlipModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-[11px] font-semibold transition border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <EyeOutlined className="text-[11px] text-blue-400" />
                  <span>Xem phiếu giao hàng</span>
                </button>
              )}
            </div>

            {/* BẢNG TABLE XEM TRƯỚC */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#f8fafc] text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-14 text-center">STT</th>
                    <th className="px-4 py-3 w-28">MÃ</th>
                    <th className="px-4 py-3 min-w-[220px]">TÊN</th>
                    <th className="px-4 py-3 w-32">NHÓM</th>
                    <th className="px-4 py-3 w-20">ĐVT</th>
                    <th className="px-4 py-3 w-24 text-center">SL GIAO</th>
                    <th className="px-4 py-3 w-24 text-center">SL TRẢ</th>
                    <th className="px-4 py-3 w-28 text-right">GIÁ</th>
                    {!isVatDisabledForLocation && (
                      <th className="px-4 py-3 w-20 text-center">VAT</th>
                    )}
                    <th className="px-4 py-3 w-32 text-right">TỔNG</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {selectedList.length > 0 ? (
                    <>
                      {selectedList.map((item, idx) => {
                        const effectiveQty = item.quantity - (item.returnedQty || 0);
                        const itemTotal = item.price * effectiveQty;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/80 transition">
                            <td className="px-4 py-3.5 text-center font-medium text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-slate-900">
                              {item.sku}
                            </td>
                            <td className="px-4 py-3.5 font-bold text-slate-900">
                              {item.name}
                            </td>
                            <td className="px-4 py-3.5 text-slate-700">
                              {item.category}
                            </td>
                            <td className="px-4 py-3.5 text-slate-700">
                              {item.unit}
                            </td>
                            <td className="px-4 py-3.5 text-center font-semibold text-slate-900">
                              {item.quantity}
                            </td>
                            <td className="px-4 py-3.5 text-center text-rose-600 font-bold">
                              {item.returnedQty || ''}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                              {formatMoneyNoUnit(item.price)}
                            </td>
                            {!isVatDisabledForLocation && (
                              <td className="px-4 py-3.5 text-center font-semibold text-slate-800">
                                {item.vatRate}%
                              </td>
                            )}
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                              {formatMoneyNoUnit(itemTotal)}
                            </td>
                          </tr>
                        );
                      })}

                      {!isVatDisabledForLocation && (
                        <>
                          {/* DÒNG 1: TỔNG GIÁ TRỊ TRƯỚC THUẾ */}
                          <tr className="border-t border-slate-200">
                            <td colSpan={9} className="px-4 py-2.5 text-right font-bold text-slate-900">
                              Tổng giá trị trước thuế
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                              {formatMoneyNoUnit(subtotalPrice)}
                            </td>
                          </tr>

                          {/* DÒNG 2: TỔNG TIỀN THUẾ */}
                          <tr>
                            <td colSpan={9} className="px-4 py-2.5 text-right font-bold text-slate-900">
                              Tổng tiền thuế
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                              {formatMoneyNoUnit(totalVat)}
                            </td>
                          </tr>
                        </>
                      )}

                      {/* DÒNG 3: TỔNG GIÁ TRỊ ĐƠN HÀNG */}
                      <tr className={isVatDisabledForLocation ? 'border-t border-slate-200' : ''}>
                        <td colSpan={isVatDisabledForLocation ? 8 : 9} className="px-4 py-2.5 text-right font-extrabold text-slate-900">
                          Tổng giá trị đơn hàng
                        </td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">
                          {formatMoneyNoUnit(grandTotal)}
                        </td>
                      </tr>

                      {/* DÒNG 4: SỐ TIỀN BẰNG CHỮ */}
                      <tr>
                        <td colSpan={isVatDisabledForLocation ? 9 : 10} className="px-4 py-3 text-right text-slate-700">
                          <span className="font-medium">Số tiền bằng chữ: </span>
                          <span className="font-bold text-slate-800">{amountInWords}</span>
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-400 text-xs">
                        Chưa có sản phẩm nào trong phiếu giao hàng
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* KHỐI 5: GHI CHÚ */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
              GHI CHÚ
            </label>
            <textarea
              rows={3}
              placeholder="Ghi chú đơn hàng..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full p-3.5 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition shadow-2xs resize-y"
            />
          </div>

          {/* KHỐI 6: FOOTER CÁC NÚT THAO TÁC */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-full sm:w-auto h-10 px-5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <CloseOutlined className="text-xs" />
              <span>HỦY BỎ</span>
            </button>

            <button
              type="submit"
              className="w-full sm:w-auto h-10 px-6 rounded-lg bg-[#3b82f6] text-white text-xs font-extrabold hover:bg-blue-600 transition flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95"
            >
              <CheckOutlined className="text-xs font-black" />
              <span>
                {isEditMode
                  ? `LƯU THAY ĐỔI ${!isPXK ? '(GẮN NHÃN E)' : ''}`
                  : 'TẠO — PHIẾU GIAO HÀNG'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* POPUP XEM PHIẾU GIAO HÀNG (KÈM ĐƠN VỊ GIAO HÀNG & CÁC CỘT ORDER/ADD) */}
      <DeliverySlipModal
        isOpen={isSlipModalOpen}
        onClose={() => setIsSlipModalOpen(false)}
        order={slipModalData}
      />

      {/* POPUP TẠO NHANH KHÁCH HÀNG / ĐỊA ĐIỂM / SHIP */}
      <QuickCreateEntityModal
        mode={quickAddMode}
        onClose={() => setQuickAddMode(null)}
        defaultCustomerId={customer}
        onCreatedCustomer={(newCustId) => {
          setCustomer(newCustId);
          setLocation('');
        }}
        onCreatedLocation={(newLocId, custId, newShipperId) => {
          setCustomer(custId);
          setLocation(newLocId);
          if (newShipperId) {
            setShipper(newShipperId);
          }
        }}
        onCreatedShipper={(newShipperId) => {
          setShipper(newShipperId);
        }}
      />
    </div>
  );
};
