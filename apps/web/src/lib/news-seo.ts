import type {Metadata,MetadataRoute} from 'next';
import type {Article,ArticleList} from './content-types';

export const canonicalOrigin='https://vapmart.id';
export const noIndex={index:false,follow:false} as const;

// Fail closed. Public news is the only route family that may opt in.
// Keep this server-side; do not infer consent from NODE_ENV or the Host header.
export function newsIndexingEnabled(value=process.env.VAPMART_NEWS_INDEXING_ENABLED):boolean{
  return value==='true';
}

export function newsRobots(enabled=newsIndexingEnabled()):MetadataRoute.Robots{
  if(!enabled)return {rules:{userAgent:'*',disallow:'/'}};
  return {rules:{userAgent:'*',allow:['/berita(value:unknown):number{
  return typeof value==='string'&&/^[1-9]\d{0,5}$/.test(value)&&Number(value)<=100000?Number(value):1;
}
export function newsListUrl(page=1):string{
  return canonicalOrigin+'/berita'+(page>1?'?page='+page:'');
}
export function validNewsSlug(value:unknown):value is string{
  return typeof value==='string'&&value.length<=120&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
export function newsArticleUrl(slug:string):string{
  if(!validNewsSlug(slug))throw Error('Invalid article slug');
  return canonicalOrigin+'/berita/'+slug;
}
export function isoDate(value:unknown):string|undefined{
  if(typeof value!=='string'||!value)return undefined;
  const stamp=Date.parse(value);
  return Number.isFinite(stamp)?new Date(stamp).toISOString():undefined;
}
function coverImage(path:string):string|undefined{
  return /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)?canonicalOrigin+path:undefined;
}
export function listMetadata(page:number,hasArticles:boolean,enabled=newsIndexingEnabled()):Metadata{
  const title=page===1?'Berita':'Berita - Halaman '+page;
  const description='Artikel, panduan, dan kabar terbaru dari Vapmart.';
  const url=newsListUrl(page);
  return {title,description,alternates:{canonical:url},
    robots:enabled&&hasArticles?{index:true,follow:true}:noIndex,
    openGraph:{type:'website',siteName:'Vapmart',locale:'id_ID',title,description,url},
    twitter:{card:'summary',title,description}};
}
export function articleMetadata(article:Article|null,enabled=newsIndexingEnabled()):Metadata{
  if(!article||article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)){
    return {title:'Artikel tidak ditemukan',robots:noIndex};
  }
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {title:article.title,description:article.excerpt,alternates:{canonical:url},
    robots:enabled?{index:true,follow:true}:noIndex,
    openGraph:{type:'article',siteName:'Vapmart',locale:'id_ID',url,title:article.title,description:article.excerpt,
      publishedTime:isoDate(article.publishedAt),modifiedTime:isoDate(article.updatedAt),
      images:image?[{url:image,alt:article.coverAlt}]:[]},
    twitter:{card:image?'summary_large_image':'summary',title:article.title,description:article.excerpt,images:image?[image]:[]}};
}
export function articleStructuredData(article:Article){
  if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt))return null;
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {'@context':'https://schema.org','@type':'Article',headline:article.title,description:article.excerpt,
    url,mainEntityOfPage:url,inLanguage:'id-ID',datePublished:isoDate(article.publishedAt),dateModified:isoDate(article.updatedAt),
    ...(image?{image:[image]}:{}),publisher:{'@type':'Organization',name:'Vapmart'}};
}
export function safeJsonLd(data:unknown):string{
  // JSON inside a script element must never introduce a closing HTML tag.
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
}
export type SitemapEntry={url:string;lastModified?:string};
const maxSitemapArticles=1000;
const sitemapPageSize=50;
export async function collectNewsSitemap(read:(query:{page:number;pageSize:number})=>Promise<ArticleList>):Promise<SitemapEntry[]>{
  const articles=new Map<string,SitemapEntry>();
  let expectedTotal:number|undefined;
  for(let page=1;page<=maxSitemapArticles/sitemapPageSize;page++){
    const data=await read({page,pageSize:sitemapPageSize});
    if(!Number.isSafeInteger(data.total)||data.total<0||data.total>maxSitemapArticles||
      (expectedTotal!==undefined&&data.total!==expectedTotal)||data.page!==page||data.pageSize!==sitemapPageSize||
      data.items.length!==Math.min(sitemapPageSize,Math.max(0,data.total-(page-1)*sitemapPageSize))||
      data.hasMore!==(page*sitemapPageSize<data.total))throw Error('Invalid or changing sitemap source');
    expectedTotal=data.total;
    for(const article of data.items){
      if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)||articles.has(article.slug)){
        throw Error('Invalid or duplicate published article');
      }
      articles.set(article.slug,{url:newsArticleUrl(article.slug),lastModified:isoDate(article.updatedAt)||isoDate(article.publishedAt)});
    }
    if(!data.hasMore){
      if(articles.size!==expectedTotal)throw Error('Incomplete sitemap source');
      return articles.size?[{url:newsListUrl()},...articles.values()]:[];
    }
  }
  throw Error('Sitemap capacity exceeded');
}
const escapeXml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function renderNewsSitemap(entries:SitemapEntry[]):string{
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    entries.map(entry=>'  <url><loc>'+escapeXml(entry.url)+'</loc>'+(entry.lastModified?'<lastmod>'+escapeXml(entry.lastModified)+'</lastmod>':'')+'</url>').join('\n')+'\n</urlset>\n';
}
,'/berita?','/berita/','/sitemap.xml(value:unknown):number{
  return typeof value==='string'&&/^[1-9]\d{0,5}$/.test(value)&&Number(value)<=100000?Number(value):1;
}
export function newsListUrl(page=1):string{
  return canonicalOrigin+'/berita'+(page>1?'?page='+page:'');
}
export function validNewsSlug(value:unknown):value is string{
  return typeof value==='string'&&value.length<=120&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
export function newsArticleUrl(slug:string):string{
  if(!validNewsSlug(slug))throw Error('Invalid article slug');
  return canonicalOrigin+'/berita/'+slug;
}
export function isoDate(value:unknown):string|undefined{
  if(typeof value!=='string'||!value)return undefined;
  const stamp=Date.parse(value);
  return Number.isFinite(stamp)?new Date(stamp).toISOString():undefined;
}
function coverImage(path:string):string|undefined{
  return /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)?canonicalOrigin+path:undefined;
}
export function listMetadata(page:number,hasArticles:boolean,enabled=newsIndexingEnabled()):Metadata{
  const title=page===1?'Berita':'Berita - Halaman '+page;
  const description='Artikel, panduan, dan kabar terbaru dari Vapmart.';
  const url=newsListUrl(page);
  return {title,description,alternates:{canonical:url},
    robots:enabled&&hasArticles?{index:true,follow:true}:noIndex,
    openGraph:{type:'website',siteName:'Vapmart',locale:'id_ID',title,description,url},
    twitter:{card:'summary',title,description}};
}
export function articleMetadata(article:Article|null,enabled=newsIndexingEnabled()):Metadata{
  if(!article||article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)){
    return {title:'Artikel tidak ditemukan',robots:noIndex};
  }
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {title:article.title,description:article.excerpt,alternates:{canonical:url},
    robots:enabled?{index:true,follow:true}:noIndex,
    openGraph:{type:'article',siteName:'Vapmart',locale:'id_ID',url,title:article.title,description:article.excerpt,
      publishedTime:isoDate(article.publishedAt),modifiedTime:isoDate(article.updatedAt),
      images:image?[{url:image,alt:article.coverAlt}]:[]},
    twitter:{card:image?'summary_large_image':'summary',title:article.title,description:article.excerpt,images:image?[image]:[]}};
}
export function articleStructuredData(article:Article){
  if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt))return null;
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {'@context':'https://schema.org','@type':'Article',headline:article.title,description:article.excerpt,
    url,mainEntityOfPage:url,inLanguage:'id-ID',datePublished:isoDate(article.publishedAt),dateModified:isoDate(article.updatedAt),
    ...(image?{image:[image]}:{}),publisher:{'@type':'Organization',name:'Vapmart'}};
}
export function safeJsonLd(data:unknown):string{
  // JSON inside a script element must never introduce a closing HTML tag.
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
}
export type SitemapEntry={url:string;lastModified?:string};
const maxSitemapArticles=1000;
const sitemapPageSize=50;
export async function collectNewsSitemap(read:(query:{page:number;pageSize:number})=>Promise<ArticleList>):Promise<SitemapEntry[]>{
  const articles=new Map<string,SitemapEntry>();
  let expectedTotal:number|undefined;
  for(let page=1;page<=maxSitemapArticles/sitemapPageSize;page++){
    const data=await read({page,pageSize:sitemapPageSize});
    if(!Number.isSafeInteger(data.total)||data.total<0||data.total>maxSitemapArticles||
      (expectedTotal!==undefined&&data.total!==expectedTotal)||data.page!==page||data.pageSize!==sitemapPageSize||
      data.items.length!==Math.min(sitemapPageSize,Math.max(0,data.total-(page-1)*sitemapPageSize))||
      data.hasMore!==(page*sitemapPageSize<data.total))throw Error('Invalid or changing sitemap source');
    expectedTotal=data.total;
    for(const article of data.items){
      if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)||articles.has(article.slug)){
        throw Error('Invalid or duplicate published article');
      }
      articles.set(article.slug,{url:newsArticleUrl(article.slug),lastModified:isoDate(article.updatedAt)||isoDate(article.publishedAt)});
    }
    if(!data.hasMore){
      if(articles.size!==expectedTotal)throw Error('Incomplete sitemap source');
      return articles.size?[{url:newsListUrl()},...articles.values()]:[];
    }
  }
  throw Error('Sitemap capacity exceeded');
}
const escapeXml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function renderNewsSitemap(entries:SitemapEntry[]):string{
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    entries.map(entry=>'  <url><loc>'+escapeXml(entry.url)+'</loc>'+(entry.lastModified?'<lastmod>'+escapeXml(entry.lastModified)+'</lastmod>':'')+'</url>').join('\n')+'\n</urlset>\n';
}
,'/_next/static/','/api/media/'],disallow:'/'},
    sitemap:canonicalOrigin+'/sitemap.xml'};
}
export function newsPageNumber(value:unknown):number{
  return typeof value==='string'&&/^[1-9]\d{0,5}$/.test(value)&&Number(value)<=100000?Number(value):1;
}
export function newsListUrl(page=1):string{
  return canonicalOrigin+'/berita'+(page>1?'?page='+page:'');
}
export function validNewsSlug(value:unknown):value is string{
  return typeof value==='string'&&value.length<=120&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
export function newsArticleUrl(slug:string):string{
  if(!validNewsSlug(slug))throw Error('Invalid article slug');
  return canonicalOrigin+'/berita/'+slug;
}
export function isoDate(value:unknown):string|undefined{
  if(typeof value!=='string'||!value)return undefined;
  const stamp=Date.parse(value);
  return Number.isFinite(stamp)?new Date(stamp).toISOString():undefined;
}
function coverImage(path:string):string|undefined{
  return /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)?canonicalOrigin+path:undefined;
}
export function listMetadata(page:number,hasArticles:boolean,enabled=newsIndexingEnabled()):Metadata{
  const title=page===1?'Berita':'Berita - Halaman '+page;
  const description='Artikel, panduan, dan kabar terbaru dari Vapmart.';
  const url=newsListUrl(page);
  return {title,description,alternates:{canonical:url},
    robots:enabled&&hasArticles?{index:true,follow:true}:noIndex,
    openGraph:{type:'website',siteName:'Vapmart',locale:'id_ID',title,description,url},
    twitter:{card:'summary',title,description}};
}
export function articleMetadata(article:Article|null,enabled=newsIndexingEnabled()):Metadata{
  if(!article||article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)){
    return {title:'Artikel tidak ditemukan',robots:noIndex};
  }
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {title:article.title,description:article.excerpt,alternates:{canonical:url},
    robots:enabled?{index:true,follow:true}:noIndex,
    openGraph:{type:'article',siteName:'Vapmart',locale:'id_ID',url,title:article.title,description:article.excerpt,
      publishedTime:isoDate(article.publishedAt),modifiedTime:isoDate(article.updatedAt),
      images:image?[{url:image,alt:article.coverAlt}]:[]},
    twitter:{card:image?'summary_large_image':'summary',title:article.title,description:article.excerpt,images:image?[image]:[]}};
}
export function articleStructuredData(article:Article){
  if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt))return null;
  const url=newsArticleUrl(article.slug),image=coverImage(article.coverUrl);
  return {'@context':'https://schema.org','@type':'Article',headline:article.title,description:article.excerpt,
    url,mainEntityOfPage:url,inLanguage:'id-ID',datePublished:isoDate(article.publishedAt),dateModified:isoDate(article.updatedAt),
    ...(image?{image:[image]}:{}),publisher:{'@type':'Organization',name:'Vapmart'}};
}
export function safeJsonLd(data:unknown):string{
  // JSON inside a script element must never introduce a closing HTML tag.
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
}
export type SitemapEntry={url:string;lastModified?:string};
const maxSitemapArticles=1000;
const sitemapPageSize=50;
export async function collectNewsSitemap(read:(query:{page:number;pageSize:number})=>Promise<ArticleList>):Promise<SitemapEntry[]>{
  const articles=new Map<string,SitemapEntry>();
  let expectedTotal:number|undefined;
  for(let page=1;page<=maxSitemapArticles/sitemapPageSize;page++){
    const data=await read({page,pageSize:sitemapPageSize});
    if(!Number.isSafeInteger(data.total)||data.total<0||data.total>maxSitemapArticles||
      (expectedTotal!==undefined&&data.total!==expectedTotal)||data.page!==page||data.pageSize!==sitemapPageSize||
      data.items.length!==Math.min(sitemapPageSize,Math.max(0,data.total-(page-1)*sitemapPageSize))||
      data.hasMore!==(page*sitemapPageSize<data.total))throw Error('Invalid or changing sitemap source');
    expectedTotal=data.total;
    for(const article of data.items){
      if(article.status!=='published'||!validNewsSlug(article.slug)||!isoDate(article.publishedAt)||articles.has(article.slug)){
        throw Error('Invalid or duplicate published article');
      }
      articles.set(article.slug,{url:newsArticleUrl(article.slug),lastModified:isoDate(article.updatedAt)||isoDate(article.publishedAt)});
    }
    if(!data.hasMore){
      if(articles.size!==expectedTotal)throw Error('Incomplete sitemap source');
      return articles.size?[{url:newsListUrl()},...articles.values()]:[];
    }
  }
  throw Error('Sitemap capacity exceeded');
}
const escapeXml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function renderNewsSitemap(entries:SitemapEntry[]):string{
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    entries.map(entry=>'  <url><loc>'+escapeXml(entry.url)+'</loc>'+(entry.lastModified?'<lastmod>'+escapeXml(entry.lastModified)+'</lastmod>':'')+'</url>').join('\n')+'\n</urlset>\n';
}
