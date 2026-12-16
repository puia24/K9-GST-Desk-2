import { useEffect, useState } from 'react';
import {
  createSeedFeeRecords,
  createSeedInvoices,
  DEFAULT_FIRM_SETTINGS,
  SEED_SHOPS,
} from '../data/seedData';
import {
  ClientMonthlyFeeRecord,
  FirmSettings,
  GstChallanCredit,
  GstInvoice,
  ShopClient,
  TaxDeskBackupPayload,
} from '../types/gst';

const STORAGE_KEYS = {
  SHOPS: 'taxdesk_gst_shops_v1',
  INVOICES: 'taxdesk_gst_invoices_v1',
  CHALLANS: 'taxdesk_gst_challans_v1',
  ACTIVE_SHOP: 'taxdesk_gst_active_shop_v1',
  SELECTED_MONTH: 'taxdesk_gst_selected_month_v1',
  FIRM_SETTINGS: 'taxdesk_gst_firm_settings_v1',
  FEE_RECORDS: 'taxdesk_gst_fee_records_v1',
};

function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function useGstStore() {
  const defaultMonth = getCurrentYearMonth();

  const [shops, setShops] = useState<ShopClient[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SHOPS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((s) => ({
            ...s,
            monthlyFee: typeof s.monthlyFee === 'number' ? s.monthlyFee : 1500,
            registrationType:
              s.registrationType === 'COMPOSITION'
                ? 'COMPOSITION'
                : s.registrationType === 'GOVT_TDS'
                  ? 'GOVT_TDS'
                  : 'REGULAR',
            businessMode:
              s.businessMode === 'ARMS_DEALER' ? 'ARMS_DEALER' : 'GENERAL',
          }));
        }
      }
    } catch {
      // ignore storage read error
    }
    return SEED_SHOPS;
  });

  const [invoices, setInvoices] = useState<GstInvoice[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INVOICES);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return createSeedInvoices(defaultMonth);
  });

  const [challans, setChallans] = useState<GstChallanCredit[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHALLANS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return [];
  });

  const [firmSettings, setFirmSettings] = useState<FirmSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.FIRM_SETTINGS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_FIRM_SETTINGS, ...parsed };
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_FIRM_SETTINGS;
  });

  const [feeRecords, setFeeRecords] = useState<ClientMonthlyFeeRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.FEE_RECORDS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return createSeedFeeRecords(defaultMonth);
  });

  const [activeShopId, setActiveShopId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_SHOP);
      if (raw !== null) return raw;
    } catch {
      // ignore
    }
    return SEED_SHOPS[0].id;
  });

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SELECTED_MONTH);
      if (raw && /^\d{4}-\d{2}$/.test(raw)) return raw;
    } catch {
      // ignore
    }
    return defaultMonth;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify(shops));
    } catch {
      // ignore quota errors
    }
  }, [shops]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(invoices));
    } catch {
      // ignore quota errors
    }
  }, [invoices]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CHALLANS, JSON.stringify(challans));
    } catch {
      // ignore quota errors
    }
  }, [challans]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.FIRM_SETTINGS, JSON.stringify(firmSettings));
    } catch {
      // ignore quota errors
    }
  }, [firmSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.FEE_RECORDS, JSON.stringify(feeRecords));
    } catch {
      // ignore quota errors
    }
  }, [feeRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_SHOP, activeShopId);
    } catch {
      // ignore
    }
  }, [activeShopId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SELECTED_MONTH, selectedMonth);
    } catch {
      // ignore
    }
  }, [selectedMonth]);

  const activeShop =
    shops.find((s) => s.id === activeShopId) ?? shops[0] ?? null;

  const addShop = (shop: Omit<ShopClient, 'id' | 'createdAt'>) => {
    const created: ShopClient = {
      ...shop,
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setShops((prev) => [...prev, created]);
    setActiveShopId(created.id);
    return created;
  };

  const updateShop = (
    id: string,
    patch: Partial<Omit<ShopClient, 'id' | 'createdAt'>>
  ) => {
    setShops((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const deleteShop = (id: string) => {
    setShops((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeShopId === id) {
        setActiveShopId(next[0]?.id ?? '');
      }
      return next;
    });
    setInvoices((prev) => prev.filter((inv) => inv.shopId !== id));
    setChallans((prev) => prev.filter((ch) => ch.shopId !== id));
    setFeeRecords((prev) => prev.filter((rec) => rec.shopId !== id));
  };

  const addInvoice = (invoice: Omit<GstInvoice, 'id' | 'createdAt'>) => {
    const created: GstInvoice = {
      ...invoice,
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setInvoices((prev) => [created, ...prev]);
    return created;
  };

  const addInvoicesBulk = (items: Omit<GstInvoice, 'id' | 'createdAt'>[]) => {
    if (items.length === 0) return [];
    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const createdList: GstInvoice[] = items.map((item, idx) => ({
      ...item,
      id: `inv-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    }));
    setInvoices((prev) => [...createdList, ...prev]);
    return createdList;
  };

  const updateInvoice = (
    id: string,
    patch: Partial<Omit<GstInvoice, 'id' | 'createdAt'>>
  ) => {
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, ...patch } : inv))
    );
  };

  const deleteInvoice = (id: string) => {
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
  };

  const addChallan = (challan: Omit<GstChallanCredit, 'id' | 'createdAt'>) => {
    const created: GstChallanCredit = {
      ...challan,
      id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setChallans((prev) => [created, ...prev]);
    return created;
  };

  const addChallansBulk = (
    items: Omit<GstChallanCredit, 'id' | 'createdAt'>[]
  ) => {
    if (items.length === 0) return [];
    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const createdList: GstChallanCredit[] = items.map((item, idx) => ({
      ...item,
      id: `ch-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    }));
    setChallans((prev) => [...createdList, ...prev]);
    return createdList;
  };

  const deleteChallan = (id: string) => {
    setChallans((prev) => prev.filter((ch) => ch.id !== id));
  };

  const updateFirmSettings = (patch: Partial<FirmSettings>) => {
    setFirmSettings((prev) => ({ ...prev, ...patch }));
  };

  const upsertFeeRecord = (
    shopId: string,
    month: string,
    patch: Partial<Omit<ClientMonthlyFeeRecord, 'id' | 'shopId' | 'month'>>
  ) => {
    const id = `${shopId}_${month}`;
    setFeeRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return next;
      }
      const created: ClientMonthlyFeeRecord = {
        id,
        shopId,
        month,
        gstr1Status: 'Pending',
        gstr3bStatus: 'Pending',
        paymentStatus: 'Unpaid',
        ...patch,
      };
      return [...prev, created];
    });
  };

  const resetDemoData = () => {
    const currentMonth = getCurrentYearMonth();
    setShops(SEED_SHOPS);
    setInvoices(createSeedInvoices(currentMonth));
    setChallans([]);
    setFeeRecords(createSeedFeeRecords(currentMonth));
    setActiveShopId(SEED_SHOPS[0].id);
    setSelectedMonth(currentMonth);
  };

  const clearAllInvoicesForShop = (shopId: string) => {
    setInvoices((prev) => prev.filter((inv) => inv.shopId !== shopId));
    setChallans((prev) => prev.filter((ch) => ch.shopId !== shopId));
  };

  const replaceAllData = (newShops: ShopClient[], newInvoices: GstInvoice[]) => {
    setShops(newShops);
    setInvoices(newInvoices);
    setActiveShopId(newShops[0]?.id ?? '');
  };

  const restoreBackupPayload = (backup: TaxDeskBackupPayload) => {
    const normalizedShops: ShopClient[] = backup.shops.map((s) => ({
      ...s,
      monthlyFee: typeof s.monthlyFee === 'number' ? s.monthlyFee : 1500,
      registrationType:
        s.registrationType === 'COMPOSITION'
          ? 'COMPOSITION'
          : s.registrationType === 'GOVT_TDS'
            ? 'GOVT_TDS'
            : 'REGULAR',
      businessMode:
        s.businessMode === 'ARMS_DEALER' ? 'ARMS_DEALER' : 'GENERAL',
    }));
    setShops(normalizedShops);
    setInvoices(Array.isArray(backup.invoices) ? backup.invoices : []);
    setChallans(Array.isArray(backup.challans) ? backup.challans : []);
    if (backup.firmSettings && typeof backup.firmSettings === 'object') {
      setFirmSettings({ ...DEFAULT_FIRM_SETTINGS, ...backup.firmSettings });
    }
    setFeeRecords(Array.isArray(backup.feeRecords) ? backup.feeRecords : []);
    const nextActiveId =
      backup.activeShopId &&
      normalizedShops.some((s) => s.id === backup.activeShopId)
        ? backup.activeShopId
        : (normalizedShops[0]?.id ?? '');
    setActiveShopId(nextActiveId);
    if (backup.selectedMonth && /^\d{4}-\d{2}$/.test(backup.selectedMonth)) {
      setSelectedMonth(backup.selectedMonth);
    }
  };

  return {
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    activeShop,
    activeShopId,
    setActiveShopId,
    selectedMonth,
    setSelectedMonth,
    addShop,
    updateShop,
    deleteShop,
    addInvoice,
    addInvoicesBulk,
    updateInvoice,
    deleteInvoice,
    addChallan,
    addChallansBulk,
    deleteChallan,
    updateFirmSettings,
    upsertFeeRecord,
    resetDemoData,
    clearAllInvoicesForShop,
    replaceAllData,
    restoreBackupPayload,
  };
}
