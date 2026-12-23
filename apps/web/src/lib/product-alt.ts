/** Vapmart product image alt text: brand + product name. */
export const productAltPrefix='vapmart_toko vape online_';
export function productAlt(name?:string|null){return productAltPrefix+String(name||'produk').trim();}
