import { httpRequest } from './httpClient';

export interface CompanyDeliveryInfo {
  companyName: string;
  address: string;
  taxId: string;
  representative: string;
  phone: string;
}

export const DEFAULT_COMPANY_DELIVERY_INFO: CompanyDeliveryInfo = {
  companyName: 'Công ty TNHH Chế Biến Thực Phẩm Việt Thắng',
  address: 'Tổ 2 Mạch Lũng, Thiên Lộc TP Hà Nội',
  taxId: '0109969184',
  representative: 'Ông Tống Tiến Dũng',
  phone: '0942996424- 0916992464',
};

const STORAGE_KEY = 'vietthang_delivery_company_info';

export function getCompanyDeliveryInfo(): CompanyDeliveryInfo {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_COMPANY_DELIVERY_INFO, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.error('Error reading company delivery info', e);
  }
  return DEFAULT_COMPANY_DELIVERY_INFO;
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
    window.dispatchEvent(new Event('company_info_updated'));
    void httpRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        settings: [
          { settingKey: 'company_name', settingValue: info.companyName },
          { settingKey: 'company_address', settingValue: info.address },
          { settingKey: 'company_tax_code', settingValue: info.taxId },
          { settingKey: 'company_representative', settingValue: info.representative },
          { settingKey: 'company_phone', settingValue: info.phone },
        ],
      }),
    }).catch(() => {});
  } catch (e) {
    console.error('Error saving company delivery info', e);
  }
}

