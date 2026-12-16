import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  Product,
  Order,
  OrderItem,
  Expense,
  ShiftReport,
  UserProfile,
  UserRole,
  Language,
  CategoryType,
  OrderStatus,
  FeatureItem,
  ActiveViewType,
  SiteConfig,
  Testimonial,
  FAQItem,
  ContactInquiry,
  ContactMessage,
  NewsletterSubscriber,
  CashierStaff,
  SelectedAddon,
  ProductVariantOption,
} from '../types';
import { INITIAL_PRODUCTS } from '../data/initialProducts';
import { INITIAL_FEATURES } from '../data/features';
import { INITIAL_SITE_CONFIG, INITIAL_TESTIMONIALS, INITIAL_FAQS } from '../data/siteConfig';
import { translations } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { isProductSizeEnabled, isPancakesCategory } from '../utils/productSizes';
import {
  getProductVariants,
  normalizeVariantOptions,
  resolveVariantPrice,
  getVariantLabel,
} from '../utils/productVariants';
import {
  cachedSupabaseQuery,
  invalidateCache,
} from '../lib/supabaseCache';
import { playNewOrderSound } from '../lib/soundAlert';
import {
  roundMoney,
  parseValidAmount,
  MAX_MONEY_AMOUNT,
  MAX_SHIFT_CASH_AMOUNT,
  isSameCairoDay,
  isSameCairoMonth,
  getCairoDayBoundsIso,
  getCairoMonthBoundsIso,
  getCairoPeriodBoundsIso,
  getCairoDateKey,
  generateUuid,
  generateOrderNumber,
  sanitizeExcelCell,
} from '../utils/appHelpers';
import confetti from 'canvas-confetti';
import * as XLSX from 'xlsx';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
}

export interface CartItem extends OrderItem {
  cart_item_id: string;
  stock: number;
}

export interface MonthlyExportSummary {
  bestSeller: Product | null;
  totalOrders: number;
  totalSales: number;
  totalExpensesCount: number;
  totalExpensesAmount: number;
}

export class ShiftArchiveRetryError extends Error {
  readonly isShiftArchiveRetryError = true;
  readonly cutoffIso: string;
  readonly report: ShiftReport;
  readonly archivedOrdersCount: number;
  readonly archivedExpensesCount: number;

  constructor(
    message: string,
    payload: {
      cutoffIso: string;
      report: ShiftReport;
      archivedOrdersCount: number;
      archivedExpensesCount: number;
    }
  ) {
    super(message);
    this.name = 'ShiftArchiveRetryError';
    this.cutoffIso = payload.cutoffIso;
    this.report = payload.report;
    this.archivedOrdersCount = payload.archivedOrdersCount;
    this.archivedExpensesCount = payload.archivedExpensesCount;
  }
}

export class MonthlyArchiveRetryError extends Error {
  readonly isMonthlyArchiveRetryError = true;
  readonly cutoffIso: string;
  readonly summary: MonthlyExportSummary;

  constructor(
    message: string,
    payload: {
      cutoffIso: string;
      summary: MonthlyExportSummary;
    }
  ) {
    super(message);
    this.name = 'MonthlyArchiveRetryError';
    this.cutoffIso = payload.cutoffIso;
    this.summary = payload.summary;
  }
}

interface StoreContextType {
  // Language & i18n
  language: Language;
  setLanguage: (lang: Language) => void;
  t: typeof translations.en;
  
  // Dynamic Site Config & Content
  siteConfig: SiteConfig;
  features: FeatureItem[];
  testimonials: Testimonial[];
  faqs: FAQItem[];
  
  // Contact Messages & Inquiries
  contactMessages: ContactMessage[];
  contactInquiries: ContactInquiry[];
  submitContactInquiry: (inquiry: Omit<ContactInquiry, 'id' | 'created_at' | 'status'>) => boolean;
  submitContactMessage: (message: Omit<ContactMessage, 'id' | 'created_at'>) => Promise<boolean>;
  deleteContactMessage: (id: string) => Promise<boolean>;
  updateContactMessageStatus: (id: string, status: 'new' | 'read' | 'resolved') => Promise<boolean>;

  // Newsletter Subscribers
  newsletterSubscribers: NewsletterSubscriber[];
  subscribeNewsletter: (email: string) => Promise<boolean>;
  deleteNewsletterSubscriber: (id: string) => Promise<boolean>;
  
  // Products
  products: Product[];
  lowStockProducts: Product[];
  addProduct: (product: Omit<Product, 'id'>) => Promise<boolean>;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<boolean>;
  deleteProduct: (id: string) => Promise<boolean>;
  
  // Cart
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    selectedAddons?: SelectedAddon[],
    selectedSizeOrVariant?: 'small' | 'large' | ProductVariantOption
  ) => boolean;
  removeFromCart: (cartItemIdOrProdId: string) => void;
  updateCartQuantity: (cartItemIdOrProdId: string, quantity: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartSubtotal: number;
  cartDiscount: number;
  cartTotal: number;
  
  // Staff Attribution
  cashierStaffList: CashierStaff[];
  addCashierStaff: (name: string) => Promise<boolean>;
  removeCashierStaff: (id: string) => Promise<boolean>;
  toggleCashierStaff: (id: string, is_active: boolean) => Promise<boolean>;

  // Orders
  orders: Order[];
  dailyOrders: Order[];
  placeOrder: (orderData: Omit<Order, 'id' | 'order_number' | 'created_at' | 'status'>) => Order | null;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  activeReceiptOrder: Order | null;
  setActiveReceiptOrder: (order: Order | null) => void;
  
  // Expenses
  expenses: Expense[];
  dailyExpenses: Expense[];
  addExpense: (expense: Omit<Expense, 'id' | 'created_at'>) => void;
  
  // Shifts
  shiftReports: ShiftReport[];
  currentShiftId: string;
  endShiftAndReconcile: (cashierReportedCash: number, cashierName: string, notes?: string) => Promise<ShiftReport>;
  retryShiftArchive: (params: {
    cutoffIso: string;
    report: ShiftReport;
    archivedOrdersCount?: number;
    archivedExpensesCount?: number;
  }) => Promise<ShiftReport>;
  refetchShiftReports: (forceRefresh?: boolean) => Promise<void>;
  exportAndResetShiftReports: () => Promise<{ totalShifts: number; totalSales: number }>;
  
  // View-scoped paginated data loaders
  loadCashierShiftData: () => Promise<void>;
  loadOwnerPeriodData: (period: 'daily' | 'monthly' | 'yearly') => Promise<void>;
  getMonthlyExportPreview: () => Promise<{
    totalOrders: number;
    totalRevenue: number;
    totalExpensesCount: number;
    totalExpensesAmount: number;
  }>;

  // Monthly Export & Reset (Owner)
  exportAndResetMonthlyData: () => Promise<MonthlyExportSummary>;
  retryMonthlyArchive: (params: {
    cutoffIso: string;
    summary: MonthlyExportSummary;
  }) => Promise<MonthlyExportSummary>;
  
  // Auth
  currentUser: UserProfile | null;
  isAuthLoading: boolean;
  login: (email: string, password?: string, role?: 'owner' | 'cashier', name?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  
  // Toasts
  toasts: Toast[];
  showToast: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  dismissToast: (id: string) => void;
  
  // Modals & Drawers
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  activeView: ActiveViewType;
  setActiveView: (view: ActiveViewType) => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const STORAGE_KEYS = {
  LANGUAGE: 'ch_language',
  PRODUCTS: 'ch_products',
  ORDERS: 'ch_orders',
  EXPENSES: 'ch_expenses',
  SHIFTS: 'ch_shift_reports',
  USER: 'ch_user_profile',
  SHIFT_RESET_TIMESTAMP: 'ch_last_shift_reset',
  CONTACT_MESSAGES: 'ch_contact_messages',
  NEWSLETTER_SUBSCRIBERS: 'ch_newsletter_subscribers',
  CASHIER_STAFF: 'ch_cashier_staff',
};

const REALTIME_TABLES = [
  'products',
  'orders',
  'order_items',
  'expenses',
  'contact_messages',
  'newsletter_subscribers',
  'shift_reports',
  'cashier_staff',
] as const;

function chunkArray<T>(items: T[], chunkSize = 50): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    result.push(items.slice(i, i + chunkSize));
  }
  return result;
}

function normalizeExpenseRow(row: any): Expense {
  return {
    id: String(row.id),
    title: row.title || '',
    category: row.category || 'supplies',
    amount: roundMoney(row.amount),
    notes: row.notes || undefined,
    cashier_name: row.cashier_name || 'Cashier',
    staff_name: row.staff_name || undefined,
    is_archived: Boolean(row.is_archived),
    created_at: row.created_at,
    shift_id: row.shift_id || undefined,
  };
}

function normalizeProductRow(row: any): Product {
  const hasMultiple = Boolean(row.has_multiple_sizes ?? row.has_sizes);
  const sizeType = row.size_type || row.size_label_type || undefined;
  const isPieces =
    sizeType === 'pieces' ||
    sizeType === 'pancake_pieces' ||
    isPancakesCategory(row.category);
  const variantOptions = normalizeVariantOptions(row.variant_options);
  const hasVariants =
    row.has_variants != null
      ? Boolean(row.has_variants) && variantOptions.length > 0
      : undefined;

  return {
    id: String(row.id),
    name_en: row.name_en,
    name_ar: row.name_ar,
    description_en: row.description_en || '',
    description_ar: row.description_ar || '',
    price: roundMoney(row.price),
    discount_price: row.discount_price != null ? roundMoney(row.discount_price) : undefined,
    category: row.category,
    stock: Math.max(0, Number(row.stock) || 0),
    image: row.image,
    is_best_seller: Boolean(row.is_best_seller),
    is_new: Boolean(row.is_new),
    has_variants: hasVariants,
    variant_options: variantOptions,
    has_multiple_sizes: hasMultiple,
    has_sizes: hasMultiple,
    price_small: row.price_small != null ? roundMoney(row.price_small) : undefined,
    price_large: row.price_large != null ? roundMoney(row.price_large) : undefined,
    size_label_small: row.size_label_small || (hasMultiple ? (isPieces ? '12 Pieces' : 'Small') : undefined),
    size_label_large: row.size_label_large || (hasMultiple ? (isPieces ? '26 Pieces' : 'Large') : undefined),
    size_type: sizeType || (hasMultiple ? (isPieces ? 'pieces' : 'standard') : undefined),
    size_label_type: isPieces ? 'pancake_pieces' : 'standard',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function normalizeOrderItemRow(item: any): OrderItem & { id?: string; order_id?: string } {
  let parsedAddons: SelectedAddon[] = [];
  if (Array.isArray(item.selected_addons)) {
    parsedAddons = item.selected_addons;
  } else if (typeof item.selected_addons === 'string' && item.selected_addons.trim()) {
    try {
      const parsed = JSON.parse(item.selected_addons);
      if (Array.isArray(parsed)) parsedAddons = parsed;
    } catch (err) {
      console.warn('[StoreContext] Failed parsing selected_addons JSON:', err);
      parsedAddons = [];
    }
  }
  return {
    id: item.id ? String(item.id) : undefined,
    order_id: item.order_id ? String(item.order_id) : undefined,
    product_id: item.product_id || '',
    product_name_en: item.product_name_en || '',
    product_name_ar: item.product_name_ar || '',
    quantity: Math.max(1, Number(item.quantity) || 1),
    unit_price: roundMoney(item.unit_price),
    total_price: roundMoney(item.total_price),
    image: item.image || undefined,
    variant_id: item.variant_id || undefined,
    variant_label: item.variant_label || undefined,
    selected_size: item.selected_size || undefined,
    selected_addons: parsedAddons,
    addon_total: roundMoney(item.addon_total),
  };
}

function normalizeOrderRow(ord: any, items: OrderItem[] = []): Order {
  return {
    id: String(ord.id),
    order_number: ord.order_number,
    order_type: ord.order_type,
    customer_name: ord.customer_name,
    customer_phone: ord.customer_phone,
    staff_name: ord.staff_name || undefined,
    table_number: ord.table_number || undefined,
    delivery_address: ord.delivery_address || undefined,
    pickup_time: ord.pickup_time || undefined,
    notes: ord.notes || undefined,
    payment_method: ord.payment_method,
    transfer_from_phone: ord.transfer_from_phone || undefined,
    amount_transferred:
      ord.amount_transferred != null && Number.isFinite(Number(ord.amount_transferred))
        ? roundMoney(ord.amount_transferred)
        : undefined,
    items,
    subtotal: roundMoney(ord.subtotal),
    delivery_fee: roundMoney(ord.delivery_fee),
    discount_total: roundMoney(ord.discount_total),
    total: roundMoney(ord.total),
    status: ord.status,
    created_at: ord.created_at,
    shift_id: ord.shift_id || undefined,
    is_archived: Boolean(ord.is_archived),
    is_monthly_archived: Boolean(ord.is_monthly_archived),
    stock_restored: ord.stock_restored != null ? Boolean(ord.stock_restored) : ord.status === 'cancelled',
  };
}

function assembleOrders(ordersData: any[], itemsData: any[] | null): Order[] {
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const rawItem of itemsData || []) {
    if (!rawItem?.order_id) continue;
    const key = String(rawItem.order_id);
    const list = itemsByOrder.get(key) || [];
    list.push(normalizeOrderItemRow(rawItem));
    itemsByOrder.set(key, list);
  }
  return ordersData.map((ord: any) => normalizeOrderRow(ord, itemsByOrder.get(String(ord.id)) || []));
}

const POSTGREST_PAGE_SIZE = 1000;

async function fetchAllPaginatedRows<T = any>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<{ data: T[] | null; error: any }> {
  const allRows: T[] = [];
  const seenIds = new Set<string>();
  let from = 0;

  while (true) {
    const to = from + POSTGREST_PAGE_SIZE - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      return { data: null, error };
    }
    const pageRows = Array.isArray(data) ? data : [];
    for (const row of pageRows) {
      const rowId = (row as any)?.id;
      if (rowId != null) {
        const key = String(rowId);
        if (seenIds.has(key)) continue;
        seenIds.add(key);
      }
      allRows.push(row);
    }
    if (pageRows.length < POSTGREST_PAGE_SIZE) {
      break;
    }
    from += POSTGREST_PAGE_SIZE;
  }

  return { data: allRows, error: null };
}

function isMissingColumnError(err: any, columnName: string): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const details = String(err.details || '').toLowerCase();
  const col = columnName.toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes(col) ||
    details.includes(col)
  );
}

async function fetchOrderItemsForOrderIds(
  client: NonNullable<typeof supabase>,
  orderIds: string[]
): Promise<{ items: any[] | null; error: any }> {
  if (orderIds.length === 0) return { items: [], error: null };
  const chunks = chunkArray(orderIds, 50);
  const allItems: any[] = [];
  for (const chunk of chunks) {
    const { data, error } = await fetchAllPaginatedRows<any>((from, to) =>
      client
        .from('order_items')
        .select('*')
        .in('order_id', chunk)
        .order('id', { ascending: true })
        .range(from, to)
    );
    if (error) {
      return { items: null, error };
    }
    if (Array.isArray(data)) {
      allItems.push(...data);
    }
  }
  return { items: allItems, error: null };
}

async function fetchPaginatedActiveUnarchivedOrders(
  client: NonNullable<typeof supabase>
): Promise<{ data: Order[] | null; error: any }> {
  let result = await fetchAllPaginatedRows<any>((from, to) =>
    client
      .from('orders')
      .select('*')
      .or('is_archived.eq.false,is_archived.is.null')
      .or('is_monthly_archived.eq.false,is_monthly_archived.is.null')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)
  );

  if (result.error && isMissingColumnError(result.error, 'is_monthly_archived')) {
    result = await fetchAllPaginatedRows<any>((from, to) =>
      client
        .from('orders')
        .select('*')
        .or('is_archived.eq.false,is_archived.is.null')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    );
  }

  if (result.error || !result.data) {
    return { data: null, error: result.error };
  }

  const orderIds = result.data.map((o: any) => String(o.id));
  const { items: itemsData, error: itemsErr } = await fetchOrderItemsForOrderIds(client, orderIds);
  if (itemsErr) {
    return { data: null, error: itemsErr };
  }

  return { data: assembleOrders(result.data, itemsData), error: null };
}

async function fetchPaginatedOwnerPeriodOrders(
  client: NonNullable<typeof supabase>,
  period: 'daily' | 'monthly' | 'yearly'
): Promise<{ data: Order[] | null; error: any }> {
  const { startIso, endIso } = getCairoPeriodBoundsIso(period);

  let result = await fetchAllPaginatedRows<any>((from, to) => {
    let query = client
      .from('orders')
      .select('*')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .or('is_monthly_archived.eq.false,is_monthly_archived.is.null');
    if (period === 'daily') {
      query = query.eq('is_archived', false);
    }
    return query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
  });

  if (result.error && isMissingColumnError(result.error, 'is_monthly_archived')) {
    result = await fetchAllPaginatedRows<any>((from, to) => {
      let query = client
        .from('orders')
        .select('*')
        .gte('created_at', startIso)
        .lte('created_at', endIso);
      if (period === 'daily') {
        query = query.eq('is_archived', false);
      }
      return query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);
    });
  }

  if (result.error || !result.data) {
    return { data: null, error: result.error };
  }

  const orderIds = result.data.map((o: any) => String(o.id));
  const { items: itemsData, error: itemsErr } = await fetchOrderItemsForOrderIds(client, orderIds);
  if (itemsErr) {
    return { data: null, error: itemsErr };
  }

  return { data: assembleOrders(result.data, itemsData), error: null };
}

async function fetchPaginatedShiftCloseOrders(
  client: NonNullable<typeof supabase>,
  cutoffIso: string
): Promise<{ data: any[] | null; error: any }> {
  return fetchAllPaginatedRows<any>((from, to) =>
    client
      .from('orders')
      .select('id, total, status, payment_method, created_at, is_archived')
      .or('is_archived.eq.false,is_archived.is.null')
      .lte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)
  );
}

async function fetchPaginatedMonthlyExportOrders(
  client: NonNullable<typeof supabase>,
  cutoffIso: string
): Promise<{ data: any[] | null; error: any }> {
  let result = await fetchAllPaginatedRows<any>((from, to) =>
    client
      .from('orders')
      .select('*')
      .or('is_monthly_archived.eq.false,is_monthly_archived.is.null')
      .lte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)
  );

  if (result.error && isMissingColumnError(result.error, 'is_monthly_archived')) {
    result = await fetchAllPaginatedRows<any>((from, to) =>
      client
        .from('orders')
        .select('*')
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    );
  }

  return result;
}

const ARCHIVE_MAX_ATTEMPTS = 3;

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function archiveShiftRecordsWithRetry(
  client: NonNullable<typeof supabase>,
  cutoffIso: string,
  shiftId: string
): Promise<void> {
  let lastError: any = null;

  for (let attempt = 1; attempt <= ARCHIVE_MAX_ATTEMPTS; attempt++) {
    try {
      const { error: ordArchErr } = await client
        .from('orders')
        .update({ is_archived: true, shift_id: shiftId })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (ordArchErr) throw ordArchErr;

      const { error: expArchErr } = await client
        .from('expenses')
        .update({ is_archived: true, shift_id: shiftId })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (expArchErr) throw expArchErr;

      const { count: remainingOrders, error: ordVerifyErr } = await client
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (ordVerifyErr) throw ordVerifyErr;
      if ((remainingOrders ?? 0) > 0) {
        throw new Error(`تبقى ${remainingOrders} طلب غير مؤرشف في قاعدة البيانات`);
      }

      const { count: remainingExpenses, error: expVerifyErr } = await client
        .from('expenses')
        .select('id', { count: 'exact', head: true })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (expVerifyErr) throw expVerifyErr;
      if ((remainingExpenses ?? 0) > 0) {
        throw new Error(`تبقى ${remainingExpenses} مصروف غير مؤرشف في قاعدة البيانات`);
      }

      return;
    } catch (err: any) {
      lastError = err;
      console.warn(
        `[StoreContext] Shift archive/verify attempt ${attempt}/${ARCHIVE_MAX_ATTEMPTS} failed:`,
        err
      );
      if (attempt < ARCHIVE_MAX_ATTEMPTS) {
        await waitMs(500 * attempt);
      }
    }
  }

  const msg = lastError?.message || String(lastError || 'خطأ غير معروف');
  throw new Error(`تعذر إتمام أرشفة الوردية والتحقق منها بعد ${ARCHIVE_MAX_ATTEMPTS} محاولات: ${msg}`);
}

async function archiveMonthlyRecordsWithRetry(
  client: NonNullable<typeof supabase>,
  cutoffIso: string
): Promise<void> {
  let lastError: any = null;

  for (let attempt = 1; attempt <= ARCHIVE_MAX_ATTEMPTS; attempt++) {
    try {
      let hasMonthlyColumn = true;

      const { error: ordersArchErr } = await client
        .from('orders')
        .update({ is_archived: true, is_monthly_archived: true })
        .or('is_monthly_archived.eq.false,is_monthly_archived.is.null')
        .lte('created_at', cutoffIso);

      if (ordersArchErr) {
        if (isMissingColumnError(ordersArchErr, 'is_monthly_archived')) {
          hasMonthlyColumn = false;
          const { error: fallbackArchErr } = await client
            .from('orders')
            .update({ is_archived: true })
            .or('is_archived.eq.false,is_archived.is.null')
            .lte('created_at', cutoffIso);
          if (fallbackArchErr) throw fallbackArchErr;
        } else {
          throw ordersArchErr;
        }
      }

      const { error: expensesArchErr } = await client
        .from('expenses')
        .update({ is_archived: true })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (expensesArchErr) throw expensesArchErr;

      const ordersVerifyQuery = hasMonthlyColumn
        ? client
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .or('is_monthly_archived.eq.false,is_monthly_archived.is.null')
            .lte('created_at', cutoffIso)
        : client
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .or('is_archived.eq.false,is_archived.is.null')
            .lte('created_at', cutoffIso);

      const { count: remainingOrders, error: ordVerifyErr } = await ordersVerifyQuery;
      if (ordVerifyErr) throw ordVerifyErr;
      if ((remainingOrders ?? 0) > 0) {
        throw new Error(`تبقى ${remainingOrders} طلب غير مؤرشف في قاعدة البيانات`);
      }

      const { count: remainingExpenses, error: expVerifyErr } = await client
        .from('expenses')
        .select('id', { count: 'exact', head: true })
        .or('is_archived.eq.false,is_archived.is.null')
        .lte('created_at', cutoffIso);
      if (expVerifyErr) throw expVerifyErr;
      if ((remainingExpenses ?? 0) > 0) {
        throw new Error(`تبقى ${remainingExpenses} مصروف غير مؤرشف في قاعدة البيانات`);
      }

      return;
    } catch (err: any) {
      lastError = err;
      console.warn(
        `[StoreContext] Monthly archive/verify attempt ${attempt}/${ARCHIVE_MAX_ATTEMPTS} failed:`,
        err
      );
      if (attempt < ARCHIVE_MAX_ATTEMPTS) {
        await waitMs(500 * attempt);
      }
    }
  }

  const msg = lastError?.message || String(lastError || 'خطأ غير معروف');
  throw new Error(`تعذر إتمام أرشفة بيانات الشهر والتحقق منها بعد ${ARCHIVE_MAX_ATTEMPTS} محاولات: ${msg}`);
}

async function fetchPaginatedExpenses(
  client: NonNullable<typeof supabase>,
  options: { startIso?: string; endIso?: string; lteIso?: string } = {}
): Promise<{ data: Expense[] | null; error: any }> {
  const { data, error } = await fetchAllPaginatedRows<any>((from, to) => {
    let query = client
      .from('expenses')
      .select('*')
      .or('is_archived.eq.false,is_archived.is.null');
    if (options.startIso) {
      query = query.gte('created_at', options.startIso);
    }
    if (options.endIso) {
      query = query.lte('created_at', options.endIso);
    }
    if (options.lteIso) {
      query = query.lte('created_at', options.lteIso);
    }
    return query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
  });

  if (error || !data) {
    return { data: null, error };
  }
  return { data: data.map(normalizeExpenseRow), error: null };
}

async function fetchPaginatedShiftReports(
  client: NonNullable<typeof supabase>,
  options: { startIso?: string; endIso?: string } = {}
): Promise<{ data: ShiftReport[] | null; error: any }> {
  const { data, error } = await fetchAllPaginatedRows<any>((from, to) => {
    let query = client.from('shift_reports').select('*');
    if (options.startIso) {
      query = query.gte('created_at', options.startIso);
    }
    if (options.endIso) {
      query = query.lte('created_at', options.endIso);
    }
    return query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
  });

  if (error || !data) {
    return { data: null, error };
  }
  return { data: data as ShiftReport[], error: null };
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Language State (Default: Arabic for first-time visitors)
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.LANGUAGE);
    if (saved === 'en' || saved === 'ar') return saved;
    return 'ar';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  };

  useEffect(() => {
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  const t = translations[language];

  // 2. View / Route State (support URL path or hash)
  const [activeView, setActiveView] = useState<ActiveViewType>(() => {
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    if (hash.includes('owner') || path.includes('/owner')) return 'owner';
    if (hash.includes('cashier') || path.includes('/cashier')) return 'cashier';
    if (hash.includes('why-us') || hash.includes('why') || hash.includes('about')) return 'why-us';
    if (hash.includes('contact')) return 'contact';
    return 'store';
  });

  // Listen to hash / URL changes
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      const path = window.location.pathname.toLowerCase();
      if (hash.includes('owner') || path.includes('/owner')) {
        setActiveView('owner');
      } else if (hash.includes('cashier') || path.includes('/cashier')) {
        setActiveView('cashier');
      } else if (hash.includes('why-us') || hash.includes('why') || hash.includes('about')) {
        setActiveView('why-us');
      } else if (hash.includes('contact')) {
        setActiveView('contact');
      } else {
        setActiveView('store');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, []);

  // Update hash when view changes
  const handleSetActiveView = (view: ActiveViewType) => {
    setActiveView(view);
    if (view === 'store') {
      window.location.hash = '';
    } else {
      window.location.hash = view;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 3. Dynamic Site Config & Content State
  const [siteConfig] = useState<SiteConfig>(INITIAL_SITE_CONFIG);
  const [features] = useState<FeatureItem[]>(INITIAL_FEATURES);
  const [testimonials] = useState<Testimonial[]>(INITIAL_TESTIMONIALS);
  const [faqs] = useState<FAQItem[]>(INITIAL_FAQS);
  
  // Contact Messages & Inquiries State
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CONTACT_MESSAGES);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [
      {
        id: 'msg-sample-1',
        name: 'كريم محمود',
        phone: '01098765432',
        email: 'karim.m@example.com',
        subject: 'حجز مناسبة عيد ميلاد خاصة',
        message: 'مساء الخير، هل يمكن حجز طاولة لـ 8 أشخاص مع تجهيز تورتة شوكولاتة مخصصة يوم الجمعة القادم؟',
        status: 'new',
        created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
      },
      {
        id: 'msg-sample-2',
        name: 'سارة خالد',
        phone: '01123456789',
        email: 'sara.k@example.com',
        subject: 'استفسار عن خدمة التوصيل',
        message: 'هل يتوفر توصيل لمناطق محيطة بالحوامدية مثل طريق مصر أسيوط؟ شكراً لكم.',
        status: 'read',
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
    ];
  });

  // Newsletter Subscribers State
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<NewsletterSubscriber[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.NEWSLETTER_SUBSCRIBERS);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [
      {
        id: 'sub-sample-1',
        email: 'chocolate.lover@example.com',
        is_active: true,
        created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
      },
      {
        id: 'sub-sample-2',
        email: 'mohamed.cairo@gmail.com',
        is_active: true,
        created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
      },
    ];
  });

  const activeViewRef = useRef<ActiveViewType>(activeView);
  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  const ownerPeriodRef = useRef<'daily' | 'monthly' | 'yearly'>('monthly');

  // Ref for in-flight order synchronization, buffered order_items, and sound deduplication
  const pendingSyncOrderIdsRef = useRef<Set<string>>(new Set());
  const pendingOrderItemsRef = useRef<Map<string, Array<OrderItem & { id?: string }>>>(new Map());
  const soundPlayedOrderIdsRef = useRef<Set<string>>(new Set());
  const hasCompletedInitialSubscriptionRef = useRef<boolean>(false);

  const mergeFetchedOrders = useCallback((prevLocal: Order[], remoteOrders: Order[], fromCache: boolean): Order[] => {
    const prevMap = new Map(prevLocal.map((o) => [o.id, o]));
    const mergedMap = new Map<string, Order>();

    // 1. Merge incoming remote orders by row id without dropping existing/buffered items
    for (const ro of remoteOrders) {
      const existing = prevMap.get(ro.id);
      const buffered = pendingOrderItemsRef.current.get(ro.id) || [];
      let mergedItems = ro.items;

      if (mergedItems.length === 0 && existing && existing.items.length > 0) {
        mergedItems = existing.items;
      } else if (mergedItems.length === 0 && buffered.length > 0) {
        mergedItems = buffered;
      }
      if (ro.items.length > 0) {
        pendingOrderItemsRef.current.delete(ro.id);
      }

      mergedMap.set(ro.id, {
        ...ro,
        items: mergedItems,
      });
    }

    // 2. Keep local orders that are still syncing, local-only, or present when reading from stale cache
    for (const lo of prevLocal) {
      if (!mergedMap.has(lo.id)) {
        if (
          fromCache ||
          pendingSyncOrderIdsRef.current.has(lo.id) ||
          lo.id.startsWith('ord-local-')
        ) {
          mergedMap.set(lo.id, lo);
        }
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, []);

  // Fetch initial records from Supabase via the Caching Layer (Reduces Supabase load)
  useEffect(() => {
    if (supabase) {
      const fetchInitialData = async () => {
        try {
          // 0. Fetch products through caching layer (TTL: 15s fallback; Realtime invalidates immediately)
          const { data: remoteProducts, fromCache: prodFromCache, error: prodError } = await cachedSupabaseQuery<Product[]>(
            'products',
            async () => {
              const res = await supabase!
                .from('products')
                .select('*')
                .order('created_at', { ascending: false });
              return { data: (res.data || []).map(normalizeProductRow), error: res.error };
            },
            { table: 'products' }
          );

          if (!prodError && Array.isArray(remoteProducts)) {
            if (remoteProducts.length > 0) {
              setProducts(remoteProducts);
            }
            if (prodFromCache) {
              console.info(`[StoreContext] ⚡ Loaded ${remoteProducts.length} products from client-side cache`);
            } else {
              console.info(`[StoreContext] 📦 Loaded ${remoteProducts.length} products from Supabase`);
            }
          } else if (prodError) {
            console.warn('[StoreContext] Failed fetching products from Supabase (network/server error):', prodError);
          }
        } catch (err) {
          console.warn('Error loading products from Supabase via cache:', err);
        }

        try {
          // 1. Fetch contact messages through caching layer (TTL: 3 mins)
          const { data: messages, fromCache: msgFromCache, error: msgError } = await cachedSupabaseQuery<ContactMessage[]>(
            'contact_messages',
            async () => {
              const res = await supabase!
                .from('contact_messages')
                .select('*')
                .order('created_at', { ascending: false });
              return { data: res.data as ContactMessage[], error: res.error };
            },
            { table: 'contact_messages' }
          );

          if (!msgError && Array.isArray(messages)) {
            if (messages.length > 0) {
              setContactMessages(messages);
            }
            if (msgFromCache) {
              console.info(`[StoreContext] ⚡ Loaded ${messages.length} contact_messages from client-side cache`);
            } else {
              console.info(`[StoreContext] 📨 Loaded ${messages.length} contact_messages from Supabase`);
            }
          } else if (msgError) {
            console.warn('[StoreContext] Failed fetching contact_messages from Supabase:', msgError);
          }
        } catch (err) {
          console.warn('Error loading contact_messages via cache:', err);
        }

        try {
          // 2. Fetch newsletter subscribers through caching layer (TTL: 5 mins)
          const { data: subs, fromCache: subsFromCache, error: subError } = await cachedSupabaseQuery<NewsletterSubscriber[]>(
            'newsletter_subscribers',
            async () => {
              const res = await supabase!
                .from('newsletter_subscribers')
                .select('*')
                .order('created_at', { ascending: false });
              return { data: res.data as NewsletterSubscriber[], error: res.error };
            },
            { table: 'newsletter_subscribers' }
          );

          if (!subError && Array.isArray(subs)) {
            if (subs.length > 0) {
              setNewsletterSubscribers(subs);
            }
            if (subsFromCache) {
              console.info(`[StoreContext] ⚡ Loaded ${subs.length} newsletter_subscribers from client-side cache`);
            } else {
              console.info(`[StoreContext] 📬 Loaded ${subs.length} newsletter_subscribers from Supabase`);
            }
          } else if (subError) {
            console.warn('[StoreContext] Failed fetching newsletter_subscribers from Supabase:', subError);
          }
        } catch (err) {
          console.warn('Error loading newsletter_subscribers via cache:', err);
        }

        try {
          // 3. Fetch orders and scoped order_items with DB-level filtering & .range() pagination
          const viewOnInit = activeViewRef.current;
          const periodOnInit = ownerPeriodRef.current;
          const { data: remoteOrders, fromCache: ordersFromCache, error: ordError } = await cachedSupabaseQuery<Order[]>(
            viewOnInit === 'owner' ? `orders_owner_${periodOnInit}` : 'orders_cashier_active',
            async () => {
              if (viewOnInit === 'owner') {
                return fetchPaginatedOwnerPeriodOrders(supabase!, periodOnInit);
              }
              return fetchPaginatedActiveUnarchivedOrders(supabase!);
            },
            { table: 'orders', forceRefresh: true }
          );

          if (!ordError && Array.isArray(remoteOrders)) {
            // Mark initially loaded orders as already seen so boot doesn't play chimes
            for (const ro of remoteOrders) {
              soundPlayedOrderIdsRef.current.add(ro.id);
            }
            updateOrdersState(
              (prevLocal) => mergeFetchedOrders(prevLocal, remoteOrders, ordersFromCache),
              'fetchInitialData:orders'
            );
            if (ordersFromCache) {
              console.info('[StoreContext] ⚡ Loaded orders from client-side cache');
            }
          } else if (ordError) {
            console.error('[StoreContext] Failed fetching initial orders:', ordError);
          }
        } catch (err) {
          console.warn('Error loading orders from Supabase via cache:', err);
        }

        try {
          // 4. Fetch unarchived expenses with DB-level filtering & .range() pagination
          const viewOnInit = activeViewRef.current;
          const periodOnInit = ownerPeriodRef.current;
          const { data: remoteExpenses, fromCache: expensesFromCache, error: expErr } = await cachedSupabaseQuery<Expense[]>(
            viewOnInit === 'owner' ? `expenses_owner_${periodOnInit}` : 'expenses_cashier_active',
            async () => {
              if (viewOnInit === 'owner') {
                return fetchPaginatedExpenses(supabase!, getCairoPeriodBoundsIso(periodOnInit));
              }
              return fetchPaginatedExpenses(supabase!);
            },
            { table: 'expenses', forceRefresh: true }
          );

          if (!expErr && Array.isArray(remoteExpenses)) {
            setExpenses((prevLocal) => {
              const mergedMap = new Map<string, Expense>();
              for (const re of remoteExpenses) mergedMap.set(re.id, re);
              for (const le of prevLocal) {
                if (!mergedMap.has(le.id) && (expensesFromCache || le.id.startsWith('exp-local-'))) {
                  mergedMap.set(le.id, le);
                }
              }
              return Array.from(mergedMap.values()).sort(
                (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
              );
            });
          } else if (expErr) {
            console.error('[StoreContext] Failed fetching initial expenses:', expErr);
          }
        } catch (err) {
          console.warn('Error loading expenses from Supabase via cache:', err);
        }

        try {
          // 5. Fetch shift reports with .range() pagination
          const { data: remoteShifts, error: shiftErr } = await cachedSupabaseQuery<ShiftReport[]>(
            'shift_reports',
            async () => fetchPaginatedShiftReports(supabase!),
            { table: 'shift_reports', forceRefresh: true }
          );

          if (!shiftErr && Array.isArray(remoteShifts)) {
            setShiftReports(remoteShifts);
          } else if (shiftErr) {
            console.error('[StoreContext] Failed fetching initial shift_reports:', shiftErr);
          }
        } catch (err) {
          console.warn('Error loading shift_reports from Supabase via cache:', err);
        }

        try {
          // 6. Fetch cashier staff
          const { data: remoteStaff, error: staffErr } = await supabase!
            .from('cashier_staff')
            .select('*')
            .order('created_at', { ascending: true });

          if (!staffErr && Array.isArray(remoteStaff) && remoteStaff.length > 0) {
            setCashierStaffList(remoteStaff);
            localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(remoteStaff));
          } else if (staffErr) {
            console.error('[StoreContext] Failed fetching cashier_staff:', staffErr);
          }
        } catch (err) {
          console.warn('Error loading cashier_staff from Supabase:', err);
        }
      };

      fetchInitialData();
    }
  }, [mergeFetchedOrders]);

  // Live sync: products, orders, order_items, expenses, contact_messages, newsletter_subscribers, shift_reports, cashier_staff
  useEffect(() => {
    if (!supabase) return;

    const client = supabase;
    let cancelled = false;

    const refetchContactMessages = async () => {
      const { data, error } = await cachedSupabaseQuery<ContactMessage[]>(
        'contact_messages',
        async () => {
          const res = await client
            .from('contact_messages')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: res.data as ContactMessage[], error: res.error };
        },
        { table: 'contact_messages', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setContactMessages(data);
      } else if (error) {
        console.error('[StoreContext] refetchContactMessages error:', error);
      }
    };

    const refetchNewsletterSubscribers = async () => {
      const { data, error } = await cachedSupabaseQuery<NewsletterSubscriber[]>(
        'newsletter_subscribers',
        async () => {
          const res = await client
            .from('newsletter_subscribers')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: res.data as NewsletterSubscriber[], error: res.error };
        },
        { table: 'newsletter_subscribers', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setNewsletterSubscribers(data);
      } else if (error) {
        console.error('[StoreContext] refetchNewsletterSubscribers error:', error);
      }
    };

    const refetchOrders = async (reason = 'refetchOrders') => {
      const currentView = activeViewRef.current;
      const currentPeriod = ownerPeriodRef.current;
      const { data, error } = await cachedSupabaseQuery<Order[]>(
        currentView === 'owner' ? `orders_owner_${currentPeriod}` : 'orders_cashier_active',
        async () => {
          if (currentView === 'owner') {
            return fetchPaginatedOwnerPeriodOrders(client, currentPeriod);
          }
          return fetchPaginatedActiveUnarchivedOrders(client);
        },
        { table: 'orders', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        updateOrdersState(
          (prevLocal) => mergeFetchedOrders(prevLocal, data, false),
          reason
        );
      } else if (error) {
        console.error('[StoreContext] refetchOrders error:', error);
      }
    };

    const refetchProducts = async () => {
      const { data, error } = await cachedSupabaseQuery<Product[]>(
        'products',
        async () => {
          const res = await client
            .from('products')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: (res.data || []).map(normalizeProductRow), error: res.error };
        },
        { table: 'products', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setProducts(data);
      } else if (error) {
        console.error('[StoreContext] refetchProducts error:', error);
      }
    };

    const refetchExpenses = async () => {
      const currentView = activeViewRef.current;
      const currentPeriod = ownerPeriodRef.current;
      const { data, error } = await cachedSupabaseQuery<Expense[]>(
        currentView === 'owner' ? `expenses_owner_${currentPeriod}` : 'expenses_cashier_active',
        async () => {
          if (currentView === 'owner') {
            return fetchPaginatedExpenses(client, getCairoPeriodBoundsIso(currentPeriod));
          }
          return fetchPaginatedExpenses(client);
        },
        { table: 'expenses', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setExpenses((prevLocal) => {
          const mergedMap = new Map<string, Expense>();
          for (const re of data) mergedMap.set(re.id, re);
          for (const le of prevLocal) {
            if (!mergedMap.has(le.id) && le.id.startsWith('exp-local-')) {
              mergedMap.set(le.id, le);
            }
          }
          return Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
      } else if (error) {
        console.error('[StoreContext] refetchExpenses error:', error);
      }
    };

    const refetchShiftReports = async () => {
      const { data, error } = await cachedSupabaseQuery<ShiftReport[]>(
        'shift_reports',
        async () => fetchPaginatedShiftReports(client),
        { table: 'shift_reports', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setShiftReports(data);
      } else if (error) {
        console.error('[StoreContext] refetchShiftReports error:', error);
      }
    };

    const refetchStaff = async () => {
      try {
        const { data: staffData, error } = await client
          .from('cashier_staff')
          .select('*')
          .order('created_at', { ascending: true });
        if (error) {
          console.error('[StoreContext] refetchStaff error:', error);
          return;
        }
        if (!cancelled && staffData && Array.isArray(staffData)) {
          setCashierStaffList(staffData);
          localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(staffData));
        }
      } catch (err) {
        console.warn('Realtime refetch cashier_staff error:', err);
      }
    };

    const channel = client
      .channel('ch-realtime-core')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload) => {
          invalidateCache('products');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setProducts((prev) => prev.filter((p) => p.id !== deletedId));
            } else {
              void refetchProducts();
            }
            return;
          }
          const row = payload.new as Record<string, any> | null;
          if (row?.id) {
            const incoming = normalizeProductRow(row);
            setProducts((prev) => {
              const idx = prev.findIndex((p) => p.id === incoming.id);
              if (idx === -1) return [incoming, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...incoming };
              return next;
            });
            return;
          }
          void refetchProducts();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          invalidateCache('orders');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              updateOrdersState(
                (prev) => prev.filter((o) => o.id !== deletedId),
                'realtime:orders:DELETE'
              );
            }
            return;
          }

          const row = payload.new as Record<string, any> | null;
          if (!row?.id) return;
          const rowId = String(row.id);

          if (payload.eventType === 'INSERT') {
            const bufferedItems = pendingOrderItemsRef.current.get(rowId) || [];
            pendingOrderItemsRef.current.delete(rowId);
            const incomingOrder = normalizeOrderRow(row, bufferedItems);

            updateOrdersState((prev) => {
              const existingIdx = prev.findIndex((o) => o.id === rowId);
              if (existingIdx !== -1) {
                const next = [...prev];
                const existing = next[existingIdx];
                next[existingIdx] = {
                  ...existing,
                  ...incomingOrder,
                  items: incomingOrder.items.length > 0 ? incomingOrder.items : existing.items,
                };
                return next;
              }
              return [incomingOrder, ...prev];
            }, 'realtime:orders:INSERT');

            if (
              !soundPlayedOrderIdsRef.current.has(rowId) &&
              (activeViewRef.current === 'cashier' || activeViewRef.current === 'owner')
            ) {
              soundPlayedOrderIdsRef.current.add(rowId);
              playNewOrderSound();
            }
            return;
          }

          // UPDATE: Patch ONLY fields explicitly present in payload.new while preserving items
          updateOrdersState((prev) => {
            const idx = prev.findIndex((o) => o.id === rowId);
            if (idx === -1) {
              const bufferedItems = pendingOrderItemsRef.current.get(rowId) || [];
              pendingOrderItemsRef.current.delete(rowId);
              return [normalizeOrderRow(row, bufferedItems), ...prev];
            }
            const next = [...prev];
            const existing = next[idx];
            const patched: Order = { ...existing };

            if ('order_number' in row && row.order_number != null) patched.order_number = row.order_number;
            if ('order_type' in row && row.order_type != null) patched.order_type = row.order_type;
            if ('customer_name' in row && row.customer_name != null) patched.customer_name = row.customer_name;
            if ('customer_phone' in row && row.customer_phone != null) patched.customer_phone = row.customer_phone;
            if ('staff_name' in row) patched.staff_name = row.staff_name || undefined;
            if ('table_number' in row) patched.table_number = row.table_number || undefined;
            if ('delivery_address' in row) patched.delivery_address = row.delivery_address || undefined;
            if ('pickup_time' in row) patched.pickup_time = row.pickup_time || undefined;
            if ('notes' in row) patched.notes = row.notes || undefined;
            if ('payment_method' in row && row.payment_method != null) patched.payment_method = row.payment_method;
            if ('transfer_from_phone' in row) patched.transfer_from_phone = row.transfer_from_phone || undefined;
            if ('amount_transferred' in row) {
              patched.amount_transferred = row.amount_transferred != null ? roundMoney(row.amount_transferred) : undefined;
            }
            if ('subtotal' in row && row.subtotal != null) patched.subtotal = roundMoney(row.subtotal);
            if ('delivery_fee' in row && row.delivery_fee != null) patched.delivery_fee = roundMoney(row.delivery_fee);
            if ('discount_total' in row && row.discount_total != null) patched.discount_total = roundMoney(row.discount_total);
            if ('total' in row && row.total != null) patched.total = roundMoney(row.total);
            if ('status' in row && row.status != null) patched.status = row.status;
            if ('shift_id' in row) patched.shift_id = row.shift_id || undefined;
            if ('is_archived' in row) patched.is_archived = Boolean(row.is_archived);
            if ('is_monthly_archived' in row) patched.is_monthly_archived = Boolean(row.is_monthly_archived);
            if ('stock_restored' in row && row.stock_restored != null) {
              patched.stock_restored = Boolean(row.stock_restored);
            }

            next[idx] = patched;
            return next;
          }, 'realtime:orders:UPDATE');
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_items' },
        (payload) => {
          invalidateCache('orders');
          if (payload.eventType === 'DELETE') {
            const oldItem = payload.old as { id?: string; order_id?: string; product_id?: string } | null;
            if (!oldItem?.order_id) return;
            const targetOrderId = String(oldItem.order_id);
            updateOrdersState(
              (prev) =>
                prev.map((o) => {
                  if (o.id !== targetOrderId) return o;
                  const filtered = o.items.filter((it: any) => {
                    if (oldItem.id && it.id) return String(it.id) !== String(oldItem.id);
                    if (oldItem.product_id) return it.product_id !== oldItem.product_id;
                    return true;
                  });
                  return { ...o, items: filtered };
                }),
              'realtime:order_items:DELETE'
            );
            return;
          }

          const rawItem = payload.new as Record<string, any> | null;
          if (!rawItem?.order_id) return;
          const orderId = String(rawItem.order_id);
          const normalizedItem = normalizeOrderItemRow(rawItem);

          const hasParentOrder = ordersRef.current.some((o) => o.id === orderId);
          if (!hasParentOrder) {
            const existingBuffered = pendingOrderItemsRef.current.get(orderId) || [];
            const alreadyIdx = existingBuffered.findIndex(
              (b) => (normalizedItem.id && b.id === normalizedItem.id)
            );
            if (alreadyIdx >= 0) {
              existingBuffered[alreadyIdx] = normalizedItem;
            } else {
              existingBuffered.push(normalizedItem);
            }
            pendingOrderItemsRef.current.set(orderId, existingBuffered);
            return;
          }

          updateOrdersState(
            (prev) =>
              prev.map((o) => {
                if (o.id !== orderId) return o;
                const currentItems = [...(o.items || [])] as Array<OrderItem & { id?: string }>;
                const matchIdx = currentItems.findIndex((it) => {
                  if (normalizedItem.id && it.id) return String(it.id) === String(normalizedItem.id);
                  return (
                    !it.id &&
                    it.product_id === normalizedItem.product_id &&
                    it.variant_id === normalizedItem.variant_id &&
                    it.quantity === normalizedItem.quantity
                  );
                });
                if (matchIdx >= 0) {
                  currentItems[matchIdx] = { ...currentItems[matchIdx], ...normalizedItem };
                } else {
                  currentItems.push(normalizedItem);
                }
                return { ...o, items: currentItems };
              }),
            'realtime:order_items:UPSERT'
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        (payload) => {
          invalidateCache('expenses');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setExpenses((prev) => prev.filter((e) => e.id !== deletedId));
            }
            return;
          }
          const row = payload.new as Record<string, any> | null;
          if (row?.id) {
            const incoming = normalizeExpenseRow(row);
            setExpenses((prev) => {
              const idx = prev.findIndex((e) => e.id === incoming.id);
              if (idx === -1) return [incoming, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...incoming };
              return next;
            });
            return;
          }
          void refetchExpenses();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contact_messages' },
        (payload) => {
          invalidateCache('contact_messages');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setContactMessages((prev) => prev.filter((m) => m.id !== deletedId));
            }
            return;
          }
          const row = payload.new as ContactMessage | null;
          if (row?.id) {
            setContactMessages((prev) => {
              const idx = prev.findIndex((m) => m.id === row.id);
              if (idx === -1) return [row, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...row };
              return next;
            });
            return;
          }
          void refetchContactMessages();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'newsletter_subscribers' },
        (payload) => {
          invalidateCache('newsletter_subscribers');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setNewsletterSubscribers((prev) => prev.filter((s) => s.id !== deletedId));
            }
            return;
          }
          const row = payload.new as NewsletterSubscriber | null;
          if (row?.id) {
            setNewsletterSubscribers((prev) => {
              const idx = prev.findIndex((s) => s.id === row.id);
              if (idx === -1) return [row, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...row };
              return next;
            });
            return;
          }
          void refetchNewsletterSubscribers();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shift_reports' },
        (payload) => {
          invalidateCache('shift_reports');
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setShiftReports((prev) => prev.filter((sr) => sr.id !== deletedId));
            }
            return;
          }
          const row = payload.new as ShiftReport | null;
          if (row?.id) {
            setShiftReports((prev) => {
              const idx = prev.findIndex((sr) => sr.id === row.id);
              if (idx === -1) return [row, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...row };
              return next;
            });
            return;
          }
          void refetchShiftReports();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cashier_staff' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (deletedId) {
              setCashierStaffList((prev) => {
                const next = prev.filter((s) => s.id !== deletedId);
                localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
                return next;
              });
            }
            return;
          }
          const row = payload.new as CashierStaff | null;
          if (row?.id) {
            setCashierStaffList((prev) => {
              const idx = prev.findIndex((s) => s.id === row.id);
              const next = idx === -1 ? [...prev, row] : prev.map((s) => (s.id === row.id ? { ...s, ...row } : s));
              localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
              return next;
            });
            return;
          }
          void refetchStaff();
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.info(`[StoreContext] Realtime subscribed: ${REALTIME_TABLES.join(', ')}`);
          if (hasCompletedInitialSubscriptionRef.current) {
            // Safe merge-by-id reconcile after WebSocket reconnect
            void refetchOrders('realtime:reconnect');
            void refetchExpenses();
          } else {
            hasCompletedInitialSubscriptionRef.current = true;
          }
        }
      });

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [mergeFetchedOrders]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CONTACT_MESSAGES, JSON.stringify(contactMessages));
  }, [contactMessages]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.NEWSLETTER_SUBSCRIBERS, JSON.stringify(newsletterSubscribers));
  }, [newsletterSubscribers]);

  const submitContactMessage = async (messageData: Omit<ContactMessage, 'id' | 'created_at'>): Promise<boolean> => {
    const newId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const newMessage: ContactMessage = {
      ...messageData,
      id: newId,
      created_at: now,
      status: messageData.status || 'new',
    };

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('contact_messages')
          .insert({
            id: newId,
            name: messageData.name.trim(),
            phone: messageData.phone.trim(),
            email: messageData.email?.trim() || null,
            subject: messageData.subject?.trim() || null,
            message: messageData.message.trim(),
            status: 'new',
            created_at: now,
          })
          .select()
          .maybeSingle();

        if (error) {
          console.error('[StoreContext] Supabase insert contact_messages error:', error);
          showToast(
            language === 'ar' ? `فشل إرسال الرسالة: ${error.message}` : `Failed to send message: ${error.message}`,
            'error'
          );
          return false;
        }

        invalidateCache('contact_messages');
        if (data) {
          newMessage.id = data.id;
        }
      } catch (err: any) {
        console.error('[StoreContext] Exception inserting contact_message:', err);
        showToast(language === 'ar' ? 'فشل إرسال الرسالة، يرجى المحاولة مرة أخرى' : 'Failed to send message, please try again', 'error');
        return false;
      }
    }

    setContactMessages((prev) => [newMessage, ...prev]);
    showToast(
      language === 'ar'
        ? 'شكراً لتواصلك معنا! تم استلام رسالتك وسنقوم بالرد عليك في أقرب وقت.'
        : 'Thank you for reaching out! Your message has been received and our team will respond shortly.',
      'success'
    );
    return true;
  };

  const deleteContactMessage = async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('contact_messages').delete().eq('id', id);
        if (error) {
          console.error('[StoreContext] Supabase delete contact_messages error:', error);
          showToast(
            language === 'ar' ? `فشل حذف الرسالة: ${error.message}` : `Failed to delete message: ${error.message}`,
            'error'
          );
          return false;
        }
        invalidateCache('contact_messages');
      } catch (err: any) {
        console.error('[StoreContext] Exception deleting contact_message:', err);
        showToast(language === 'ar' ? 'فشل حذف الرسالة' : 'Failed to delete message', 'error');
        return false;
      }
    }

    setContactMessages((prev) => prev.filter((m) => m.id !== id));
    showToast(language === 'ar' ? 'تم حذف الرسالة بنجاح' : 'Message deleted successfully', 'info');
    return true;
  };

  const updateContactMessageStatus = async (id: string, status: 'new' | 'read' | 'resolved'): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase
          .from('contact_messages')
          .update({ status })
          .eq('id', id);

        if (error) {
          console.error('[StoreContext] Supabase update contact_message status error:', error);
          return false;
        }
        invalidateCache('contact_messages');
      } catch (err) {
        console.error('[StoreContext] Exception updating contact_message status:', err);
        return false;
      }
    }

    setContactMessages((prev) => prev.map((m) => (m.id === id ? { ...m, status } : m)));
    return true;
  };

  const subscribeNewsletter = async (email: string): Promise<boolean> => {
    const trimmed = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      showToast(language === 'ar' ? 'يرجى إدخال بريد إلكتروني صالح' : 'Please enter a valid email address', 'error');
      return false;
    }

    // Check if already subscribed locally
    const existing = newsletterSubscribers.find((s) => s.email.toLowerCase() === trimmed);
    if (existing) {
      showToast(
        language === 'ar'
          ? 'هذا البريد الإلكتروني مشترك بالفعل في نشرتنا البريدية!'
          : 'This email is already subscribed to our newsletter!',
        'info'
      );
      return true;
    }

    const newId = `sub-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const newSubscriber: NewsletterSubscriber = {
      id: newId,
      email: trimmed,
      is_active: true,
      created_at: now,
    };

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('newsletter_subscribers')
          .insert({
            id: newId,
            email: trimmed,
            is_active: true,
            created_at: now,
          })
          .select()
          .maybeSingle();

        if (error) {
          // Handle unique constraint conflict (PostgreSQL error code 23505 or duplicate message)
          const isDuplicate =
            error.code === '23505' ||
            error.message?.toLowerCase().includes('duplicate') ||
            error.message?.toLowerCase().includes('unique');

          if (isDuplicate) {
            showToast(
              language === 'ar'
                ? 'هذا البريد الإلكتروني مشترك بالفعل في نشرتنا البريدية!'
                : 'This email is already subscribed to our newsletter!',
              'info'
            );
            return true;
          }

          console.error('[StoreContext] Supabase insert newsletter_subscribers error:', error);
          showToast(
            language === 'ar' ? `فشل الاشتراك: ${error.message}` : `Subscription failed: ${error.message}`,
            'error'
          );
          return false;
        }

        invalidateCache('newsletter_subscribers');
        if (data) {
          newSubscriber.id = data.id;
        }
      } catch (err: any) {
        console.error('[StoreContext] Exception subscribing to newsletter:', err);
        showToast(language === 'ar' ? 'فشل الاشتراك، يرجى المحاولة مرة أخرى' : 'Failed to subscribe, please try again', 'error');
        return false;
      }
    }

    setNewsletterSubscribers((prev) => [newSubscriber, ...prev]);
    showToast(
      language === 'ar'
        ? 'تم اشتراكك في النشرة البريدية بنجاح! ستصلك أحدث العروض والخصومات.'
        : 'Subscribed successfully! You will receive our latest offers and discounts.',
      'success'
    );
    return true;
  };

  const deleteNewsletterSubscriber = async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('newsletter_subscribers').delete().eq('id', id);
        if (error) {
          console.error('[StoreContext] Supabase delete newsletter_subscribers error:', error);
          showToast(
            language === 'ar' ? `فشل حذف المشترك: ${error.message}` : `Failed to delete subscriber: ${error.message}`,
            'error'
          );
          return false;
        }
        invalidateCache('newsletter_subscribers');
      } catch (err: any) {
        console.error('[StoreContext] Exception deleting newsletter subscriber:', err);
        showToast(language === 'ar' ? 'فشل حذف المشترك' : 'Failed to delete subscriber', 'error');
        return false;
      }
    }

    setNewsletterSubscribers((prev) => prev.filter((s) => s.id !== id));
    showToast(language === 'ar' ? 'تم حذف المشترك بنجاح' : 'Subscriber deleted successfully', 'info');
    return true;
  };

  // Backward compatibility alias for contactInquiries
  const contactInquiries = contactMessages;
  const submitContactInquiry = (inquiry: Omit<ContactInquiry, 'id' | 'created_at' | 'status'>): boolean => {
    submitContactMessage({
      name: inquiry.name,
      phone: inquiry.phone,
      email: inquiry.email,
      subject: inquiry.subject,
      message: inquiry.message,
    });
    return true;
  };

  // 4. Products State
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_PRODUCTS;
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
  }, [products]);

  // Low stock products (stock <= 15)
  const lowStockProducts = products.filter((p) => p.stock <= 15);

  const addProduct = async (newProd: Omit<Product, 'id'>): Promise<boolean> => {
    const newId = `prod-${Date.now()}`;
    const now = new Date().toISOString();
    const normalizedVariants = normalizeVariantOptions(newProd.variant_options);
    const hasVariants = Boolean(newProd.has_variants && normalizedVariants.length > 0);
    const hasMultiple = !hasVariants && Boolean(newProd.has_multiple_sizes ?? newProd.has_sizes);
    const rawType = newProd.size_type || newProd.size_label_type;
    const isPieces = rawType === 'pieces' || rawType === 'pancake_pieces' || isPancakesCategory(newProd.category);
    const sizeType = hasMultiple ? (isPieces ? 'pieces' : 'standard') : null;
    const sizeLabelSmall = hasMultiple ? (newProd.size_label_small || (isPieces ? '12 Pieces' : 'Small')) : null;
    const sizeLabelLarge = hasMultiple ? (newProd.size_label_large || (isPieces ? '26 Pieces' : 'Large')) : null;
    const priceSmall =
      hasMultiple && newProd.price_small != null && !isNaN(Number(newProd.price_small))
        ? Number(newProd.price_small)
        : null;
    const priceLarge =
      hasMultiple && newProd.price_large != null && !isNaN(Number(newProd.price_large))
        ? Number(newProd.price_large)
        : null;

    const product: Product = {
      ...newProd,
      id: newId,
      has_variants: hasVariants,
      variant_options: hasVariants ? normalizedVariants : [],
      has_multiple_sizes: hasMultiple,
      has_sizes: hasMultiple,
      price_small: priceSmall != null ? priceSmall : undefined,
      price_large: priceLarge != null ? priceLarge : undefined,
      size_label_small: sizeLabelSmall || undefined,
      size_label_large: sizeLabelLarge || undefined,
      size_type: sizeType || undefined,
      size_label_type: isPieces ? 'pancake_pieces' : 'standard',
      created_at: now,
      updated_at: now,
    };

    if (supabase) {
      try {
        const insertPayload: Record<string, any> = {
          id: product.id,
          name_en: product.name_en,
          name_ar: product.name_ar,
          description_en: product.description_en || '',
          description_ar: product.description_ar || '',
          price: product.price,
          discount_price: product.discount_price || null,
          category: product.category,
          stock: product.stock,
          image: product.image,
          is_best_seller: Boolean(product.is_best_seller),
          is_new: Boolean(product.is_new),
          has_variants: hasVariants,
          variant_options: hasVariants ? normalizedVariants : [],
          has_multiple_sizes: hasMultiple,
          price_small: priceSmall,
          price_large: priceLarge,
          size_label_small: sizeLabelSmall,
          size_label_large: sizeLabelLarge,
          size_type: sizeType,
          created_at: now,
          updated_at: now,
        };

        const { data, error } = await supabase
          .from('products')
          .insert(insertPayload)
          .select()
          .single();

        if (error) {
          console.error('[StoreContext] Supabase insert product error:', error);
          showToast(
            language === 'ar'
              ? `فشل إضافة الصنف: ${error.message}`
              : `Failed to add product: ${error.message}`,
            'error'
          );
          return false;
        }

        if (data) {
          const normalized = normalizeProductRow(data);
          setProducts((prev) => [normalized, ...prev]);
          invalidateCache('products');
          showToast(language === 'ar' ? 'تمت إضافة الصنف بنجاح' : 'Product added successfully', 'success');
          return true;
        }
      } catch (err: any) {
        console.error('[StoreContext] Exception inserting product:', err);
        showToast(`Error: ${err.message || err}`, 'error');
        return false;
      }
    }

    setProducts((prev) => [product, ...prev]);
    invalidateCache('products');
    showToast(language === 'ar' ? 'تمت إضافة الصنف بنجاح' : 'Product added successfully', 'success');
    return true;
  };

  const updateProduct = async (id: string, updates: Partial<Product>): Promise<boolean> => {
    const now = new Date().toISOString();

    if (supabase) {
      try {
        const payload: Record<string, any> = { ...updates, updated_at: now };
        if ('discount_price' in updates && updates.discount_price === undefined) {
          payload.discount_price = null;
        }

        const hasExplicitVariants = updates.has_variants !== undefined || updates.variant_options !== undefined;
        let resolvedHasVariants: boolean | undefined = undefined;
        let resolvedVariants: ProductVariantOption[] | undefined = undefined;

        if (hasExplicitVariants) {
          resolvedVariants = normalizeVariantOptions(updates.variant_options);
          resolvedHasVariants = Boolean(updates.has_variants && resolvedVariants.length > 0);
          payload.has_variants = resolvedHasVariants;
          payload.variant_options = resolvedHasVariants ? resolvedVariants : [];
          // Clear legacy multiple_sizes when unified variants is explicitly saved
          payload.has_multiple_sizes = false;
          payload.price_small = null;
          payload.price_large = null;
          payload.size_label_small = null;
          payload.size_label_large = null;
          payload.size_type = null;
        }

        // Determine multiple sizes state ONLY when unified variants not overriding
        const hasMultiple =
          !hasExplicitVariants
            ? updates.has_multiple_sizes !== undefined
              ? Boolean(updates.has_multiple_sizes)
              : updates.has_sizes !== undefined
              ? Boolean(updates.has_sizes)
              : undefined
            : undefined;

        if (hasMultiple !== undefined) {
          payload.has_multiple_sizes = hasMultiple;
          if (hasMultiple) {
            const rawType = updates.size_type || updates.size_label_type;
            const isPieces =
              rawType === 'pieces' ||
              rawType === 'pancake_pieces' ||
              (updates.category && isPancakesCategory(updates.category));

            payload.price_small =
              updates.price_small != null && !isNaN(Number(updates.price_small))
                ? Number(updates.price_small)
                : null;
            payload.price_large =
              updates.price_large != null && !isNaN(Number(updates.price_large))
                ? Number(updates.price_large)
                : null;
            payload.size_type = isPieces ? 'pieces' : 'standard';
            payload.size_label_small = updates.size_label_small || (isPieces ? '12 Pieces' : 'Small');
            payload.size_label_large = updates.size_label_large || (isPieces ? '26 Pieces' : 'Large');
          } else {
            payload.price_small = null;
            payload.price_large = null;
            payload.size_label_small = null;
            payload.size_label_large = null;
            payload.size_type = null;
          }
        }

        // Strip non-column helper properties before sending to Supabase
        delete payload.has_sizes;
        delete payload.size_label_type;

        const { data, error } = await supabase
          .from('products')
          .update(payload)
          .eq('id', id)
          .select()
          .single();

        if (error) {
          console.error('[StoreContext] Supabase update product error:', error);
          showToast(
            language === 'ar'
              ? `فشل تعديل بيانات الصنف: ${error.message}`
              : `Failed to update product: ${error.message}`,
            'error'
          );
          return false;
        }

        const normalizedUpdated = data ? normalizeProductRow(data) : null;

        setProducts((prev) =>
          prev.map((p) => {
            if (p.id === id) {
              return {
                ...p,
                ...(normalizedUpdated || {}),
                ...updates,
                has_variants: resolvedHasVariants !== undefined ? resolvedHasVariants : (normalizedUpdated?.has_variants ?? p.has_variants),
                variant_options: resolvedVariants !== undefined ? (resolvedHasVariants ? resolvedVariants : []) : (normalizedUpdated?.variant_options ?? p.variant_options),
                has_multiple_sizes: hasExplicitVariants ? false : (hasMultiple !== undefined ? hasMultiple : p.has_multiple_sizes),
                has_sizes: hasExplicitVariants ? false : (hasMultiple !== undefined ? hasMultiple : p.has_sizes),
                updated_at: now,
              };
            }
            return p;
          })
        );
        invalidateCache('products');
        showToast(language === 'ar' ? 'تم تحديث بيانات الصنف بنجاح' : 'Product updated successfully', 'success');
        return true;
      } catch (err: any) {
        console.error('[StoreContext] Exception updating product:', err);
        showToast(`Error: ${err.message || err}`, 'error');
        return false;
      }
    }

    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updates, updated_at: now } : p))
    );
    invalidateCache('products');
    showToast(language === 'ar' ? 'تم تحديث بيانات الصنف' : 'Product updated successfully', 'success');
    return true;
  };

  const deleteProduct = async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('products').delete().eq('id', id);
        if (error) {
          console.error('[StoreContext] Supabase delete product error:', error);
          showToast(
            language === 'ar'
              ? `فشل حذف الصنف: ${error.message}`
              : `Failed to delete product: ${error.message}`,
            'error'
          );
          return false;
        }
      } catch (err: any) {
        console.error('[StoreContext] Exception deleting product:', err);
        showToast(`Error: ${err.message || err}`, 'error');
        return false;
      }
    }

    setProducts((prev) => prev.filter((p) => p.id !== id));
    invalidateCache('products');
    showToast(language === 'ar' ? 'تم حذف الصنف' : 'Product deleted', 'info');
    return true;
  };

  // Staff Attribution State
  const [cashierStaffList, setCashierStaffList] = useState<CashierStaff[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CASHIER_STAFF);
      if (saved) return JSON.parse(saved);
    } catch (err) {
      console.warn('[StoreContext] Failed reading cashier_staff cache:', err);
    }
    return [
      { id: 'staff-1', name: 'أحمد إمام', created_at: new Date().toISOString() },
      { id: 'staff-2', name: 'كابتن الصالة', created_at: new Date().toISOString() },
    ];
  });

  const addCashierStaff = async (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return false;

    const newStaff: CashierStaff = {
      id: generateUuid(),
      name: trimmed,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    if (supabase) {
      try {
        const { error } = await supabase.from('cashier_staff').insert({
          id: newStaff.id,
          name: newStaff.name,
          is_active: true,
          created_at: newStaff.created_at,
        });
        if (error) {
          console.error('[StoreContext] Failed to insert cashier_staff to Supabase:', error);
          showToast(
            language === 'ar'
              ? `فشل إضافة الموظف: ${error.message}`
              : `Failed to add staff member: ${error.message}`,
            'error'
          );
          return false;
        }
      } catch (err: any) {
        console.error('[StoreContext] Exception inserting cashier_staff:', err);
        showToast(language === 'ar' ? 'فشل إضافة الموظف' : 'Failed to add staff member', 'error');
        return false;
      }
    }

    setCashierStaffList((prev) => {
      if (prev.some((s) => s.id === newStaff.id)) return prev;
      const next = [...prev, newStaff];
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    showToast(
      language === 'ar'
        ? `تمت إضافة "${trimmed}" إلى فريق الكاشير`
        : `Added "${trimmed}" to cashier staff`,
      'success'
    );
    return true;
  };

  const removeCashierStaff = async (id: string): Promise<boolean> => {
    const target = cashierStaffList.find((s) => s.id === id);

    if (supabase) {
      try {
        const { error } = await supabase.from('cashier_staff').delete().eq('id', id);
        if (error) {
          console.error('[StoreContext] Failed to delete cashier_staff from Supabase:', error);
          showToast(
            language === 'ar'
              ? `فشل حذف الموظف: ${error.message}`
              : `Failed to delete staff member: ${error.message}`,
            'error'
          );
          return false;
        }
      } catch (err) {
        console.error('[StoreContext] Exception deleting cashier_staff:', err);
        showToast(language === 'ar' ? 'فشل حذف الموظف' : 'Failed to remove staff member', 'error');
        return false;
      }
    }

    setCashierStaffList((prev) => {
      const next = prev.filter((s) => s.id !== id);
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    showToast(
      language === 'ar'
        ? `تم حذف "${target?.name || ''}" من فريق الكاشير`
        : `Removed staff member`,
      'info'
    );
    return true;
  };

  const toggleCashierStaff = async (id: string, is_active: boolean): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('cashier_staff').update({ is_active }).eq('id', id);
        if (error) {
          console.error('[StoreContext] Failed updating cashier_staff in Supabase:', error);
          showToast(
            language === 'ar'
              ? `فشل تحديث حالة الموظف: ${error.message}`
              : `Failed to update staff status: ${error.message}`,
            'error'
          );
          return false;
        }
      } catch (err) {
        console.error('[StoreContext] Exception updating cashier_staff:', err);
        showToast(language === 'ar' ? 'فشل تحديث حالة الموظف' : 'Failed to update staff status', 'error');
        return false;
      }
    }

    setCashierStaffList((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, is_active } : s));
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    showToast(
      language === 'ar'
        ? (is_active ? 'تم تفعيل الموظف' : 'تم تعطيل الموظف')
        : (is_active ? 'Staff activated' : 'Staff deactivated'),
      'info'
    );
    return true;
  };

  // 4. Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  const addToCart = (
    product: Product,
    quantity = 1,
    selectedAddons: SelectedAddon[] = [],
    selectedSizeOrVariant?: 'small' | 'large' | ProductVariantOption
  ): boolean => {
    const currentProduct = products.find((p) => p.id === product.id) || product;
    if (currentProduct.stock <= 0) {
      showToast(language === 'ar' ? 'عذراً، هذا الصنف غير متوفر حالياً' : 'Sorry, this item is sold out', 'error');
      return false;
    }

    const variants = getProductVariants(currentProduct);
    let chosenVariant: ProductVariantOption | undefined;
    let effectiveSize: 'small' | 'large' | undefined;

    if (variants.length > 0) {
      if (selectedSizeOrVariant && typeof selectedSizeOrVariant === 'object') {
        chosenVariant =
          variants.find((v) => v.id === selectedSizeOrVariant.id) || selectedSizeOrVariant;
      } else if (typeof selectedSizeOrVariant === 'string') {
        chosenVariant =
          selectedSizeOrVariant === 'large'
            ? variants[variants.length - 1]
            : variants[0];
      } else {
        chosenVariant = variants[0];
      }
    } else if (isProductSizeEnabled(currentProduct)) {
      effectiveSize =
        typeof selectedSizeOrVariant === 'string' ? selectedSizeOrVariant : 'small';
    }

    const basePrice = roundMoney(
      chosenVariant
        ? resolveVariantPrice(currentProduct, chosenVariant)
        : effectiveSize === 'large'
        ? (Number(currentProduct.price_large) || currentProduct.price)
        : effectiveSize === 'small'
        ? (Number(currentProduct.price_small) || currentProduct.price)
        : (currentProduct.discount_price ?? currentProduct.price)
    );

    const nonSizeAddons = selectedAddons.filter((a) => a.category !== 'size');
    const addonTotal = roundMoney(nonSizeAddons.reduce((sum, a) => sum + (Number(a.price) || 0), 0));
    const unitPrice = roundMoney(basePrice + addonTotal);

    const variantLabel = chosenVariant
      ? getVariantLabel(chosenVariant, language)
      : undefined;

    const addonKey = nonSizeAddons.map((a) => a.id).sort().join('_');
    const variantKey = chosenVariant
      ? `_var-${chosenVariant.id}`
      : effectiveSize
      ? `_sz-${effectiveSize}`
      : '';
    const cartItemId = `${product.id}${variantKey}_${addonKey}`;

    const existing = cart.find((item) => (item.cart_item_id || item.product_id) === cartItemId);
    const currentQty = existing ? existing.quantity : 0;
    const newQty = currentQty + quantity;

    if (newQty > currentProduct.stock) {
      showToast(
        language === 'ar'
          ? `الكمية المطلوبة تتجاوز المخزون المتبقي (${currentProduct.stock} قطعة)`
          : `Requested quantity exceeds available stock (${currentProduct.stock} available)`,
        'warning'
      );
      return false;
    }

    if (existing) {
      setCart((prev) =>
        prev.map((item) =>
          (item.cart_item_id || item.product_id) === cartItemId
            ? {
                ...item,
                quantity: newQty,
                unit_price: unitPrice,
                total_price: roundMoney(newQty * unitPrice),
                stock: currentProduct.stock,
              }
            : item
        )
      );
    } else {
      const newItem: CartItem = {
        cart_item_id: cartItemId,
        product_id: product.id,
        product_name_en: product.name_en,
        product_name_ar: product.name_ar,
        quantity,
        unit_price: unitPrice,
        addon_total: addonTotal,
        selected_addons: nonSizeAddons,
        variant_id: chosenVariant?.id,
        variant_label: variantLabel,
        selected_size: effectiveSize,
        total_price: roundMoney(quantity * unitPrice),
        image: product.image,
        stock: currentProduct.stock,
      };
      setCart((prev) => [...prev, newItem]);
    }

    showToast(
      language === 'ar'
        ? `تمت إضافة "${product.name_ar}" للصينية`
        : `Added "${product.name_en}" to tray`,
      'success'
    );
    return true;
  };

  const removeFromCart = (cartItemIdOrProdId: string) => {
    setCart((prev) =>
      prev.filter(
        (item) =>
          (item.cart_item_id || item.product_id) !== cartItemIdOrProdId &&
          item.product_id !== cartItemIdOrProdId
      )
    );
  };

  const updateCartQuantity = (cartItemIdOrProdId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(cartItemIdOrProdId);
      return;
    }

    const item = cart.find(
      (i) =>
        (i.cart_item_id || i.product_id) === cartItemIdOrProdId ||
        i.product_id === cartItemIdOrProdId
    );
    if (!item) return;

    const currentProduct = products.find((p) => p.id === item.product_id);
    const availableStock = Math.max(0, currentProduct ? currentProduct.stock : item.stock);

    if (quantity > availableStock) {
      showToast(
        language === 'ar'
          ? `الكمية القصوى المتاحة بالمخزون هي ${availableStock}`
          : `Maximum available in stock is ${availableStock}`,
        'warning'
      );
      return;
    }

    setCart((prev) =>
      prev.map((i) =>
        (i.cart_item_id || i.product_id) === cartItemIdOrProdId ||
        i.product_id === cartItemIdOrProdId
          ? {
              ...i,
              quantity,
              total_price: roundMoney(quantity * i.unit_price),
            }
          : i
      )
    );
  };

  const clearCart = () => setCart([]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = roundMoney(cart.reduce((sum, item) => sum + item.total_price, 0));

  // Calculate discount total
  const cartDiscount = roundMoney(
    cart.reduce((sum, item) => {
      const prod = products.find((p) => p.id === item.product_id);
      if (prod && prod.discount_price && prod.discount_price < prod.price) {
        return sum + (prod.price - prod.discount_price) * item.quantity;
      }
      return sum;
    }, 0)
  );

  const cartTotal = cartSubtotal;

  // 5. Orders State
  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const ordersRef = useRef<Order[]>(orders);

  const updateOrdersState = useCallback(
    (updater: (prev: Order[]) => Order[], reason: string) => {
      setOrders((prev) => {
        const next = updater(prev);
        const nextIds = new Set(next.map((o) => o.id));
        for (const oldOrder of prev) {
          if (!nextIds.has(oldOrder.id)) {
            console.warn('[OrderRemovedFromState]', {
              id: oldOrder.id,
              order_number: oldOrder.order_number,
              reason,
              status: oldOrder.status,
              is_archived: oldOrder.is_archived,
              is_monthly_archived: oldOrder.is_monthly_archived,
              created_at: oldOrder.created_at,
              timestamp: new Date().toISOString(),
            });
          }
        }
        ordersRef.current = next;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    ordersRef.current = orders;
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
  }, [orders]);

  // Last shift reset timestamp (kept for compatibility)
  const [, setLastShiftReset] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.SHIFT_RESET_TIMESTAMP) || new Date(0).toISOString();
  });

  // Active unarchived shift orders across the whole shared Cashier screen
  const dailyOrders = orders.filter((o) => !o.is_archived && !o.is_monthly_archived);

  const [activeReceiptOrder, setActiveReceiptOrder] = useState<Order | null>(null);

  // Place order with atomic DB stock trigger + optimistic UI + strict error checks
  const placeOrder = (
    orderData: Omit<Order, 'id' | 'order_number' | 'created_at' | 'status'>
  ): Order | null => {
    if (!orderData.items || orderData.items.length === 0) {
      showToast(
        language === 'ar' ? 'لا يمكن إرسال طلب فارغ' : 'Cannot place an empty order',
        'error'
      );
      return null;
    }

    // 1. Validate numeric fields and strict stock availability
    const totalCheck = parseValidAmount(orderData.total, { min: 0, max: MAX_MONEY_AMOUNT });
    const subtotalCheck = parseValidAmount(orderData.subtotal, { min: 0, max: MAX_MONEY_AMOUNT });
    const deliveryFeeCheck = parseValidAmount(orderData.delivery_fee ?? 0, { min: 0, max: 1000 });
    const discountCheck = parseValidAmount(orderData.discount_total ?? 0, { min: 0, max: MAX_MONEY_AMOUNT });

    if (!totalCheck.ok || !subtotalCheck.ok || !deliveryFeeCheck.ok || !discountCheck.ok) {
      showToast(
        language === 'ar' ? 'القيم المالية للطلب غير صالحة' : 'Order monetary values are invalid',
        'error'
      );
      return null;
    }

    for (const item of orderData.items) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 1000) {
        showToast(
          language === 'ar' ? 'كمية الصنف غير صالحة' : 'Invalid item quantity',
          'error'
        );
        return null;
      }
      const product = products.find((p) => p.id === item.product_id);
      if (!product || product.stock < item.quantity) {
        showToast(
          language === 'ar'
            ? `عذراً، الصنف "${item.product_name_ar}" غير متوفر بالكمية المطلوبة (المتبقي: ${product ? Math.max(0, product.stock) : 0})`
            : `Sorry, "${item.product_name_en}" is not available in requested quantity (Left: ${product ? Math.max(0, product.stock) : 0})`,
          'error'
        );
        return null;
      }
    }

    // 2. Optimistically decrement stock in local UI state (DB decrement is executed atomically by trigger on_order_item_created)
    setProducts((prev) =>
      prev.map((prod) => {
        const matchingItems = orderData.items.filter((i) => i.product_id === prod.id);
        const totalQty = matchingItems.reduce((acc, curr) => acc + curr.quantity, 0);
        if (totalQty > 0) {
          return {
            ...prod,
            stock: Math.max(0, prod.stock - totalQty),
          };
        }
        return prod;
      })
    );

    // 3. Create the order with UUID & collision-resistant CH- order_number
    const dateStr = new Date().toISOString();
    const orderId = generateUuid();
    const orderNumber = generateOrderNumber();

    const normalizedItems: OrderItem[] = orderData.items.map((item) => ({
      ...item,
      unit_price: roundMoney(item.unit_price),
      total_price: roundMoney(item.total_price),
      addon_total: roundMoney(item.addon_total || 0),
    }));

    const newOrder: Order = {
      ...orderData,
      items: normalizedItems,
      subtotal: subtotalCheck.value,
      delivery_fee: deliveryFeeCheck.value,
      discount_total: discountCheck.value,
      total: totalCheck.value,
      amount_transferred:
        orderData.amount_transferred != null ? roundMoney(orderData.amount_transferred) : undefined,
      id: orderId,
      order_number: orderNumber,
      status: 'pending',
      is_archived: false,
      is_monthly_archived: false,
      created_at: dateStr,
    };

    if (supabase) {
      pendingSyncOrderIdsRef.current.add(newOrder.id);
    }

    updateOrdersState((prev) => [newOrder, ...prev], 'placeOrder:optimisticAdd');
    clearCart();
    setActiveReceiptOrder(newOrder);

    invalidateCache('orders');
    invalidateCache('products');

    // 4. Persist to Supabase checking all errors (no silent catches; on order_items failure, cancel with note instead of deleting)
    if (supabase) {
      const client = supabase;
      (async () => {
        try {
          let activeOrderNumber = newOrder.order_number;

          const buildOrderPayload = (ordNum: string) => ({
            id: newOrder.id,
            order_number: ordNum,
            order_type: newOrder.order_type,
            customer_name: newOrder.customer_name,
            customer_phone: newOrder.customer_phone,
            staff_name: newOrder.staff_name || null,
            table_number: newOrder.table_number || null,
            delivery_address: newOrder.delivery_address || null,
            pickup_time: newOrder.pickup_time || null,
            notes: newOrder.notes || null,
            payment_method: newOrder.payment_method,
            transfer_from_phone: newOrder.transfer_from_phone || null,
            amount_transferred: newOrder.amount_transferred ?? null,
            subtotal: newOrder.subtotal,
            delivery_fee: newOrder.delivery_fee,
            discount_total: newOrder.discount_total,
            total: newOrder.total,
            status: newOrder.status,
            is_archived: false,
            created_at: newOrder.created_at,
          });

          let { error: ordInsertErr } = await client.from('orders').insert(buildOrderPayload(activeOrderNumber));

          // Retry once with a new order_number if unique constraint (23505) occurred
          if (ordInsertErr && ordInsertErr.code === '23505') {
            activeOrderNumber = generateOrderNumber();
            const retryRes = await client.from('orders').insert(buildOrderPayload(activeOrderNumber));
            ordInsertErr = retryRes.error;
            if (!ordInsertErr) {
              updateOrdersState(
                (prev) => prev.map((o) => (o.id === newOrder.id ? { ...o, order_number: activeOrderNumber } : o)),
                'placeOrder:retryOrderNumber'
              );
              setActiveReceiptOrder((curr) =>
                curr && curr.id === newOrder.id ? { ...curr, order_number: activeOrderNumber } : curr
              );
            }
          }

          if (ordInsertErr) {
            console.error('[StoreContext] Failed inserting order into Supabase:', ordInsertErr);
            pendingSyncOrderIdsRef.current.delete(newOrder.id);
            // Roll back optimistic stock & remove unsaved order so cashier knows immediately it failed
            setProducts((prev) =>
              prev.map((prod) => {
                const matchingItems = newOrder.items.filter((i) => i.product_id === prod.id);
                const totalQty = matchingItems.reduce((acc, curr) => acc + curr.quantity, 0);
                return totalQty > 0 ? { ...prod, stock: prod.stock + totalQty } : prod;
              })
            );
            updateOrdersState(
              (prev) => prev.filter((o) => o.id !== newOrder.id),
              'placeOrder:rollback_orders_insert_failed'
            );
            showToast(
              language === 'ar'
                ? `فشل حفظ الطلب في قاعدة البيانات (${ordInsertErr.message}). يرجى المحاولة مرة أخرى.`
                : `Failed to save order to database (${ordInsertErr.message}). Please try again.`,
              'error'
            );
            return;
          }

          // Insert order items (triggers on_order_item_created stock decrement atomically in DB)
          const itemsPayload = newOrder.items.map((item) => ({
            id: generateUuid(),
            order_id: newOrder.id,
            product_id: item.product_id || null,
            product_name_en: item.product_name_en,
            product_name_ar: item.product_name_ar,
            quantity: item.quantity,
            unit_price: item.unit_price,
            total_price: item.total_price,
            image: item.image || null,
            variant_id: item.variant_id || null,
            variant_label: item.variant_label || null,
            selected_addons: item.selected_addons || [],
            addon_total: roundMoney(item.addon_total || 0),
          }));

          if (itemsPayload.length > 0) {
            const { error: itemsErr } = await client.from('order_items').insert(itemsPayload);
            if (itemsErr) {
              console.error('[StoreContext] Failed inserting order_items into Supabase:', itemsErr);
              const cancelNote = newOrder.notes
                ? `${newOrder.notes} | فشل حفظ أصناف الطلب - تم الإلغاء تلقائياً`
                : 'فشل حفظ أصناف الطلب - تم الإلغاء تلقائياً';

              // Never delete the order: mark cancelled with diagnostic note
              const { error: cancelErr } = await client
                .from('orders')
                .update({ status: 'cancelled', notes: cancelNote })
                .eq('id', newOrder.id);
              if (cancelErr) {
                console.error('[StoreContext] Failed marking order cancelled after items insert failure:', cancelErr);
              }

              updateOrdersState(
                (prev) =>
                  prev.map((o) =>
                    o.id === newOrder.id ? { ...o, status: 'cancelled', notes: cancelNote } : o
                  ),
                'placeOrder:cancel_items_insert_failed'
              );
              showToast(
                language === 'ar'
                  ? `تعذر حفظ أصناف الطلب وتم إلغاؤه تلقائياً: ${itemsErr.message}`
                  : `Order items failed to save and order was auto-cancelled: ${itemsErr.message}`,
                'error'
              );
            }
          }
        } catch (err: any) {
          console.error('[StoreContext] Exception pushing order to Supabase:', err);
          showToast(
            language === 'ar'
              ? `خطأ في الاتصال أثناء حفظ الطلب: ${err?.message || err}`
              : `Connection error while saving order: ${err?.message || err}`,
            'error'
          );
        } finally {
          pendingSyncOrderIdsRef.current.delete(newOrder.id);
        }
      })();
    }

    // Fire celebratory confetti
    try {
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#2B140E', '#F7E7A9', '#5E2F20'],
      });
    } catch (err) {
      console.warn('[StoreContext] Confetti notice:', err);
    }

    showToast(
      language === 'ar'
        ? `تم إرسال طلبك بنجاح! رقم الفاتورة: ${orderNumber}`
        : `Order placed successfully! Order #${orderNumber}`,
      'success'
    );

    return newOrder;
  };

  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const targetOrder = orders.find((o) => o.id === orderId);

    if (targetOrder && targetOrder.status !== status) {
      const wasCancelled = targetOrder.status === 'cancelled';
      const isNowCancelled = status === 'cancelled';
      const wasRestored = Boolean(targetOrder.stock_restored);

      // If items list in memory is empty, try to fetch from Supabase with .range() pagination
      let orderItems = targetOrder.items || [];
      if (orderItems.length === 0 && supabase) {
        try {
          const { items: fetchedItems, error: fetchErr } = await fetchOrderItemsForOrderIds(
            supabase,
            [orderId]
          );
          if (fetchErr) {
            console.error('[StoreContext] Failed fetching order_items on status update:', fetchErr);
          } else if (fetchedItems && fetchedItems.length > 0) {
            orderItems = fetchedItems.map(normalizeOrderItemRow);
          }
        } catch (err) {
          console.warn('Could not fetch order items for stock restoration:', err);
        }
      }

      // Optimistic local product stock update (DB stock is restored/deducted atomically by trigger on_order_status_stock_sync)
      if (isNowCancelled && !wasRestored) {
        setProducts((prev) =>
          prev.map((prod) => {
            const matchingItems = orderItems.filter((i) => i.product_id === prod.id);
            const totalQtyToRestore = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
            return totalQtyToRestore > 0 ? { ...prod, stock: prod.stock + totalQtyToRestore } : prod;
          })
        );
        invalidateCache('products');
      } else if (wasCancelled && !isNowCancelled && wasRestored) {
        setProducts((prev) =>
          prev.map((prod) => {
            const matchingItems = orderItems.filter((i) => i.product_id === prod.id);
            const totalQtyToDeduct = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
            return totalQtyToDeduct > 0
              ? { ...prod, stock: Math.max(0, prod.stock - totalQtyToDeduct) }
              : prod;
          })
        );
        invalidateCache('products');
      }

      let nextStockRestored = targetOrder.stock_restored;
      if (isNowCancelled && !wasRestored) nextStockRestored = true;
      if (wasCancelled && !isNowCancelled && wasRestored) nextStockRestored = false;

      updateOrdersState(
        (prev) =>
          prev.map((o) =>
            o.id === orderId
              ? { ...o, status, stock_restored: nextStockRestored, items: orderItems }
              : o
          ),
        'updateOrderStatus'
      );

      invalidateCache('orders');
      if (supabase) {
        try {
          const { error } = await supabase
            .from('orders')
            .update({ status, stock_restored: nextStockRestored })
            .eq('id', orderId);

          if (error) {
            console.warn('[StoreContext] updateOrderStatus with stock_restored failed, retrying status only:', error);
            const { error: fallbackErr } = await supabase
              .from('orders')
              .update({ status })
              .eq('id', orderId);
            if (fallbackErr) {
              console.error('[StoreContext] Failed updating order status in Supabase:', fallbackErr);
              showToast(
                language === 'ar'
                  ? `فشل تحديث حالة الطلب: ${fallbackErr.message}`
                  : `Failed to update order status: ${fallbackErr.message}`,
                'error'
              );
              return;
            }
          }
        } catch (err: any) {
          console.error('[StoreContext] Exception updating order status:', err);
        }
      }
    } else {
      updateOrdersState(
        (prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)),
        'updateOrderStatus:sameStatus'
      );
      invalidateCache('orders');
      if (supabase) {
        const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
        if (error) {
          console.error('[StoreContext] Failed to update order status in Supabase:', error);
          showToast(
            language === 'ar'
              ? `فشل تحديث حالة الطلب: ${error.message}`
              : `Failed to update order status: ${error.message}`,
            'error'
          );
          return;
        }
      }
    }

    const toastMsg =
      status === 'cancelled'
        ? language === 'ar'
          ? `تم إلغاء الطلب واسترجاع كميات المنتجات إلى المخزون بنجاح`
          : `Order cancelled and product stock successfully restored`
        : language === 'ar'
        ? `تم تحديث حالة الطلب إلى "${translations.ar[status]}"`
        : `Order status updated to "${status}"`;

    showToast(toastMsg, 'info');
  };

  // 6. Expenses State
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
  }, [expenses]);

  // Active unarchived shift expenses across the whole shared Cashier screen
  const dailyExpenses = expenses.filter((exp) => !exp.is_archived);

  const addExpense = (newExp: Omit<Expense, 'id' | 'created_at'>) => {
    const parsedAmount = parseValidAmount(newExp.amount, { min: 0.01, max: MAX_MONEY_AMOUNT });
    if (!parsedAmount.ok) {
      showToast(
        language === 'ar'
          ? `يرجى إدخال قيمة مصروف صحيحة بين 0.01 و ${MAX_MONEY_AMOUNT}`
          : `Please enter a valid expense amount between 0.01 and ${MAX_MONEY_AMOUNT}`,
        'error'
      );
      return;
    }

    const expense: Expense = {
      ...newExp,
      amount: parsedAmount.value,
      staff_name: newExp.staff_name?.trim() || undefined,
      is_archived: false,
      id: generateUuid(),
      created_at: new Date().toISOString(),
    };
    setExpenses((prev) => [expense, ...prev]);
    invalidateCache('expenses');

    if (supabase) {
      supabase
        .from('expenses')
        .insert({
          id: expense.id,
          title: expense.title,
          category: expense.category,
          amount: expense.amount,
          notes: expense.notes || null,
          cashier_name: expense.cashier_name,
          staff_name: expense.staff_name || null,
          is_archived: false,
          created_at: expense.created_at,
        })
        .then(({ error }) => {
          if (error) {
            console.error('[StoreContext] Failed to insert expense into Supabase:', error);
            showToast(
              language === 'ar'
                ? `تنبيه: تعذر مزامنة المصروف مع قاعدة البيانات: ${error.message}`
                : `Warning: Could not sync expense with database: ${error.message}`,
              'warning'
            );
          }
        });
    }

    showToast(
      language === 'ar'
        ? `تم تسجيل المصروف بقيمة ${expense.amount} ج.م`
        : `Logged expense of ${expense.amount} EGP`,
      'success'
    );
  };

  // 7. Shifts & Reconciliation
  const [shiftReports, setShiftReports] = useState<ShiftReport[]>(() => {
    if (supabase) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SHIFTS);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SHIFTS, JSON.stringify(shiftReports));
  }, [shiftReports]);

  const refetchShiftReports = useCallback(async (forceRefresh = true) => {
    if (!supabase) return;
    try {
      const { data, error } = await cachedSupabaseQuery<ShiftReport[]>(
        'shift_reports',
        async () => fetchPaginatedShiftReports(supabase!),
        { table: 'shift_reports', forceRefresh }
      );
      if (error) {
        console.error('[StoreContext] Error refetching shift_reports:', error);
        return;
      }
      if (Array.isArray(data)) {
        setShiftReports(data);
      }
    } catch (err) {
      console.warn('[StoreContext] Error refetching shift_reports:', err);
    }
  }, []);

  // Scoped Cashier Terminal DB Loader (is_archived = false AND is_monthly_archived = false, paginated)
  const loadCashierShiftData = useCallback(async () => {
    if (!supabase) return;
    const client = supabase;
    try {
      const [ordersRes, expensesRes] = await Promise.all([
        cachedSupabaseQuery<Order[]>(
          'orders_cashier_active',
          async () => fetchPaginatedActiveUnarchivedOrders(client),
          { table: 'orders', forceRefresh: true }
        ),
        cachedSupabaseQuery<Expense[]>(
          'expenses_cashier_active',
          async () => fetchPaginatedExpenses(client),
          { table: 'expenses', forceRefresh: true }
        ),
      ]);

      if (!ordersRes.error && Array.isArray(ordersRes.data)) {
        for (const ro of ordersRes.data) {
          soundPlayedOrderIdsRef.current.add(ro.id);
        }
        updateOrdersState(
          (prevLocal) => mergeFetchedOrders(prevLocal, ordersRes.data!, false),
          'loadCashierShiftData:orders'
        );
      } else if (ordersRes.error) {
        console.error('[StoreContext] loadCashierShiftData orders error:', ordersRes.error);
      }

      if (!expensesRes.error && Array.isArray(expensesRes.data)) {
        setExpenses((prevLocal) => {
          const mergedMap = new Map<string, Expense>();
          for (const re of expensesRes.data!) mergedMap.set(re.id, re);
          for (const le of prevLocal) {
            if (!mergedMap.has(le.id) && le.id.startsWith('exp-local-')) {
              mergedMap.set(le.id, le);
            }
          }
          return Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
      } else if (expensesRes.error) {
        console.error('[StoreContext] loadCashierShiftData expenses error:', expensesRes.error);
      }
    } catch (err) {
      console.error('[StoreContext] Exception in loadCashierShiftData:', err);
    }
  }, [mergeFetchedOrders, updateOrdersState]);

  // Scoped Owner Dashboard Period Loader (created_at Cairo range + .range() pagination)
  const loadOwnerPeriodData = useCallback(
    async (period: 'daily' | 'monthly' | 'yearly') => {
      ownerPeriodRef.current = period;
      if (!supabase) return;
      const client = supabase;
      try {
        const bounds = getCairoPeriodBoundsIso(period);
        const [ordersRes, expensesRes] = await Promise.all([
          cachedSupabaseQuery<Order[]>(
            `orders_owner_${period}`,
            async () => fetchPaginatedOwnerPeriodOrders(client, period),
            { table: 'orders', forceRefresh: true }
          ),
          cachedSupabaseQuery<Expense[]>(
            `expenses_owner_${period}`,
            async () => fetchPaginatedExpenses(client, bounds),
            { table: 'expenses', forceRefresh: true }
          ),
        ]);

        if (ownerPeriodRef.current !== period) return;

        if (!ordersRes.error && Array.isArray(ordersRes.data)) {
          for (const ro of ordersRes.data) {
            soundPlayedOrderIdsRef.current.add(ro.id);
          }
          updateOrdersState(
            (prevLocal) => mergeFetchedOrders(prevLocal, ordersRes.data!, false),
            `loadOwnerPeriodData:${period}`
          );
        } else if (ordersRes.error) {
          console.error('[StoreContext] loadOwnerPeriodData orders error:', ordersRes.error);
        }

        if (!expensesRes.error && Array.isArray(expensesRes.data)) {
          setExpenses((prevLocal) => {
            const mergedMap = new Map<string, Expense>();
            for (const re of expensesRes.data!) mergedMap.set(re.id, re);
            for (const le of prevLocal) {
              if (!mergedMap.has(le.id) && le.id.startsWith('exp-local-')) {
                mergedMap.set(le.id, le);
              }
            }
            return Array.from(mergedMap.values()).sort(
              (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );
          });
        } else if (expensesRes.error) {
          console.error('[StoreContext] loadOwnerPeriodData expenses error:', expensesRes.error);
        }
      } catch (err) {
        console.error('[StoreContext] Exception in loadOwnerPeriodData:', err);
      }
    },
    [mergeFetchedOrders, updateOrdersState]
  );

  // Full unarchived export preview for Owner Export confirmation modal (exact same cutoffIso scope as Excel & archive)
  const getMonthlyExportPreview = useCallback(async () => {
    const nowMs = Date.now();
    const cutoffIso = new Date(nowMs).toISOString();

    if (!supabase) {
      const monthOrders = orders.filter(
        (o) => !o.is_monthly_archived && new Date(o.created_at).getTime() <= nowMs
      );
      const activeExp = expenses.filter(
        (e) => !e.is_archived && new Date(e.created_at).getTime() <= nowMs
      );
      return {
        totalOrders: monthOrders.length,
        totalRevenue: roundMoney(
          monthOrders.reduce((sum, o) => sum + (o.status !== 'cancelled' ? o.total : 0), 0)
        ),
        totalExpensesCount: activeExp.length,
        totalExpensesAmount: roundMoney(
          activeExp.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
        ),
      };
    }

    const [ordersRes, expensesRes] = await Promise.all([
      fetchPaginatedMonthlyExportOrders(supabase, cutoffIso),
      fetchPaginatedExpenses(supabase, { lteIso: cutoffIso }),
    ]);

    if (ordersRes.error) {
      throw new Error(`تعذر تحميل معاينة الطلبات: ${ordersRes.error.message || ordersRes.error}`);
    }
    if (expensesRes.error) {
      throw new Error(`تعذر تحميل معاينة المصروفات: ${expensesRes.error.message || expensesRes.error}`);
    }

    const dbOrders = ordersRes.data || [];
    const dbExpenses = expensesRes.data || [];

    return {
      totalOrders: dbOrders.length,
      totalRevenue: roundMoney(
        dbOrders.reduce(
          (sum: number, o: any) => sum + (o.status !== 'cancelled' ? roundMoney(o.total) : 0),
          0
        )
      ),
      totalExpensesCount: dbExpenses.length,
      totalExpensesAmount: roundMoney(
        dbExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
      ),
    };
  }, [orders, expenses]);

  const currentShiftId = `shift-${getCairoDateKey(new Date())}`;

  const applyLocalShiftArchive = useCallback(
    (
      cutoffIso: string,
      report: ShiftReport,
      archivedOrdersCount: number,
      archivedExpensesCount: number
    ) => {
      const cutoffMs = new Date(cutoffIso).getTime();

      updateOrdersState(
        (prev) =>
          prev.map((o) =>
            !o.is_archived && new Date(o.created_at).getTime() <= cutoffMs
              ? { ...o, is_archived: true, shift_id: report.id }
              : o
          ),
        'endShiftAndReconcile:archiveByCutoff'
      );
      invalidateCache('orders');

      setExpenses((prev) =>
        prev.map((exp) =>
          !exp.is_archived && new Date(exp.created_at).getTime() <= cutoffMs
            ? { ...exp, is_archived: true, shift_id: report.id }
            : exp
        )
      );
      invalidateCache('expenses');

      setLastShiftReset(cutoffIso);
      localStorage.setItem(STORAGE_KEYS.SHIFT_RESET_TIMESTAMP, cutoffIso);

      const discrepancy = report.discrepancy;
      showToast(
        language === 'ar'
          ? `تم إنهاء الوردية (${report.cashier_name}) وأرشفة ${archivedOrdersCount} طلب و ${archivedExpensesCount} مصروف. الفارق: ${discrepancy >= 0 ? `+${discrepancy}` : discrepancy} ج.م`
          : `Shift ended (${report.cashier_name}): ${archivedOrdersCount} orders & ${archivedExpensesCount} expenses archived. Discrepancy: ${discrepancy >= 0 ? `+${discrepancy}` : discrepancy} EGP`,
        discrepancy === 0 ? 'success' : discrepancy > 0 ? 'info' : 'warning'
      );
    },
    [language, updateOrdersState]
  );

  const retryShiftArchive = async ({
    cutoffIso,
    report,
    archivedOrdersCount = report.total_orders_count,
    archivedExpensesCount = 0,
  }: {
    cutoffIso: string;
    report: ShiftReport;
    archivedOrdersCount?: number;
    archivedExpensesCount?: number;
  }): Promise<ShiftReport> => {
    if (supabase) {
      try {
        await archiveShiftRecordsWithRetry(supabase, cutoffIso, report.id);
      } catch (err: any) {
        const errMsg = err?.message || 'فشل أرشفة بيانات الوردية';
        showToast(errMsg, 'error');
        throw new ShiftArchiveRetryError(errMsg, {
          cutoffIso,
          report,
          archivedOrdersCount,
          archivedExpensesCount,
        });
      }
    }

    applyLocalShiftArchive(cutoffIso, report, archivedOrdersCount, archivedExpensesCount);
    return report;
  };

  const endShiftAndReconcile = async (
    cashierReportedCash: number,
    cashierName: string,
    notes?: string
  ): Promise<ShiftReport> => {
    const validatedCash = parseValidAmount(cashierReportedCash, { min: 0, max: MAX_SHIFT_CASH_AMOUNT });
    if (!validatedCash.ok) {
      throw new Error(language === 'ar' ? 'قيمة النقدية المدخلة غير صالحة' : 'Invalid counted cash amount');
    }

    // Capture exact cutoff timestamp BEFORE any query
    const actionStartMs = Date.now();
    const cutoffIso = new Date(actionStartMs).toISOString();
    const { startIso: startOfCairoTodayIso } = getCairoDayBoundsIso(actionStartMs);
    const closingCashier = cashierName.trim() || currentUser?.name || 'Cashier';

    let targetOrders: Array<{
      id: string;
      total: number;
      status: string;
      payment_method: string;
      created_at: string;
    }> = [];
    let targetExpenses: Expense[] = [];

    if (supabase) {
      const [ordersRes, expensesRes] = await Promise.all([
        fetchPaginatedShiftCloseOrders(supabase, cutoffIso),
        fetchPaginatedExpenses(supabase, { lteIso: cutoffIso }),
      ]);

      if (ordersRes.error || !Array.isArray(ordersRes.data)) {
        const msg = `تعذر تحميل طلبات الوردية من قاعدة البيانات: ${ordersRes.error?.message || 'استجابة غير صالحة'}`;
        showToast(msg, 'error');
        throw new Error(msg);
      }

      if (expensesRes.error || !Array.isArray(expensesRes.data)) {
        const msg = `تعذر تحميل مصروفات الوردية من قاعدة البيانات: ${expensesRes.error?.message || 'استجابة غير صالحة'}`;
        showToast(msg, 'error');
        throw new Error(msg);
      }

      targetOrders = ordersRes.data.map((o: any) => ({
        id: String(o.id),
        total: roundMoney(o.total),
        status: String(o.status),
        payment_method: String(o.payment_method),
        created_at: String(o.created_at),
      }));
      targetExpenses = expensesRes.data;
    } else {
      targetOrders = orders
        .filter((o) => !o.is_archived && !o.is_monthly_archived && new Date(o.created_at).getTime() <= actionStartMs)
        .map((o) => ({
          id: o.id,
          total: roundMoney(o.total),
          status: o.status,
          payment_method: o.payment_method,
          created_at: o.created_at,
        }));
      targetExpenses = expenses.filter(
        (e) => !e.is_archived && new Date(e.created_at).getTime() <= actionStartMs
      );
    }

    const validShiftOrders = targetOrders.filter((o) => o.status !== 'cancelled');

    const totalSales = roundMoney(validShiftOrders.reduce((sum, o) => sum + o.total, 0));
    const cashSales = roundMoney(
      validShiftOrders
        .filter((o) => o.payment_method === 'cod')
        .reduce((sum, o) => sum + o.total, 0)
    );
    const digitalSales = roundMoney(
      validShiftOrders
        .filter((o) => o.payment_method === 'instapay_wallet')
        .reduce((sum, o) => sum + o.total, 0)
    );

    const expensesTotal = roundMoney(
      targetExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );

    const systemExpectedCash = roundMoney(Math.max(0, cashSales - expensesTotal));
    const discrepancy = roundMoney(validatedCash.value - systemExpectedCash);

    const allTimestamps = [
      ...targetOrders.map((o) => new Date(o.created_at).getTime()),
      ...targetExpenses.map((e) => new Date(e.created_at).getTime()),
    ].filter((t) => Number.isFinite(t));
    const shiftStartIso =
      allTimestamps.length > 0
        ? new Date(Math.min(...allTimestamps)).toISOString()
        : startOfCairoTodayIso;

    const cairoKeyShort = getCairoDateKey(actionStartMs).slice(5).replace('-', '');
    const report: ShiftReport = {
      id: generateUuid(),
      shift_number: `SHIFT-${cairoKeyShort}-${Math.floor(100 + Math.random() * 900)}`,
      cashier_name: closingCashier,
      start_time: shiftStartIso,
      end_time: cutoffIso,
      total_orders_count: validShiftOrders.length,
      total_sales: totalSales,
      cash_sales: cashSales,
      digital_sales: digitalSales,
      expenses_total: expensesTotal,
      system_expected_cash: systemExpectedCash,
      cashier_reported_cash: validatedCash.value,
      discrepancy,
      notes,
      created_at: cutoffIso,
    };

    // Save shift report to Supabase FIRST before archiving orders/expenses
    if (supabase) {
      const isUuid =
        currentUser?.id &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentUser.id);
      const { error: repErr } = await supabase.from('shift_reports').insert({
        id: report.id,
        shift_number: report.shift_number,
        cashier_id: isUuid ? currentUser.id : null,
        cashier_name: report.cashier_name,
        start_time: report.start_time,
        end_time: report.end_time,
        total_orders_count: report.total_orders_count,
        total_sales: report.total_sales,
        cash_sales: report.cash_sales,
        digital_sales: report.digital_sales,
        expenses_total: report.expenses_total,
        system_expected_cash: report.system_expected_cash,
        cashier_reported_cash: report.cashier_reported_cash,
        discrepancy: report.discrepancy,
        notes: report.notes || null,
        created_at: report.created_at,
      });

      if (repErr) {
        console.error('[StoreContext] Failed inserting shift report into Supabase:', repErr);
        showToast(
          language === 'ar'
            ? `فشل حفظ تقرير الوردية: ${repErr.message}`
            : `Failed to save shift report: ${repErr.message}`,
          'error'
        );
        throw repErr;
      }
    }

    // Persist shift report locally immediately so retry never duplicates it
    setShiftReports((prev) => [report, ...prev]);
    invalidateCache('shift_reports');

    if (supabase) {
      try {
        await archiveShiftRecordsWithRetry(supabase, cutoffIso, report.id);
      } catch (err: any) {
        const errMsg = err?.message || 'فشل أرشفة بيانات الوردية';
        showToast(errMsg, 'error');
        throw new ShiftArchiveRetryError(errMsg, {
          cutoffIso,
          report,
          archivedOrdersCount: targetOrders.length,
          archivedExpensesCount: targetExpenses.length,
        });
      }
    }

    applyLocalShiftArchive(cutoffIso, report, targetOrders.length, targetExpenses.length);
    return report;
  };

  const applyLocalMonthlyArchive = useCallback(
    (cutoffIso: string, summary: MonthlyExportSummary) => {
      const cutoffMs = new Date(cutoffIso).getTime();

      updateOrdersState(
        (prev) =>
          prev.map((o) =>
            new Date(o.created_at).getTime() <= cutoffMs
              ? { ...o, is_archived: true, is_monthly_archived: true }
              : o
          ),
        'exportAndResetMonthlyData:archiveByCutoff'
      );
      invalidateCache('orders');

      setExpenses((prev) =>
        prev.map((e) =>
          new Date(e.created_at).getTime() <= cutoffMs ? { ...e, is_archived: true } : e
        )
      );
      invalidateCache('expenses');

      showToast(
        language === 'ar'
          ? `تمت أرشفة ${summary.totalOrders} طلب و ${summary.totalExpensesCount} مصروف`
          : `Archived ${summary.totalOrders} orders & ${summary.totalExpensesCount} expenses`,
        'success'
      );
    },
    [language, updateOrdersState]
  );

  const retryMonthlyArchive = async ({
    cutoffIso,
    summary,
  }: {
    cutoffIso: string;
    summary: MonthlyExportSummary;
  }): Promise<MonthlyExportSummary> => {
    if (supabase) {
      try {
        await archiveMonthlyRecordsWithRetry(supabase, cutoffIso);
      } catch (err: any) {
        const errMsg = err?.message || 'تعذر إتمام أرشفة بيانات الشهر';
        showToast(errMsg, 'error');
        throw new MonthlyArchiveRetryError(errMsg, { cutoffIso, summary });
      }
    }

    applyLocalMonthlyArchive(cutoffIso, summary);
    return summary;
  };

  // 8. Owner: Export & Archive Monthly Data (Multi-Sheet .xlsx; full .range() pagination; strict Arabic error abort)
  const exportAndResetMonthlyData = async (): Promise<MonthlyExportSummary> => {
    const actionStartMs = Date.now();
    const cutoffIso = new Date(actionStartMs).toISOString();
    const { monthKey: monthStr } = getCairoMonthBoundsIso(actionStartMs);

    let monthOrders: Order[] = [];
    let monthItems: any[] = [];
    let allUnarchivedExpenses: Expense[] = [];
    let monthShifts: ShiftReport[] = [];

    if (supabase) {
      try {
        // Page 1..N of ALL un-monthly-archived orders up to cutoffIso (matches archive filter 100%)
        const { data: dbOrders, error: ordErr } = await fetchPaginatedMonthlyExportOrders(
          supabase,
          cutoffIso
        );

        if (ordErr || !Array.isArray(dbOrders)) {
          throw new Error(
            `تعذر تحميل صفحة الطلبات للتصدير: ${ordErr?.message || 'استجابة غير صالحة'}`
          );
        }

        const fetchedOrderIds = dbOrders.map((o: any) => String(o.id));
        if (fetchedOrderIds.length > 0) {
          const { items: dbItems, error: itemsErr } = await fetchOrderItemsForOrderIds(
            supabase,
            fetchedOrderIds
          );
          if (itemsErr || !Array.isArray(dbItems)) {
            throw new Error(
              `تعذر تحميل صفحة أصناف الطلبات للتصدير: ${itemsErr?.message || 'استجابة غير صالحة'}`
            );
          }
          monthItems = dbItems;
        }

        monthOrders = assembleOrders(dbOrders, monthItems);

        const orderMap = new Map(
          monthOrders.map((o) => [o.id, { number: o.order_number, date: o.created_at }])
        );
        monthItems = monthItems.map((item) => ({
          ...item,
          order_number: orderMap.get(String(item.order_id))?.number || item.order_id,
          order_date: orderMap.get(String(item.order_id))?.date || '',
        }));

        // Page 1..N of ALL unarchived expenses up to cutoffIso
        const { data: dbExpenses, error: expErr } = await fetchPaginatedExpenses(supabase, {
          lteIso: cutoffIso,
        });

        if (expErr || !Array.isArray(dbExpenses)) {
          throw new Error(
            `تعذر تحميل صفحة المصروفات للتصدير: ${expErr?.message || 'استجابة غير صالحة'}`
          );
        }

        allUnarchivedExpenses = dbExpenses;

        // Page 1..N of shift_reports up to cutoffIso
        const { data: dbShifts, error: shiftsErr } = await fetchPaginatedShiftReports(supabase, {
          endIso: cutoffIso,
        });

        if (shiftsErr || !Array.isArray(dbShifts)) {
          throw new Error(
            `تعذر تحميل صفحة تقارير الورديات للتصدير: ${shiftsErr?.message || 'استجابة غير صالحة'}`
          );
        }

        monthShifts = dbShifts;
      } catch (fetchErr: any) {
        console.error('[StoreContext] Export query failed before building Excel:', fetchErr);
        showToast(
          `فشل التصدير ولم يتم أرشفة أي بيانات: ${fetchErr?.message || fetchErr}`,
          'error'
        );
        throw fetchErr;
      }
    } else {
      monthOrders = orders.filter(
        (o) => !o.is_monthly_archived && new Date(o.created_at).getTime() <= actionStartMs
      );
      monthItems = monthOrders.flatMap((o) =>
        o.items.map((i) => ({
          ...i,
          order_id: o.id,
          order_number: o.order_number,
          order_date: o.created_at,
        }))
      );
      allUnarchivedExpenses = expenses.filter(
        (e) => !e.is_archived && new Date(e.created_at).getTime() <= actionStartMs
      );
      monthShifts = shiftReports.filter(
        (sr) => new Date(sr.created_at || sr.end_time).getTime() <= actionStartMs
      );
    }

    // Compute best seller & financial metrics with roundMoney
    const productSalesMap: Record<string, { product: Product; count: number; revenue: number }> = {};
    monthOrders.forEach((order) => {
      if (order.status === 'cancelled') return;
      order.items.forEach((item) => {
        const prod = products.find((p) => p.id === item.product_id);
        if (!productSalesMap[item.product_id] && prod) {
          productSalesMap[item.product_id] = { product: prod, count: 0, revenue: 0 };
        }
        if (productSalesMap[item.product_id]) {
          productSalesMap[item.product_id].count += item.quantity;
          productSalesMap[item.product_id].revenue = roundMoney(
            productSalesMap[item.product_id].revenue + item.total_price
          );
        }
      });
    });

    let bestSeller: Product | null = null;
    let highestCount = 0;
    Object.values(productSalesMap).forEach((val) => {
      if (val.count > highestCount) {
        highestCount = val.count;
        bestSeller = val.product;
      }
    });

    const totalSales = roundMoney(
      monthOrders.reduce((sum, o) => sum + (o.status !== 'cancelled' ? o.total : 0), 0)
    );
    const totalExpensesAmount = roundMoney(
      allUnarchivedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );

    // Build Multi-Sheet Excel (.xlsx) with Formula-Injection Sanitization FIRST
    try {
      const wb = XLSX.utils.book_new();

      const ordersSheetData: Record<string, string | number>[] = monthOrders.map((o) => ({
        'Order #': sanitizeExcelCell(o.order_number),
        'Date & Time': sanitizeExcelCell(new Date(o.created_at).toLocaleString()),
        'Staff / Cashier': sanitizeExcelCell(o.staff_name || 'N/A'),
        'Type': sanitizeExcelCell(o.order_type),
        'Customer Name': sanitizeExcelCell(o.customer_name),
        'Customer Phone': sanitizeExcelCell(o.customer_phone),
        'Table / Address': sanitizeExcelCell(
          o.table_number ? `Table #${o.table_number}` : o.delivery_address || 'Pickup'
        ),
        'Payment Method': o.payment_method === 'cod' ? 'Cash on Delivery' : 'InstaPay / Wallet',
        'Sender Phone': sanitizeExcelCell(o.transfer_from_phone || ''),
        'Transferred Amount': o.amount_transferred ?? '',
        'Subtotal (EGP)': roundMoney(o.subtotal),
        'Delivery Fee (EGP)': roundMoney(o.delivery_fee),
        'Discount (EGP)': roundMoney(o.discount_total),
        'Total (EGP)': roundMoney(o.total),
        'Status': sanitizeExcelCell(o.status),
        'Archived by Cashier': o.is_archived ? 'Yes' : 'No',
        'Notes': sanitizeExcelCell(o.notes || ''),
      }));
      const ordersWs = XLSX.utils.json_to_sheet(
        ordersSheetData.length > 0 ? ordersSheetData : [{ Message: 'No orders recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, ordersWs, 'Orders');

      const orderLookup = new Map(monthOrders.map((o) => [o.id, o]));
      const itemsSheetData = monthItems.map((item) => {
        let addonsStr = 'None';
        if (Array.isArray(item.selected_addons) && item.selected_addons.length > 0) {
          addonsStr = item.selected_addons
            .map((a: any) => `${a.name_en || a.name || ''} (+${a.price} EGP)`)
            .join(', ');
        } else if (typeof item.selected_addons === 'string' && item.selected_addons.trim()) {
          try {
            const parsed = JSON.parse(item.selected_addons);
            if (Array.isArray(parsed) && parsed.length > 0) {
              addonsStr = parsed
                .map((a: any) => `${a.name_en || a.name || ''} (+${a.price} EGP)`)
                .join(', ');
            }
          } catch (err) {
            console.warn('[StoreContext] Failed parsing item addons for Excel:', err);
          }
        }

        const ord = item.order_id ? orderLookup.get(String(item.order_id)) : undefined;

        return {
          'Order #': sanitizeExcelCell(item.order_number || ord?.order_number || ''),
          'Order Date': sanitizeExcelCell(
            item.order_date
              ? new Date(item.order_date).toLocaleString()
              : ord
              ? new Date(ord.created_at).toLocaleString()
              : ''
          ),
          'Product Name (EN)': sanitizeExcelCell(item.product_name_en),
          'Product Name (AR)': sanitizeExcelCell(item.product_name_ar),
          'Variant / Size': sanitizeExcelCell(item.variant_label || ''),
          'Quantity': Number(item.quantity) || 0,
          'Base Unit Price (EGP)': roundMoney(
            Number(item.unit_price) - (Number(item.addon_total) || 0)
          ),
          'Add-ons Selected': sanitizeExcelCell(addonsStr),
          'Add-ons Extra Cost (EGP)': roundMoney(item.addon_total),
          'Final Unit Price (EGP)': roundMoney(item.unit_price),
          'Total Price (EGP)': roundMoney(item.total_price),
        };
      });
      const itemsWs = XLSX.utils.json_to_sheet(
        itemsSheetData.length > 0 ? itemsSheetData : [{ Message: 'No items recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, itemsWs, 'Order Items');

      const shiftsSheetData = monthShifts.map((sr) => ({
        'Shift #': sanitizeExcelCell(sr.shift_number),
        'Cashier Name': sanitizeExcelCell(sr.cashier_name),
        'Start Time': sanitizeExcelCell(new Date(sr.start_time).toLocaleString()),
        'End Time': sanitizeExcelCell(new Date(sr.end_time).toLocaleString()),
        'Orders Count': sr.total_orders_count,
        'Total Sales (EGP)': roundMoney(sr.total_sales),
        'Cash Sales (EGP)': roundMoney(sr.cash_sales),
        'Digital Sales (EGP)': roundMoney(sr.digital_sales),
        'Expenses Total (EGP)': roundMoney(sr.expenses_total),
        'System Expected Cash (EGP)': roundMoney(sr.system_expected_cash),
        'Cashier Reported Cash (EGP)': roundMoney(sr.cashier_reported_cash),
        'Discrepancy (EGP)': roundMoney(sr.discrepancy),
        'Notes': sanitizeExcelCell(sr.notes || ''),
      }));
      const shiftsWs = XLSX.utils.json_to_sheet(
        shiftsSheetData.length > 0 ? shiftsSheetData : [{ Message: 'No shifts recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, shiftsWs, 'Shifts Audit');

      const expensesSheetData: Record<string, string | number>[] = allUnarchivedExpenses.map((exp) => {
        const d = new Date(exp.created_at);
        return {
          'التاريخ': sanitizeExcelCell(d.toLocaleDateString('ar-EG')),
          'الوقت': sanitizeExcelCell(d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })),
          'البيان / الوصف': sanitizeExcelCell(exp.title),
          'المبلغ (ج.م)': roundMoney(exp.amount),
          'التصنيف': sanitizeExcelCell(exp.category),
          'الكاشير / الموظف': sanitizeExcelCell(exp.staff_name || exp.cashier_name || 'غير منسوب'),
          'ملاحظات': sanitizeExcelCell(exp.notes || ''),
          'مؤرشف': exp.is_archived ? 'نعم' : 'لا',
        };
      });
      const expensesWs = XLSX.utils.json_to_sheet(
        expensesSheetData.length > 0 ? expensesSheetData : [{ 'ملاحظة': 'لا توجد مصروفات غير مؤرشفة' }]
      );
      XLSX.utils.book_append_sheet(wb, expensesWs, 'المصروفات');

      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      if (!wbout || (wbout as ArrayBuffer).byteLength === 0) {
        throw new Error('ملف الإكسيل الناتج فارغ');
      }
      const blob = new Blob([wbout], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const fileName = `Chocolate_House_Monthly_Export_${monthStr}.xlsx`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (exportErr: any) {
      console.error('[StoreContext] Excel export failed before archival:', exportErr);
      showToast(
        `فشل تصدير ملف الإكسيل، لم يتم أرشفة أي بيانات: ${exportErr?.message || exportErr}`,
        'error'
      );
      throw exportErr;
    }

    const summary: MonthlyExportSummary = {
      bestSeller,
      totalOrders: monthOrders.length,
      totalSales,
      totalExpensesCount: allUnarchivedExpenses.length,
      totalExpensesAmount,
    };

    // ONLY AFTER Excel build & download succeeded: archive via short filter-based updates up to cutoffIso (3x retries + count verification)
    if (supabase) {
      try {
        console.info(
          `[StoreContext] Archiving ${summary.totalOrders} orders and ${summary.totalExpensesCount} expenses up to ${cutoffIso}...`
        );
        await archiveMonthlyRecordsWithRetry(supabase, cutoffIso);
      } catch (err: any) {
        console.error('[StoreContext] Failed archiving monthly orders or expenses in Supabase:', err);
        const errMsg = `تم تنزيل الإكسيل، ولكن تعذر إكمال الأرشفة في قاعدة البيانات: ${err?.message || err}`;
        showToast(errMsg, 'error');
        throw new MonthlyArchiveRetryError(errMsg, { cutoffIso, summary });
      }
    }

    applyLocalMonthlyArchive(cutoffIso, summary);
    return summary;
  };

  // 8b. Owner: Export & Reset Shift Reports (.xlsx & DB cleanup for written shift_reports only)
  const exportAndResetShiftReports = async (): Promise<{
    totalShifts: number;
    totalSales: number;
  }> => {
    let allShifts: ShiftReport[] = [];

    if (supabase) {
      try {
        const { data: dbShifts, error: shiftErr } = await fetchPaginatedShiftReports(supabase);
        if (shiftErr || !Array.isArray(dbShifts)) {
          throw new Error(shiftErr?.message || 'تعذر تحميل تقارير الورديات من قاعدة البيانات');
        }
        allShifts = dbShifts;
      } catch (err: any) {
        console.error('[StoreContext] Failed fetching shift_reports for export:', err);
        showToast(
          `فشل تحميل تقارير الورديات للتصدير، لم يتم حذف أي تقارير: ${err?.message || err}`,
          'error'
        );
        throw err;
      }
    } else {
      allShifts = [...shiftReports];
    }

    const totalShifts = allShifts.length;
    const totalSales = roundMoney(
      allShifts.reduce((sum, s) => sum + (Number(s.total_sales) || 0), 0)
    );

    if (totalShifts === 0) {
      showToast(
        language === 'ar' ? 'لا توجد تقارير ورديات لتصديرها' : 'No shift reports available to export',
        'info'
      );
      return { totalShifts: 0, totalSales: 0 };
    }

    const writtenShiftIds: string[] = [];

    try {
      const wb = XLSX.utils.book_new();
      const shiftsSheetData: Record<string, string | number>[] = [];

      for (const sr of allShifts) {
        shiftsSheetData.push({
          'Shift #': sanitizeExcelCell(sr.shift_number),
          'Cashier Name': sanitizeExcelCell(sr.cashier_name),
          'Start Time': sanitizeExcelCell(sr.start_time ? new Date(sr.start_time).toLocaleString() : ''),
          'End Time': sanitizeExcelCell(sr.end_time ? new Date(sr.end_time).toLocaleString() : ''),
          'Orders Count': sr.total_orders_count ?? 0,
          'Total Sales (EGP)': roundMoney(sr.total_sales),
          'Cash Sales (EGP)': roundMoney(sr.cash_sales),
          'Digital Sales (EGP)': roundMoney(sr.digital_sales),
          'Expenses Total (EGP)': roundMoney(sr.expenses_total),
          'System Expected Cash (EGP)': roundMoney(sr.system_expected_cash),
          'Cashier Reported Cash (EGP)': roundMoney(sr.cashier_reported_cash),
          'Discrepancy (EGP)': roundMoney(sr.discrepancy),
          'Notes': sanitizeExcelCell(sr.notes || ''),
          'Created At': sanitizeExcelCell(sr.created_at ? new Date(sr.created_at).toLocaleString() : ''),
        });
        writtenShiftIds.push(sr.id);
      }

      const shiftsWs = XLSX.utils.json_to_sheet(shiftsSheetData);
      XLSX.utils.book_append_sheet(wb, shiftsWs, 'Shift Reports');

      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      if (!wbout || (wbout as ArrayBuffer).byteLength === 0) {
        throw new Error('Generated shift reports Excel buffer is empty');
      }
      const blob = new Blob([wbout], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const dateStr = getCairoDateKey(new Date());
      const fileName = `Chocolate_House_Shift_Reports_Export_${dateStr}.xlsx`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (exportErr: any) {
      console.error('[StoreContext] Failed building shift reports Excel:', exportErr);
      showToast(
        language === 'ar'
          ? `فشل تصدير تقارير الورديات: ${exportErr?.message || exportErr}`
          : `Failed exporting shift reports: ${exportErr?.message || exportErr}`,
        'error'
      );
      throw exportErr;
    }

    if (supabase && writtenShiftIds.length > 0) {
      try {
        console.info(`[StoreContext] Purging ${writtenShiftIds.length} exported shift_reports from Supabase...`);
        for (const idChunk of chunkArray(writtenShiftIds, 50)) {
          const { error: delErr } = await supabase
            .from('shift_reports')
            .delete()
            .in('id', idChunk);
          if (delErr) {
            console.error('[StoreContext] Supabase delete shift_reports error:', delErr);
            throw delErr;
          }
        }
      } catch (err: any) {
        console.error('[StoreContext] Failed deleting shift reports from Supabase:', err);
        showToast(
          language === 'ar'
            ? `تنبيه: تم تنزيل الملف، ولكن تعذر حذف تقارير الورديات من السحابة: ${err.message || err}`
            : `Warning: Excel file downloaded, but could not delete shift reports from cloud: ${err.message || err}`,
          'warning'
        );
        return { totalShifts: writtenShiftIds.length, totalSales };
      }
    }

    const purgedSet = new Set(writtenShiftIds);
    setShiftReports((prev) => prev.filter((sr) => !purgedSet.has(sr.id)));
    invalidateCache('shift_reports');

    showToast(
      language === 'ar'
        ? `تم تنزيل ملف الإكسيل وحذف ${writtenShiftIds.length} تقرير وردية بنجاح من قاعدة البيانات`
        : `Excel file downloaded and ${writtenShiftIds.length} shift reports deleted from database`,
      'success'
    );

    return { totalShifts: writtenShiftIds.length, totalSales };
  };

  // 9. Auth State & Real Supabase Session Management
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(Boolean(supabase));

  // Helper to resolve Supabase User strictly from public.profiles without confusing transient network errors with unauthorized accounts
  const resolveUserProfile = async (
    user: any
  ): Promise<
    | { status: 'authorized'; profile: UserProfile }
    | { status: 'unauthorized' }
    | { status: 'error'; error: unknown }
  > => {
    let role: UserRole | null = null;
    let name = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Staff';

    if (!supabase) {
      return { status: 'error', error: new Error('Supabase client is not configured') };
    }

    try {
      const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('id, email, full_name, role')
        .eq('id', user.id)
        .maybeSingle();

      if (profileErr) {
        console.warn('[StoreContext] Transient/DB error resolving profile by id:', profileErr);
        return { status: 'error', error: profileErr };
      }

      if (profile?.role && (profile.role === 'owner' || profile.role === 'cashier')) {
        role = profile.role as UserRole;
        name = profile.full_name || name;
      } else {
        const { data: profileByEmail, error: emailErr } = await supabase
          .from('profiles')
          .select('id, email, full_name, role')
          .eq('email', user.email)
          .maybeSingle();

        if (emailErr) {
          console.warn('[StoreContext] Transient/DB error resolving profile by email:', emailErr);
          return { status: 'error', error: emailErr };
        }

        if (profileByEmail?.role && (profileByEmail.role === 'owner' || profileByEmail.role === 'cashier')) {
          role = profileByEmail.role as UserRole;
          name = profileByEmail.full_name || name;
        }
      }
    } catch (err) {
      console.warn('[StoreContext] Exception resolving profile from public.profiles:', err);
      return { status: 'error', error: err };
    }

    if (!role) {
      console.warn(`[StoreContext] Access Denied: User ${user.email} (${user.id}) has no valid role in public.profiles`);
      return { status: 'unauthorized' };
    }

    return {
      status: 'authorized',
      profile: {
        id: user.id,
        email: user.email || '',
        role,
        name,
      },
    };
  };

  // Sync Supabase Auth session on mount and listen to changes
  useEffect(() => {
    if (!supabase) {
      setIsAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data: { session }, error }) => {
        if (!mounted) return;
        if (session?.user && !error) {
          const res = await resolveUserProfile(session.user);
          if (!mounted) return;
          if (res.status === 'authorized') {
            setCurrentUser(res.profile);
            localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(res.profile));
          } else if (res.status === 'unauthorized') {
            await supabase.auth.signOut();
            if (mounted) {
              setCurrentUser(null);
              localStorage.removeItem(STORAGE_KEYS.USER);
            }
          } else {
            // Preserve cached profile during transient network hiccups instead of kicking user out
            try {
              const cached = localStorage.getItem(STORAGE_KEYS.USER);
              if (cached) setCurrentUser(JSON.parse(cached));
            } catch (err) {
              console.warn('[StoreContext] Failed restoring cached profile on transient error:', err);
            }
          }
        } else {
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_KEYS.USER);
        }
        if (mounted) setIsAuthLoading(false);
      })
      .catch((err) => {
        console.warn('[StoreContext] getSession error:', err);
        if (mounted) {
          setIsAuthLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (session?.user) {
        const res = await resolveUserProfile(session.user);
        if (!mounted) return;
        if (res.status === 'authorized') {
          setCurrentUser(res.profile);
          localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(res.profile));
        } else if (res.status === 'unauthorized') {
          await supabase.auth.signOut();
          if (mounted) {
            setCurrentUser(null);
            localStorage.removeItem(STORAGE_KEYS.USER);
          }
        } else {
          console.warn(`[StoreContext] Ignoring transient profile lookup failure during auth event "${event}"`);
        }
      } else {
        setCurrentUser(null);
        localStorage.removeItem(STORAGE_KEYS.USER);
      }
      if (mounted) setIsAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const login = async (
    email: string,
    password?: string,
    targetRole?: 'owner' | 'cashier',
    _name?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!supabase) {
      return { success: false, error: 'Supabase client is not configured' };
    }

    if (!password) {
      return { success: false, error: language === 'ar' ? 'كلمة المرور مطلوبة' : 'Password is required' };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        console.error('[StoreContext] Supabase signInWithPassword error:', error);
        return { success: false, error: error.message };
      }

      if (data?.user) {
        const res = await resolveUserProfile(data.user);

        if (res.status === 'error') {
          return {
            success: false,
            error:
              language === 'ar'
                ? 'تعذر التحقق من الصلاحيات بسبب مشكلة اتصال مؤقتة، يرجى المحاولة مرة أخرى.'
                : 'Temporary connection error while verifying permissions. Please try again.',
          };
        }

        if (res.status === 'unauthorized') {
          await supabase.auth.signOut();
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_KEYS.USER);
          return {
            success: false,
            error:
              language === 'ar'
                ? 'الحساب غير مصرح له بالدخول: لم يتم العثور على دور مخصص لحسابك في قاعدة البيانات (public.profiles).'
                : 'Account not authorized: No valid role found in public.profiles. Access denied.',
          };
        }

        const profile = res.profile;

        if (targetRole === 'owner' && profile.role !== 'owner') {
          await supabase.auth.signOut();
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_KEYS.USER);
          return {
            success: false,
            error:
              language === 'ar'
                ? 'غير مصرح: حسابك مسجل بصلاحية كاشير (Cashier) ولا يملك إذن الوصول إلى لوحة تحكم المالك.'
                : 'Unauthorized: Your account role is "cashier" and cannot access the Owner dashboard.',
          };
        }

        if (targetRole === 'cashier' && profile.role !== 'cashier' && profile.role !== 'owner') {
          await supabase.auth.signOut();
          setCurrentUser(null);
          localStorage.removeItem(STORAGE_KEYS.USER);
          return {
            success: false,
            error:
              language === 'ar'
                ? 'غير مصرح: ليس لديك صلاحية الوصول إلى نظام الكاشير.'
                : 'Unauthorized: You do not have permission to access the Cashier terminal.',
          };
        }

        setCurrentUser(profile);
        localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(profile));

        showToast(
          language === 'ar'
            ? `مرحباً بك، ${profile.name} (${profile.role === 'owner' ? 'المالك' : 'الكاشير'})`
            : `Welcome, ${profile.name} (${profile.role})`,
          'success'
        );
        return { success: true };
      }

      return { success: false, error: 'Authentication failed' };
    } catch (err: any) {
      console.error('[StoreContext] Auth exception:', err);
      return { success: false, error: err.message || 'Authentication failed' };
    }
  };

  const logout = async () => {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('[StoreContext] Sign out error:', err);
      }
    }
    setCurrentUser(null);
    localStorage.removeItem(STORAGE_KEYS.USER);
    showToast(language === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Signed out successfully', 'info');
    handleSetActiveView('store');
  };

  // 10. Toasts
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <StoreContext.Provider
      value={{
        language,
        setLanguage,
        t,
        siteConfig,
        features,
        testimonials,
        faqs,
        contactMessages,
        contactInquiries,
        submitContactInquiry,
        submitContactMessage,
        deleteContactMessage,
        updateContactMessageStatus,
        newsletterSubscribers,
        subscribeNewsletter,
        deleteNewsletterSubscriber,
        products,
        lowStockProducts,
        addProduct,
        updateProduct,
        deleteProduct,
        cart,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        cartCount,
        cartSubtotal,
        cartDiscount,
        cartTotal,
        cashierStaffList,
        addCashierStaff,
        removeCashierStaff,
        toggleCashierStaff,
        orders,
        dailyOrders,
        placeOrder,
        updateOrderStatus,
        activeReceiptOrder,
        setActiveReceiptOrder,
        expenses,
        dailyExpenses,
        addExpense,
        shiftReports,
        currentShiftId,
        endShiftAndReconcile,
        retryShiftArchive,
        refetchShiftReports,
        exportAndResetShiftReports,
        loadCashierShiftData,
        loadOwnerPeriodData,
        getMonthlyExportPreview,
        exportAndResetMonthlyData,
        retryMonthlyArchive,
        currentUser,
        isAuthLoading,
        login,
        logout,
        toasts,
        showToast,
        dismissToast,
        isCartOpen,
        setIsCartOpen,
        isCheckoutOpen,
        setIsCheckoutOpen,
        activeView,
        setActiveView: handleSetActiveView,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
