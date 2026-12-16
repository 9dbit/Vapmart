import {createHash} from 'node:crypto';
import type {Metadata} from 'next';
import type {Product} from './types';
import {canonicalOrigin,noIndex,isoDate,type SitemapEntry} from './news-seo';

// Individually reviewed ordinary accessories, 2026-12-16. The live accessories
// category also contains vape products, so category alone cannot select URLs.
export const reviewedProducts:readonly {id:string;slug:string;sha256:string}[] = [
  {
    "id": "d50a3450-e017-4b80-8a2c-7f0eb746308d",
    "slug": "charger-pd-og-06-murni-20w-1086-5fb439a704",
    "sha256": "831f7d887c8941149364acb1bffadfbd309b4030753046eec7d5418257733d12"
  },
  {
    "id": "bb46df34-df21-4431-8b49-b21ca00b1c2e",
    "slug": "pelindung-kabel-1086-15f0b1b145",
    "sha256": "348d0bd9d71a13953316c1b839ee9194117d2d2fe2ed2e238d1828cef3609030"
  }
];
const contentKeys=['id','slug','name','description','sku','category','category_slugs','brand_id','brand_name','brand_logo_url','image_url','gallery_urls','product_type','attributes','option_values'] as const;
function stable(value:unknown):unknown{
 if(Array.isArray(value))return value.map(stable);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)]));
 return value;
}
function content(product:Product):unknown{return contentKeys.map(key=>[key,stable(product[key]??null)]);}
export function productContentHash(product:Product):string{
 const family=[content(product),...(product.variants??[]).slice().sort((a,b)=>a.id.localeCompare(b.id)).map(content)];
 return createHash('sha256').update(JSON.stringify(family)).digest('hex');
}
export function isIndexableProduct(product:Product|null):boolean{
 if(!product||!product.is_active||product.product_type==='variation'||product.parent_slug)return false;
 const review=reviewedProducts.find(row=>row.id===product.id&&row.slug===product.slug);
 return !!review&&review.sha256===productContentHash(product);
}
export function productMetadata(product:Product|null):Metadata{
 if(!product||!isIndexableProduct(product))return {title:product?.name||'Produk tidak ditemukan',robots:noIndex};
 const url=canonicalOrigin+'/product/'+product.slug;
 const description=product.description.replace(/\\n|[\r\n]+/g,' ').replace(/\s+/g,' ').trim().slice(0,170);
 return {title:product.name,description,alternates:{canonical:url},robots:{index:true,follow:true},
  openGraph:{type:'website',siteName:'Vapmart',locale:'id_ID',title:product.name,description,url},
  twitter:{card:'summary',title:product.name,description}};
}
export async function readReviewedProducts(read:(slug:string)=>Promise<Product|null>):Promise<Product[]>{
 return (await Promise.all(reviewedProducts.map(row=>read(row.slug)))).filter((p):p is Product=>p!==null&&isIndexableProduct(p));
}
export async function collectProductSitemap(read:(slug:string)=>Promise<Product|null>):Promise<SitemapEntry[]>{
 return (await readReviewedProducts(read)).map(p=>({url:canonicalOrigin+'/product/'+p.slug,lastModified:isoDate(p.updated_at)}));
}
