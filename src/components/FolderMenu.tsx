import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '../context/StoreContext';
import { Product, ProductVariantOption } from '../types';
import { SizeKey } from '../utils/productSizes';
import { ProductCard } from './ProductCard';
import {
  MainGroupId,
  SubCategoryConfig,
  MENU_STRUCTURE,
  getGroups,
  getGroup,
  getSubCategories,
  getSubCategory,
  findSubCategoryForProduct,
  filterProductsBySubCategory,
  computeMenuCounts,
} from '../config/menuStructure';
import {
  Coffee,
  CupSoda,
  GlassWater,
  Flame,
  Sparkles,
  Leaf,
  Citrus,
  Package,
  Cake,
  UtensilsCrossed,
  IceCream,
  Grid,
  Layers,
  PieChart,
  Wand2,
  Croissant,
  CircleDot,
  Cookie,
  ArrowLeft,
  Search,
  X,
  ChevronRight,
  FolderOpen,
  Sparkle,
} from 'lucide-react';

interface FolderMenuProps {
  onCustomizeProduct: (product: Product, selectedVariant?: ProductVariantOption | SizeKey) => void;
}

// Icon dictionary helper
const ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  Coffee,
  CupSoda,
  GlassWater,
  Flame,
  Sparkles,
  Leaf,
  Citrus,
  Package,
  Cake,
  UtensilsCrossed,
  IceCream,
  Grid,
  Layers,
  PieChart,
  Wand2,
  Croissant,
  CircleDot,
  Cookie,
};

function renderMenuIcon(iconName: string, className = 'w-5 h-5') {
  const IconComponent = ICON_MAP[iconName] || Coffee;
  return <IconComponent className={className} />;
}

export const FolderMenu: React.FC<FolderMenuProps> = ({ onCustomizeProduct }) => {
  const { language, t, products = [] } = useStore();

  // Search query state
  const [searchQuery, setSearchQuery] = useState('');

  // Read URL parameters on mount
  const getInitialUrlState = (): { group: MainGroupId | null; cat: string | null } => {
    if (typeof window === 'undefined') return { group: null, cat: null };
    const params = new URLSearchParams(window.location.search);
    const g = params.get('group');
    const c = params.get('cat');
    const validGroup = g === 'drinks' || g === 'dessert' ? (g as MainGroupId) : null;
    return { group: validGroup, cat: c };
  };

  const [activeGroupId, setActiveGroupId] = useState<MainGroupId | null>(() => getInitialUrlState().group);
  const [activeCatId, setActiveCatId] = useState<string | null>(() => getInitialUrlState().cat);

  // Compute live product counts per group and per sub-category
  const counts = useMemo(() => computeMenuCounts(products), [products]);

  // Smooth scroll to menu section
  const scrollToMenuSection = useCallback(() => {
    const el = document.getElementById('menu-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Update URL and browser history
  const navigateTo = useCallback(
    (newGroup: MainGroupId | null, newCat: string | null, replace = false) => {
      setActiveGroupId(newGroup);
      setActiveCatId(newCat);

      const url = new URL(window.location.href);
      if (newGroup) {
        url.searchParams.set('group', newGroup);
      } else {
        url.searchParams.delete('group');
      }

      if (newCat) {
        url.searchParams.set('cat', newCat);
      } else {
        url.searchParams.delete('cat');
      }

      if (replace) {
        window.history.replaceState({ group: newGroup, cat: newCat }, '', url.toString());
      } else {
        window.history.pushState({ group: newGroup, cat: newCat }, '', url.toString());
      }

      scrollToMenuSection();
    },
    [scrollToMenuSection]
  );

  // Listen to browser Back / Forward buttons (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const g = params.get('group');
      const c = params.get('cat');
      const validGroup = g === 'drinks' || g === 'dessert' ? (g as MainGroupId) : null;
      setActiveGroupId(validGroup);
      setActiveCatId(c || null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Active configurations
  const activeGroup = useMemo(
    () => (activeGroupId ? getGroup(activeGroupId) : null),
    [activeGroupId]
  );

  const activeSubCategory = useMemo(() => {
    if (!activeGroupId || !activeCatId) return null;
    return getSubCategory(activeGroupId, activeCatId) || null;
  }, [activeGroupId, activeCatId]);

  // Search Results across ALL products
  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const nameEn = (product.name_en || '').toLowerCase();
      const nameAr = (product.name_ar || '').toLowerCase();
      const cat = (product.category || '').toLowerCase();
      const descEn = (product.description_en || '').toLowerCase();
      const descAr = (product.description_ar || '').toLowerCase();
      return (
        nameEn.includes(q) ||
        nameAr.includes(q) ||
        cat.includes(q) ||
        descEn.includes(q) ||
        descAr.includes(q)
      );
    });
  }, [products, searchQuery, isSearching]);

  // Products belonging to the currently selected subcategory (Level 3)
  const level3Products = useMemo(() => {
    if (!activeGroup || !activeSubCategory) return [];
    return filterProductsBySubCategory(products, activeSubCategory, activeGroup.id);
  }, [products, activeGroup, activeSubCategory]);

  // Subcategories with > 0 products for Level 2 (empty ones hidden)
  const availableSubCategories = useMemo(() => {
    if (!activeGroup) return [];
    const list = getSubCategories(activeGroup.id);
    return list.filter((sub) => (counts.subCategoryCounts[sub.id] || 0) > 0);
  }, [activeGroup, counts]);

  // Clear search query
  const handleClearSearch = () => {
    setSearchQuery('');
  };

  return (
    <section id="menu-section" className="py-8 sm:py-12 px-4 sm:px-6 max-w-7xl w-full mx-auto space-y-6 sm:space-y-8">
      {/* 1. SECTION TITLE & PROMISE */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#8C6212] text-xs font-black tracking-wider uppercase">
          <Sparkle className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>{language === 'ar' ? 'منيو شوكلت هاوس الحصري' : 'Chocolate House Menu'}</span>
        </div>
        <h2
          className="text-2xl sm:text-3xl md:text-4xl font-black text-[#2B140E] tracking-tight"
          style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Playfair Display', serif" }}
        >
          {language === 'ar' ? 'استكشف قائمتنا الفاخرة' : 'Explore Our Handcrafted Menu'}
        </h2>
        <p className="text-xs sm:text-sm text-[#2B140E]/70 max-w-xl mx-auto">
          {language === 'ar'
            ? 'تصفح تشكيلتنا المميزة من المشروبات والحلويات بسهولة حسب القسم المفضل لديك'
            : 'Browse through our curated drinks & desserts by selecting your favorite category'}
        </p>
      </div>

      {/* 2. GLOBAL SEARCH BAR */}
      <div className="max-w-xl mx-auto w-full">
        <div className="relative flex items-center">
          <input
            type="text"
            id="menu-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              language === 'ar'
                ? 'ابحث في كل المنتجات (قهوة، لوتس، وافل، نوتيلا...)'
                : 'Search all items (Latte, Molten, Waffle, Nutella...)'
            }
            className="w-full pl-11 pr-11 py-3 sm:py-3.5 rounded-full border border-[#D4AF37]/40 bg-white text-xs sm:text-sm text-[#2B140E] placeholder-[#2B140E]/50 shadow-xs focus:outline-hidden focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 transition-all"
          />
          <Search className="w-4 h-4 text-[#8C6212] absolute left-4 pointer-events-none" />
          {searchQuery && (
            <button
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute right-3.5 p-1 rounded-full text-[#8C6212] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 3. SEARCH RESULTS MODE (Shown if user is searching) */}
      {isSearching ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-[#D4AF37]/30 rounded-2xl p-4 shadow-xs">
            <div>
              <p className="text-sm font-bold text-[#2B140E]">
                {language === 'ar' ? 'نتائج البحث عن:' : 'Search results for:'}{' '}
                <span className="text-[#8C6212]">"{searchQuery}"</span>
              </p>
              <p className="text-xs text-[#2B140E]/60 mt-0.5">
                {searchResults.length} {language === 'ar' ? 'صنف متوفر' : 'items found'}
              </p>
            </div>
            <button
              onClick={handleClearSearch}
              className="px-3.5 py-1.5 text-xs font-bold rounded-full bg-[#D4AF37]/20 text-[#8C6212] hover:bg-[#D4AF37]/30 transition-colors"
            >
              {language === 'ar' ? 'إلغاء البحث ✕' : 'Clear Search ✕'}
            </button>
          </div>

          {searchResults.length === 0 ? (
            <div className="py-16 text-center space-y-4 bg-white rounded-3xl border border-[#D4AF37]/20 p-8 shadow-xs">
              <Coffee className="w-12 h-12 text-[#D4AF37] mx-auto opacity-40" />
              <h3 className="text-base sm:text-lg font-bold text-[#2B140E]">
                {language === 'ar' ? 'لم نتمكن من العثور على نتائج تطابق بحثك' : 'No items match your search'}
              </h3>
              <p className="text-xs text-[#2B140E]/70 max-w-sm mx-auto">
                {language === 'ar'
                  ? 'جرب البحث بكلمة أخرى أو تصفح الأقسام الرئيسية مباشرة.'
                  : 'Try adjusting your search keywords or browse the main categories.'}
              </p>
              <button
                onClick={handleClearSearch}
                className="px-6 py-2.5 rounded-full text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-colors"
              >
                {language === 'ar' ? 'العودة للمنيو' : 'Back to Menu'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {searchResults.map((product) => {
                const { group, subCategory } = findSubCategoryForProduct(product);
                return (
                  <div key={product.id} className="flex flex-col">
                    {/* Category Path Badge */}
                    <div className="mb-1.5 px-2 flex items-center gap-1.5 text-[11px] font-bold text-[#8C6212]">
                      <span className="opacity-80">
                        {language === 'ar' ? group.name_ar : group.name_en}
                      </span>
                      <span>›</span>
                      <span className="text-[#2B140E]">
                        {language === 'ar' ? subCategory.name_ar : subCategory.name_en}
                      </span>
                    </div>
                    <ProductCard product={product} onCustomize={onCustomizeProduct} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* 4. 3-LEVEL FOLDER NAVIGATION MODE */
        <div className="space-y-6">
          {/* NAVIGATION BREADCRUMB & BACK HEADER (Level 2 & Level 3) */}
          {(activeGroupId || activeCatId) && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white/90 backdrop-blur-xs border border-[#D4AF37]/30 rounded-2xl p-3 sm:p-4 shadow-xs">
              {/* Back Button */}
              <button
                onClick={() => {
                  if (activeCatId) {
                    // Back from Level 3 to Level 2
                    navigateTo(activeGroupId, null);
                  } else {
                    // Back from Level 2 to Level 1
                    navigateTo(null, null);
                  }
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-full bg-[#FFFBF5] border border-[#D4AF37]/40 text-xs sm:text-sm font-bold text-[#2B140E] hover:bg-[#D4AF37]/20 transition-all active:scale-95 cursor-pointer shadow-xs"
              >
                <ArrowLeft className={`w-4 h-4 text-[#8C6212] transition-transform ${language === 'ar' ? 'rotate-180' : ''}`} />
                <span>
                  {activeCatId
                    ? language === 'ar'
                      ? `الرجوع إلى ${activeGroup ? activeGroup.name_ar : 'الأقسام'}`
                      : `Back to ${activeGroup ? activeGroup.name_en : 'Categories'}`
                    : language === 'ar'
                    ? 'الرجوع للقائمة الرئيسية'
                    : 'Back to Main Menu'}
                </span>
              </button>

              {/* Breadcrumb Trail */}
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                <button
                  onClick={() => navigateTo(null, null)}
                  className="text-[#8C6212] hover:text-[#2B140E] hover:underline transition-colors min-h-[36px] flex items-center px-1"
                >
                  {language === 'ar' ? 'المنيو' : 'Menu'}
                </button>

                {activeGroup && (
                  <>
                    <span className="text-[#D4AF37] font-normal">›</span>
                    {activeCatId ? (
                      <button
                        onClick={() => navigateTo(activeGroup.id, null)}
                        className="text-[#8C6212] hover:text-[#2B140E] hover:underline transition-colors min-h-[36px] flex items-center px-1"
                      >
                        {language === 'ar' ? activeGroup.name_ar : activeGroup.name_en}
                      </button>
                    ) : (
                      <span className="text-[#2B140E] px-1">
                        {language === 'ar' ? activeGroup.name_ar : activeGroup.name_en}
                      </span>
                    )}
                  </>
                )}

                {activeSubCategory && (
                  <>
                    <span className="text-[#D4AF37] font-normal">›</span>
                    <span className="text-[#2B140E] px-1">
                      {language === 'ar' ? activeSubCategory.name_ar : activeSubCategory.name_en}
                    </span>
                  </>
                )}
              </nav>
            </div>
          )}

          {/* =======================================================================
              LEVEL 1: MAIN GROUPS (Drinks | Dessert)
              ======================================================================= */}
          {!activeGroupId && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8">
                {getGroups().map((group) => {
                  const count = counts.groupCounts[group.id] || 0;
                  const isDrinks = group.id === 'drinks';

                  return (
                    <div
                      key={group.id}
                      onClick={() => navigateTo(group.id, null)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          navigateTo(group.id, null);
                        }
                      }}
                      className="group relative overflow-hidden rounded-3xl cursor-pointer border border-[#D4AF37]/40 shadow-xl hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 active:scale-[0.99] flex flex-col justify-between min-h-[280px] sm:min-h-[320px] lg:min-h-[360px]"
                      style={{
                        background: isDrinks
                          ? 'linear-gradient(145deg, #240E08 0%, #150805 100%)'
                          : 'linear-gradient(145deg, #301108 0%, #170703 100%)',
                      }}
                    >
                      {/* Ambient Image Background with luxury dark overlay */}
                      <div className="absolute inset-0 z-0">
                        <img
                          src={group.image}
                          alt={group.name_en}
                          className="w-full h-full object-cover opacity-35 group-hover:opacity-45 group-hover:scale-105 transition-all duration-700 ease-out"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#150805] via-[#150805]/70 to-transparent" />
                      </div>

                      {/* Top Header Badge */}
                      <div className="relative z-10 p-5 sm:p-7 flex items-center justify-between">
                        <div className="p-3 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#F7E7A9] backdrop-blur-xs group-hover:scale-110 transition-transform">
                          {renderMenuIcon(group.iconName, 'w-6 h-6 sm:w-7 sm:h-7')}
                        </div>

                        {/* Product Count Pill */}
                        <div className="px-3.5 py-1.5 rounded-full bg-[#1A0A06]/80 border border-[#D4AF37]/50 text-[#F7E7A9] text-xs font-bold backdrop-blur-xs shadow-md">
                          {count} {language === 'ar' ? 'صنف متوفر' : 'Items'}
                        </div>
                      </div>

                      {/* Bottom Content Area */}
                      <div className="relative z-10 p-5 sm:p-7 space-y-3">
                        <div className="space-y-1">
                          <h3
                            className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#FFF5E1] tracking-tight group-hover:text-[#F7E7A9] transition-colors"
                            style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Playfair Display', serif" }}
                          >
                            {language === 'ar' ? group.name_ar : group.name_en}
                          </h3>
                          <p className="text-xs sm:text-sm text-[#F7E7A9]/80 line-clamp-2 max-w-md">
                            {language === 'ar' ? group.tagline_ar : group.tagline_en}
                          </p>
                        </div>

                        {/* Call to Action Bar */}
                        <div className="pt-2 flex items-center gap-2 text-xs sm:text-sm font-bold text-[#F7E7A9] group-hover:text-white transition-colors">
                          <span>
                            {language === 'ar' ? `استكشف أقسام ${group.name_ar}` : `Explore ${group.name_en} Categories`}
                          </span>
                          <ChevronRight className={`w-4 h-4 text-[#D4AF37] group-hover:translate-x-1 transition-transform ${language === 'ar' ? 'rotate-180 group-hover:-translate-x-1' : ''}`} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =======================================================================
              LEVEL 2: SUB-CATEGORIES OF SELECTED GROUP
              ======================================================================= */}
          {activeGroupId && !activeCatId && activeGroup && (
            <div className="space-y-6">
              {/* Group Banner Header */}
              <div
                className="relative overflow-hidden rounded-3xl p-6 sm:p-8 text-[#FFF5E1] border border-[#D4AF37]/40 shadow-xl"
                style={{
                  background: 'linear-gradient(135deg, #240E08 0%, #150805 100%)',
                }}
              >
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="p-3.5 rounded-2xl bg-[#D4AF37]/25 border border-[#D4AF37]/50 text-[#F7E7A9] shrink-0">
                      {renderMenuIcon(activeGroup.iconName, 'w-7 h-7 sm:w-8 sm:h-8')}
                    </div>
                    <div>
                      <h3
                        className="text-2xl sm:text-3xl font-black text-[#FFF5E1]"
                        style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Playfair Display', serif" }}
                      >
                        {language === 'ar' ? activeGroup.name_ar : activeGroup.name_en}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#F7E7A9]/80 mt-1 max-w-lg">
                        {language === 'ar' ? activeGroup.tagline_ar : activeGroup.tagline_en}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 py-2 rounded-2xl bg-black/40 border border-[#D4AF37]/30 text-center shrink-0 self-start sm:self-auto">
                    <span className="text-xs text-[#F7E7A9]/70 block">
                      {language === 'ar' ? 'إجمالي الأصناف' : 'Total Items'}
                    </span>
                    <span className="text-lg sm:text-xl font-black text-[#D4AF37]">
                      {counts.groupCounts[activeGroup.id] || 0}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sub-categories Grid (2 cols mobile, 3-4 desktop) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {availableSubCategories.map((subCat) => {
                  const itemCount = counts.subCategoryCounts[subCat.id] || 0;

                  return (
                    <div
                      key={subCat.id}
                      onClick={() => navigateTo(activeGroup.id, subCat.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          navigateTo(activeGroup.id, subCat.id);
                        }
                      }}
                      className="group relative bg-white rounded-2xl sm:rounded-3xl border border-[#D4AF37]/30 p-3.5 sm:p-5 shadow-xs hover:shadow-lg transition-all duration-300 hover:-translate-y-1 active:scale-[0.98] flex flex-col justify-between min-h-[160px] sm:min-h-[200px] cursor-pointer"
                    >
                      {/* Top Row: Icon + Count */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="p-2 sm:p-2.5 rounded-xl bg-[#FFFBF5] border border-[#D4AF37]/40 text-[#8C6212] group-hover:bg-[#2B140E] group-hover:text-[#F7E7A9] transition-colors">
                          {renderMenuIcon(subCat.iconName, 'w-5 h-5 sm:w-6 sm:h-6')}
                        </div>

                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#D4AF37]/15 text-[#8C6212]">
                          {itemCount} {language === 'ar' ? 'أصناف' : 'items'}
                        </span>
                      </div>

                      {/* Bottom Row: Name + Arrow */}
                      <div className="pt-4 space-y-1">
                        <h4
                          className="text-sm sm:text-base font-bold text-[#2B140E] group-hover:text-[#8C6212] transition-colors line-clamp-1"
                          style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Playfair Display', serif" }}
                        >
                          {language === 'ar' ? subCat.name_ar : subCat.name_en}
                        </h4>
                        <p className="text-[11px] text-[#2B140E]/60 line-clamp-1 hidden sm:block">
                          {language === 'ar' ? subCat.description_ar : subCat.description_en}
                        </p>
                        <div className="flex items-center gap-1 text-[11px] font-bold text-[#8C6212] pt-1">
                          <span>{language === 'ar' ? 'تصفح الأصناف' : 'View Items'}</span>
                          <ChevronRight className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform ${language === 'ar' ? 'rotate-180 group-hover:-translate-x-0.5' : ''}`} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =======================================================================
              LEVEL 3: PRODUCTS OF THE CHOSEN SUB-CATEGORY
              ======================================================================= */}
          {activeGroupId && activeCatId && activeSubCategory && activeGroup && (
            <div className="space-y-6">
              {/* Sub-category Header Banner */}
              <div className="bg-white rounded-3xl border border-[#D4AF37]/35 p-5 sm:p-7 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="p-3 rounded-2xl bg-[#FFFBF5] border border-[#D4AF37]/50 text-[#8C6212] shrink-0">
                    {renderMenuIcon(activeSubCategory.iconName, 'w-6 h-6 sm:w-7 sm:h-7')}
                  </div>
                  <div>
                    <h3
                      className="text-xl sm:text-2xl font-black text-[#2B140E]"
                      style={{ fontFamily: language === 'ar' ? "'Cairo', sans-serif" : "'Playfair Display', serif" }}
                    >
                      {language === 'ar' ? activeSubCategory.name_ar : activeSubCategory.name_en}
                    </h3>
                    <p className="text-xs text-[#2B140E]/70 mt-0.5">
                      {language === 'ar'
                        ? activeSubCategory.description_ar
                        : activeSubCategory.description_en}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#D4AF37]/20 text-[#8C6212]">
                    {level3Products.length} {language === 'ar' ? 'أصناف متوفرة' : 'items available'}
                  </span>
                </div>
              </div>

              {/* Products Grid (Reusing existing ProductCard component unchanged) */}
              {level3Products.length === 0 ? (
                <div className="py-14 text-center space-y-4 bg-white rounded-3xl border border-[#D4AF37]/20 p-8 shadow-xs">
                  <Coffee className="w-12 h-12 text-[#D4AF37] mx-auto opacity-40" />
                  <h4 className="text-base font-bold text-[#2B140E]">
                    {language === 'ar' ? 'لا توجد أصناف في هذا القسم حالياً' : 'No items in this category currently'}
                  </h4>
                  <p className="text-xs text-[#2B140E]/70 max-w-sm mx-auto">
                    {language === 'ar'
                      ? 'يمكنك الرجوع لتصفح باقي الأقسام اللذيذة في شوكلت هاوس.'
                      : 'You can explore other delicious categories from the menu.'}
                  </p>
                  <button
                    onClick={() => navigateTo(activeGroup.id, null)}
                    className="px-6 py-2.5 rounded-full text-xs font-bold bg-[#2B140E] text-[#F7E7A9] hover:bg-[#1A0A06] transition-colors"
                  >
                    {language === 'ar' ? 'الرجوع للأقسام' : 'Back to Categories'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 pb-6">
                  {level3Products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onCustomize={onCustomizeProduct}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
