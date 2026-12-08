import { Language, Product, ProductVariantOption } from '../types';
import { isProductSizeEnabled, getProductSizeLabels } from './productSizes';

export type VariantPresetKey = 'cup_can' | 'waffle_pieces' | 'small_large';

/**
 * Safely parses `variant_options` whether it arrives as JSONB array or JSON string.
 */
export function normalizeVariantOptions(raw: unknown): ProductVariantOption[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }

  return list
    .map((item, idx): ProductVariantOption | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const labelAr = String(obj.label_ar ?? obj.label ?? '').trim();
      const labelEn = obj.label_en != null ? String(obj.label_en).trim() : undefined;
      if (!labelAr && !labelEn) return null;

      const mode = obj.price_mode === 'absolute' ? 'absolute' : 'delta';
      const rawDelta = Number(obj.price_delta ?? 0);
      const rawPrice = obj.price != null ? Number(obj.price) : undefined;
      const rawSort = Number(obj.sort_order ?? idx);

      return {
        id: String(obj.id || `var-${idx + 1}`),
        label_ar: labelAr || labelEn || `خيار ${idx + 1}`,
        label_en: labelEn || labelAr,
        price_mode: mode,
        price_delta: Number.isFinite(rawDelta) && rawDelta >= 0 ? rawDelta : 0,
        price: rawPrice != null && Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : undefined,
        sort_order: Number.isFinite(rawSort) ? rawSort : idx,
      };
    })
    .filter((v): v is ProductVariantOption => v !== null)
    .sort((a, b) => a.sort_order - b.sort_order);
}

/**
 * Returns the single unified list of variants for a product.
 * - Prefers `has_variants` + `variant_options` (owner-managed JSONB).
 * - Falls back ONLY for legacy un-migrated rows where `has_variants` is undefined and `has_multiple_sizes` is enabled.
 * - Returns [] if variants are disabled or absent.
 */
export function getProductVariants(product?: Partial<Product> | null): ProductVariantOption[] {
  if (!product) return [];

  if (product.has_variants === false) {
    return [];
  }

  const normalized = normalizeVariantOptions(product.variant_options);
  if (product.has_variants && normalized.length > 0) {
    return normalized;
  }

  // Backward compatibility for legacy un-migrated products using has_multiple_sizes
  if (product.has_variants === undefined && isProductSizeEnabled(product)) {
    const labels = getProductSizeLabels(product);
    const smallPrice = Number(product.price_small);
    const largePrice = Number(product.price_large);
    return [
      {
        id: 'legacy-small',
        label_ar: labels.small.ar,
        label_en: labels.small.en,
        price_mode: 'absolute',
        price: smallPrice,
        sort_order: 0,
      },
      {
        id: 'legacy-large',
        label_ar: labels.large.ar,
        label_en: labels.large.en,
        price_mode: 'absolute',
        price: largePrice,
        sort_order: 1,
      },
    ];
  }

  return [];
}

/**
 * Checks whether a product has at least one enabled variant option.
 */
export function hasProductVariants(product?: Partial<Product> | null): boolean {
  return getProductVariants(product).length > 0;
}

/**
 * Computes the base price of a product before flavor/topping add-ons.
 */
export function getProductBasePrice(product: Pick<Product, 'price' | 'discount_price'>): number {
  const regular = Number(product.price) || 0;
  const discount = product.discount_price != null ? Number(product.discount_price) : undefined;
  if (discount != null && Number.isFinite(discount) && discount > 0 && discount < regular) {
    return discount;
  }
  return Math.max(0, regular);
}

/**
 * Resolves the unit base price for a specific variant option.
 */
export function resolveVariantPrice(
  product: Pick<Product, 'price' | 'discount_price'>,
  variant?: ProductVariantOption | null
): number {
  const base = getProductBasePrice(product);
  if (!variant) return base;
  if (variant.price_mode === 'absolute' && variant.price != null && Number.isFinite(Number(variant.price))) {
    return Math.max(0, Number(variant.price));
  }
  const delta = Number(variant.price_delta) || 0;
  return Math.max(0, base + (Number.isFinite(delta) ? delta : 0));
}

/**
 * Formats a variant option display label for the UI.
 */
export function getVariantLabel(variant: ProductVariantOption, language: Language = 'ar'): string {
  if (language === 'ar') {
    return variant.label_ar || variant.label_en || '';
  }
  return variant.label_en || variant.label_ar || '';
}

/**
 * Builds preset variant templates for the Owner Dashboard product editor.
 */
export function buildVariantPreset(
  preset: VariantPresetKey,
  basePrice = 0
): ProductVariantOption[] {
  const safeBase = Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0;

  if (preset === 'cup_can') {
    return [
      {
        id: 'cup',
        label_ar: 'كوباية',
        label_en: 'Cup',
        price_mode: 'delta',
        price_delta: 0,
        sort_order: 0,
      },
      {
        id: 'can',
        label_ar: 'كان',
        label_en: 'Can',
        price_mode: 'delta',
        price_delta: 25,
        sort_order: 1,
      },
    ];
  }

  if (preset === 'waffle_pieces') {
    return [
      {
        id: 'pcs-12',
        label_ar: '12 قطعة',
        label_en: '12 Pieces',
        price_mode: 'absolute',
        price: safeBase || 80,
        sort_order: 0,
      },
      {
        id: 'pcs-24',
        label_ar: '24 قطعة',
        label_en: '24 Pieces',
        price_mode: 'absolute',
        price: safeBase > 0 ? Math.round(safeBase * 1.8) : 145,
        sort_order: 1,
      },
    ];
  }

  // 'small_large'
  return [
    {
      id: 'small',
      label_ar: 'صغير',
      label_en: 'Small',
      price_mode: 'absolute',
      price: safeBase || 70,
      sort_order: 0,
    },
    {
      id: 'large',
      label_ar: 'كبير',
      label_en: 'Large',
      price_mode: 'absolute',
      price: safeBase > 0 ? safeBase + 30 : 100,
      sort_order: 1,
    },
  ];
}

/**
 * Checks whether a category typically represents iced / cold beverages.
 */
export function isColdDrinkCategory(category?: string): boolean {
  if (!category) return false;
  const c = category.trim().toLowerCase();
  return c === 'iced coffee' || c === 'frappe' || c === 'mojito' || c === 'milk check';
}

/**
 * Checks whether a category represents waffles / pancakes with piece variants.
 */
export function isWaffleOrPancakeCategory(category?: string): boolean {
  if (!category) return false;
  const c = category.trim().toLowerCase();
  return c === 'tart waffles' || c === 'waffle stick' || c === 'ban cake' || c.includes('waffle');
}
