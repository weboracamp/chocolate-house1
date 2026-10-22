import { CategoryType, Product } from '../types';

export type MainGroupId = 'drinks' | 'dessert';

export interface SubCategoryConfig {
  id: string;
  name_en: string;
  name_ar: string;
  description_en?: string;
  description_ar?: string;
  iconName: string;
  image?: string;
  matches: string[];
  primaryCategory: CategoryType;
}

export interface MenuGroupConfig {
  id: MainGroupId;
  name_en: string;
  name_ar: string;
  tagline_en: string;
  tagline_ar: string;
  iconName: string;
  image?: string;
  gradient: string;
  subCategories: SubCategoryConfig[];
}

export const MENU_STRUCTURE: MenuGroupConfig[] = [
  {
    id: 'drinks',
    name_en: 'Drinks',
    name_ar: 'المشروبات',
    tagline_en: 'Specialty coffee, iced beverages, handcrafted frappes & mojitos',
    tagline_ar: 'قهوة مختصة، مشروبات مثلجة، فرابيه وموهيتو منعش',
    iconName: 'Coffee',
    image: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?q=80&w=1200&auto=format&fit=crop',
    gradient: 'from-[#2B140E] via-[#3D1A10] to-[#1A0A06]',
    subCategories: [
      {
        id: 'hot-coffee',
        name_en: 'Hot Coffee',
        name_ar: 'قهوة ساخنة',
        description_en: 'Espresso, Americano, Cortado, Latte, Flat White & Cappuccino',
        description_ar: 'إسبريسو، أمريكانو، كورتادو، لاتيه، فلات وايت وكابتشينو',
        iconName: 'Coffee',
        image: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?q=80&w=800&auto=format&fit=crop',
        matches: ['Hot coffee', 'Hot Coffee', 'hot coffee', 'hot-coffee', 'espresso', 'latte', 'cappuccino'],
        primaryCategory: 'Hot coffee',
      },
      {
        id: 'iced-coffee',
        name_en: 'Iced Coffee',
        name_ar: 'قهوة مثلجة',
        description_en: 'Iced Latte, Spanish Latte, Iced Caramel Macchiato & Cold Brew',
        description_ar: 'آيس لاتيه، سبانش لاتيه مثلج، آيس كراميل ماكياتو',
        iconName: 'CupSoda',
        image: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?q=80&w=800&auto=format&fit=crop',
        matches: ['Iced coffee', 'Iced Coffee', 'iced coffee', 'iced-coffee', 'cold brew'],
        primaryCategory: 'Iced coffee',
      },
      {
        id: 'milk-shakes',
        name_en: 'Milk Shakes',
        name_ar: 'ميلك شيك',
        description_en: 'Creamy artisanal milkshakes blended with Belgian chocolate and fruits',
        description_ar: 'ميلك شيك غني بالكريمة والشوكولاتة واللوتس والفواكه',
        iconName: 'GlassWater',
        image: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?q=80&w=800&auto=format&fit=crop',
        matches: ['Milk Check', 'Milk Shakes', 'Milkshake', 'Milk Shake', 'milk check', 'milkshakes', 'milk-shake'],
        primaryCategory: 'Milk Check',
      },
      {
        id: 'turkish-coffee',
        name_en: 'Turkish Coffee',
        name_ar: 'قهوة تركي',
        description_en: 'Authentic rich Turkish coffee with thick crema & aromatic cardamom',
        description_ar: 'قهوة تركي أصلية بوش كريمي ونكهة مضبوطة بالهيل',
        iconName: 'Flame',
        image: 'https://images.unsplash.com/photo-1541167760496-1628856ab772?q=80&w=800&auto=format&fit=crop',
        matches: ['Turkish coffee', 'Turkish Coffee', 'turkish coffee', 'turkish'],
        primaryCategory: 'Turkish coffee',
      },
      {
        id: 'coffee-frappe',
        name_en: 'Coffee Frappe',
        name_ar: 'فرابيه',
        description_en: 'Blended ice coffee, caramel, mocha, and whipped cream indulgence',
        description_ar: 'مشروبات فرابيه مثلجة ومخفوقة بالكراميل والشوكولاتة',
        iconName: 'Sparkles',
        image: 'https://images.unsplash.com/photo-1577968897966-3d4325b36b61?q=80&w=800&auto=format&fit=crop',
        matches: ['Frappe', 'Coffee Frappe', 'frappe', 'coffee-frappe'],
        primaryCategory: 'Frappe',
      },
      {
        id: 'matcha',
        name_en: 'Matcha',
        name_ar: 'ماتشا',
        description_en: 'Ceremonial grade Japanese green tea latte, iced and hot creations',
        description_ar: 'ماتشا يابانية أصلية فاخرة بالحليب الساخن والبارد',
        iconName: 'Leaf',
        image: 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?q=80&w=800&auto=format&fit=crop',
        matches: ['Matcha', 'matcha', 'Matcha Latte'],
        primaryCategory: 'Matcha',
      },
      {
        id: 'hot-drinks',
        name_en: 'Hot Drinks',
        name_ar: 'مشروبات ساخنة',
        description_en: 'Rich hot chocolate, spiced teas, chai latte, and herbal infusions',
        description_ar: 'هوت شوكليت غني، شاي متبل ومشروبات دافئة مريحة',
        iconName: 'Flame',
        image: 'https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?q=80&w=800&auto=format&fit=crop',
        matches: ['Hot Drinks', 'Hot Drink', 'hot drinks', 'hot-drinks', 'Hot Chocolate', 'Tea'],
        primaryCategory: 'Hot coffee',
      },
      {
        id: 'iced-mojito',
        name_en: 'Iced Mojito',
        name_ar: 'موهيتو مثلج',
        description_en: 'Fresh mint, lime, passion fruit, blueberries, and sparkling soda',
        description_ar: 'موهيتو منعش بالنعناع والليمون مع صودا فوارة وفواكه طبيعية',
        iconName: 'Citrus',
        image: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?q=80&w=800&auto=format&fit=crop',
        matches: ['Mojito', 'Iced Mojito', 'mojito', 'iced-mojito'],
        primaryCategory: 'Mojito',
      },
      {
        id: 'beverage-bottles',
        name_en: 'Beverage Bottles',
        name_ar: 'زجاجات جاهزة',
        description_en: 'Pre-bottled signature Cold Brew, Iced Spanish Latte & signature blends',
        description_ar: 'زجاجات قهوة ومشروبات جاهزة للمشاركة والتنقل',
        iconName: 'Package',
        image: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?q=80&w=800&auto=format&fit=crop',
        matches: ['Beverage Bottle', 'Beverage Bottles', 'beverage bottle', 'bottles'],
        primaryCategory: 'Beverage Bottle',
      },
    ],
  },
  {
    id: 'dessert',
    name_en: 'Dessert',
    name_ar: 'الحلويات',
    tagline_en: 'Molten cakes, Belgian chocolate pots, waffles, cheesecakes & pastries',
    tagline_ar: 'مولتن كيك ساخن، طواجن نوتيلا، وافل مقرمش وتشيز كيك فاخر',
    iconName: 'Cake',
    image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?q=80&w=1200&auto=format&fit=crop',
    gradient: 'from-[#3D1408] via-[#2B1006] to-[#1A0A06]',
    subCategories: [
      {
        id: 'nutella-pots',
        name_en: 'Nutella Pots',
        name_ar: 'طواجن نوتيلا',
        description_en: 'Signature warm baked clay pots filled with molten Nutella & toppings',
        description_ar: 'طواجن فخار ساخنة غارقة في شوكولاتة نوتيلا والإضافات اللذيذة',
        iconName: 'UtensilsCrossed',
        image: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?q=80&w=800&auto=format&fit=crop',
        matches: ['Nutella', 'Nutella Pots', 'Tagines', 'طواجن', 'طواجن نوتيلا', 'طاجن نوتيلا', 'nutella'],
        primaryCategory: 'Nutella',
      },
      {
        id: 'molten-cake',
        name_en: 'Molten Cake',
        name_ar: 'مولتن كيك',
        description_en: 'Decadent warm chocolate cake with an erupting molten Belgian center',
        description_ar: 'كيكة الشوكولاتة الشهيرة بقلب بلجيكي منصهر يقدم ساخناً',
        iconName: 'Flame',
        image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?q=80&w=800&auto=format&fit=crop',
        matches: ['Molten Cake', 'molten cake', 'molten-cake', 'Molten'],
        primaryCategory: 'Molten Cake',
      },
      {
        id: 'ice-cream',
        name_en: 'Ice Cream',
        name_ar: 'آيس كريم',
        description_en: 'Artisanal Italian gelato scoops, sundaes, and premium Belgian dips',
        description_ar: 'جيلاتو إيطالي ناعم بنكهات غنية مع صوصات شوكولاتة فاخرة',
        iconName: 'IceCream',
        image: 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?q=80&w=800&auto=format&fit=crop',
        matches: ['Ice Cream', 'ice cream', 'ice-cream', 'gelato'],
        primaryCategory: 'Ice Cream',
      },
      {
        id: 'waffle-tart',
        name_en: 'Waffle Tart',
        name_ar: 'تارت وافل',
        description_en: 'Crispy golden Brussels waffle tarts smothered in premium chocolates',
        description_ar: 'تارت وافل مقرمش ومحشو بالشوكولاتة البلجيكية والفواكه',
        iconName: 'Grid',
        image: 'https://images.unsplash.com/photo-1562376552-0d160a2f238d?q=80&w=800&auto=format&fit=crop',
        matches: ['Tart Waffles', 'Waffle Tart', 'tart waffles', 'waffle-tart', 'tart waffle'],
        primaryCategory: 'Tart Waffles',
      },
      {
        id: 'nutella-fatteh',
        name_en: 'Nutella Fatteh',
        name_ar: 'فتة نوتيلا',
        description_en: 'Layered crunchy wafer bites drenched with warm melted Nutella chocolate',
        description_ar: 'طبقات مقرمشة غارقة بصوص النوتيلا الساخن والمكسرات',
        iconName: 'Layers',
        image: 'https://images.unsplash.com/photo-1587314168485-3236d6710814?q=80&w=800&auto=format&fit=crop',
        matches: ['Nutella Fatteh', 'fatteh', 'فتة نوتيلا', 'nutella fatteh'],
        primaryCategory: 'Nutella',
      },
      {
        id: 'cheesecake',
        name_en: 'Cheesecake',
        name_ar: 'تشيز كيك',
        description_en: 'Velvety New York style cheesecake with Lotus, berries, or chocolate',
        description_ar: 'تشيز كيك كريمي مخملي بصوص اللوتس أو التوت أو الشوكولاتة',
        iconName: 'PieChart',
        image: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?q=80&w=800&auto=format&fit=crop',
        matches: ['Cheese Cake', 'Cheesecake', 'cheese cake', 'cheese-cake'],
        primaryCategory: 'Cheese Cake',
      },
      {
        id: 'pancakes',
        name_en: 'Pancakes',
        name_ar: 'بان كيك',
        description_en: 'Fluffy mini and classic pancake stacks drizzled in sweet sauces',
        description_ar: 'قطع بان كيك هشة وطرية مغطاة بأشهى صوصات الشوكولاتة',
        iconName: 'Layers',
        image: 'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?q=80&w=800&auto=format&fit=crop',
        matches: ['Ban Cake', 'Pancakes', 'pancakes', 'ban cake', 'pancake'],
        primaryCategory: 'Ban Cake',
      },
      {
        id: 'waffle-sticks',
        name_en: 'Waffle Sticks',
        name_ar: 'وافل ستيك',
        description_en: 'Freshly baked waffle lollipops coated in chocolates & crunchy toppings',
        description_ar: 'أعواد وافل مقرمشة مكسوة بالشوكولاتة والإضافات المميزة',
        iconName: 'Wand2',
        image: 'https://images.unsplash.com/photo-1568051243851-f9b136146e97?q=80&w=800&auto=format&fit=crop',
        matches: ['Waffle Stick', 'Waffle Sticks', 'waffle stick', 'waffle-stick'],
        primaryCategory: 'Waffle Stick',
      },
      {
        id: 'tiramisu',
        name_en: 'Tiramisu',
        name_ar: 'تيراميسو',
        description_en: 'Classic Italian espresso-soaked ladyfingers with mascarpone cream',
        description_ar: 'تيراميسو إيطالي كلاسيكي مشبع بقهوة الإسبريسو وكريمة الماسكاربوني',
        iconName: 'Coffee',
        image: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?q=80&w=800&auto=format&fit=crop',
        matches: ['Tiramisu', 'tiramisu'],
        primaryCategory: 'Tiramisu',
      },
      {
        id: 'croissant',
        name_en: 'Croissant',
        name_ar: 'كرواسون ومخبوزات',
        description_en: 'Flaky buttery French croissants stuffed with melted chocolate & cheese',
        description_ar: 'كرواسون فرنسي هش بالزبدة محشو بالشوكولاتة أو الجبن',
        iconName: 'Croissant',
        image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?q=80&w=800&auto=format&fit=crop',
        matches: ['Cuisson', 'Croissant', 'cuisson', 'croissant', 'croissants'],
        primaryCategory: 'Cuisson',
      },
      {
        id: 'cinnabon',
        name_en: 'Cinnabon',
        name_ar: 'سينابون',
        description_en: 'Warm cinnamon rolls glazed with rich cream cheese and caramel sauces',
        description_ar: 'لفائف القرفة الساخنة مع صوص الجبن الكريمة والكراميل',
        iconName: 'Sparkles',
        image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?q=80&w=800&auto=format&fit=crop',
        matches: ['Cinnabon', 'cinnabon', 'سينابون', 'cinnamon rolls'],
        primaryCategory: 'Cuisson',
      },
      {
        id: 'donuts',
        name_en: 'Donuts',
        name_ar: 'دونات',
        description_en: 'Fluffy glazed donuts filled with pistachio, Nutella, and custard creams',
        description_ar: 'دونات طازجة وهشة بحشوات وتغطيات الشوكولاتة واللوتس',
        iconName: 'CircleDot',
        image: 'https://images.unsplash.com/photo-1527515637462-cff94eecc1ac?q=80&w=800&auto=format&fit=crop',
        matches: ['Donuts', 'donuts', 'Donut', 'donut'],
        primaryCategory: 'Donuts',
      },
      {
        id: 'fudge-brownies',
        name_en: 'Fudge & Brownies',
        name_ar: 'فادج وبراونيز',
        description_en: 'Dense chocolate fudge brownies served warm with vanilla ice cream',
        description_ar: 'براونيز فادج غني بالشوكولاتة الداكنة يقدم دافئاً',
        iconName: 'Cookie',
        image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?q=80&w=800&auto=format&fit=crop',
        matches: ['Fadge', 'Fudge', 'Brownies', 'fadge', 'brownie', 'fudge'],
        primaryCategory: 'Fadge',
      },
    ],
  },
];

// Fallback sub-categories when a product category has no direct match
export const FALLBACK_OTHER_DRINKS: SubCategoryConfig = {
  id: 'other-drinks',
  name_en: 'Other Drinks',
  name_ar: 'مشروبات أخرى',
  description_en: 'Specialty beverages & handcrafted creations',
  description_ar: 'مشروبات متنوعة وإبداعات خاصة',
  iconName: 'Coffee',
  matches: [],
  primaryCategory: 'Hot coffee',
};

export const FALLBACK_OTHER_DESSERT: SubCategoryConfig = {
  id: 'other-dessert',
  name_en: 'Other Desserts',
  name_ar: 'حلويات أخرى',
  description_en: 'Artisanal sweet creations & seasonal treats',
  description_ar: 'إبداعات حلوى إضافية وأصناف موسمية',
  iconName: 'Cake',
  matches: [],
  primaryCategory: 'Molten Cake',
};

/**
 * Normalizes string for fuzzy comparison
 */
function normalizeCat(str: string): string {
  return (str || '').trim().toLowerCase().replace(/[-_\s]+/g, ' ');
}

/**
 * Returns all main groups
 */
export function getGroups(): MenuGroupConfig[] {
  return MENU_STRUCTURE;
}

/**
 * Returns a specific group by ID
 */
export function getGroup(groupId: string): MenuGroupConfig | undefined {
  return MENU_STRUCTURE.find((g) => g.id === groupId);
}

/**
 * Returns ordered list of subcategories for a group
 */
export function getSubCategories(groupId: string): SubCategoryConfig[] {
  const group = getGroup(groupId);
  return group ? group.subCategories : [];
}

/**
 * Returns a specific sub-category by group ID and sub-category ID
 */
export function getSubCategory(groupId: string, subCatId: string): SubCategoryConfig | undefined {
  if (subCatId === 'other-drinks') return FALLBACK_OTHER_DRINKS;
  if (subCatId === 'other-dessert') return FALLBACK_OTHER_DESSERT;
  const subCats = getSubCategories(groupId);
  return subCats.find((sc) => sc.id === subCatId);
}

/**
 * Determines which group and sub-category a product belongs to.
 * NEVER returns null or hides a product.
 */
export function findSubCategoryForProduct(
  product: Product | { category?: string; name_en?: string; name_ar?: string }
): { group: MenuGroupConfig; subCategory: SubCategoryConfig } {
  const rawCat = product.category || '';
  const normCat = normalizeCat(rawCat);

  // 1. Direct match across all subcategories
  for (const group of MENU_STRUCTURE) {
    for (const subCat of group.subCategories) {
      if (
        subCat.matches.some(
          (m) =>
            normalizeCat(m) === normCat ||
            normCat.includes(normalizeCat(m)) ||
            normalizeCat(m).includes(normCat)
        )
      ) {
        return { group, subCategory: subCat };
      }
    }
  }

  // 2. Fallback heuristic based on drink keywords
  const drinkKeywords = ['drink', 'coffee', 'tea', 'latte', 'espresso', 'frappe', 'mojito', 'shake', 'matcha', 'beverage', 'bottle', 'cold', 'مشروب', 'قهوة', 'شاي', 'لاتيه', 'عصير', 'فرابيه', 'موهيتو'];
  const textToCheck = `${normCat} ${normalizeCat(product.name_en || '')} ${normalizeCat(product.name_ar || '')}`;
  const isDrink = drinkKeywords.some((kw) => textToCheck.includes(kw));

  if (isDrink) {
    return {
      group: MENU_STRUCTURE[0], // drinks
      subCategory: {
        ...FALLBACK_OTHER_DRINKS,
        matches: [rawCat],
      },
    };
  }

  return {
    group: MENU_STRUCTURE[1], // dessert
    subCategory: {
      ...FALLBACK_OTHER_DESSERT,
      matches: [rawCat],
    },
  };
}

/**
 * Helper to get the main group ('drinks' | 'dessert') of any category string
 */
export function getGroupOfCategory(categoryValue: string): MainGroupId {
  const { group } = findSubCategoryForProduct({ category: categoryValue });
  return group.id;
}

/**
 * Filters a list of products belonging to a given sub-category.
 */
export function filterProductsBySubCategory(
  products: Product[],
  subCat: SubCategoryConfig,
  groupId: MainGroupId
): Product[] {
  return products.filter((p) => {
    const { group, subCategory } = findSubCategoryForProduct(p);
    return group.id === groupId && subCategory.id === subCat.id;
  });
}

/**
 * Computes live product counts per group and per sub-category
 */
export function computeMenuCounts(products: Product[]): {
  groupCounts: Record<MainGroupId, number>;
  subCategoryCounts: Record<string, number>;
} {
  const groupCounts: Record<MainGroupId, number> = { drinks: 0, dessert: 0 };
  const subCategoryCounts: Record<string, number> = {};

  // Initialize
  for (const group of MENU_STRUCTURE) {
    for (const sub of group.subCategories) {
      subCategoryCounts[sub.id] = 0;
    }
  }

  for (const product of products) {
    const { group, subCategory } = findSubCategoryForProduct(product);
    groupCounts[group.id] = (groupCounts[group.id] || 0) + 1;
    subCategoryCounts[subCategory.id] = (subCategoryCounts[subCategory.id] || 0) + 1;
  }

  return { groupCounts, subCategoryCounts };
}

/**
 * Category options for Owner Dashboard dropdown.
 * Retains exact database category strings as values!
 */
export const OWNER_CATEGORY_OPTIONS: {
  value: CategoryType;
  label_en: string;
  label_ar: string;
  group_id: MainGroupId;
}[] = [
  // Drinks
  { value: 'Hot coffee', label_en: 'Hot Coffee', label_ar: 'قهوة ساخنة', group_id: 'drinks' },
  { value: 'Iced coffee', label_en: 'Iced Coffee', label_ar: 'قهوة مثلجة', group_id: 'drinks' },
  { value: 'Milk Check', label_en: 'Milk Shakes', label_ar: 'ميلك شيك', group_id: 'drinks' },
  { value: 'Turkish coffee', label_en: 'Turkish Coffee', label_ar: 'قهوة تركي', group_id: 'drinks' },
  { value: 'Frappe', label_en: 'Coffee Frappe', label_ar: 'فرابيه', group_id: 'drinks' },
  { value: 'Matcha', label_en: 'Matcha', label_ar: 'ماتشا', group_id: 'drinks' },
  { value: 'Mojito', label_en: 'Iced Mojito', label_ar: 'موهيتو', group_id: 'drinks' },
  { value: 'Beverage Bottle', label_en: 'Beverage Bottle', label_ar: 'زجاجات جاهزة', group_id: 'drinks' },
  // Desserts
  { value: 'Nutella', label_en: 'Nutella Pots & Tagines', label_ar: 'طواجن نوتيلا', group_id: 'dessert' },
  { value: 'Molten Cake', label_en: 'Molten Cake', label_ar: 'مولتن كيك', group_id: 'dessert' },
  { value: 'Ice Cream', label_en: 'Ice Cream', label_ar: 'آيس كريم', group_id: 'dessert' },
  { value: 'Tart Waffles', label_en: 'Waffle Tart', label_ar: 'تارت وافل', group_id: 'dessert' },
  { value: 'Cheese Cake', label_en: 'Cheesecake', label_ar: 'تشيز كيك', group_id: 'dessert' },
  { value: 'Ban Cake', label_en: 'Pancakes', label_ar: 'بان كيك', group_id: 'dessert' },
  { value: 'Waffle Stick', label_en: 'Waffle Stick', label_ar: 'وافل ستيك', group_id: 'dessert' },
  { value: 'Tiramisu', label_en: 'Tiramisu', label_ar: 'تيراميسو', group_id: 'dessert' },
  { value: 'Cuisson', label_en: 'Croissant & Bakery', label_ar: 'كرواسون ومخبوزات', group_id: 'dessert' },
  { value: 'Donuts', label_en: 'Donuts', label_ar: 'دونات', group_id: 'dessert' },
  { value: 'Fadge', label_en: 'Fudge & Brownies', label_ar: 'فادج وبراونيز', group_id: 'dessert' },
];
