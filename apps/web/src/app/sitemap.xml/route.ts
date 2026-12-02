import {getArticles} from '@/lib/content-api';
import {collectNewsSitemap,newsIndexingEnabled,renderNewsSitemap} from '@/lib/news-seo';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
export async function GET(){
  if(!newsIndexingEnabled())return new Response('Not found',{status:404,headers});
  try{
    const entries=await collectNewsSitemap(getArticles);
    if(!entries.length)return new Response('Not found',{status:404,headers});
    return new Response(renderNewsSitemap(entries),{headers:{...headers,'Content-Type':'application/xml; charset=utf-8'}});
  }catch{
    // Do not present a partial or misleading sitemap during API or pagination failure.
    return new Response('Sitemap temporarily unavailable',{status:503,headers:{...headers,'Retry-After':'300'}});
  }
}
