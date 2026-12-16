import { ShopClient } from '../types/gst';
import { getStateByCode } from './indianStates';

export interface SupplierDetailsConfig {
  shopName: string;
  address: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  phone: string;
}

export const DEFAULT_SUPPLIER_CONFIG: SupplierDetailsConfig = {
  shopName: 'Horeb Enterprise',
  address: 'Republic Venghlun',
  gstin: '',
  stateCode: '15',
  stateName: 'Mizoram',
  phone: '',
};

export const SUPPLIER_PRESETS_BY_NAME: Record<
  string,
  Partial<SupplierDetailsConfig>
> = {
  'horeb enterprise': {
    shopName: 'Horeb Enterprise',
    address: 'Republic Venghlun',
  },
};

const SUPPLIER_OVERRIDE_STORAGE_KEY = (shopId: string) =>
  `k9_supplier_override_v1_${shopId}`;

export function readLocalSupplierOverride(
  shopId?: string
): Partial<SupplierDetailsConfig> | null {
  if (!shopId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      SUPPLIER_OVERRIDE_STORAGE_KEY(shopId)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupplierDetailsConfig>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLocalSupplierOverride(
  shopId: string,
  details: SupplierDetailsConfig | null
): void {
  if (!shopId || typeof window === 'undefined') return;
  try {
    if (!details) {
      window.localStorage.removeItem(SUPPLIER_OVERRIDE_STORAGE_KEY(shopId));
      return;
    }
    window.localStorage.setItem(
      SUPPLIER_OVERRIDE_STORAGE_KEY(shopId),
      JSON.stringify(details)
    );
  } catch {
    // ignore storage errors
  }
}

export function resolveSupplierDetails(
  shop: ShopClient | null,
  override?: Partial<SupplierDetailsConfig> | null
): SupplierDetailsConfig {
  const effectiveOverride =
    override ?? (shop?.id ? readLocalSupplierOverride(shop.id) : null);

  const rawName = (
    effectiveOverride?.shopName ??
    shop?.shopName ??
    DEFAULT_SUPPLIER_CONFIG.shopName
  ).trim();
  const preset = SUPPLIER_PRESETS_BY_NAME[rawName.toLowerCase()];

  const stateCode =
    effectiveOverride?.stateCode ??
    shop?.stateCode ??
    preset?.stateCode ??
    DEFAULT_SUPPLIER_CONFIG.stateCode;
  const matchedState = getStateByCode(stateCode);
  const stateName =
    effectiveOverride?.stateName ??
    matchedState?.name ??
    shop?.stateName ??
    preset?.stateName ??
    DEFAULT_SUPPLIER_CONFIG.stateName;

  const explicitAddress = (
    effectiveOverride?.address ??
    shop?.address ??
    ''
  ).trim();

  const address =
    explicitAddress ||
    preset?.address ||
    (shop ? `${stateName} (Code ${stateCode})` : DEFAULT_SUPPLIER_CONFIG.address);

  return {
    shopName: rawName || DEFAULT_SUPPLIER_CONFIG.shopName,
    address,
    gstin: (
      effectiveOverride?.gstin ??
      shop?.gstin ??
      preset?.gstin ??
      ''
    )
      .trim()
      .toUpperCase(),
    stateCode,
    stateName,
    phone: (
      effectiveOverride?.phone ??
      shop?.phone ??
      preset?.phone ??
      ''
    ).trim(),
  };
}
