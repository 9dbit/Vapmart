import {getProduct} from '@/lib/api';
import {collectProductSitemap} from '@/lib/product-seo';
import {getArticles} from '@/lib/content-api';
import {collectNewsSitemap,newsIndexingEnabled,renderNewsSitemap} from '@/lib/news-seo';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
export async function GET(){
  try{
    const [articles,products]=await Promise.all([newsIndexingEnabled()?collectNewsSitemap(getArticles):Promise.resolve([]),collectProductSitemap(getProduct)]);
    const entries=[...articles,...products];
    return new Response(renderNewsSitemap(entries),{headers:{...headers,'Content-Type':'application/xml; charset=utf-8'}});
  }catch{
    // Do not present a partial or misleading sitemap during API or pagination failure.
    return new Response('Sitemap temporarily unavailable',{status:503,headers:{...headers,'Retry-After':'300'}});
  }
}
