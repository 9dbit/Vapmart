import type {MetadataRoute} from 'next';
import {getProductsResult} from '@/lib/api';
import {getArticles} from '@/lib/content-api';

export const dynamic='force-dynamic';
const host='https://vapmart.id';
function validSlug(value:string){return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)&&value.length<=120;}
function safeDate(value:string|null|undefined):Date|undefined{
 if(!value)return undefined;
 const date=new Date(value);
 return Number.isFinite(date.getTime())?date:undefined;
}

/** Only live, published content belongs in search. Never list drafts, private
 * checkout routes, unpriced samples or historical reference-gallery assets. */
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 const pages:MetadataRoute.Sitemap=[
  {url:host+'/',changeFrequency:'daily',priority:1},
  {url:host+'/catalog',changeFrequency:'daily',priority:0.9},
  {url:host+'/berita',changeFrequency:'weekly',priority:0.7},
  {url:host+'/brand-partner',changeFrequency:'weekly',priority:0.5},
 ];
 try{
  const result=await getProductsResult();
  if(result.ok){
   const seen=new Set<string>();
   for(const product of result.items){
    if(!product.is_active||product.product_type==='variation'||!Number.isFinite(product.price_idr)||
       product.price_idr<=0||!validSlug(product.slug)||product.slug.startsWith('demo-')||seen.has(product.slug))continue;
    seen.add(product.slug);
    pages.push({url:host+'/product/'+product.slug,changeFrequency:'weekly',priority:0.75});
   }
  }
 }catch{/* Keep the static sitemap accessible while the product API recovers. */}
 try{
  let page=1;
  // Up to 250 most recent published articles. Public API never exposes drafts.
  while(page<=5){
   const response=await getArticles({page,pageSize:50});
   for(const article of response.items){
    if(!validSlug(article.slug))continue;
    pages.push({url:host+'/berita/'+article.slug,lastModified:safeDate(article.updatedAt),
      changeFrequency:'monthly',priority:0.65});
   }
   if(!response.hasMore)break;
   page++;
  }
 }catch{/* Other public pages still retain a valid sitemap during CMS outages. */}
 return pages;
}
