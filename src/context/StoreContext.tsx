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
  cachedSupabaseMutations,
  invalidateCache,
  invalidateAllCache,
  CACHE_TTL_CONFIG,
} from '../lib/supabaseCache';
import { playNewOrderSound, isSoundEnabled, setSoundEnabled } from '../lib/soundAlert';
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
  refetchShiftReports: (forceRefresh?: boolean) => Promise<void>;
  exportAndResetShiftReports: () => Promise<{ totalShifts: number; totalSales: number }>;
  
  // Monthly Export & Reset (Owner)
  exportAndResetMonthlyData: () => Promise<{
    bestSeller: Product | null;
    totalOrders: number;
    totalSales: number;
    totalExpensesCount: number;
    totalExpensesAmount: number;
  }>;
  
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

function normalizeExpenseRow(row: any): Expense {
  return {
    id: row.id,
    title: row.title || '',
    category: row.category || 'supplies',
    amount: Number(row.amount) || 0,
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
    id: row.id,
    name_en: row.name_en,
    name_ar: row.name_ar,
    description_en: row.description_en || '',
    description_ar: row.description_ar || '',
    price: Number(row.price),
    discount_price: row.discount_price != null ? Number(row.discount_price) : undefined,
    category: row.category,
    stock: Number(row.stock),
    image: row.image,
    is_best_seller: Boolean(row.is_best_seller),
    is_new: Boolean(row.is_new),
    has_variants: hasVariants,
    variant_options: variantOptions,
    has_multiple_sizes: hasMultiple,
    has_sizes: hasMultiple,
    price_small: row.price_small != null ? Number(row.price_small) : undefined,
    price_large: row.price_large != null ? Number(row.price_large) : undefined,
    size_label_small: row.size_label_small || (hasMultiple ? (isPieces ? '12 Pieces' : 'Small') : undefined),
    size_label_large: row.size_label_large || (hasMultiple ? (isPieces ? '26 Pieces' : 'Large') : undefined),
    size_type: sizeType || (hasMultiple ? (isPieces ? 'pieces' : 'standard') : undefined),
    size_label_type: isPieces ? 'pancake_pieces' : 'standard',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function assembleOrders(ordersData: any[], itemsData: any[] | null): Order[] {
  return ordersData.map((ord: any) => {
    const items = (itemsData || [])
      .filter((item: any) => item.order_id === ord.id)
      .map((item: any) => {
        let parsedAddons: SelectedAddon[] = [];
        if (Array.isArray(item.selected_addons)) {
          parsedAddons = item.selected_addons;
        } else if (typeof item.selected_addons === 'string') {
          try {
            parsedAddons = JSON.parse(item.selected_addons);
          } catch {
            parsedAddons = [];
          }
        }
        return {
          product_id: item.product_id || '',
          product_name_en: item.product_name_en,
          product_name_ar: item.product_name_ar,
          quantity: item.quantity,
          unit_price: Number(item.unit_price),
          total_price: Number(item.total_price),
          image: item.image,
          variant_id: item.variant_id || undefined,
          variant_label: item.variant_label || undefined,
          selected_addons: parsedAddons,
          addon_total: Number(item.addon_total) || 0,
        };
      });

    return {
      id: ord.id,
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
      amount_transferred: ord.amount_transferred ? Number(ord.amount_transferred) : undefined,
      items,
      subtotal: Number(ord.subtotal),
      delivery_fee: Number(ord.delivery_fee || 0),
      discount_total: Number(ord.discount_total || 0),
      total: Number(ord.total),
      status: ord.status,
      created_at: ord.created_at,
      shift_id: ord.shift_id || undefined,
      is_archived: Boolean(ord.is_archived),
      stock_restored: ord.stock_restored != null ? Boolean(ord.stock_restored) : ord.status === 'cancelled',
    };
  });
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
          // 3. Fetch orders and order_items through caching layer (TTL: 2 mins)
          const { data: remoteOrders, fromCache: ordersFromCache, error: ordError } = await cachedSupabaseQuery<Order[]>(
            'orders',
            async () => {
              const { data: ordersData, error: ordersErr } = await supabase!
                .from('orders')
                .select('*')
                .order('created_at', { ascending: false });

              if (ordersErr || !ordersData) return { data: null, error: ordersErr };

              // Fetch order items for these orders
              const { data: itemsData } = await supabase!
                .from('order_items')
                .select('*');

              return { data: assembleOrders(ordersData, itemsData), error: null };
            },
            { table: 'orders' }
          );

          if (!ordError && Array.isArray(remoteOrders)) {
            setOrders((prevLocal) => {
              const remoteMap = new Map(remoteOrders.map((ro) => [ro.id, ro]));
              if (!ordersFromCache) {
                // When fresh from Supabase, Supabase is source of truth for synced orders
                const unsyncedLocal = prevLocal.filter((lo) => lo.id.startsWith('ord-local-') && !remoteMap.has(lo.id));
                return [...remoteOrders, ...unsyncedLocal];
              }
              const updated = prevLocal.map((lo) => remoteMap.get(lo.id) || lo);
              const localIds = new Set(prevLocal.map((lo) => lo.id));
              const missingFromLocal = remoteOrders.filter((ro) => !localIds.has(ro.id));
              return [...missingFromLocal, ...updated];
            });
            if (ordersFromCache) {
              console.info('[StoreContext] ⚡ Loaded orders from client-side cache');
            }
          }
        } catch (err) {
          console.warn('Error loading orders from Supabase via cache:', err);
        }

        try {
          // 4. Fetch expenses through caching layer (TTL: 3 mins)
          const { data: remoteExpenses, fromCache: expensesFromCache, error: expErr } = await cachedSupabaseQuery<Expense[]>(
            'expenses',
            async () => {
              const res = await supabase!
                .from('expenses')
                .select('*')
                .order('created_at', { ascending: false });
              return { data: (res.data || []).map(normalizeExpenseRow), error: res.error };
            },
            { table: 'expenses' }
          );

          if (!expErr && Array.isArray(remoteExpenses)) {
            setExpenses((prevLocal) => {
              if (!expensesFromCache) {
                const remoteMap = new Map(remoteExpenses.map((re) => [re.id, re]));
                const unsyncedLocal = prevLocal.filter((le) => le.id.startsWith('exp-local-') && !remoteMap.has(le.id));
                return [...remoteExpenses, ...unsyncedLocal];
              }
              return remoteExpenses;
            });
          }
        } catch (err) {
          console.warn('Error loading expenses from Supabase via cache:', err);
        }

        try {
          // 5. Fetch shift reports through caching layer (TTL: 3 mins)
          const { data: remoteShifts, error: shiftErr } = await cachedSupabaseQuery<ShiftReport[]>(
            'shift_reports',
            async () => {
              const res = await supabase!
                .from('shift_reports')
                .select('*')
                .order('created_at', { ascending: false });
              return { data: res.data as ShiftReport[], error: res.error };
            },
            { table: 'shift_reports' }
          );

          if (!shiftErr && Array.isArray(remoteShifts)) {
            setShiftReports(remoteShifts);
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
          }
        } catch (err) {
          console.warn('Error loading cashier_staff from Supabase:', err);
        }
      };

      fetchInitialData();
    }
  }, []);

  // Live sync: products (stock), orders, order_items, contact_messages, newsletter_subscribers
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
      }
    };

    const refetchOrders = async () => {
      const { data, error } = await cachedSupabaseQuery<Order[]>(
        'orders',
        async () => {
          const { data: ordersData, error: ordersErr } = await client
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false });
          if (ordersErr || !ordersData) return { data: null, error: ordersErr };
          const { data: itemsData } = await client.from('order_items').select('*');
          return { data: assembleOrders(ordersData, itemsData), error: null };
        },
        { table: 'orders', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setOrders((prevLocal) => {
          const remoteMap = new Map(data.map((ro) => [ro.id, ro]));
          const unsyncedLocal = prevLocal.filter((lo) => lo.id.startsWith('ord-local-') && !remoteMap.has(lo.id));
          return [...data, ...unsyncedLocal];
        });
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
      }
    };

    const refetchExpenses = async () => {
      const { data, error } = await cachedSupabaseQuery<Expense[]>(
        'expenses',
        async () => {
          const res = await client
            .from('expenses')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: (res.data || []).map(normalizeExpenseRow), error: res.error };
        },
        { table: 'expenses', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setExpenses((prevLocal) => {
          const remoteMap = new Map(data.map((re) => [re.id, re]));
          const unsyncedLocal = prevLocal.filter((le) => le.id.startsWith('exp-local-') && !remoteMap.has(le.id));
          return [...data, ...unsyncedLocal];
        });
      }
    };

    const refetchShiftReports = async () => {
      const { data, error } = await cachedSupabaseQuery<ShiftReport[]>(
        'shift_reports',
        async () => {
          const res = await client
            .from('shift_reports')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: res.data as ShiftReport[], error: res.error };
        },
        { table: 'shift_reports', forceRefresh: true }
      );
      if (!cancelled && !error && Array.isArray(data)) {
        setShiftReports(data);
      }
    };

    const refetchStaff = async () => {
      try {
        const { data: staffData } = await client
          .from('cashier_staff')
          .select('*')
          .order('created_at', { ascending: true });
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
        () => {
          invalidateCache('orders');
          void refetchOrders();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_items' },
        () => {
          invalidateCache('orders');
          void refetchOrders();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        () => {
          invalidateCache('expenses');
          void refetchExpenses();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contact_messages' },
        () => {
          invalidateCache('contact_messages');
          void refetchContactMessages();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'newsletter_subscribers' },
        () => {
          invalidateCache('newsletter_subscribers');
          void refetchNewsletterSubscribers();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shift_reports' },
        () => {
          invalidateCache('shift_reports');
          void refetchShiftReports();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cashier_staff' },
        () => {
          void refetchStaff();
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.info(`[StoreContext] Realtime subscribed: ${REALTIME_TABLES.join(', ')}`);
        }
      });

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, []);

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
    } catch {}
    return [
      { id: 'staff-1', name: 'أحمد إمام', created_at: new Date().toISOString() },
      { id: 'staff-2', name: 'كابتن الصالة', created_at: new Date().toISOString() },
    ];
  });

  const addCashierStaff = async (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return false;

    const newStaff: CashierStaff = {
      id: `staff-${Date.now()}`,
      name: trimmed,
      created_at: new Date().toISOString(),
    };

    setCashierStaffList((prev) => {
      const next = [...prev, newStaff];
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    if (supabase) {
      try {
        await supabase.from('cashier_staff').insert({
          id: newStaff.id,
          name: newStaff.name,
          created_at: newStaff.created_at,
        });
      } catch (err) {
        console.warn('Failed to insert cashier_staff to Supabase:', err);
      }
    }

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
    setCashierStaffList((prev) => {
      const next = prev.filter((s) => s.id !== id);
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    if (supabase) {
      try {
        await supabase.from('cashier_staff').delete().eq('id', id);
      } catch (err) {
        console.warn('Failed to delete cashier_staff from Supabase:', err);
      }
    }

    showToast(
      language === 'ar'
        ? `تم حذف "${target?.name || ''}" من فريق الكاشير`
        : `Removed staff member`,
      'info'
    );
    return true;
  };

  const toggleCashierStaff = async (id: string, is_active: boolean): Promise<boolean> => {
    setCashierStaffList((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, is_active } : s));
      localStorage.setItem(STORAGE_KEYS.CASHIER_STAFF, JSON.stringify(next));
      return next;
    });

    if (supabase) {
      try {
        await supabase.from('cashier_staff').update({ is_active }).eq('id', id);
      } catch (err) {
        console.warn('Failed to update cashier_staff in Supabase:', err);
      }
    }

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

    const basePrice = chosenVariant
      ? resolveVariantPrice(currentProduct, chosenVariant)
      : effectiveSize === 'large'
      ? (Number(currentProduct.price_large) || currentProduct.price)
      : effectiveSize === 'small'
      ? (Number(currentProduct.price_small) || currentProduct.price)
      : (currentProduct.discount_price ?? currentProduct.price);

    const nonSizeAddons = selectedAddons.filter((a) => a.category !== 'size');
    const addonTotal = nonSizeAddons.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
    const unitPrice = basePrice + addonTotal;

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
                total_price: newQty * unitPrice,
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
        total_price: quantity * unitPrice,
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
    const availableStock = currentProduct ? currentProduct.stock : item.stock;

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
              total_price: quantity * i.unit_price,
            }
          : i
      )
    );
  };

  const clearCart = () => setCart([]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => sum + item.total_price, 0);

  // Calculate discount total
  const cartDiscount = cart.reduce((sum, item) => {
    const prod = products.find((p) => p.id === item.product_id);
    if (prod && prod.discount_price && prod.discount_price < prod.price) {
      return sum + (prod.price - prod.discount_price) * item.quantity;
    }
    return sum;
  }, 0);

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

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
  }, [orders]);

  // Last shift reset timestamp (to filter Cashier daily view)
  const [lastShiftReset, setLastShiftReset] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.SHIFT_RESET_TIMESTAMP) || new Date(0).toISOString();
  });

  // Daily orders (active non-archived orders created within today's calendar date)
  const dailyOrders = orders.filter((o) => {
    if (o.is_archived) return false;
    const orderDate = new Date(o.created_at);
    const now = new Date();
    const isToday =
      orderDate.getFullYear() === now.getFullYear() &&
      orderDate.getMonth() === now.getMonth() &&
      orderDate.getDate() === now.getDate();
    return isToday;
  });

  const [activeReceiptOrder, setActiveReceiptOrder] = useState<Order | null>(null);

  // Place order with auto-decrement stock
  const placeOrder = (
    orderData: Omit<Order, 'id' | 'order_number' | 'created_at' | 'status'>
  ): Order | null => {
    // 1. Strict Stock Validation
    for (const item of orderData.items) {
      const product = products.find((p) => p.id === item.product_id);
      if (!product || product.stock < item.quantity) {
        showToast(
          language === 'ar'
            ? `عذراً، الصنف "${item.product_name_ar}" غير متوفر بالكمية المطلوبة (المتبقي: ${product ? product.stock : 0})`
            : `Sorry, "${item.product_name_en}" is not available in requested quantity (Left: ${product ? product.stock : 0})`,
          'error'
        );
        return null;
      }
    }

    // 2. Auto-decrement stock in database / state
    setProducts((prev) =>
      prev.map((prod) => {
        const matchingItems = orderData.items.filter((i) => i.product_id === prod.id);
        const totalQty = matchingItems.reduce((acc, curr) => acc + curr.quantity, 0);
        if (totalQty > 0) {
          const newStock = Math.max(0, prod.stock - totalQty);
          if (supabase) {
            supabase
              .from('products')
              .update({ stock: newStock })
              .eq('id', prod.id)
              .then(({ error }) => {
                if (error) console.warn(`Failed to decrement stock for product ${prod.id} in Supabase:`, error);
              });
          }
          return {
            ...prod,
            stock: newStock,
          };
        }
        return prod;
      })
    );

    // 3. Create the order
    const dateStr = new Date().toISOString();
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `CH-${randomNum}`;

    const newOrder: Order = {
      ...orderData,
      id: `ord-${Date.now()}`,
      order_number: orderNumber,
      status: 'pending',
      created_at: dateStr,
    };

    setOrders((prev) => [newOrder, ...prev]);
    clearCart();
    setActiveReceiptOrder(newOrder);

    // Invalidate orders and products cache
    invalidateCache('orders');
    invalidateCache('products');

    // Async push to Supabase if connected
    if (supabase) {
      (async () => {
        try {
          // 1. Insert order record
          await supabase.from('orders').insert({
            id: newOrder.id,
            order_number: newOrder.order_number,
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
            amount_transferred: newOrder.amount_transferred || null,
            subtotal: newOrder.subtotal,
            delivery_fee: newOrder.delivery_fee,
            discount_total: newOrder.discount_total,
            total: newOrder.total,
            status: newOrder.status,
            is_archived: false,
            created_at: newOrder.created_at,
          });

          // 2. Insert order items
          const itemsPayload = newOrder.items.map((item, idx) => ({
            id: `item-${Date.now()}-${idx}`,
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
            addon_total: Number(item.addon_total) || 0,
          }));

          if (itemsPayload.length > 0) {
            await supabase.from('order_items').insert(itemsPayload);
          }
        } catch (err) {
          console.warn('Failed to insert order to Supabase:', err);
        }
      })();
    }

    // Fire celebratory confetti!
    try {
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#2B140E', '#F7E7A9', '#5E2F20'],
      });
    } catch {
      // ignore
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

      // If items list in memory is empty, try to fetch from Supabase to guarantee accurate stock restore
      let orderItems = targetOrder.items || [];
      if (orderItems.length === 0 && supabase) {
        try {
          const { data: fetchedItems } = await supabase
            .from('order_items')
            .select('*')
            .eq('order_id', orderId);
          if (fetchedItems && fetchedItems.length > 0) {
            orderItems = fetchedItems.map((fi: any) => ({
              product_id: fi.product_id || '',
              product_name_en: fi.product_name_en,
              product_name_ar: fi.product_name_ar,
              quantity: Number(fi.quantity) || 1,
              unit_price: Number(fi.unit_price) || 0,
              total_price: Number(fi.total_price) || 0,
            }));
          }
        } catch (err) {
          console.warn('Could not fetch order items for stock restoration:', err);
        }
      }

      // 1. If cancelling an active order and stock hasn't been restored yet:
      // Increment product stock by all matching item quantities
      if (isNowCancelled && !wasRestored) {
        setProducts((prev) =>
          prev.map((prod) => {
            const matchingItems = orderItems.filter((i) => i.product_id === prod.id);
            const totalQtyToRestore = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
            if (totalQtyToRestore > 0) {
              const newStock = prod.stock + totalQtyToRestore;
              if (supabase) {
                supabase
                  .from('products')
                  .update({ stock: newStock })
                  .eq('id', prod.id)
                  .then(({ error }) => {
                    if (error) console.warn(`Failed to restore product stock for ${prod.id} in Supabase:`, error);
                  });
              }
              return { ...prod, stock: newStock };
            }
            return prod;
          })
        );
        invalidateCache('products');
      }
      // 2. If un-cancelling an order back to active and stock was previously restored:
      // Re-decrement product stock by all matching item quantities
      else if (wasCancelled && !isNowCancelled && wasRestored) {
        setProducts((prev) =>
          prev.map((prod) => {
            const matchingItems = orderItems.filter((i) => i.product_id === prod.id);
            const totalQtyToDeduct = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
            if (totalQtyToDeduct > 0) {
              const newStock = Math.max(0, prod.stock - totalQtyToDeduct);
              if (supabase) {
                supabase
                  .from('products')
                  .update({ stock: newStock })
                  .eq('id', prod.id)
                  .then(({ error }) => {
                    if (error) console.warn(`Failed to re-deduct product stock for ${prod.id} in Supabase:`, error);
                  });
              }
              return { ...prod, stock: newStock };
            }
            return prod;
          })
        );
        invalidateCache('products');
      }

      let nextStockRestored = targetOrder.stock_restored;
      if (isNowCancelled && !wasRestored) nextStockRestored = true;
      if (wasCancelled && !isNowCancelled && wasRestored) nextStockRestored = false;

      setOrders((prev) =>
        prev.map((o) => {
          if (o.id === orderId) {
            return { ...o, status, stock_restored: nextStockRestored, items: orderItems };
          }
          return o;
        })
      );

      invalidateCache('orders');
      if (supabase) {
        supabase
          .from('orders')
          .update({ status, stock_restored: nextStockRestored })
          .eq('id', orderId)
          .then(({ error }) => {
            if (error) {
              // fallback in case stock_restored column does not exist on remote schema
              supabase.from('orders').update({ status }).eq('id', orderId);
            }
          });
      }
    } else {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status } : o))
      );
      invalidateCache('orders');
      if (supabase) {
        supabase
          .from('orders')
          .update({ status })
          .eq('id', orderId)
          .then(({ error }) => {
            if (error) console.warn('Failed to update order status in Supabase:', error);
          });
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

  const dailyExpenses = expenses.filter((exp) => {
    if (exp.is_archived) return false;
    const expDate = new Date(exp.created_at);
    const now = new Date();
    return (
      expDate.getFullYear() === now.getFullYear() &&
      expDate.getMonth() === now.getMonth() &&
      expDate.getDate() === now.getDate()
    );
  });

  const addExpense = (newExp: Omit<Expense, 'id' | 'created_at'>) => {
    const parsedAmount = Number(newExp.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 100000) {
      showToast(
        language === 'ar'
          ? 'يرجى إدخال قيمة مصروف صحيحة أكبر من 0'
          : 'Please enter a valid expense amount greater than 0',
        'error'
      );
      return;
    }

    const expense: Expense = {
      ...newExp,
      amount: parsedAmount,
      staff_name: newExp.staff_name?.trim() || undefined,
      is_archived: false,
      id: `exp-${Date.now()}`,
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
    // When Supabase is configured, start empty so real DB data (even 0 rows) is faithfully reflected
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
        async () => {
          const res = await supabase!
            .from('shift_reports')
            .select('*')
            .order('created_at', { ascending: false });
          return { data: res.data as ShiftReport[], error: res.error };
        },
        { table: 'shift_reports', forceRefresh }
      );
      if (!error && Array.isArray(data)) {
        setShiftReports(data);
      }
    } catch (err) {
      console.warn('[StoreContext] Error refetching shift_reports:', err);
    }
  }, []);

  const currentShiftId = `shift-${new Date().toISOString().slice(0, 10)}`;

  const endShiftAndReconcile = async (
    cashierReportedCash: number,
    cashierName: string,
    notes?: string
  ): Promise<ShiftReport> => {
    const now = new Date();
    // Local start of today (midnight) to end of today (23:59:59.999)
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfTodayIso = startOfToday.toISOString();
    const endOfTodayIso = endOfToday.toISOString();

    // 1. Find all orders where created_at falls within TODAY'S calendar date (from local midnight to midnight)
    const todayOrders = orders.filter((o) => {
      const d = new Date(o.created_at);
      return d >= startOfToday && d <= endOfToday;
    });
    const todayOrderIds = todayOrders.map((o) => o.id);

    // Today's unarchived expenses for this shift
    const shiftExpenseIds = dailyExpenses.map((e) => e.id);

    // 2. Shift orders: currently non-cancelled orders of today (preferring active ones)
    const shiftOrders = todayOrders.filter((o) => o.status !== 'cancelled' && !o.is_archived);
    const effectiveShiftOrders = shiftOrders.length > 0 ? shiftOrders : todayOrders.filter((o) => o.status !== 'cancelled');

    const totalSales = effectiveShiftOrders.reduce((sum, o) => sum + o.total, 0);
    const cashSales = effectiveShiftOrders
      .filter((o) => o.payment_method === 'cod')
      .reduce((sum, o) => sum + o.total, 0);
    const digitalSales = effectiveShiftOrders
      .filter((o) => o.payment_method === 'instapay_wallet')
      .reduce((sum, o) => sum + o.total, 0);

    const expensesTotal = dailyExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    // Expected cash in drawer = Cash Orders - Cash Expenses (Digital payments do NOT enter physical drawer!)
    const systemExpectedCash = Math.max(0, cashSales - expensesTotal);
    const discrepancy = cashierReportedCash - systemExpectedCash;

    const report: ShiftReport = {
      id: `rep-${Date.now()}`,
      shift_number: `SHIFT-${new Date().toISOString().slice(5, 10).replace('-', '')}-${Math.floor(100 + Math.random() * 900)}`,
      cashier_name: cashierName,
      start_time: startOfToday.toISOString(),
      end_time: new Date().toISOString(),
      total_orders_count: effectiveShiftOrders.length,
      total_sales: totalSales,
      cash_sales: cashSales,
      digital_sales: digitalSales,
      expenses_total: expensesTotal,
      system_expected_cash: systemExpectedCash,
      cashier_reported_cash: cashierReportedCash,
      discrepancy,
      notes,
      created_at: new Date().toISOString(),
    };

    // Save shift report locally
    setShiftReports((prev) => [report, ...prev]);
    invalidateCache('shift_reports');

    // Save shift report to Supabase
    if (supabase) {
      try {
        const isUuid = currentUser?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentUser.id);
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
          console.warn('[StoreContext] Could not insert shift report into Supabase:', repErr);
        }
      } catch (err) {
        console.warn('[StoreContext] Exception inserting shift report into Supabase:', err);
      }
    }

    // 3. Soft-archive today's orders in Supabase (SET is_archived = true)
    if (supabase) {
      try {
        const { error: updateByDateErr } = await supabase
          .from('orders')
          .update({ is_archived: true })
          .gte('created_at', startOfTodayIso)
          .lte('created_at', endOfTodayIso);

        if (updateByDateErr) {
          console.warn('[StoreContext] Update orders is_archived by date error, falling back to IDs:', updateByDateErr);
          if (todayOrderIds.length > 0) {
            await supabase.from('orders').update({ is_archived: true }).in('id', todayOrderIds);
          }
        }
      } catch (err) {
        console.error('[StoreContext] Exception updating is_archived on Supabase orders:', err);
      }

      // 3b. Soft-archive today's shift expenses in Supabase (SET is_archived = true)
      try {
        const { error: expArchiveErr } = await supabase
          .from('expenses')
          .update({ is_archived: true })
          .gte('created_at', startOfTodayIso)
          .lte('created_at', endOfTodayIso)
          .or('is_archived.eq.false,is_archived.is.null');

        if (expArchiveErr && shiftExpenseIds.length > 0) {
          await supabase
            .from('expenses')
            .update({ is_archived: true })
            .in('id', shiftExpenseIds);
        }
      } catch (err) {
        console.error('[StoreContext] Exception updating is_archived on Supabase expenses:', err);
      }
    }

    // 4. Update local orders & expenses state: set is_archived = true for today's shift records
    setOrders((prev) =>
      prev.map((o) => {
        const d = new Date(o.created_at);
        if (d >= startOfToday && d <= endOfToday) {
          return { ...o, is_archived: true };
        }
        return o;
      })
    );
    invalidateCache('orders');

    setExpenses((prev) =>
      prev.map((exp) => {
        const d = new Date(exp.created_at);
        if ((d >= startOfToday && d <= endOfToday) || shiftExpenseIds.includes(exp.id)) {
          return { ...exp, is_archived: true };
        }
        return exp;
      })
    );
    invalidateCache('expenses');

    // 5. Update last shift reset timestamp
    const nowIso = new Date().toISOString();
    setLastShiftReset(nowIso);
    localStorage.setItem(STORAGE_KEYS.SHIFT_RESET_TIMESTAMP, nowIso);

    showToast(
      language === 'ar'
        ? `تم إنهاء الوردية وأرشفة طلبات ومصروفات اليوم بنجاح. الفارق: ${discrepancy >= 0 ? `+${discrepancy}` : discrepancy} ج.م`
        : `Shift ended & today's orders/expenses archived. Discrepancy: ${discrepancy >= 0 ? `+${discrepancy}` : discrepancy} EGP`,
      discrepancy === 0 ? 'success' : discrepancy > 0 ? 'info' : 'warning'
    );

    return report;
  };

  // 8. Owner: Export & Reset Monthly Data (Multi-Sheet .xlsx; Orders reset & Expenses archived)
  const exportAndResetMonthlyData = async (): Promise<{
    bestSeller: Product | null;
    totalOrders: number;
    totalSales: number;
    totalExpensesCount: number;
    totalExpensesAmount: number;
  }> => {
    const now = new Date();
    // 1. Current calendar month bounds for Orders (local midnight 1st of month to end of month 23:59:59.999)
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const startOfMonthIso = startOfMonth.toISOString();
    const endOfMonthIso = endOfMonth.toISOString();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // 2. Query current-month orders AND ALL non-archived expenses (across ALL dates) from Supabase
    let monthOrders: Order[] = [];
    let targetOrderIds: string[] = [];
    let monthItems: any[] = [];
    let allUnarchivedExpenses: Expense[] = [];
    let targetExpenseIds: string[] = [];
    let fetchedRemoteOrdersOk = false;
    let fetchedRemoteExpensesOk = false;

    if (supabase) {
      try {
        const { data: dbOrders, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .gte('created_at', startOfMonthIso)
          .lte('created_at', endOfMonthIso)
          .order('created_at', { ascending: false });

        if (ordErr) {
          throw new Error(`Failed loading orders for export: ${ordErr.message}`);
        }

        if (Array.isArray(dbOrders)) {
          fetchedRemoteOrdersOk = true;
          targetOrderIds = dbOrders.map((o) => o.id);
          if (targetOrderIds.length > 0) {
            const { data: dbItems, error: itemsErr } = await supabase
              .from('order_items')
              .select('*')
              .in('order_id', targetOrderIds);
            if (itemsErr) {
              throw new Error(`Failed loading order items for export: ${itemsErr.message}`);
            }
            monthItems = dbItems || [];
          }

          monthOrders = dbOrders.map((ord: any) => {
            const items = monthItems
              .filter((item) => item.order_id === ord.id)
              .map((item) => ({
                product_id: item.product_id || '',
                product_name_en: item.product_name_en,
                product_name_ar: item.product_name_ar,
                quantity: item.quantity,
                unit_price: Number(item.unit_price),
                total_price: Number(item.total_price),
                image: item.image,
                variant_id: item.variant_id || undefined,
                variant_label: item.variant_label || undefined,
              }));

            return {
              id: ord.id,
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
              amount_transferred: ord.amount_transferred ? Number(ord.amount_transferred) : undefined,
              items,
              subtotal: Number(ord.subtotal),
              delivery_fee: Number(ord.delivery_fee || 0),
              discount_total: Number(ord.discount_total || 0),
              total: Number(ord.total),
              status: ord.status,
              created_at: ord.created_at,
              shift_id: ord.shift_id || undefined,
              is_archived: Boolean(ord.is_archived),
            };
          });
        }

        // Fetch ALL non-archived expenses across ALL dates (including older accumulated rows)
        const { data: dbExpenses, error: expErr } = await supabase
          .from('expenses')
          .select('*')
          .or('is_archived.eq.false,is_archived.is.null')
          .order('created_at', { ascending: false });

        if (expErr) {
          throw new Error(`Failed loading expenses for export: ${expErr.message}`);
        }

        if (Array.isArray(dbExpenses)) {
          fetchedRemoteExpensesOk = true;
          allUnarchivedExpenses = dbExpenses.map(normalizeExpenseRow);
          targetExpenseIds = allUnarchivedExpenses.map((e) => e.id);
        }
      } catch (fetchErr: any) {
        console.error('[StoreContext] Export query failed before building Excel:', fetchErr);
        showToast(
          language === 'ar'
            ? `تعذر جلب البيانات للتصدير، لم يتم مسح أو أرشفة أي بيانات: ${fetchErr?.message || fetchErr}`
            : `Failed to fetch export data; nothing was reset: ${fetchErr?.message || fetchErr}`,
          'error'
        );
        throw fetchErr;
      }
    }

    // Offline / local fallback when Supabase client is not active
    if (!fetchedRemoteOrdersOk) {
      monthOrders = orders.filter((o) => {
        const d = new Date(o.created_at);
        return d >= startOfMonth && d <= endOfMonth;
      });
      targetOrderIds = monthOrders.map((o) => o.id);
      monthItems = monthOrders.flatMap((o) =>
        o.items.map((i) => ({
          ...i,
          order_id: o.id,
          order_number: o.order_number,
          order_date: o.created_at,
        }))
      );
    } else {
      const orderMap = new Map(monthOrders.map((o) => [o.id, { number: o.order_number, date: o.created_at }]));
      monthItems = monthItems.map((item) => ({
        ...item,
        order_number: orderMap.get(item.order_id)?.number || item.order_id,
        order_date: orderMap.get(item.order_id)?.date || '',
      }));
    }

    if (!fetchedRemoteExpensesOk) {
      allUnarchivedExpenses = expenses.filter((e) => !e.is_archived);
      targetExpenseIds = allUnarchivedExpenses.map((e) => e.id);
    }

    // 3. Compute best seller & financial metrics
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
          productSalesMap[item.product_id].revenue += item.total_price;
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

    const totalSales = monthOrders.reduce((sum, o) => sum + (o.status !== 'cancelled' ? o.total : 0), 0);
    const totalExpensesAmount = allUnarchivedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const monthShifts = shiftReports.filter((sr) => {
      const d = new Date(sr.created_at || sr.end_time);
      return d >= startOfMonth && d <= endOfMonth;
    });

    // 4. Build Multi-Sheet Excel (.xlsx) and trigger download FIRST before resetting anything
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: Orders
      const ordersSheetData = monthOrders.map((o) => ({
        'Order #': o.order_number,
        'Date & Time': new Date(o.created_at).toLocaleString(),
        'Staff / Cashier': o.staff_name || 'N/A',
        'Type': o.order_type,
        'Customer Name': o.customer_name,
        'Customer Phone': o.customer_phone,
        'Table / Address': o.table_number ? `Table #${o.table_number}` : (o.delivery_address || 'Pickup'),
        'Payment Method': o.payment_method === 'cod' ? 'Cash on Delivery' : 'InstaPay / Wallet',
        'Sender Phone': o.transfer_from_phone || '',
        'Transferred Amount': o.amount_transferred || '',
        'Subtotal (EGP)': o.subtotal,
        'Delivery Fee (EGP)': o.delivery_fee,
        'Discount (EGP)': o.discount_total,
        'Total (EGP)': o.total,
        'Status': o.status,
        'Archived by Cashier': o.is_archived ? 'Yes' : 'No',
        'Notes': o.notes || '',
      }));
      const ordersWs = XLSX.utils.json_to_sheet(
        ordersSheetData.length > 0 ? ordersSheetData : [{ Message: 'No orders recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, ordersWs, 'Orders');

      // Sheet 2: Order Items
      const itemsSheetData = monthItems.map((item) => {
        let addonsStr = 'None';
        if (Array.isArray(item.selected_addons) && item.selected_addons.length > 0) {
          addonsStr = item.selected_addons.map((a: any) => `${a.name_en || a.name || ''} (+${a.price} EGP)`).join(', ');
        } else if (typeof item.selected_addons === 'string') {
          try {
            const parsed = JSON.parse(item.selected_addons);
            if (Array.isArray(parsed) && parsed.length > 0) {
              addonsStr = parsed.map((a: any) => `${a.name_en || a.name || ''} (+${a.price} EGP)`).join(', ');
            }
          } catch {}
        }

        const ord = monthOrders.find((o) => o.id === item.order_id);

        return {
          'Order #': item.order_number || ord?.order_number || '',
          'Order Date': item.order_date ? new Date(item.order_date).toLocaleString() : (ord ? new Date(ord.created_at).toLocaleString() : ''),
          'Product Name (EN)': item.product_name_en,
          'Product Name (AR)': item.product_name_ar,
          'Variant / Size': item.variant_label || '',
          'Quantity': item.quantity,
          'Base Unit Price (EGP)': (Number(item.unit_price) - (Number(item.addon_total) || 0)),
          'Add-ons Selected': addonsStr,
          'Add-ons Extra Cost (EGP)': Number(item.addon_total) || 0,
          'Final Unit Price (EGP)': Number(item.unit_price),
          'Total Price (EGP)': Number(item.total_price),
        };
      });
      const itemsWs = XLSX.utils.json_to_sheet(
        itemsSheetData.length > 0 ? itemsSheetData : [{ Message: 'No items recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, itemsWs, 'Order Items');

      // Sheet 3: Shifts Audit
      const shiftsSheetData = monthShifts.map((sr) => ({
        'Shift #': sr.shift_number,
        'Cashier Name': sr.cashier_name,
        'Start Time': new Date(sr.start_time).toLocaleString(),
        'End Time': new Date(sr.end_time).toLocaleString(),
        'Orders Count': sr.total_orders_count,
        'Total Sales (EGP)': sr.total_sales,
        'Cash Sales (EGP)': sr.cash_sales,
        'Digital Sales (EGP)': sr.digital_sales,
        'Expenses Total (EGP)': sr.expenses_total,
        'System Expected Cash (EGP)': sr.system_expected_cash,
        'Cashier Reported Cash (EGP)': sr.cashier_reported_cash,
        'Discrepancy (EGP)': sr.discrepancy,
        'Notes': sr.notes || '',
      }));
      const shiftsWs = XLSX.utils.json_to_sheet(
        shiftsSheetData.length > 0 ? shiftsSheetData : [{ Message: 'No shifts recorded for this month' }]
      );
      XLSX.utils.book_append_sheet(wb, shiftsWs, 'Shifts Audit');

      // Sheet 4: Expenses (المصروفات) — ALL non-archived expenses across all dates
      const expensesSheetData = allUnarchivedExpenses.map((exp) => {
        const d = new Date(exp.created_at);
        return {
          'التاريخ': d.toLocaleDateString('ar-EG'),
          'الوقت': d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
          'البيان / الوصف': exp.title,
          'المبلغ (ج.م)': Number(exp.amount) || 0,
          'التصنيف': exp.category,
          'الكاشير / الموظف': exp.staff_name || exp.cashier_name || 'غير منسوب',
          'ملاحظات': exp.notes || '',
          'مؤرشف': exp.is_archived ? 'نعم' : 'لا',
        };
      });
      const expensesWs = XLSX.utils.json_to_sheet(
        expensesSheetData.length > 0 ? expensesSheetData : [{ 'ملاحظة': 'لا توجد مصروفات غير مؤرشفة' }]
      );
      XLSX.utils.book_append_sheet(wb, expensesWs, 'المصروفات');

      // 5. Generate & trigger download of .xlsx file
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      if (!wbout || (wbout as ArrayBuffer).byteLength === 0) {
        throw new Error('Generated Excel buffer is empty');
      }
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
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
      console.error('[StoreContext] Excel export failed before reset:', exportErr);
      showToast(
        language === 'ar'
          ? `فشل تصدير ملف الإكسيل، لم يتم مسح أو أرشفة أي بيانات: ${exportErr?.message || exportErr}`
          : `Excel export failed; no data was reset or archived: ${exportErr?.message || exportErr}`,
        'error'
      );
      throw exportErr;
    }

    // 6. ONLY AFTER Excel build & download succeeded:
    //    - Reset current-month orders as currently designed
    //    - Archive ALL non-archived expenses (SET is_archived = true; keep rows in DB)
    if (supabase) {
      try {
        console.info(`[StoreContext] Resetting orders for ${monthStr} and archiving all non-archived expenses...`);

        // Delete current-month order_items first if IDs exist
        if (targetOrderIds.length > 0) {
          const { error: itemsDelErr } = await supabase
            .from('order_items')
            .delete()
            .in('order_id', targetOrderIds);
          if (itemsDelErr) {
            throw itemsDelErr;
          }
        }

        // Delete current-month orders by IDs or date range
        if (targetOrderIds.length > 0) {
          const { error: ordersDelErr } = await supabase
            .from('orders')
            .delete()
            .in('id', targetOrderIds);
          if (ordersDelErr) {
            throw ordersDelErr;
          }
        } else {
          const { error: ordersDelRangeErr } = await supabase
            .from('orders')
            .delete()
            .gte('created_at', startOfMonthIso)
            .lte('created_at', endOfMonthIso);
          if (ordersDelRangeErr) {
            throw ordersDelRangeErr;
          }
        }

        // Archive ALL non-archived expenses (rows remain in Supabase with is_archived = true)
        if (targetExpenseIds.length > 0) {
          const { error: expensesArchErr } = await supabase
            .from('expenses')
            .update({ is_archived: true })
            .in('id', targetExpenseIds);
          if (expensesArchErr) {
            throw expensesArchErr;
          }
        }

        const { error: expensesSweepErr } = await supabase
          .from('expenses')
          .update({ is_archived: true })
          .or('is_archived.eq.false,is_archived.is.null');
        if (expensesSweepErr) {
          throw expensesSweepErr;
        }

        console.info('[StoreContext] Monthly orders reset and all active expenses archived in Supabase.');
      } catch (err: any) {
        console.error('[StoreContext] Failed resetting monthly orders or archiving expenses in Supabase:', err);
        showToast(
          language === 'ar'
            ? `تم تنزيل الإكسيل، ولكن تعذر إكمال التحديث في قاعدة البيانات: ${err.message || err}`
            : `Excel downloaded, but database reset/archiving failed: ${err.message || err}`,
          'error'
        );
        throw err;
      }
    }

    // 7. Update local state: remove deleted month orders, mark all expenses as archived
    setOrders((prev) =>
      prev.filter((o) => {
        const d = new Date(o.created_at);
        return !(d >= startOfMonth && d <= endOfMonth);
      })
    );
    invalidateCache('orders');

    setExpenses((prev) => prev.map((e) => ({ ...e, is_archived: true })));
    invalidateCache('expenses');

    showToast(
      language === 'ar'
        ? `تم تنزيل الإكسيل وحذف ${monthOrders.length} طلب وأرشفة ${allUnarchivedExpenses.length} مصروف بنجاح`
        : `Excel downloaded: ${monthOrders.length} orders reset & ${allUnarchivedExpenses.length} expenses archived`,
      'success'
    );

    return {
      bestSeller,
      totalOrders: monthOrders.length,
      totalSales,
      totalExpensesCount: allUnarchivedExpenses.length,
      totalExpensesAmount,
    };
  };

  // 8b. Owner: Export & Reset Shift Reports (.xlsx & Permanent Database Deletion)
  const exportAndResetShiftReports = async (): Promise<{
    totalShifts: number;
    totalSales: number;
  }> => {
    let allShifts: ShiftReport[] = [];
    let targetShiftIds: string[] = [];

    // 1. Query ALL rows from Supabase shift_reports
    if (supabase) {
      try {
        const { data: dbShifts, error: shiftErr } = await supabase
          .from('shift_reports')
          .select('*')
          .order('created_at', { ascending: false });

        if (!shiftErr && Array.isArray(dbShifts)) {
          allShifts = dbShifts as ShiftReport[];
          targetShiftIds = allShifts.map((s) => s.id);
        } else if (shiftErr) {
          console.warn('[StoreContext] Failed fetching shift_reports from Supabase:', shiftErr);
        }
      } catch (err) {
        console.warn('[StoreContext] Exception fetching shift_reports for export:', err);
      }
    }

    // Fallback if offline or empty remote but local exists
    if (allShifts.length === 0 && shiftReports.length > 0) {
      allShifts = [...shiftReports];
      targetShiftIds = allShifts.map((s) => s.id);
    }

    const totalShifts = allShifts.length;
    const totalSales = allShifts.reduce((sum, s) => sum + (Number(s.total_sales) || 0), 0);

    if (totalShifts === 0) {
      showToast(
        language === 'ar' ? 'لا توجد تقارير ورديات لتصديرها' : 'No shift reports available to export',
        'info'
      );
      return { totalShifts: 0, totalSales: 0 };
    }

    // 2. Generate Excel (.xlsx) file using SheetJS
    const wb = XLSX.utils.book_new();

    const shiftsSheetData = allShifts.map((sr) => ({
      'Shift #': sr.shift_number,
      'Cashier Name': sr.cashier_name,
      'Start Time': sr.start_time ? new Date(sr.start_time).toLocaleString() : '',
      'End Time': sr.end_time ? new Date(sr.end_time).toLocaleString() : '',
      'Orders Count': sr.total_orders_count ?? 0,
      'Total Sales (EGP)': Number(sr.total_sales) || 0,
      'Cash Sales (EGP)': Number(sr.cash_sales) || 0,
      'Digital Sales (EGP)': Number(sr.digital_sales) || 0,
      'Expenses Total (EGP)': Number(sr.expenses_total) || 0,
      'System Expected Cash (EGP)': Number(sr.system_expected_cash) || 0,
      'Cashier Reported Cash (EGP)': Number(sr.cashier_reported_cash) || 0,
      'Discrepancy (EGP)': Number(sr.discrepancy) || 0,
      'Notes': sr.notes || '',
      'Created At': sr.created_at ? new Date(sr.created_at).toLocaleString() : '',
    }));

    const shiftsWs = XLSX.utils.json_to_sheet(shiftsSheetData);
    XLSX.utils.book_append_sheet(wb, shiftsWs, 'Shift Reports');

    // 3. Trigger download of .xlsx file
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `Chocolate_House_Shift_Reports_Export_${dateStr}.xlsx`;

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    // 4. ONLY AFTER download is triggered: PERMANENTLY DELETE shift_reports from Supabase
    if (supabase) {
      try {
        console.info(`[StoreContext] 🗑️ Permanently deleting ${targetShiftIds.length} shift reports from Supabase...`);
        if (targetShiftIds.length > 0) {
          const { error: delErr } = await supabase
            .from('shift_reports')
            .delete()
            .in('id', targetShiftIds);

          if (delErr) {
            console.error('[StoreContext] Supabase delete shift_reports error:', delErr);
            throw delErr;
          }
        } else {
          const { error: delAllErr } = await supabase
            .from('shift_reports')
            .delete()
            .gte('created_at', '1970-01-01T00:00:00Z');
          if (delAllErr) {
            console.error('[StoreContext] Supabase delete all shift_reports error:', delAllErr);
          }
        }
        console.info('[StoreContext] ✅ Shift reports permanently deleted from Supabase.');
      } catch (err: any) {
        console.error('[StoreContext] Failed deleting shift reports from Supabase:', err);
        showToast(
          language === 'ar'
            ? `تنبيه: تم تنزيل الملف، ولكن تعذر حذف تقارير الورديات من السحابة: ${err.message || err}`
            : `Warning: Excel file downloaded, but could not delete shift reports from cloud: ${err.message || err}`,
          'warning'
        );
      }
    }

    // 5. Update local state & invalidate cache so table becomes empty in real time
    setShiftReports([]);
    localStorage.setItem(STORAGE_KEYS.SHIFTS, JSON.stringify([]));
    invalidateCache('shift_reports');

    showToast(
      language === 'ar'
        ? `تم تنزيل ملف الإكسيل وحذف ${totalShifts} تقرير وردية بنجاح من قاعدة البيانات`
        : `Excel file downloaded and ${totalShifts} shift reports permanently deleted from database`,
      'success'
    );

    return { totalShifts, totalSales };
  };

  // 9. Auth State & Real Supabase Session Management
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(Boolean(supabase));

  // Helper to map Supabase User to UserProfile strictly reading public.profiles
  const resolveUserProfile = async (user: any): Promise<UserProfile | null> => {
    let role: UserRole | null = null;
    let name = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Staff';

    if (supabase) {
      try {
        // 1. Direct lookup by user UUID in public.profiles table
        const { data: profile, error: profileErr } = await supabase
          .from('profiles')
          .select('id, email, full_name, role')
          .eq('id', user.id)
          .maybeSingle();

        if (profile?.role && (profile.role === 'owner' || profile.role === 'cashier')) {
          role = profile.role as UserRole;
          name = profile.full_name || name;
          console.info(`[StoreContext] 👤 Resolved verified role "${role}" from public.profiles for ${user.email}`);
        } else {
          // 2. Lookup by email in public.profiles if UUID didn't match
          const { data: profileByEmail, error: emailErr } = await supabase
            .from('profiles')
            .select('id, email, full_name, role')
            .eq('email', user.email)
            .maybeSingle();

          if (profileByEmail?.role && (profileByEmail.role === 'owner' || profileByEmail.role === 'cashier')) {
            role = profileByEmail.role as UserRole;
            name = profileByEmail.full_name || name;
            console.info(`[StoreContext] 👤 Resolved verified role "${role}" via email in public.profiles for ${user.email}`);
          } else if (profileErr || emailErr) {
            console.warn('[StoreContext] Could not find authorized role in public.profiles:', profileErr || emailErr);
          }
        }
      } catch (err) {
        console.warn('[StoreContext] Exception resolving profile from public.profiles:', err);
      }
    }

    // STRICT ZERO-TRUST RULE: If user has NO valid matching row in public.profiles with an explicit role, DENY access completely
    if (!role) {
      console.warn(`[StoreContext] ⛔ Access Denied: User ${user.email} (${user.id}) has no valid role in public.profiles`);
      return null;
    }

    const profile: UserProfile = {
      id: user.id,
      email: user.email || '',
      role,
      name,
    };

    return profile;
  };

  // Sync Supabase Auth session on mount and listen to changes
  useEffect(() => {
    if (!supabase) {
      setIsAuthLoading(false);
      return;
    }

    let mounted = true;

    // Check existing active Supabase session
    supabase.auth
      .getSession()
      .then(async ({ data: { session }, error }) => {
        if (!mounted) return;
        if (session?.user && !error) {
          try {
            const profile = await resolveUserProfile(session.user);
            if (profile) {
              if (mounted) {
                setCurrentUser(profile);
                localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(profile));
              }
            } else {
              // Unregistered user with no profile row - sign them out immediately
              await supabase.auth.signOut();
              if (mounted) {
                setCurrentUser(null);
                localStorage.removeItem(STORAGE_KEYS.USER);
              }
            }
          } catch (e) {
            console.warn('[StoreContext] Failed to resolve user profile:', e);
            if (mounted) {
              setCurrentUser(null);
              localStorage.removeItem(STORAGE_KEYS.USER);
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
          setCurrentUser(null);
          setIsAuthLoading(false);
        }
      });

    // Real-time auth state updates (e.g. login, logout, token refresh)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        try {
          const profile = await resolveUserProfile(session.user);
          if (profile) {
            if (mounted) {
              setCurrentUser(profile);
              localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(profile));
            }
          } else {
            // Unauthorized user without an explicit role row - reject and sign out
            await supabase.auth.signOut();
            if (mounted) {
              setCurrentUser(null);
              localStorage.removeItem(STORAGE_KEYS.USER);
            }
          }
        } catch (e) {
          console.warn('[StoreContext] onAuthStateChange profile resolution error:', e);
          if (mounted) {
            setCurrentUser(null);
            localStorage.removeItem(STORAGE_KEYS.USER);
          }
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
    name?: string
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
        const profile = await resolveUserProfile(data.user);

        // Zero-trust check: User MUST have a matching row in public.profiles with role 'owner' or 'cashier'
        if (!profile) {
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

        // Enforce role authorization:
        // 1. If logging into Owner portal, user must have 'owner' role in public.profiles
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

        // 2. If logging into Cashier portal, user must have 'cashier' OR 'owner' role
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
        refetchShiftReports,
        exportAndResetShiftReports,
        exportAndResetMonthlyData,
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
