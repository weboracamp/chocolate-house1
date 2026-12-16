import React, { useState, useEffect, useRef } from 'react';
import {
  useStore,
  MonthlyArchiveRetryError,
  MonthlyExportSummary,
} from '../context/StoreContext';
import { Logo } from './Logo';
import { Product, CategoryType, OrderStatus, ProductVariantOption, VariantPriceMode } from '../types';
import {
  getProductVariants,
  hasProductVariants,
  resolveVariantPrice,
  getVariantLabel,
  buildVariantPreset,
  isColdDrinkCategory,
  isWaffleOrPancakeCategory,
} from '../utils/productVariants';
import { OWNER_CATEGORY_OPTIONS } from '../config/menuStructure';
import { SUPABASE_SQL_SCHEMA } from '../lib/supabaseSchema';
import { supabase } from '../lib/supabase';
import {
  roundMoney,
  parseValidAmount,
  MAX_MONEY_AMOUNT,
  isSameCairoDay,
  isSameCairoMonth,
  isSameCairoYear,
  sanitizeTelHref,
  sanitizeWhatsAppDigits,
  sanitizeMailtoHref,
} from '../utils/appHelpers';
import {
  TrendingUp,
  CreditCard,
  Banknote,
  DollarSign,
  AlertTriangle,
  Download,
  Plus,
  Edit2,
  Trash2,
  Search,
  LogOut,
  Sparkles,
  Award,
  Copy,
  Check,
  Printer,
  Receipt,
  Calendar,
  ExternalLink,
  Package,
  Layers,
  Mail,
  Users,
  MessageSquare,
  PhoneCall,
  Phone,
  Database,
  Loader2,
  RefreshCw,
  UserCheck,
  UserPlus,
  CheckCircle2,
  Globe,
  UploadCloud,
  Image as ImageIcon,
  Camera,
  X,
  Link2,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

export const OwnerDashboard: React.FC = () => {
  const {
    language,
    t,
    products,
    lowStockProducts,
    addProduct,
    updateProduct,
    deleteProduct,
    orders,
    expenses,
    shiftReports,
    loadOwnerPeriodData,
    getMonthlyExportPreview,
    exportAndResetMonthlyData,
    retryMonthlyArchive,
    refetchShiftReports,
    exportAndResetShiftReports,
    updateOrderStatus,
    setActiveReceiptOrder,
    currentUser,
    logout,
    setActiveView,
    showToast,
    contactMessages,
    deleteContactMessage,
    updateContactMessageStatus,
    newsletterSubscribers,
    deleteNewsletterSubscriber,
    cashierStaffList,
    addCashierStaff,
    toggleCashierStaff,
  } = useStore();

  // Tab navigation
  const [activeTab, setActiveTab] = useState<
    'orders' | 'inventory' | 'financials' | 'shifts' | 'inquiries' | 'subscribers' | 'staff'
  >('orders');

  // Period filtering for orders ('daily' | 'monthly' | 'yearly')
  const [periodFilter, setPeriodFilter] = useState<'daily' | 'monthly' | 'yearly'>('monthly');
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inquirySearch, setInquirySearch] = useState('');
  const [subscriberSearch, setSubscriberSearch] = useState('');

  // Staff Team Management State
  const [newOwnerStaffName, setNewOwnerStaffName] = useState('');
  const [isAddingOwnerStaff, setIsAddingOwnerStaff] = useState(false);

  // Product Modal State (Add / Edit)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [formNameEn, setFormNameEn] = useState('');
  const [formNameAr, setFormNameAr] = useState('');
  const [formDescEn, setFormDescEn] = useState('');
  const [formDescAr, setFormDescAr] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formDiscountPrice, setFormDiscountPrice] = useState('');
  const [formCategory, setFormCategory] = useState<CategoryType>('Molten Cake');
  const [formStock, setFormStock] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formIsBestSeller, setFormIsBestSeller] = useState(false);
  const [formHasVariants, setFormHasVariants] = useState(false);
  const [formVariants, setFormVariants] = useState<ProductVariantOption[]>([]);
  const [variantFormError, setVariantFormError] = useState<string | null>(null);

  // Direct Product Image Upload State (Supabase Storage)
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Export Monthly Orders Modal Confirmation
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportedSummary, setExportedSummary] = useState<MonthlyExportSummary | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [pendingMonthlyArchiveRetry, setPendingMonthlyArchiveRetry] = useState<{
    cutoffIso: string;
    summary: MonthlyExportSummary;
    errorMessage: string;
  } | null>(null);
  const [exportPreview, setExportPreview] = useState<{
    totalOrders: number;
    totalRevenue: number;
    totalExpensesCount: number;
    totalExpensesAmount: number;
  } | null>(null);
  const [isLoadingExportPreview, setIsLoadingExportPreview] = useState(false);
  const [exportPreviewError, setExportPreviewError] = useState<string | null>(null);

  // Export Shift Reports Modal Confirmation
  const [isExportShiftsModalOpen, setIsExportShiftsModalOpen] = useState(false);
  const [exportedShiftsSummary, setExportedShiftsSummary] = useState<any>(null);
  const [isExportingShifts, setIsExportingShifts] = useState(false);
  const [copiedEmails, setCopiedEmails] = useState(false);

  // Selected message for detail view
  const [selectedMessage, setSelectedMessage] = useState<any | null>(null);

  // Supabase SQL Modal State
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const localPreviewUrlRef = useRef<string | null>(null);
  const copiedEmailsTimerRef = useRef<number | null>(null);

  const revokeLocalPreview = () => {
    if (localPreviewUrlRef.current) {
      URL.revokeObjectURL(localPreviewUrlRef.current);
      localPreviewUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeLocalPreview();
      if (copiedEmailsTimerRef.current !== null) {
        window.clearTimeout(copiedEmailsTimerRef.current);
      }
    };
  }, []);

  // Load DB-filtered & .range()-paginated data whenever Owner switches periodFilter
  useEffect(() => {
    void loadOwnerPeriodData(periodFilter);
  }, [periodFilter, loadOwnerPeriodData]);

  // Exclude monthly-archived orders from active dashboard tabs & metrics (rows remain intact in DB)
  const activeOrders = orders.filter((o) => !o.is_monthly_archived);

  // Filter orders by period using Africa/Cairo calendar boundaries
  const now = new Date();
  const filteredOrders = activeOrders.filter((order) => {
    if (order.is_archived && periodFilter === 'daily') return false;

    if (periodFilter === 'daily') {
      return isSameCairoDay(order.created_at, now);
    } else if (periodFilter === 'monthly') {
      return isSameCairoMonth(order.created_at, now);
    } else {
      return isSameCairoYear(order.created_at, now);
    }
  }).filter((order) => {
    if (selectedStaffFilter !== 'all') {
      if (selectedStaffFilter === '__online__') {
        if (order.staff_name) return false;
      } else {
        if (order.staff_name !== selectedStaffFilter) return false;
      }
    }

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      order.order_number.toLowerCase().includes(q) ||
      order.customer_name.toLowerCase().includes(q) ||
      order.customer_phone.includes(q) ||
      (order.staff_name && order.staff_name.toLowerCase().includes(q))
    );
  });

  // Current Month orders & expenses specifically for export and archive calculations
  const currentMonthOrders = activeOrders.filter((o) => isSameCairoMonth(o.created_at, now));
  const currentMonthRevenue = roundMoney(
    currentMonthOrders.reduce((sum, o) => sum + (o.status !== 'cancelled' ? o.total : 0), 0)
  );

  // Active unarchived expenses (all dates) for Export & Archive preview
  const activeUnarchivedExpenses = expenses.filter((e) => !e.is_archived);
  const activeUnarchivedExpensesAmount = roundMoney(
    activeUnarchivedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );

  // Filter operational expenses by BOTH periodFilter AND selectedStaffFilter (always excluding archived expenses)
  const filteredExpenses = expenses.filter((exp) => {
    if (exp.is_archived) return false;

    const matchesPeriod =
      periodFilter === 'daily'
        ? isSameCairoDay(exp.created_at, now)
        : periodFilter === 'monthly'
        ? isSameCairoMonth(exp.created_at, now)
        : isSameCairoYear(exp.created_at, now);

    if (!matchesPeriod) return false;

    if (selectedStaffFilter !== 'all') {
      if (selectedStaffFilter === '__online__') {
        return false; // Online orders do not generate cash drawer expenses
      }
      return exp.staff_name === selectedStaffFilter;
    }

    return true;
  });

  // Financial Calculations
  const nonCancelledOrders = filteredOrders.filter((o) => o.status !== 'cancelled');
  const totalRevenue = roundMoney(nonCancelledOrders.reduce((sum, o) => sum + o.total, 0));

  const totalDigitalSales = roundMoney(
    nonCancelledOrders
      .filter((o) => o.payment_method === 'instapay_wallet')
      .reduce((sum, o) => sum + o.total, 0)
  );

  const totalCashSales = roundMoney(
    nonCancelledOrders
      .filter((o) => o.payment_method === 'cod')
      .reduce((sum, o) => sum + o.total, 0)
  );

  const totalExpensesAmount = roundMoney(
    filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const netProfit = roundMoney(Math.max(0, totalRevenue - totalExpensesAmount));

  // Best seller calculation
  const productCountMap: Record<string, { product: Product; qty: number }> = {};
  activeOrders.forEach((o) => {
    if (o.status === 'cancelled') return;
    o.items.forEach((item) => {
      const p = products.find((prod) => prod.id === item.product_id);
      if (p) {
        if (!productCountMap[p.id]) productCountMap[p.id] = { product: p, qty: 0 };
        productCountMap[p.id].qty += item.quantity;
      }
    });
  });

  const bestSellerItem = Object.values(productCountMap).sort((a, b) => b.qty - a.qty)[0];

  const handleOpenAddProduct = () => {
    revokeLocalPreview();
    setEditingProduct(null);
    setFormNameEn('');
    setFormNameAr('');
    setFormDescEn('');
    setFormDescAr('');
    setFormPrice('');
    setFormDiscountPrice('');
    setFormCategory('Molten Cake');
    setFormStock('20');
    setFormImage('');
    setFormIsBestSeller(false);
    setFormHasVariants(false);
    setFormVariants([]);
    setVariantFormError(null);
    setUploadError(null);
    setShowUrlInput(false);
    setIsUploadingImage(false);
    setIsProductModalOpen(true);
  };

  const handleOpenEditProduct = (p: Product) => {
    revokeLocalPreview();
    setEditingProduct(p);
    setFormNameEn(p.name_en);
    setFormNameAr(p.name_ar);
    setFormDescEn(p.description_en);
    setFormDescAr(p.description_ar);
    setFormPrice(p.price.toString());
    setFormDiscountPrice(p.discount_price ? p.discount_price.toString() : '');
    setFormCategory(p.category);
    setFormStock(Math.max(0, Number(p.stock) || 0).toString());
    setFormImage(p.image);
    setFormIsBestSeller(Boolean(p.is_best_seller));
    const existingVariants = getProductVariants(p);
    setFormHasVariants(existingVariants.length > 0);
    setFormVariants(existingVariants.map((v, idx) => ({ ...v, sort_order: idx })));
    setVariantFormError(null);
    setUploadError(null);
    setShowUrlInput(false);
    setIsUploadingImage(false);
    setIsProductModalOpen(true);
  };

  const handleProductImageUpload = async (file: File) => {
    setUploadError(null);

    // 1. Validation: Image file types only
    if (!file.type.startsWith('image/')) {
      setUploadError(
        language === 'ar'
          ? 'يرجى اختيار ملف صورة صالح (JPEG, PNG, WEBP, GIF).'
          : 'Please select a valid image file (JPEG, PNG, WEBP, GIF).'
      );
      return;
    }

    // 2. Validation: Max size 5MB
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setUploadError(
        language === 'ar'
          ? 'حجم الصورة يتجاوز الحد الأقصى المسموح (5 ميجابايت). يرجى اختيار صورة أصغر.'
          : 'Image size exceeds the maximum limit (5MB). Please choose a smaller image.'
      );
      return;
    }

    // 3. Immediate local preview thumbnail (revoke any previous blob URL first)
    revokeLocalPreview();
    const localPreviewUrl = URL.createObjectURL(file);
    localPreviewUrlRef.current = localPreviewUrl;
    setFormImage(localPreviewUrl);

    // 4. Send file directly to Supabase Storage bucket 'product-images'
    if (!supabase) {
      setUploadError(
        language === 'ar'
          ? 'خدمة Supabase غير متصلة حالياً. يمكنك استخدام خيار إدخال رابط خارجي كبديل.'
          : 'Supabase client is not connected. You can paste an external image URL as a fallback.'
      );
      return;
    }

    setIsUploadingImage(true);
    try {
      const BUCKET_NAME = 'product-images';

      // Auto-create bucket if missing
      try {
        await supabase.storage.createBucket(BUCKET_NAME, { public: true });
      } catch (bucketErr) {
        console.warn('[OwnerDashboard] createBucket skipped:', bucketErr);
      }

      const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const cleanFileName = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
      const filePath = `products/${cleanFileName}`;

      const { error: uploadErr } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadErr) {
        console.error('Supabase image upload error:', uploadErr);
        setUploadError(
          language === 'ar'
            ? `فشل رفع الصورة إلى Supabase: ${uploadErr.message || 'خطأ غير متوقع'}. يمكنك تجربة صورة أخرى أو استخدام خيار الرابط البديل.`
            : `Image upload to Supabase failed: ${uploadErr.message || 'Unexpected error'}. You can try another image or use the URL fallback.`
        );
        return;
      }

      // 5. Get and store public URL in product's image field
      const { data: publicUrlData } = supabase.storage
        .from(BUCKET_NAME)
        .getPublicUrl(filePath);

      if (publicUrlData?.publicUrl) {
        revokeLocalPreview();
        setFormImage(publicUrlData.publicUrl);
      }
    } catch (err: any) {
      console.error('Exception during product image upload:', err);
      setUploadError(
        language === 'ar'
          ? `حدث خطأ أثناء رفع الصورة: ${err?.message || 'يرجى المحاولة مرة أخرى'}`
          : `An error occurred while uploading image: ${err?.message || 'Please try again'}`
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const [isSavingProduct, setIsSavingProduct] = useState(false);

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setVariantFormError(null);

    const parsedPrice = parseValidAmount(formPrice, { min: 0, max: MAX_MONEY_AMOUNT });
    const parsedStock = parseValidAmount(formStock, { min: 0, max: MAX_MONEY_AMOUNT, round: false });
    const parsedDiscount = formDiscountPrice.trim()
      ? parseValidAmount(formDiscountPrice, { min: 0, max: MAX_MONEY_AMOUNT })
      : null;

    if (
      !formNameEn.trim() ||
      !formNameAr.trim() ||
      !parsedPrice.ok ||
      !parsedStock.ok ||
      !Number.isInteger(parsedStock.value)
    ) {
      showToast(
        language === 'ar'
          ? 'يرجى التحقق من صحة الاسم والسعر والمخزون'
          : 'Please enter valid name, price, and stock values',
        'warning'
      );
      return;
    }

    const price = parsedPrice.value;
    const stock = parsedStock.value;
    const discountPrice = parsedDiscount && parsedDiscount.ok ? parsedDiscount.value : undefined;

    if (
      (parsedDiscount && !parsedDiscount.ok) ||
      (discountPrice !== undefined && discountPrice >= price)
    ) {
      showToast(
        language === 'ar'
          ? 'سعر الخصم يجب أن يكون أقل من السعر الأصلي وغير سالب'
          : 'Discount price must be non-negative and less than regular price',
        'warning'
      );
      return;
    }

    let cleanedVariants: ProductVariantOption[] = [];
    if (formHasVariants) {
      if (formVariants.length === 0) {
        setVariantFormError(
          language === 'ar'
            ? 'أضف خياراً واحداً على الأقل أو عطّل نظام الخيارات'
            : 'Add at least one variant option or disable variants'
        );
        return;
      }

      for (let i = 0; i < formVariants.length; i++) {
        const v = formVariants[i];
        const labelAr = (v.label_ar || '').trim();
        const labelEn = (v.label_en || '').trim();
        if (!labelAr && !labelEn) {
          setVariantFormError(
            language === 'ar'
              ? `يرجى إدخال اسم الخيار رقم ${i + 1}`
              : `Please enter a label for option #${i + 1}`
          );
          return;
        }
        const mode: VariantPriceMode = v.price_mode === 'absolute' ? 'absolute' : 'delta';
        const rawVal = mode === 'absolute' ? v.price : (v.price_delta ?? 0);
        const parsedVal = parseValidAmount(rawVal, { min: 0, max: MAX_MONEY_AMOUNT });
        if (!parsedVal.ok) {
          setVariantFormError(
            language === 'ar'
              ? `قيمة السعر للخيار رقم ${i + 1} غير صالحة (0 - 100000)`
              : `Invalid price value for option #${i + 1} (must be 0 - 100000)`
          );
          return;
        }
        const val = parsedVal.value;
        cleanedVariants.push({
          id: (v.id || `var-${i + 1}`).trim(),
          label_ar: labelAr || labelEn,
          label_en: labelEn || labelAr,
          price_mode: mode,
          price_delta: mode === 'delta' ? val : undefined,
          price: mode === 'absolute' ? val : undefined,
          sort_order: i,
        });
      }
    }

    setIsSavingProduct(true);
    let success = false;
    try {
      const productPayload = {
        name_en: formNameEn.trim(),
        name_ar: formNameAr.trim(),
        description_en: formDescEn.trim(),
        description_ar: formDescAr.trim(),
        price,
        discount_price: discountPrice && discountPrice < price ? discountPrice : undefined,
        category: formCategory,
        stock,
        image:
          formImage.trim() ||
          'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80',
        is_best_seller: formIsBestSeller,
        has_variants: formHasVariants,
        variant_options: cleanedVariants,
        // Clear legacy dual-size fields so unified variants stay single source of truth
        has_multiple_sizes: false,
        has_sizes: false,
        price_small: undefined,
        price_large: undefined,
        size_label_small: undefined,
        size_label_large: undefined,
        size_type: undefined,
      };

      if (editingProduct) {
        success = await updateProduct(editingProduct.id, productPayload);
      } else {
        success = await addProduct(productPayload);
      }
    } catch (err) {
      console.error('Save product error:', err);
    } finally {
      setIsSavingProduct(false);
    }

    if (success) {
      setIsProductModalOpen(false);
    }
  };

  const handleExecuteExportAndReset = async () => {
    setIsExporting(true);
    setPendingMonthlyArchiveRetry(null);
    try {
      const result = await exportAndResetMonthlyData();
      setExportedSummary(result);
      void loadOwnerPeriodData(periodFilter);
    } catch (err: any) {
      console.error('Export and reset error:', err);
      if (err instanceof MonthlyArchiveRetryError || err?.isMonthlyArchiveRetryError) {
        setPendingMonthlyArchiveRetry({
          cutoffIso: err.cutoffIso,
          summary: err.summary,
          errorMessage: err.message,
        });
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleRetryMonthlyArchive = async () => {
    if (!pendingMonthlyArchiveRetry) return;
    setIsExporting(true);
    try {
      const result = await retryMonthlyArchive({
        cutoffIso: pendingMonthlyArchiveRetry.cutoffIso,
        summary: pendingMonthlyArchiveRetry.summary,
      });
      setPendingMonthlyArchiveRetry(null);
      setExportedSummary(result);
      void loadOwnerPeriodData(periodFilter);
    } catch (err: any) {
      console.error('Retry monthly archive error:', err);
      if (err instanceof MonthlyArchiveRetryError || err?.isMonthlyArchiveRetryError) {
        setPendingMonthlyArchiveRetry({
          cutoffIso: err.cutoffIso,
          summary: err.summary,
          errorMessage: err.message,
        });
      }
    } finally {
      setIsExporting(false);
    }
  };

  // Load paginated full-month export preview when opening the Export & Archive modal
  useEffect(() => {
    if (!isExportModalOpen) return;
    let active = true;
    setIsLoadingExportPreview(true);
    setExportPreviewError(null);
    void getMonthlyExportPreview()
      .then((preview) => {
        if (active) setExportPreview(preview);
      })
      .catch((err: any) => {
        console.error('[OwnerDashboard] Failed loading monthly export preview:', err);
        if (active) {
          setExportPreviewError(
            err?.message ||
              (language === 'ar' ? 'تعذر تحميل معاينة التصدير' : 'Failed loading export preview')
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingExportPreview(false);
      });
    return () => {
      active = false;
    };
  }, [isExportModalOpen, getMonthlyExportPreview, language]);

  // Auto-refresh shift reports from Supabase when opening the shifts tab
  useEffect(() => {
    if (activeTab === 'shifts') {
      void refetchShiftReports(true);
    }
  }, [activeTab, refetchShiftReports]);

  const handleExecuteExportAndResetShifts = async () => {
    setIsExportingShifts(true);
    try {
      const result = await exportAndResetShiftReports();
      setExportedShiftsSummary(result);
    } catch (err) {
      console.error('Export shift reports error:', err);
    } finally {
      setIsExportingShifts(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4ECDF] text-[#2B140E] flex flex-col">
      {/* Owner Top Navigation */}
      <header
        className="w-full px-4 py-3 border-b flex items-center justify-between shadow-md"
        style={{
          backgroundColor: 'var(--color-chocolate)',
          borderColor: 'rgba(212, 175, 55, 0.3)',
        }}
      >
        <div className="flex items-center gap-3">
          <Logo size="sm" />
          <div>
            <h1
              className="text-base sm:text-lg font-bold text-[#FFF5E1] flex items-center gap-2"
              style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Cinzel', serif" }}
            >
              <span>{t.ownerPortal}</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#1A0A06] font-bold">
                Admin
              </span>
            </h1>
            <p className="text-xs text-[#D4AF37]">
              {currentUser?.name || 'Ahmed Al-Sayed (Owner)'}
            </p>
          </div>
        </div>

        {/* Top Header Actions */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap sm:flex-nowrap justify-end">
          <button
            onClick={() => setActiveView('store')}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 text-[#F7E7A9] hover:bg-white/20 transition-colors min-h-[36px]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'المتجر العام' : 'Public Store'}</span>
          </button>

          {/* Switch to Cashier View for Owner */}
          <button
            onClick={() => setActiveView('cashier')}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold bg-[#FFFBF5]/10 text-[#F7E7A9] hover:bg-white/20 transition-colors border border-[#D4AF37]/30"
            title="Switch to Cashier Terminal"
          >
            <Receipt className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden sm:inline">{language === 'ar' ? 'نظام الكاشير' : 'Cashier Terminal'}</span>
            <span className="sm:hidden">{language === 'ar' ? 'الكاشير' : 'POS'}</span>
          </button>

          {/* Export & Reset CTA (Monthly Orders) */}
          <button
            id="owner-export-reset-btn"
            onClick={() => {
              setExportedSummary(null);
              setIsExportModalOpen(true);
            }}
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-black shadow-md transition-all active:scale-95"
            style={{
              background: 'linear-gradient(135deg, #D4AF37 0%, #B8911F 100%)',
              color: '#1A0A06',
            }}
            title={language === 'ar' ? 'تصدير وأرشفة طلبات الشهر' : 'Export & Reset Monthly Orders'}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">{t.exportAndReset}</span>
            <span className="md:hidden text-[11px]">{language === 'ar' ? 'تصدير' : 'Export'}</span>
          </button>

          {/* Export & Reset CTA (Shift Reports) */}
          <button
            id="owner-export-shifts-btn"
            onClick={() => {
              setExportedShiftsSummary(null);
              setIsExportShiftsModalOpen(true);
            }}
            className="hidden sm:flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-black shadow-md transition-all active:scale-95 border border-[#D4AF37]/50"
            style={{
              background: 'linear-gradient(135deg, #2B140E 0%, #1A0A06 100%)',
              color: '#F7E7A9',
            }}
            title={language === 'ar' ? 'تصدير وتفريغ تقارير الورديات' : 'Export & Reset Shift Reports'}
          >
            <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{t.exportShifts}</span>
          </button>

          <button
            onClick={logout}
            className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-red-300 hover:text-white hover:bg-red-900/30 transition-colors"
            title={t.logout}
            aria-label="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6 flex-1">
        {/* 1. PROMINENT LOW STOCK ALERT (Strict Requirement: stock <= 15) */}
        {lowStockProducts.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-500/15 border-2 border-amber-600 text-amber-950 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-600 text-white shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase tracking-wide text-amber-900">
                  {t.lowStockAlertTitle} ({lowStockProducts.length} {language === 'ar' ? 'أصناف' : 'items'})
                </h3>
                <p className="text-xs text-amber-800 font-medium mt-0.5">
                  {lowStockProducts.length} {t.lowStockAlertDesc}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {lowStockProducts.slice(0, 5).map((p) => (
                    <span
                      key={p.id}
                      className="px-2 py-0.5 rounded-md bg-white/80 border border-amber-300 text-[11px] font-bold text-amber-900"
                    >
                      {language === 'ar' ? p.name_ar : p.name_en} ({p.stock} left)
                    </span>
                  ))}
                  {lowStockProducts.length > 5 && (
                    <span className="text-[11px] font-bold text-amber-800 self-center">
                      +{lowStockProducts.length - 5} more
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => setActiveTab('inventory')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-700 text-white hover:bg-amber-800 transition-colors shrink-0 shadow-sm"
            >
              {language === 'ar' ? 'تعديل وتوريد المخزون' : 'Manage & Restock'}
            </button>
          </div>
        )}

        {/* 2. BEST SELLER HIGHLIGHT & FINANCIAL METRICS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Revenue */}
          <div className="p-4 rounded-2xl bg-white border border-[#D4AF37]/30 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {t.totalRevenue} ({periodFilter})
              </p>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-black text-[#2B140E]">
                  {totalRevenue.toFixed(2)}
                </span>
                <span className="text-xs font-bold text-[#8C6212]">{t.priceCurrency}</span>
              </div>
              <span className="text-[10px] text-gray-400">
                {nonCancelledOrders.length} {language === 'ar' ? 'طلب مسجل' : 'completed orders'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#2B140E] text-[#D4AF37]">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>

          {/* Digital Payments vs Cash breakdown */}
          <div className="p-4 rounded-2xl bg-white border border-[#D4AF37]/30 shadow-xs space-y-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Payment Breakdown
            </p>
            <div className="flex justify-between text-xs font-bold">
              <span className="text-blue-700 flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5" />
                <span>InstaPay:</span>
              </span>
              <span className="font-mono">{totalDigitalSales.toFixed(2)} EGP</span>
            </div>
            <div className="flex justify-between text-xs font-bold">
              <span className="text-emerald-700 flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5" />
                <span>Cash:</span>
              </span>
              <span className="font-mono">{totalCashSales.toFixed(2)} EGP</span>
            </div>
          </div>

          {/* Operational Expenses (Synced with periodFilter & selectedStaffFilter) */}
          <div className="p-4 rounded-2xl bg-white border border-[#D4AF37]/30 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                {t.totalExpenses} ({periodFilter})
              </p>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-black text-rose-700">
                  {totalExpensesAmount.toFixed(2)}
                </span>
                <span className="text-xs font-bold text-rose-600">{t.priceCurrency}</span>
              </div>
              <span className="text-[10px] text-gray-400">
                {filteredExpenses.length} {language === 'ar' ? 'مصروف مسجل' : 'cashier expenses'}
                {selectedStaffFilter !== 'all' && selectedStaffFilter !== '__online__' && ` • ${selectedStaffFilter}`}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200">
              <DollarSign className="w-6 h-6" />
            </div>
          </div>

          {/* Best Seller Banner */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#2B140E] to-[#442217] text-[#FFF5E1] border border-[#D4AF37]/40 shadow-sm flex items-center justify-between">
            <div className="min-w-0 pr-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#D4AF37] block">
                {t.bestSellerBadge}
              </span>
              <h4 className="text-sm font-bold truncate mt-1">
                {bestSellerItem
                  ? language === 'ar'
                    ? bestSellerItem.product.name_ar
                    : bestSellerItem.product.name_en
                  : 'N/A'}
              </h4>
              <span className="text-xs text-[#F7E7A9] font-mono">
                {bestSellerItem ? `${bestSellerItem.qty} sold` : '0 orders'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 shrink-0">
              <Award className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* 3. NAVIGATION TABS */}
        <div className="flex items-center gap-2 border-b border-[#D4AF37]/30 pb-3 overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap">
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'orders'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <span>Order Management ({activeOrders.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('inventory')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'inventory'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <span>{t.inventoryManagement} ({products.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('shifts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'shifts'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <span>{t.shiftAudits} ({shiftReports.length})</span>
          </button>

          <button
            id="owner-inquiries-tab"
            onClick={() => setActiveTab('inquiries')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'inquiries'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{t.customerInquiriesTab} ({contactMessages.length})</span>
          </button>

          <button
            id="owner-subscribers-tab"
            onClick={() => setActiveTab('subscribers')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'subscribers'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{t.newsletterSubscribersTab} ({newsletterSubscribers.length})</span>
          </button>

          <button
            id="owner-staff-tab"
            onClick={() => setActiveTab('staff')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'staff'
                ? 'bg-[#2B140E] text-[#F7E7A9] shadow-md'
                : 'bg-white text-[#2B140E] hover:bg-[#FFFBF5]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{language === 'ar' ? 'فريق الكاشير والورديات' : 'Cashier Staff'} ({cashierStaffList?.length || 0})</span>
          </button>
        </div>

        {/* 4. TAB 1: ORDER MANAGEMENT (Daily, Monthly, Yearly Filtering) */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Filters Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-[#D4AF37]/25">
              {/* Period & Staff Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#D4AF37] ml-1" />
                  <span className="text-xs font-bold text-[#2B140E] pr-1">{t.filterPeriod}:</span>
                  {(['daily', 'monthly', 'yearly'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPeriodFilter(p)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                        periodFilter === p
                          ? 'bg-[#2B140E] text-[#F7E7A9]'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {t[p]}
                    </button>
                  ))}
                </div>

                {/* Staff Attribution Filter */}
                <div className="flex items-center gap-1.5 pl-2 border-l border-gray-200">
                  <UserCheck className="w-3.5 h-3.5 text-[#8C6212]" />
                  <select
                    value={selectedStaffFilter}
                    onChange={(e) => setSelectedStaffFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#FFFBF5] text-[#2B140E] border border-[#D4AF37]/30 focus:outline-hidden"
                  >
                    <option value="all">{language === 'ar' ? 'جميع الموظفين والمصادر' : 'All Staff & Online'}</option>
                    <option value="__online__">{language === 'ar' ? 'أونلاين فقط (العملاء)' : 'Online Only (Customers)'}</option>
                    {cashierStaffList?.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.is_active !== false ? 'Active' : 'Inactive'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={language === 'ar' ? 'بحث برقم الطلب، العميل، الموظف...' : 'Search order #, customer, staff...'}
                  className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#D4AF37]"
                />
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
              </div>
            </div>

            {/* Orders Table */}
            <div className="bg-white rounded-2xl border border-[#D4AF37]/25 overflow-hidden shadow-xs">
              {filteredOrders.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-xs">
                  {language === 'ar' ? 'لا توجد طلبات مطابقة للفترة المحددة' : 'No orders found for this period filter'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Order #</th>
                        <th className="p-3.5">Type</th>
                        <th className="p-3.5">Staff / Attribution</th>
                        <th className="p-3.5">Customer & Phone</th>
                        <th className="p-3.5">Items & Add-ons</th>
                        <th className="p-3.5">Payment Details</th>
                        <th className="p-3.5">Total</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-medium">
                      {filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="p-3.5 font-mono font-bold text-[#2B140E]">
                            {order.order_number}
                            <span className="text-[10px] text-gray-400 block font-normal">
                              {new Date(order.created_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </td>
                          <td className="p-3.5 capitalize">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                order.order_type === 'on-site'
                                  ? 'bg-amber-100 text-amber-900'
                                  : order.order_type === 'pickup'
                                  ? 'bg-blue-100 text-blue-900'
                                  : 'bg-purple-100 text-purple-900'
                              }`}
                            >
                              {order.order_type}
                            </span>
                          </td>
                          <td className="p-3.5">
                            {order.staff_name ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2B140E] bg-[#D4AF37]/25 px-2.5 py-1 rounded-lg border border-[#D4AF37]/40 shadow-xs">
                                <UserCheck className="w-3 h-3 text-[#8C6212]" />
                                <span>{order.staff_name}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">
                                <Globe className="w-3 h-3 text-gray-500" />
                                <span>{language === 'ar' ? 'أونلاين' : 'Online'}</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <div className="font-bold text-[#2B140E]">{order.customer_name}</div>
                            <div className="text-[10px] text-gray-500 font-mono">{order.customer_phone}</div>
                          </td>
                          <td className="p-3.5 text-[11px] max-w-[220px]">
                            {order.items.map((i, idx) => {
                              const extraAddons = (i.selected_addons || []).filter(
                                (a) => !(i.variant_label && a.category === 'size')
                              );
                              return (
                                <div key={idx} className="mb-1">
                                  <div className="font-semibold text-gray-800 flex flex-wrap items-center gap-1">
                                    <span>
                                      {i.quantity}× {language === 'ar' ? i.product_name_ar : i.product_name_en}
                                    </span>
                                    {i.variant_label && (
                                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2B140E] text-[#F7E7A9] font-bold">
                                        {i.variant_label}
                                      </span>
                                    )}
                                  </div>
                                  {extraAddons.length > 0 && (
                                    <div className="text-[10px] text-[#8C6212] font-medium pl-1 flex flex-wrap gap-1 mt-0.5">
                                      {extraAddons.map((a) => (
                                        <span key={a.id} className="bg-amber-50 px-1 py-0.2 rounded border border-amber-200">
                                          +{language === 'ar' ? a.name_ar : a.name_en}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </td>
                          <td className="p-3.5 text-[11px]">
                            {order.payment_method === 'instapay_wallet' ? (
                              <div className="text-blue-800 font-bold">
                                <span>InstaPay</span>
                                <span className="block text-[10px] font-mono text-gray-500">
                                  From: {order.transfer_from_phone || 'N/A'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-emerald-800 font-bold">Cash (COD)</span>
                            )}
                          </td>
                          <td className="p-3.5 font-mono font-extrabold text-[#2B140E]">
                            {order.total} EGP
                          </td>
                          <td className="p-3.5">
                            <select
                              value={order.status}
                              onChange={(e) =>
                                updateOrderStatus(order.id, e.target.value as OrderStatus)
                              }
                              className={`text-xs font-bold px-2 py-1 rounded-lg border ${
                                order.status === 'completed'
                                  ? 'bg-green-50 text-green-800 border-green-300'
                                  : order.status === 'preparing'
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : order.status === 'cancelled'
                                  ? 'bg-red-50 text-red-800 border-red-300'
                                  : 'bg-yellow-50 text-yellow-800 border-yellow-300'
                              }`}
                            >
                              <option value="pending">Pending</option>
                              <option value="preparing">Preparing</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => setActiveReceiptOrder(order)}
                              className="p-1.5 rounded-lg text-gray-500 hover:text-[#2B140E] hover:bg-gray-100"
                              title="Print receipt"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5. TAB 2: INVENTORY & STOCK MANAGEMENT */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#2B140E] flex items-center gap-2">
                <Package className="w-4 h-4 text-[#D4AF37]" />
                <span>Active Menu Items ({products.length})</span>
              </h3>
              <button
                id="owner-add-product-btn"
                onClick={handleOpenAddProduct}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-colors shadow-sm"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.addProduct}</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#D4AF37]/25 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Product</th>
                      <th className="p-3.5">Category</th>
                      <th className="p-3.5">Price & Discount</th>
                      <th className="p-3.5">Stock Level</th>
                      <th className="p-3.5">Badges</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {products.map((p) => {
                      const safeStock = Math.max(0, Number(p.stock) || 0);
                      const isLow = safeStock <= 15;
                      const hasDiscount = p.discount_price && p.discount_price < p.price;
                      return (
                        <tr key={p.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="p-3.5 flex items-center gap-3">
                            <img
                              src={p.image}
                              alt={p.name_en}
                              className="w-10 h-10 rounded-lg object-cover bg-gray-100 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div>
                              <div className="font-bold text-[#2B140E]">{p.name_en}</div>
                              <div className="text-[11px] text-gray-500" dir="rtl">{p.name_ar}</div>
                            </div>
                          </td>
                          <td className="p-3.5 font-medium text-gray-700">
                            {p.category}
                          </td>
                          <td className="p-3.5">
                            {hasProductVariants(p) ? (
                              <div className="space-y-0.5">
                                <span className="font-bold text-[#2B140E] text-xs font-mono">
                                  {getProductVariants(p)
                                    .map((v) => resolveVariantPrice(p, v))
                                    .join(' / ')}{' '}
                                  EGP
                                </span>
                                <span className="text-[10px] text-[#8C6212] font-semibold block">
                                  {getProductVariants(p)
                                    .map((v) => getVariantLabel(v, language))
                                    .join(' / ')}
                                </span>
                              </div>
                            ) : hasDiscount ? (
                              <div>
                                <span className="font-bold text-[#2B140E]">{p.discount_price} EGP</span>
                                <span className="text-[10px] text-gray-400 line-through block">{p.price} EGP</span>
                              </div>
                            ) : (
                              <span className="font-bold text-[#2B140E]">{p.price} EGP</span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-extrabold font-mono ${
                                safeStock === 0
                                  ? 'bg-red-100 text-red-800'
                                  : isLow
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {safeStock} units
                            </span>
                          </td>
                          <td className="p-3.5">
                            {p.is_best_seller && (
                              <span className="px-2 py-0.5 rounded-md bg-[#D4AF37]/20 text-[#8C6212] font-bold text-[10px] mr-1">
                                Best Seller
                              </span>
                            )}
                            {hasDiscount && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[10px]">
                                Discount
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-right space-x-1">
                            <button
                              onClick={() => handleOpenEditProduct(p)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                              title="Edit product"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => deleteProduct(p.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                              title="Delete product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 6. TAB 3: SHIFT AUDITS & CASH DRAWER RECONCILIATIONS */}
        {activeTab === 'shifts' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#2B140E] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.shiftAudits}</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#8C6212]">
                  {shiftReports.length}
                </span>
              </h3>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => refetchShiftReports(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-[#2B140E] border border-[#D4AF37]/30 hover:bg-amber-50/50 transition-colors shadow-xs"
                  title={language === 'ar' ? 'تحديث تقارير الورديات من قاعدة البيانات' : 'Refresh shift reports from database'}
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#8C6212]" />
                  <span>{t.refreshShifts}</span>
                </button>

                <button
                  onClick={() => {
                    setExportedShiftsSummary(null);
                    setIsExportShiftsModalOpen(true);
                  }}
                  disabled={shiftReports.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black shadow-xs transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    background: 'linear-gradient(135deg, #D4AF37 0%, #B8911F 100%)',
                    color: '#1A0A06',
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportShifts}</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#D4AF37]/25 overflow-hidden shadow-xs">
              {shiftReports.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-xs">
                  {language === 'ar' ? 'لا توجد تقارير ورديات مغلقة بعد' : 'No closed shift reports submitted yet'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Shift #</th>
                        <th className="p-3.5">Cashier</th>
                        <th className="p-3.5">Orders</th>
                        <th className="p-3.5">Total Sales</th>
                        <th className="p-3.5">Cash / Digital</th>
                        <th className="p-3.5">{t.systemExpected}</th>
                        <th className="p-3.5">{t.cashierCounted}</th>
                        <th className="p-3.5">{t.variance}</th>
                        <th className="p-3.5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {shiftReports.map((sr) => (
                        <tr key={sr.id} className="hover:bg-amber-50/40">
                          <td className="p-3.5 font-mono font-bold">{sr.shift_number}</td>
                          <td className="p-3.5">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#2B140E] bg-[#D4AF37]/25 px-2.5 py-1 rounded-lg border border-[#D4AF37]/40 shadow-xs">
                              <UserCheck className="w-3.5 h-3.5 text-[#8C6212]" />
                              <span>{sr.cashier_name || 'Staff'}</span>
                            </span>
                          </td>
                          <td className="p-3.5">{sr.total_orders_count}</td>
                          <td className="p-3.5 font-bold font-mono">{sr.total_sales.toFixed(2)} EGP</td>
                          <td className="p-3.5 text-[11px]">
                            <div>Cash: {sr.cash_sales} EGP</div>
                            <div className="text-blue-700">Digital: {sr.digital_sales} EGP</div>
                          </td>
                          <td className="p-3.5 font-mono font-bold text-gray-700">
                            {sr.system_expected_cash.toFixed(2)} EGP
                          </td>
                          <td className="p-3.5 font-mono font-bold text-[#2B140E]">
                            {sr.cashier_reported_cash.toFixed(2)} EGP
                          </td>
                          <td className="p-3.5 font-mono font-black">
                            <span
                              className={`px-2 py-0.5 rounded-md ${
                                sr.discrepancy === 0
                                  ? 'bg-green-100 text-green-800'
                                  : sr.discrepancy > 0
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {sr.discrepancy >= 0 ? `+${sr.discrepancy}` : sr.discrepancy} EGP
                            </span>
                          </td>
                          <td className="p-3.5 text-[10px] text-gray-500">
                            {new Date(sr.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5. TAB: CUSTOMER INQUIRIES & MESSAGES */}
        {activeTab === 'inquiries' && (
          <div className="space-y-4">
            {/* Header & Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#D4AF37]/25 shadow-xs">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-[#2B140E] text-[#D4AF37]">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#2B140E]">
                    {t.inquiriesTitle}
                  </h2>
                  <p className="text-xs text-gray-500">
                    {contactMessages.length} {language === 'ar' ? 'رسالة واستفسار مسجل' : 'inquiries received from Contact Us page'}
                  </p>
                </div>
              </div>

              {/* Search */}
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5 rtl:left-auto rtl:right-3" />
                <input
                  type="text"
                  value={inquirySearch}
                  onChange={(e) => setInquirySearch(e.target.value)}
                  placeholder={language === 'ar' ? 'بحث بالاسم، الهاتف، الرسالة...' : 'Search inquiries by name, phone...'}
                  className="w-full pl-9 pr-3 rtl:pl-3 rtl:pr-9 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden bg-[#FFFBF5]"
                />
              </div>
            </div>

            {/* Inquiries Table */}
            <div className="bg-white rounded-2xl border border-[#D4AF37]/30 overflow-hidden shadow-xs">
              {contactMessages.length === 0 ? (
                <div className="p-12 text-center text-gray-500 space-y-2">
                  <Mail className="w-10 h-10 text-[#D4AF37]/40 mx-auto" />
                  <p className="text-xs font-semibold">{t.noInquiriesYet}</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">{language === 'ar' ? 'الحالة' : 'Status'}</th>
                        <th className="p-3.5">{t.senderName}</th>
                        <th className="p-3.5">{t.senderPhone}</th>
                        <th className="p-3.5">{t.senderEmail}</th>
                        <th className="p-3.5">{t.messageSubject}</th>
                        <th className="p-3.5">{t.inquiryDate}</th>
                        <th className="p-3.5 text-right rtl:text-left">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {contactMessages
                        .filter((m) => {
                          if (!inquirySearch.trim()) return true;
                          const q = inquirySearch.toLowerCase();
                          return (
                            m.name.toLowerCase().includes(q) ||
                            m.phone.toLowerCase().includes(q) ||
                            (m.email && m.email.toLowerCase().includes(q)) ||
                            (m.subject && m.subject.toLowerCase().includes(q)) ||
                            m.message.toLowerCase().includes(q)
                          );
                        })
                        .map((msg) => (
                          <tr key={msg.id} className="hover:bg-amber-50/40 transition-colors">
                            <td className="p-3.5 whitespace-nowrap">
                              {msg.status === 'resolved' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  {language === 'ar' ? 'تم الرد' : 'Resolved'}
                                </span>
                              ) : msg.status === 'read' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  {language === 'ar' ? 'تمت القراءة' : 'Read'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                                  {language === 'ar' ? 'جديد' : 'New'}
                                </span>
                              )}
                            </td>
                            <td className="p-3.5 font-bold text-[#2B140E] whitespace-nowrap">
                              {msg.name}
                            </td>
                            <td className="p-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 font-mono">
                                <span>{msg.phone}</span>
                                {(() => {
                                  const telHref = sanitizeTelHref(msg.phone);
                                  return telHref ? (
                                    <a
                                      href={telHref}
                                      className="p-1 rounded-md text-gray-500 hover:text-green-700 hover:bg-green-50"
                                      title="Call"
                                    >
                                      <Phone className="w-3 h-3" />
                                    </a>
                                  ) : null;
                                })()}
                                {(() => {
                                  const waDigits = sanitizeWhatsAppDigits(msg.phone);
                                  return waDigits ? (
                                    <a
                                      href={`https://wa.me/${waDigits}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1 rounded-md text-emerald-600 hover:bg-emerald-50 font-bold text-[10px]"
                                      title="WhatsApp"
                                    >
                                      WA
                                    </a>
                                  ) : null;
                                })()}
                              </div>
                            </td>
                            <td className="p-3.5 text-gray-600 whitespace-nowrap">
                              {(() => {
                                const mailtoHref = sanitizeMailtoHref(msg.email);
                                if (mailtoHref) {
                                  return (
                                    <a
                                      href={mailtoHref}
                                      className="hover:underline text-blue-700 font-mono"
                                    >
                                      {msg.email}
                                    </a>
                                  );
                                }
                                return msg.email ? (
                                  <span className="font-mono text-gray-700">{msg.email}</span>
                                ) : (
                                  <span className="text-gray-400">—</span>
                                );
                              })()}
                            </td>
                            <td className="p-3.5 max-w-xs truncate">
                              <div className="font-semibold text-[#2B140E] truncate">
                                {msg.subject || (language === 'ar' ? 'استفسار عام' : 'General Inquiry')}
                              </div>
                              <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                {msg.message}
                              </p>
                            </td>
                            <td className="p-3.5 text-[10px] text-gray-500 whitespace-nowrap">
                              {new Date(msg.created_at).toLocaleString()}
                            </td>
                            <td className="p-3.5 text-right rtl:text-left whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setSelectedMessage(msg);
                                    if (msg.status === 'new' && updateContactMessageStatus) {
                                      updateContactMessageStatus(msg.id, 'read');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06]"
                                >
                                  {language === 'ar' ? 'عرض' : 'View'}
                                </button>
                                <button
                                  onClick={() => deleteContactMessage(msg.id)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                  title={t.deleteRecord}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 6. TAB: NEWSLETTER SUBSCRIBERS */}
        {activeTab === 'subscribers' && (
          <div className="space-y-4">
            {/* Header & Controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#D4AF37]/25 shadow-xs">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-[#2B140E] text-[#D4AF37]">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#2B140E]">
                    {t.newsletterTitle}
                  </h2>
                  <p className="text-xs text-gray-500">
                    {newsletterSubscribers.length} {language === 'ar' ? 'مشترك في القائمة البريدية' : 'registered subscribers'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Search */}
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5 rtl:left-auto rtl:right-3" />
                  <input
                    type="text"
                    value={subscriberSearch}
                    onChange={(e) => setSubscriberSearch(e.target.value)}
                    placeholder={language === 'ar' ? 'بحث بالبريد...' : 'Search email...'}
                    className="w-full pl-9 pr-3 rtl:pl-3 rtl:pr-9 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden bg-[#FFFBF5]"
                  />
                </div>

                {/* Copy all emails button */}
                <button
                  onClick={() => {
                    const emails = newsletterSubscribers.map((s) => s.email).join(', ');
                    navigator.clipboard.writeText(emails);
                    setCopiedEmails(true);
                    showToast(language === 'ar' ? 'تم نسخ جميع الإيميلات إلى الحافظة' : 'Copied all emails to clipboard', 'success');
                    if (copiedEmailsTimerRef.current !== null) {
                      window.clearTimeout(copiedEmailsTimerRef.current);
                    }
                    copiedEmailsTimerRef.current = window.setTimeout(() => {
                      setCopiedEmails(false);
                      copiedEmailsTimerRef.current = null;
                    }, 2000);
                  }}
                  disabled={newsletterSubscribers.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-colors shrink-0 disabled:opacity-50"
                >
                  {copiedEmails ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />}
                  <span>{copiedEmails ? 'Copied!' : language === 'ar' ? 'نسخ الكل' : 'Copy All'}</span>
                </button>
              </div>
            </div>

            {/* Subscribers Table */}
            <div className="bg-white rounded-2xl border border-[#D4AF37]/30 overflow-hidden shadow-xs">
              {newsletterSubscribers.length === 0 ? (
                <div className="p-12 text-center text-gray-500 space-y-2">
                  <Users className="w-10 h-10 text-[#D4AF37]/40 mx-auto" />
                  <p className="text-xs font-semibold">{t.noSubscribersYet}</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5 w-12">#</th>
                        <th className="p-3.5">{t.senderEmail}</th>
                        <th className="p-3.5">{t.subscriptionDate}</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right rtl:text-left">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {newsletterSubscribers
                        .filter((s) => {
                          if (!subscriberSearch.trim()) return true;
                          return s.email.toLowerCase().includes(subscriberSearch.toLowerCase());
                        })
                        .map((sub, idx) => (
                          <tr key={sub.id} className="hover:bg-amber-50/40 transition-colors">
                            <td className="p-3.5 font-mono text-gray-400">{idx + 1}</td>
                            <td className="p-3.5 font-bold font-mono text-[#2B140E]">
                              {sub.email}
                            </td>
                            <td className="p-3.5 text-[10px] text-gray-500">
                              {new Date(sub.created_at).toLocaleString()}
                            </td>
                            <td className="p-3.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800">
                                {language === 'ar' ? 'نشط' : 'Active'}
                              </span>
                            </td>
                            <td className="p-3.5 text-right rtl:text-left whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(sub.email);
                                    showToast(language === 'ar' ? 'تم نسخ البريد الإلكتروني' : 'Email copied', 'info');
                                  }}
                                  className="px-2 py-1 rounded-md text-xs font-semibold text-gray-600 hover:bg-gray-100"
                                  title={t.copyEmail}
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => deleteNewsletterSubscriber(sub.id)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                  title={t.deleteRecord}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 6. TAB: CASHIER STAFF & ATTRIBUTION MANAGEMENT */}
        {activeTab === 'staff' && (
          <div className="space-y-4">
            {/* Header & Add Staff Form */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-[#D4AF37]/25 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-[#2B140E] text-[#D4AF37]">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#2B140E]">
                    {language === 'ar' ? 'إدارة فريق الكاشير ونسب العمليات' : 'Cashier Staff & Shift Attribution'}
                  </h2>
                  <p className="text-xs text-gray-500">
                    {language === 'ar'
                      ? 'إضافة وتعطيل أسماء موظفي الكاشير لتتبع من أنشأ كل طلب ومن أغلق كل وردية بدقة'
                      : 'Manage staff names to track which cashier created each order and closed each shift'}
                  </p>
                </div>
              </div>

              {/* Add Staff Inline Form */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newOwnerStaffName.trim()) return;
                  setIsAddingOwnerStaff(true);
                  try {
                    await addCashierStaff(newOwnerStaffName.trim());
                    setNewOwnerStaffName('');
                  } finally {
                    setIsAddingOwnerStaff(false);
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  required
                  value={newOwnerStaffName}
                  onChange={(e) => setNewOwnerStaffName(e.target.value)}
                  placeholder={language === 'ar' ? 'اسم موظف جديد...' : 'New staff name...'}
                  className="px-3.5 py-2 text-xs rounded-xl border border-gray-200 focus:border-[#D4AF37] focus:outline-hidden w-48 sm:w-56"
                />
                <button
                  type="submit"
                  disabled={isAddingOwnerStaff || !newOwnerStaffName.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-all disabled:opacity-50 shrink-0"
                >
                  {isAddingOwnerStaff ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                  )}
                  <span>{language === 'ar' ? 'إضافة موظف' : 'Add Staff'}</span>
                </button>
              </form>
            </div>

            {/* Staff Analytics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-[#D4AF37]/20 shadow-xs">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
                  {language === 'ar' ? 'إجمالي طاقم الكاشير' : 'Total Staff Members'}
                </span>
                <div className="text-2xl font-black text-[#2B140E] mt-1">
                  {cashierStaffList?.length || 0}
                </div>
                <span className="text-[10px] text-emerald-600 font-semibold">
                  {cashierStaffList?.filter((s) => s.is_active !== false).length || 0} {language === 'ar' ? 'نشط حالياً' : 'active now'}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#D4AF37]/20 shadow-xs">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
                  {language === 'ar' ? 'طلبات الكاشير المنسوبة' : 'Attributed Cashier Orders'}
                </span>
                <div className="text-2xl font-black text-[#8C6212] mt-1">
                  {activeOrders.filter((o) => o.staff_name).length}
                </div>
                <span className="text-[10px] text-gray-500">
                  {language === 'ar' ? 'مقابل' : 'vs'} {activeOrders.filter((o) => !o.staff_name).length} {language === 'ar' ? 'طلب أونلاين' : 'online orders'}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#D4AF37]/20 shadow-xs">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
                  {language === 'ar' ? 'الورديات المغلقة المنسوبة' : 'Audited Shift Closes'}
                </span>
                <div className="text-2xl font-black text-[#2B140E] mt-1">
                  {shiftReports.length}
                </div>
                <span className="text-[10px] text-gray-500">
                  {language === 'ar' ? 'مع نسب الموظف المسؤول' : 'With verified responsible staff'}
                </span>
              </div>
            </div>

            {/* Staff Roster Table */}
            <div className="bg-white rounded-2xl border border-[#D4AF37]/30 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFFBF5] text-[#2B140E] border-b border-[#D4AF37]/20 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Staff Name</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Attributed Orders</th>
                      <th className="p-3.5">Attributed Sales</th>
                      <th className="p-3.5">Shifts Closed</th>
                      <th className="p-3.5 text-right rtl:text-left">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {cashierStaffList?.map((staff) => {
                      const staffOrders = activeOrders.filter((o) => o.staff_name === staff.name);
                      const staffSales = roundMoney(
                        staffOrders
                          .filter((o) => o.status !== 'cancelled')
                          .reduce((sum, o) => sum + (o.total || 0), 0)
                      );
                      const staffShifts = shiftReports.filter((sr) => sr.cashier_name === staff.name);
                      const isActive = staff.is_active !== false;

                      return (
                        <tr key={staff.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="p-3.5 font-bold text-[#2B140E]">
                            <div className="flex items-center gap-2">
                              <span className="p-1.5 rounded-lg bg-[#D4AF37]/20 text-[#8C6212]">
                                <UserCheck className="w-4 h-4" />
                              </span>
                              <span className="text-sm font-black">{staff.name}</span>
                            </div>
                          </td>
                          <td className="p-3.5">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{language === 'ar' ? 'نشط في الكاشير' : 'Active in POS'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600 border border-gray-300">
                                <span>{language === 'ar' ? 'معطل' : 'Inactive'}</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 font-mono font-bold text-[#2B140E]">
                            {staffOrders.length} {language === 'ar' ? 'طلب' : 'orders'}
                          </td>
                          <td className="p-3.5 font-mono font-bold text-[#8C6212]">
                            {staffSales.toFixed(2)} EGP
                          </td>
                          <td className="p-3.5 font-mono text-gray-700">
                            {staffShifts.length} {language === 'ar' ? 'وردية' : 'shifts'}
                          </td>
                          <td className="p-3.5 text-right rtl:text-left">
                            <button
                              onClick={() => toggleCashierStaff(staff.id, !isActive)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                                isActive
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {isActive
                                ? language === 'ar'
                                  ? 'تعطيل من الكاشير'
                                  : 'Deactivate'
                                : language === 'ar'
                                ? 'تفعيل'
                                : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: VIEW INQUIRY DETAILS */}
      {selectedMessage && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-[95vw] sm:max-w-lg bg-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-[#D4AF37]/40 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="text-base font-bold text-[#2B140E]">
                  {language === 'ar' ? 'تفاصيل رسالة العميل' : 'Customer Inquiry Details'}
                </h3>
              </div>
              <span className="text-[10px] text-gray-500 font-mono">
                {new Date(selectedMessage.created_at).toLocaleString()}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#FFFBF5] p-3 rounded-xl border border-[#D4AF37]/20">
                <div>
                  <span className="text-gray-500 block text-[10px] uppercase font-bold">{t.senderName}:</span>
                  <span className="font-bold text-[#2B140E]">{selectedMessage.name}</span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[10px] uppercase font-bold">{t.senderPhone}:</span>
                  <span className="font-mono font-bold text-[#2B140E]">{selectedMessage.phone}</span>
                </div>
                {selectedMessage.email && (
                  <div className="col-span-2 pt-1 border-t border-gray-200">
                    <span className="text-gray-500 block text-[10px] uppercase font-bold">{t.senderEmail}:</span>
                    <span className="font-mono text-blue-700">{selectedMessage.email}</span>
                  </div>
                )}
              </div>

              <div>
                <span className="text-gray-500 block text-[10px] uppercase font-bold mb-0.5">{t.messageSubject}:</span>
                <p className="font-bold text-sm text-[#2B140E]">
                  {selectedMessage.subject || (language === 'ar' ? 'استفسار عام' : 'General Inquiry')}
                </p>
              </div>

              <div>
                <span className="text-gray-500 block text-[10px] uppercase font-bold mb-1">{t.messageContent}:</span>
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-gray-800 leading-relaxed whitespace-pre-wrap">
                  {selectedMessage.message}
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <div className="flex items-center gap-2">
                {(() => {
                  const telHref = sanitizeTelHref(selectedMessage.phone);
                  return telHref ? (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-green-600 text-white hover:bg-green-700"
                    >
                      <PhoneCall className="w-3 h-3" />
                      <span>Call</span>
                    </a>
                  ) : null;
                })()}
                {(() => {
                  const waDigits = sanitizeWhatsAppDigits(selectedMessage.phone);
                  return waDigits ? (
                    <a
                      href={`https://wa.me/${waDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#25D366] text-white hover:bg-[#20b858]"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  ) : null;
                })()}
                <button
                  onClick={() => {
                    const nextStatus = selectedMessage.status === 'resolved' ? 'read' : 'resolved';
                    updateContactMessageStatus(selectedMessage.id, nextStatus);
                    setSelectedMessage({ ...selectedMessage, status: nextStatus });
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                    selectedMessage.status === 'resolved'
                      ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                      : 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                  }`}
                >
                  {selectedMessage.status === 'resolved'
                    ? (language === 'ar' ? 'تحديد كـ قيد المتابعة' : 'Mark as Pending')
                    : (language === 'ar' ? 'تحديد كـ تم الرد' : 'Mark as Replied')}
                </button>
                <button
                  onClick={() => {
                    deleteContactMessage(selectedMessage.id);
                    setSelectedMessage(null);
                  }}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200"
                  title={t.deleteRecord}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={() => setSelectedMessage(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06]"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD / EDIT PRODUCT */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-[95vw] sm:max-w-lg bg-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-[#D4AF37]/40 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3
              className="text-lg font-bold text-[#2B140E]"
              style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Cinzel', serif" }}
            >
              {editingProduct ? t.editProduct : t.addProduct}
            </h3>

            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameEn}
                    onChange={(e) => setFormNameEn(e.target.value)}
                    placeholder="e.g. Belgian Molten Cake"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    Name (Arabic) *
                  </label>
                  <input
                    type="text"
                    required
                    dir="rtl"
                    value={formNameAr}
                    onChange={(e) => setFormNameAr(e.target.value)}
                    placeholder="مثال: مولتن كيك شوكولاتة"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#2B140E] block mb-1">
                  Category *
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as CategoryType)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden bg-white text-[#2B140E]"
                >
                  <optgroup label={language === 'ar' ? '☕ المشروبات (Drinks)' : '☕ Drinks'}>
                    {OWNER_CATEGORY_OPTIONS.filter((c) => c.group_id === 'drinks').map((c) => (
                      <option key={c.value} value={c.value}>
                        {language === 'ar' ? `${c.label_ar} (${c.label_en})` : `${c.label_en} (${c.label_ar})`}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={language === 'ar' ? '🍰 الحلويات (Dessert)' : '🍰 Dessert'}>
                    {OWNER_CATEGORY_OPTIONS.filter((c) => c.group_id === 'dessert').map((c) => (
                      <option key={c.value} value={c.value}>
                        {language === 'ar' ? `${c.label_ar} (${c.label_en})` : `${c.label_en} (${c.label_ar})`}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    {formHasVariants
                      ? (language === 'ar' ? 'السعر الأساسي (ج.م) *' : 'Base Price (EGP) *')
                      : (language === 'ar' ? 'السعر العادي (ج.م) *' : 'Regular Price (EGP) *')}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100000"
                    step="any"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="100"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-mono font-bold focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    {language === 'ar' ? 'سعر الخصم (اختياري)' : 'Discount Price (Optional)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    step="any"
                    value={formDiscountPrice}
                    onChange={(e) => setFormDiscountPrice(e.target.value)}
                    placeholder="85"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-mono font-bold focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    {language === 'ar' ? 'الكمية بالمخزون *' : 'Stock Quantity *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="100000"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    placeholder="25"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-mono font-bold focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>
              </div>

              {/* UNIFIED PER-PRODUCT VARIANTS EDITOR */}
              <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-[#D4AF37]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#2B140E] block">
                      {language === 'ar' ? 'خيارات / أحجام متعددة للمنتج (Variants)' : 'Product Variants / Options'}
                    </span>
                    <span className="text-[11px] text-gray-500">
                      {language === 'ar'
                        ? 'مثال: كوباية / كان (+25 ج.م) للمشروبات أو 12 / 24 قطعة للوافل'
                        : 'e.g. Cup / Can (+25 EGP) for iced drinks or 12 / 24 pieces for waffles'}
                    </span>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={formHasVariants}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setFormHasVariants(enabled);
                        setVariantFormError(null);
                        if (enabled && formVariants.length === 0) {
                          const base = parseFloat(formPrice) || 0;
                          const presetKey = isColdDrinkCategory(formCategory)
                            ? 'cup_can'
                            : isWaffleOrPancakeCategory(formCategory)
                            ? 'waffle_pieces'
                            : 'small_large';
                          setFormVariants(buildVariantPreset(presetKey, base));
                        }
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2B140E]"></div>
                  </label>
                </div>

                {formHasVariants && (
                  <div className="space-y-3 pt-2 border-t border-[#D4AF37]/20">
                    {/* Quick Preset Templates */}
                    <div>
                      <span className="text-[10px] font-bold text-[#8C6212] block mb-1.5 uppercase">
                        {language === 'ar' ? 'قوالب سريعة:' : 'Quick Presets:'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFormVariants(buildVariantPreset('cup_can', parseFloat(formPrice) || 0));
                            setVariantFormError(null);
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-[#D4AF37]/40 text-[#2B140E] hover:bg-[#2B140E] hover:text-[#F7E7A9] transition-colors cursor-pointer"
                        >
                          {language === 'ar' ? 'كوباية / كان (+25)' : 'Cup / Can (+25)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormVariants(buildVariantPreset('waffle_pieces', parseFloat(formPrice) || 0));
                            setVariantFormError(null);
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-[#D4AF37]/40 text-[#2B140E] hover:bg-[#2B140E] hover:text-[#F7E7A9] transition-colors cursor-pointer"
                        >
                          {language === 'ar' ? '12 قطعة / 24 قطعة' : '12 pcs / 24 pcs'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormVariants(buildVariantPreset('small_large', parseFloat(formPrice) || 0));
                            setVariantFormError(null);
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-[#D4AF37]/40 text-[#2B140E] hover:bg-[#2B140E] hover:text-[#F7E7A9] transition-colors cursor-pointer"
                        >
                          {language === 'ar' ? 'صغير / كبير' : 'Small / Large'}
                        </button>
                      </div>
                    </div>

                    {/* Editable Variant Rows */}
                    <div className="space-y-2">
                      {formVariants.map((variant, idx) => {
                        const baseNum = Math.max(0, parseFloat(formPrice) || 0);
                        const discNum = parseFloat(formDiscountPrice);
                        const effectiveBase =
                          Number.isFinite(discNum) && discNum > 0 && discNum < baseNum ? discNum : baseNum;
                        const previewPrice =
                          variant.price_mode === 'absolute'
                            ? Number(variant.price ?? 0)
                            : effectiveBase + Number(variant.price_delta ?? 0);

                        return (
                          <div
                            key={`${variant.id}-${idx}`}
                            className="p-2.5 rounded-xl bg-white border border-[#D4AF37]/30 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-black text-[#8C6212] uppercase">
                                {language === 'ar' ? `خيار #${idx + 1}` : `Option #${idx + 1}`} •{' '}
                                <span className="font-mono text-[#2B140E]">
                                  = {Number.isFinite(previewPrice) ? previewPrice : 0} EGP
                                </span>
                              </span>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => {
                                    if (idx === 0) return;
                                    const next = [...formVariants];
                                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                    setFormVariants(next.map((item, i) => ({ ...item, sort_order: i })));
                                  }}
                                  className="p-1 rounded hover:bg-gray-100 text-gray-500 disabled:opacity-30"
                                  title="Move up"
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === formVariants.length - 1}
                                  onClick={() => {
                                    if (idx === formVariants.length - 1) return;
                                    const next = [...formVariants];
                                    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                    setFormVariants(next.map((item, i) => ({ ...item, sort_order: i })));
                                  }}
                                  className="p-1 rounded hover:bg-gray-100 text-gray-500 disabled:opacity-30"
                                  title="Move down"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormVariants(
                                      formVariants
                                        .filter((_, i) => i !== idx)
                                        .map((item, i) => ({ ...item, sort_order: i }))
                                    );
                                  }}
                                  className="p-1 rounded hover:bg-rose-50 text-rose-600"
                                  title={language === 'ar' ? 'حذف الخيار' : 'Delete option'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                dir="rtl"
                                value={variant.label_ar}
                                onChange={(e) => {
                                  const next = [...formVariants];
                                  next[idx] = { ...next[idx], label_ar: e.target.value };
                                  setFormVariants(next);
                                }}
                                placeholder={language === 'ar' ? 'الاسم بالعربي (مثال: كان)' : 'Arabic label'}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                              />
                              <input
                                type="text"
                                value={variant.label_en || ''}
                                onChange={(e) => {
                                  const next = [...formVariants];
                                  next[idx] = { ...next[idx], label_en: e.target.value };
                                  setFormVariants(next);
                                }}
                                placeholder={language === 'ar' ? 'الاسم بالإنجليزي (مثال: Can)' : 'English label'}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={variant.price_mode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as VariantPriceMode;
                                  const next = [...formVariants];
                                  if (nextMode === 'absolute') {
                                    const currentResolved =
                                      next[idx].price != null
                                        ? Number(next[idx].price)
                                        : effectiveBase + Number(next[idx].price_delta ?? 0);
                                    next[idx] = {
                                      ...next[idx],
                                      price_mode: 'absolute',
                                      price: currentResolved,
                                    };
                                  } else {
                                    next[idx] = {
                                      ...next[idx],
                                      price_mode: 'delta',
                                      price_delta: next[idx].price_delta ?? 0,
                                    };
                                  }
                                  setFormVariants(next);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px] font-bold bg-[#FFFBF5] focus:border-[#D4AF37] focus:outline-hidden"
                              >
                                <option value="delta">
                                  {language === 'ar' ? 'إضافة على السعر (+Delta)' : 'Add to Base (+Delta)'}
                                </option>
                                <option value="absolute">
                                  {language === 'ar' ? 'سعر ثابت مباشر (Fixed)' : 'Fixed Price (Absolute)'}
                                </option>
                              </select>

                              <input
                                type="number"
                                min="0"
                                max="100000"
                                step="any"
                                value={
                                  variant.price_mode === 'absolute'
                                    ? variant.price ?? ''
                                    : variant.price_delta ?? 0
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const num = raw === '' ? 0 : parseFloat(raw);
                                  const next = [...formVariants];
                                  if (variant.price_mode === 'absolute') {
                                    next[idx] = { ...next[idx], price: Number.isFinite(num) ? num : 0 };
                                  } else {
                                    next[idx] = { ...next[idx], price_delta: Number.isFinite(num) ? num : 0 };
                                  }
                                  setFormVariants(next);
                                }}
                                placeholder={variant.price_mode === 'delta' ? '+25' : '120'}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-mono font-bold focus:border-[#D4AF37] focus:outline-hidden"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {variantFormError && (
                      <p className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200">
                        {variantFormError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setFormVariants((prev) => [
                          ...prev,
                          {
                            id: `opt-${Date.now().toString(36)}-${prev.length + 1}`,
                            label_ar: '',
                            label_en: '',
                            price_mode: 'delta',
                            price_delta: 0,
                            sort_order: prev.length,
                          },
                        ]);
                        setVariantFormError(null);
                      }}
                      className="w-full py-2 rounded-xl border border-dashed border-[#D4AF37] text-xs font-bold text-[#8C6212] hover:bg-white transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'إضافة خيار جديد' : 'Add Variant Option'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* PRODUCT IMAGE: DIRECT DEVICE UPLOAD & SUPABASE STORAGE */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#2B140E] flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#8C6212]" />
                    <span>{language === 'ar' ? 'صورة المنتج' : 'Product Image'}</span>
                  </label>

                  {/* Fallback URL toggle button */}
                  <button
                    type="button"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    className="text-[11px] font-bold text-[#8C6212] hover:text-[#2B140E] flex items-center gap-1 transition-colors underline decoration-[#D4AF37]/50"
                  >
                    <Link2 className="w-3 h-3" />
                    <span>
                      {showUrlInput
                        ? (language === 'ar' ? 'إخفاء رابط الصورة' : 'Hide image URL')
                        : (language === 'ar' ? 'أو أدخل رابطاً مباشراً (URL)' : 'Or paste image URL')}
                    </span>
                  </button>
                </div>

                {/* Direct Upload Control Area */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleProductImageUpload(file);
                  }}
                  className={`border-2 border-dashed rounded-2xl p-3.5 sm:p-4 transition-all ${
                    isDraggingFile
                      ? 'border-[#D4AF37] bg-[#FFF9E6]'
                      : 'border-[#D4AF37]/40 bg-[#FFFDF9] hover:bg-[#FFF9EE]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    {/* Thumbnail Preview */}
                    {formImage ? (
                      <div className="relative group shrink-0">
                        <img
                          src={formImage}
                          alt="Product preview"
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border-2 border-[#D4AF37]/40 shadow-xs bg-amber-50"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            revokeLocalPreview();
                            setFormImage('');
                          }}
                          title={language === 'ar' ? 'إزالة الصورة' : 'Remove image'}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-rose-600 text-white rounded-full flex items-center justify-center shadow-md hover:bg-rose-700 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border-2 border-dashed border-[#D4AF37]/30 bg-amber-50/50 flex flex-col items-center justify-center text-gray-400 shrink-0">
                        <ImageIcon className="w-6 h-6 text-[#D4AF37]/60 mb-1" />
                        <span className="text-[10px] text-gray-400 font-medium">
                          {language === 'ar' ? 'لا توجد صورة' : 'No image'}
                        </span>
                      </div>
                    )}

                    {/* Upload actions & instructions */}
                    <div className="flex-1 text-center sm:text-start space-y-1.5 w-full">
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        {/* Native File Input button (works on Mobile camera/gallery & Desktop picker) */}
                        <label
                          htmlFor="product-image-device-input"
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer ${
                            isUploadingImage
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                              : 'bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] hover:scale-[1.02] active:scale-95'
                          }`}
                        >
                          {isUploadingImage ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F7E7A9]" />
                              <span>{language === 'ar' ? 'جارٍ رفع الصورة...' : 'Uploading...'}</span>
                            </>
                          ) : (
                            <>
                              <UploadCloud className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span>{language === 'ar' ? 'اختيار صورة من الجهاز' : 'Choose from Device'}</span>
                            </>
                          )}
                          <input
                            id="product-image-device-input"
                            type="file"
                            accept="image/*"
                            disabled={isUploadingImage}
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleProductImageUpload(file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        {formImage && !isUploadingImage && (
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200 flex items-center gap-1">
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>{language === 'ar' ? 'جاهزة للحفظ' : 'Ready to save'}</span>
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-gray-500">
                        {language === 'ar'
                          ? 'الصور المدعومة: JPG, PNG, WEBP (بحد أقصى 5 ميجابايت). يمكنك التقاط صورة بالكاميرا أو اختيارها من المعرض.'
                          : 'Supported formats: JPG, PNG, WEBP (Max 5MB). Mobile camera & gallery supported.'}
                      </p>
                    </div>
                  </div>

                  {/* Upload Progress Bar */}
                  {isUploadingImage && (
                    <div className="mt-3 pt-2 border-t border-[#D4AF37]/20 space-y-1">
                      <div className="flex justify-between text-[10px] font-bold text-[#8C6212]">
                        <span>{language === 'ar' ? 'جارٍ إرسال الصورة إلى Supabase Storage...' : 'Sending image to Supabase Storage...'}</span>
                        <span>{language === 'ar' ? 'يرجى الانتظار' : 'Please wait'}</span>
                      </div>
                      <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-[#D4AF37] h-full rounded-full animate-pulse w-3/4" />
                      </div>
                    </div>
                  )}

                  {/* Upload Error Banner */}
                  {uploadError && (
                    <div className="mt-2.5 p-2 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-700">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-semibold">{uploadError}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUploadError(null)}
                        className="text-rose-500 hover:text-rose-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Fallback External URL Input (collapsible or toggled) */}
                {showUrlInput && (
                  <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
                    <label className="text-[11px] font-bold text-gray-700 block">
                      {language === 'ar' ? 'رابط الصورة الخارجي (Fallback URL):' : 'External Image URL (Fallback):'}
                    </label>
                    <input
                      type="url"
                      value={formImage}
                      onChange={(e) => setFormImage(e.target.value)}
                      placeholder="https://images.unsplash.com/... or https://i.postimg.cc/..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-xs font-mono focus:border-[#D4AF37] focus:outline-hidden"
                    />
                    <p className="text-[10px] text-gray-500">
                      {language === 'ar'
                        ? 'يمكنك لصق رابط صورة مباشر في حال تعذر الرفع المباشر.'
                        : 'You can paste a direct image URL if direct upload is not preferred.'}
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    Description (English)
                  </label>
                  <textarea
                    rows={2}
                    value={formDescEn}
                    onChange={(e) => setFormDescEn(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#2B140E] block mb-1">
                    Description (Arabic)
                  </label>
                  <textarea
                    rows={2}
                    dir="rtl"
                    value={formDescAr}
                    onChange={(e) => setFormDescAr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:border-[#D4AF37] focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="best-seller-toggle"
                  checked={formIsBestSeller}
                  onChange={(e) => setFormIsBestSeller(e.target.checked)}
                  className="w-4 h-4 text-[#D4AF37] rounded-sm focus:ring-[#D4AF37]"
                />
                <label htmlFor="best-seller-toggle" className="text-xs font-bold text-[#2B140E]">
                  Mark as "Best Seller" Badge
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    revokeLocalPreview();
                    setIsProductModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100"
                >
                  {t.close}
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct || isUploadingImage}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isUploadingImage ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F7E7A9]" />
                      <span>{language === 'ar' ? 'جارٍ رفع الصورة...' : 'Uploading image...'}</span>
                    </>
                  ) : isSavingProduct ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F7E7A9]" />
                      <span>{language === 'ar' ? 'جارٍ الحفظ...' : 'Saving...'}</span>
                    </>
                  ) : (
                    t.saveProduct
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EXPORT & RESET CONFIRMATION */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-[95vw] sm:max-w-md bg-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-[#D4AF37]/40 space-y-4 max-h-[90vh] overflow-y-auto">
            {pendingMonthlyArchiveRetry ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-rose-100 border border-rose-200 text-rose-700">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div>
                    <h3
                      className="text-base sm:text-lg font-bold text-[#2B140E]"
                      style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Cinzel', serif" }}
                    >
                      {language === 'ar' ? 'تم تنزيل الإكسيل — تعذرت الأرشفة' : 'Excel Downloaded — Archive Incomplete'}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {language === 'ar'
                        ? 'تم تنزيل ملف الإكسيل بالفعل، ولن يتم تنزيله مرة أخرى عند إعادة المحاولة.'
                        : 'Excel was already downloaded and will not be downloaded again on retry.'}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold leading-relaxed">
                  {pendingMonthlyArchiveRetry.errorMessage}
                </div>

                <div className="p-3 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/30 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'الطلبات المطلوب أرشفتها:' : 'Orders to Archive:'}</span>
                    <span className="font-bold">{pendingMonthlyArchiveRetry.summary.totalOrders}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'المصروفات المطلوب أرشفتها:' : 'Expenses to Archive:'}</span>
                    <span className="font-bold">{pendingMonthlyArchiveRetry.summary.totalExpensesCount}</span>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    onClick={() => {
                      setPendingMonthlyArchiveRetry(null);
                      setIsExportModalOpen(false);
                    }}
                    disabled={isExporting}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                  >
                    {t.close}
                  </button>
                  <button
                    id="owner-retry-monthly-archive-btn"
                    onClick={handleRetryMonthlyArchive}
                    disabled={isExporting}
                    className={`px-5 py-2.5 rounded-xl text-xs font-black text-[#1A0A06] shadow-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                      isExporting ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                    style={{
                      background: 'linear-gradient(135deg, #D4AF37 0%, #B8911F 100%)',
                    }}
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{language === 'ar' ? 'جارٍ إعادة الأرشفة...' : 'Retrying Archive...'}</span>
                      </>
                    ) : (
                      <span>{language === 'ar' ? 'إعادة محاولة الأرشفة' : 'Retry Archive'}</span>
                    )}
                  </button>
                </div>
              </div>
            ) : !exportedSummary ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#2B140E]">
                    <Download className="w-6 h-6 text-[#8C6212]" />
                  </div>
                  <div>
                    <h3
                      className="text-base sm:text-lg font-bold text-[#2B140E]"
                      style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Cinzel', serif" }}
                    >
                      {t.exportConfirmTitle}
                    </h3>
                  </div>
                </div>

                <p className="text-xs text-gray-600 leading-relaxed">
                  {t.exportConfirmDesc}
                </p>

                <div className="p-3.5 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/30 text-xs space-y-1.5">
                  {isLoadingExportPreview ? (
                    <div className="flex items-center justify-center gap-2 py-2 text-[#8C6212] font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {language === 'ar' ? 'جارٍ تحميل إحصائيات الشهر من قاعدة البيانات...' : 'Loading full-month database totals...'}
                      </span>
                    </div>
                  ) : exportPreviewError ? (
                    <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                      {exportPreviewError}
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>{language === 'ar' ? 'الطلبات غير المؤرشفة المصدرة:' : 'Unarchived Orders to Export:'}</span>
                        <span className="font-bold">
                          {exportPreview ? exportPreview.totalOrders : currentMonthOrders.length}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{language === 'ar' ? 'إجمالي المبيعات المصدرة:' : 'Gross Revenue to Export:'}</span>
                        <span className="font-bold">
                          {(exportPreview ? exportPreview.totalRevenue : currentMonthRevenue).toFixed(2)} EGP
                        </span>
                      </div>
                      <div className="flex justify-between text-rose-700">
                        <span>{language === 'ar' ? 'المصروفات غير المؤرشفة:' : 'Active Unarchived Expenses:'}</span>
                        <span className="font-bold">
                          {exportPreview ? exportPreview.totalExpensesCount : activeUnarchivedExpenses.length} (
                          {(exportPreview ? exportPreview.totalExpensesAmount : activeUnarchivedExpensesAmount).toFixed(2)} EGP)
                        </span>
                      </div>
                    </>
                  )}
                  <p className="text-[11px] text-amber-900 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mt-1 leading-relaxed">
                    {language === 'ar'
                      ? 'سيتم توليد ملف إكسيل (.xlsx) بأربع صفحات (الطلبات، تفاصيل الأصناف، تقارير الورديات، جميع المصروفات غير المؤرشفة) وبدء التنزيل فوراً. وفقط بعد بدء التنزيل، سيتم أرشفة كافة الطلبات والمصروفات غير المؤرشفة حتى لحظة التصدير مع بقائها محفوظة بأمان في قاعدة البيانات.'
                      : 'Generates a multi-sheet Excel (.xlsx) file (Orders, Order Items, Shifts Audit, All Unarchived Expenses) and triggers download. Only after download begins, all unarchived orders and expenses up to this moment are archived in the database (zero deletions).'}
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    onClick={() => setIsExportModalOpen(false)}
                    disabled={isExporting}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    id="owner-confirm-export-reset-btn"
                    onClick={handleExecuteExportAndReset}
                    disabled={isExporting}
                    className={`px-5 py-2.5 rounded-xl text-xs font-black text-[#1A0A06] shadow-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                      isExporting ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                    style={{
                      background: 'linear-gradient(135deg, #D4AF37 0%, #B8911F 100%)',
                    }}
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{language === 'ar' ? 'جارٍ التصدير والأرشفة...' : 'Generating & Archiving...'}</span>
                      </>
                    ) : (
                      language === 'ar' ? 'تنزيل إكسيل (.xlsx) وأرشفة الشهر' : 'Download Excel (.xlsx) & Archive Month'
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#2B140E]">
                  {language === 'ar' ? 'تم تنزيل الإكسيل وأرشفة بيانات الشهر بنجاح!' : 'Export Complete & Month Archived!'}
                </h3>
                <div className="p-3.5 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/30 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'الطلبات المصدرة والمؤرشفة:' : 'Exported & Archived Orders:'}</span>
                    <span className="font-bold">{exportedSummary.totalOrders}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'المبيعات المصدرة:' : 'Exported Sales:'}</span>
                    <span className="font-bold">{exportedSummary.totalSales.toFixed(2)} EGP</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>{language === 'ar' ? 'المصروفات المصدرة والمؤرشفة:' : 'Exported & Archived Expenses:'}</span>
                    <span className="font-bold">
                      {exportedSummary.totalExpensesCount ?? 0} ({(exportedSummary.totalExpensesAmount ?? 0).toFixed(2)} EGP)
                    </span>
                  </div>
                  <div className="flex justify-between font-bold pt-1 border-t text-[#8C6212]">
                    <span>Best Seller:</span>
                    <span>
                      {exportedSummary.bestSeller ? exportedSummary.bestSeller.name_en : 'N/A'}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setIsExportModalOpen(false);
                    setExportedSummary(null);
                    setPendingMonthlyArchiveRetry(null);
                  }}
                  className="w-full py-3 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06]"
                >
                  {t.close}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: EXPORT & RESET SHIFT REPORTS CONFIRMATION */}
      {isExportShiftsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-[95vw] sm:max-w-md bg-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-[#D4AF37]/40 space-y-4 max-h-[90vh] overflow-y-auto">
            {!exportedShiftsSummary ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#2B140E]">
                    <Layers className="w-6 h-6 text-[#8C6212]" />
                  </div>
                  <div>
                    <h3
                      className="text-base sm:text-lg font-bold text-[#2B140E]"
                      style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Cinzel', serif" }}
                    >
                      {t.exportShiftsConfirmTitle}
                    </h3>
                  </div>
                </div>

                <p className="text-xs text-gray-600 leading-relaxed">
                  {t.exportShiftsConfirmDesc}
                </p>

                <div className="p-3.5 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/30 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'إجمالي تقارير الورديات:' : 'Total Shift Reports:'}</span>
                    <span className="font-bold">{shiftReports.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'إجمالي مبيعات الورديات:' : 'Total Shift Sales:'}</span>
                    <span className="font-bold">
                      {shiftReports.reduce((sum, s) => sum + (Number(s.total_sales) || 0), 0).toFixed(2)} EGP
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900 bg-amber-50 p-2.5 rounded-lg border border-amber-200 mt-1 leading-relaxed">
                    {language === 'ar'
                      ? 'سيتم توليد ملف إكسيل (.xlsx) يحتوي على كافة تفاصيل الورديات (رقم الوردية، الكاشير، وقت البدء والانتهاء، إجمالي المبيعات، المقبوضات النقدية والرقمية، المصروفات، المتوقع بالنظام، المحصّل الفعلي، والفارق، والملاحظات). وفقط بعد بدء التنزيل بنجاح، سيتم حذف هذه السجلات نهائياً من قاعدة البيانات لتسريع النظام.'
                      : 'Generates a detailed Excel (.xlsx) file containing all shift records (shift number, cashier name, start/end times, total orders, sales, cash/digital breakdown, expenses, expected cash, counted cash, discrepancy, notes, and timestamps). Only after download begins, records will be permanently deleted from the database to optimize system performance.'}
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    onClick={() => setIsExportShiftsModalOpen(false)}
                    disabled={isExportingShifts}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                  >
                    {language === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    id="owner-confirm-export-shifts-btn"
                    onClick={handleExecuteExportAndResetShifts}
                    disabled={isExportingShifts || shiftReports.length === 0}
                    className={`px-5 py-2.5 rounded-xl text-xs font-black text-[#1A0A06] shadow-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                      isExportingShifts || shiftReports.length === 0 ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                    style={{
                      background: 'linear-gradient(135deg, #D4AF37 0%, #B8911F 100%)',
                    }}
                  >
                    {isExportingShifts ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{language === 'ar' ? 'جارٍ التصدير والحذف...' : 'Generating & Resetting...'}</span>
                      </>
                    ) : (
                      language === 'ar' ? 'تنزيل إكسيل (.xlsx) وإعادة تعيين الورديات' : 'Download Excel (.xlsx) & Reset Shifts'
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#2B140E]">
                  {t.exportShiftsSuccessTitle}
                </h3>
                <div className="p-3.5 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/30 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'الورديات المصدرة والمحذوفة:' : 'Exported & Purged Shifts:'}</span>
                    <span className="font-bold">{exportedShiftsSummary.totalShifts}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{language === 'ar' ? 'إجمالي المبيعات الموثقة:' : 'Total Documented Sales:'}</span>
                    <span className="font-bold">{exportedShiftsSummary.totalSales.toFixed(2)} EGP</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setIsExportShiftsModalOpen(false);
                    setExportedShiftsSummary(null);
                  }}
                  className="w-full py-3 rounded-xl text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06]"
                >
                  {t.close}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
