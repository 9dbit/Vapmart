import {cache} from 'react';
import {CollectionReadError} from './collection-read';
import {defaultWebsiteConfig,homeSectionIds,type WebsiteConfig,type WebsiteEnvelope,type Article,type ArticleList,type PublicCategory} from './content-types';

async function read(path:string,allowMissing=false):Promise<unknown>{
  const base=process.env.API_INTERNAL_URL;
  if(!base)throw new CollectionReadError('SOURCE_NOT_CONFIGURED');
  let response:Response;
  try{response=await fetch(new URL(path,base),{cache:'no-store',signal:AbortSignal.timeout(8000)});}
  catch{throw new CollectionReadError('SOURCE_UNAVAILABLE');}
  if(allowMissing&&response.status===404)return null;
  if(!response.ok)throw new CollectionReadError('SOURCE_UNAVAILABLE');
  try{return await response.json();}catch{throw new CollectionReadError('INVALID_RESPONSE');}
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export function validWebsite(value:unknown):value is WebsiteEnvelope{
  if(!object(value)||!object(value.config)||!Number.isSafeInteger(value.version)||Number(value.version)<1)return false;
  const c=value.config;
  return Array.isArray(c.sections)&&c.sections.length===homeSectionIds.length&&
    c.sections.every(s=>object(s)&&homeSectionIds.includes(s.id as typeof homeSectionIds[number])&&typeof s.visible==='boolean')&&
    new Set(c.sections.map(s=>s.id)).size===homeSectionIds.length&&
    c.sections.some(s=>s.id==='products'&&s.visible)&&
    ['categoriesTitle','productsTitle','membershipTitle','membershipText','membershipButtonText','brandTitle','footerText'].every(k=>typeof c[k]==='string')&&
    Array.isArray(c.categoryIds)&&c.categoryIds.every(id=>typeof id==='string')&&
    Number.isSafeInteger(c.productsPerCategory)&&Number(c.productsPerCategory)>=2&&Number(c.productsPerCategory)<=12&&
    object(c.socials)&&['facebook','instagram','youtube','tiktok'].every(k=>typeof (c.socials as Record<string,unknown>)[k]==='string');
}
export const getWebsiteResult=cache(async():Promise<{ok:boolean;config:WebsiteConfig;error:string|null}>=>{
  try{
    const data=await read('/v1/content/website');
    if(!validWebsite(data))throw new CollectionReadError('INVALID_RESPONSE');
    return {ok:true,config:data.config,error:null};
  }catch(error){
    return {ok:false,config:structuredClone(defaultWebsiteConfig),error:error instanceof CollectionReadError?error.code:'SOURCE_UNAVAILABLE'};
  }
});
export async function getPublicCategories():Promise<PublicCategory[]>{
  const data=await read('/v1/catalog/categories');
  if(!object(data)||!Array.isArray(data.items)||!data.items.every(c=>object(c)&&typeof c.id==='string'&&typeof c.name==='string'&&typeof c.slug==='string'&&typeof c.is_active==='boolean'))throw new CollectionReadError('INVALID_RESPONSE');
  return data.items as PublicCategory[];
}
const articleValid=(value:unknown):value is Article=>object(value)&&typeof value.id==='string'&&typeof value.title==='string'&&typeof value.slug==='string'&&typeof value.excerpt==='string'&&typeof value.coverUrl==='string'&&typeof value.coverAlt==='string'&&value.status==='published'&&(value.seo===undefined||(object(value.seo)&&typeof value.seo.title==='string'&&value.seo.title.length<=70&&typeof value.seo.description==='string'&&value.seo.description.length<=170&&typeof value.seo.noindex==='boolean'))&&(value.relatedLimit===undefined||(Number.isSafeInteger(value.relatedLimit)&&Number(value.relatedLimit)>=0&&Number(value.relatedLimit)<=5))&&(value.editorialEducation===undefined||typeof value.editorialEducation==='boolean')&&Array.isArray(value.blocks)&&value.blocks.every(b=>object(b)&&typeof b.id==='string'&&['paragraph','heading','list','quote'].includes(String(b.type))&&typeof b.text==='string');
export async function getArticles(query:{page?:number;pageSize?:number}={}):Promise<ArticleList>{
  const page=query.page??1,pageSize=query.pageSize??12;
  const data=await read('/v1/content/articles?'+new URLSearchParams({page:String(page),pageSize:String(pageSize)}));
  if(!object(data)||!Array.isArray(data.items)||!data.items.every(articleValid)||!Number.isSafeInteger(data.total)||Number(data.total)<0||data.page!==page||data.pageSize!==pageSize||typeof data.hasMore!=='boolean')throw new CollectionReadError('INVALID_RESPONSE');
  return data as unknown as ArticleList;
}
export async function getArticle(slug:string):Promise<Article|null>{
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>120)return null;
  const data=await read('/v1/content/articles/'+encodeURIComponent(slug),true);
  if(data===null)return null;
  if(!articleValid(data))throw new CollectionReadError('INVALID_RESPONSE');
  return data;
}
