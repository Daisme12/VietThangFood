import { httpRequest } from './httpClient';

export type DeliveryPrintLayout = 'A4' | 'A4_2UP' | 'A5';

export interface CompanyDeliveryInfo {
  companyName: string;
  address: string;
  taxId: string;
  representative: string;
  phone: string;
  printLayout: DeliveryPrintLayout;
}

export const DEFAULT_COMPANY_DELIVERY_INFO: CompanyDeliveryInfo = {
  companyName: 'Công ty TNHH Chế Biến Thực Phẩm Việt Thắng',
  address: 'Tổ 2 Mạch Lũng, Thiên Lộc TP Hà Nội',
  taxId: '0109969184',
  representative: 'Ông Tống Tiến Dũng',
  phone: '0942996424- 0916992464',
  printLayout: 'A4',
};

const STORAGE_KEY = 'vietthang_delivery_company_info';

function normalizePrintLayout(val: unknown): DeliveryPrintLayout {
  if (val === 'A4_2UP' || val === 'A5' || val === 'A4') return val;
  return 'A4';
}

export function getCompanyDeliveryInfo(): CompanyDeliveryInfo {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_COMPANY_DELIVERY_INFO,
        ...parsed,
        printLayout: normalizePrintLayout(parsed?.printLayout),
      };
    }
  } catch (e) {
    console.error('Error reading company delivery info', e);
  }
  return DEFAULT_COMPANY_DELIVERY_INFO;
}

export function getDeliveryPrintLayout(): DeliveryPrintLayout {
  return getCompanyDeliveryInfo().printLayout;
}

export async function syncCompanyDeliveryInfoFromBackend(): Promise<CompanyDeliveryInfo> {
  try {
    const data = await httpRequest<{ values?: Record<string, string> }>('/settings');
    const v = data?.values;
    if (v) {
      const current = getCompanyDeliveryInfo();
      const synced: CompanyDeliveryInfo = {
        companyName: v.company_name || current.companyName,
        address: v.company_address || current.address,
        taxId: v.company_tax_code || current.taxId,
        representative: v.company_representative || current.representative,
        phone: v.company_phone || current.phone,
        printLayout: v.delivery_print_layout
          ? normalizePrintLayout(v.delivery_print_layout)
          : current.printLayout,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
      window.dispatchEvent(new Event('company_info_updated'));
      return synced;
    }
  } catch {
    // fallback local
  }
  return getCompanyDeliveryInfo();
}

export function saveCompanyDeliveryInfo(info: CompanyDeliveryInfo): void {
  try {
    const normalized: CompanyDeliveryInfo = {
      ...info,
      printLayout: normalizePrintLayout(info.printLayout),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new Event('company_info_updated'));
    void httpRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        settings: [
          { settingKey: 'company_name', settingValue: normalized.companyName },
          { settingKey: 'company_address', settingValue: normalized.address },
          { settingKey: 'company_tax_code', settingValue: normalized.taxId },
          { settingKey: 'company_representative', settingValue: normalized.representative },
          { settingKey: 'company_phone', settingValue: normalized.phone },
          {
            settingKey: 'delivery_print_layout',
            settingValue: normalized.printLayout,
            description: 'Kiểu in Phiếu giao hàng mặc định (A4 | A4_2UP | A5)',
          },
        ],
      }),
    }).catch(() => {});
  } catch (e) {
    console.error('Error saving company delivery info', e);
  }
}

