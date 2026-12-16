export interface Product {
  id: string;
  edit_version?: number;
  updated_at?: string;
  slug: string;
  sku?: string | null;
  brand_id?: string | null;
  brand_name?: string | null;
  brand_logo_url?: string | null;
  gallery_urls?: string[];
  name: string;
  description: string;
  category: string;
  category_slugs?: string[];
  product_type?: 'simple'|'variable'|'variation';
  parent_slug?: string;
  attributes?: {name:string;values:string[]}[];
  option_values?: Record<string,string>;
  variants?: Product[];
  regular_price_idr?:number;
  price_max_idr?:number;
  promo_active?:boolean;
  /** Explicit backend confirmation that COD checkout is available for this product. */
  cod_available?:boolean;
  available?:boolean;
  price_idr: number;
  stock_qty: number;
  weight_grams?: number|null;
  length_cm?: number|null;
  width_cm?: number|null;
  height_cm?: number|null;
  image_url: string | null;
  is_active: boolean;
}

export type CartItem = {product: Product; quantity:number};
export const categories = [
  {value:'all',label:'Semua produk'},
  {value:'home',label:'Home'},
  {value:'lifestyle',label:'Lifestyle'},
  {value:'decor',label:'Decor'},
  {value:'accessories',label:'Accessories'},
  {value:'electronics',label:'Electronics'},
  {value:'other',label:'Lainnya'},
] as const;

export function formatIDR(value:number):string {
  return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(value);
}
