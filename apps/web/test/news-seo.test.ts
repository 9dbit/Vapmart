import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Article,ArticleList} from '../src/lib/content-types';
import {articleMetadata,articleStructuredData,collectNewsSitemap,listMetadata,newsArticleUrl,newsIndexingEnabled,newsListUrl,newsPageNumber,newsRobots,noIndex,renderNewsSitemap,safeJsonLd} from '../src/lib/news-seo';

const date='2026-12-02T00:00:00.000Z';
const published=(slug='panduan',overrides:Partial<Article>={}):Article=>({id:slug,title:'Panduan akun',slug,excerpt:'Informasi penggunaan akun pelanggan.',coverUrl:'/api/media/12345678-1234-1234-1234-123456789abc',coverAlt:'Sampul',blocks:[],status:'published',editorialEducation:true,seo:{title:'',description:'',noindex:false},version:1,publishedAt:date,createdAt:date,updatedAt:date,...overrides});
const fixture=(rows:Article[])=>(async({page,pageSize}:{page:number;pageSize:number}):Promise<ArticleList>=>({items:rows.slice((page-1)*pageSize,page*pageSize),total:rows.length,page,pageSize,hasMore:page*pageSize<rows.length}));
test('indexing requires literal true, never truthy values',()=>{
  for(const value of ['', 'false','TRUE','1','yes',' true','true '])assert.equal(newsIndexingEnabled(value),false);
  assert.equal(newsIndexingEnabled('true'),true);
});
test('crawler policy defaults to disallow all and opt-in exposes only news and required resources',()=>{
  assert.deepEqual(newsRobots(false),{rules:{userAgent:'*',disallow:'/'}});
  const enabled=newsRobots(true);
  assert.deepEqual(enabled.rules,{userAgent:'*',disallow:'/',allow:['/berita$','/berita?','/berita/','/sitemap.xml$','/_next/','/api/media/']});
  assert.equal(enabled.sitemap,'https://vapmart.id/sitemap.xml');
});
test('list metadata canonicalizes page 1, validates pagination and keeps empty pages noindex',()=>{
  for(const value of [undefined,null,'0','-1','1.5','01','100001','1<script>',['2']])assert.equal(newsPageNumber(value),1);
  assert.equal(newsPageNumber('100000'),100000);
  assert.equal(newsListUrl(1),'https://vapmart.id/berita');
  assert.equal(listMetadata(2,true,true).alternates?.canonical,'https://vapmart.id/berita?page=2');
  assert.deepEqual(listMetadata(1,true,false).robots,noIndex);
  assert.deepEqual(listMetadata(2,false,true).robots,noIndex);
  assert.deepEqual(listMetadata(1,true,true).robots,{index:true,follow:true});
});
test('published articles have canonical metadata, valid image URLs, dates and social preview',()=>{
  const article=published(),meta=articleMetadata(article,true);
  assert.equal(meta.alternates?.canonical,'https://vapmart.id/berita/panduan');
  assert.deepEqual(meta.robots,{index:true,follow:true});
  assert.equal(meta.openGraph?.url,newsArticleUrl(article.slug));
  assert.equal(meta.openGraph?.siteName,'Vapmart');
  assert.deepEqual(meta.openGraph?.images,[{url:'https://vapmart.id'+article.coverUrl,alt:'Sampul'}]);
  assert.ok(meta.twitter && 'card' in meta.twitter);
  assert.equal(meta.twitter.card,'summary_large_image');
  assert.deepEqual(articleMetadata(article,false).robots,noIndex);
});
test('private, missing and malformed articles never produce indexable metadata or structured data',()=>{
  assert.deepEqual(articleMetadata(null,true).robots,noIndex);
  for(const article of [published('draft',{status:'draft'}),published('archived',{status:'archived'}),published('../admin'),published('invalid',{publishedAt:'bad'})]){
    assert.deepEqual(articleMetadata(article,true).robots,noIndex);
    assert.equal(articleMetadata(article,true).alternates,undefined);
    assert.equal(articleStructuredData(article),null);
  }
  assert.throws(()=>newsArticleUrl('../admin'));
});
test('untrusted covers are omitted and JSON-LD cannot close its script element',()=>{
  const payload='</script><script>alert(1)</script>&';
  const article=published('safe',{title:payload,coverUrl:'//evil.example/picture'});
  const data=articleStructuredData(article);
  assert.ok(data);
  const json=safeJsonLd(data);
  assert.equal(json.includes('<'),false);
  assert.equal(json.includes('&'),false);
  assert.deepEqual(JSON.parse(json),data);
  assert.equal(JSON.parse(json).headline,payload);
  assert.equal(JSON.parse(json).image,undefined);
  assert.deepEqual(articleMetadata(article,true).openGraph?.images,[]);
});
test('sitemap pages through published articles without duplicates or invented dates',async()=>{
  const articles=Array.from({length:51},(_,i)=>published('article-'+i));
  const entries=await collectNewsSitemap(fixture(articles));
  assert.equal(entries.length,52);
  assert.equal(entries[0].url,newsListUrl());
  assert.equal(entries[0].lastModified,undefined);
  assert.equal(entries.at(-1)?.url,newsArticleUrl('article-50'));
  assert.equal(entries[1].lastModified,date);
  assert.equal(new Set(entries.map(e=>e.url)).size,entries.length);
  assert.deepEqual(await collectNewsSitemap(fixture([])),[]);
});
test('sitemap rejects unpublished, invalid, inconsistent, duplicate and unavailable sources',async()=>{
  await assert.rejects(collectNewsSitemap(fixture([published('x',{status:'draft'})])));
  await assert.rejects(collectNewsSitemap(fixture([published('x'),published('x')])));
  await assert.rejects(collectNewsSitemap(fixture([published('bad/path')])));
  await assert.rejects(collectNewsSitemap(async()=>{throw Error('offline');}),/offline/);
  await assert.rejects(collectNewsSitemap(async({page,pageSize})=>({items:[],total:1001,page,pageSize,hasMore:true})));
  await assert.rejects(collectNewsSitemap(async({page,pageSize})=>({items:[],total:1,page,pageSize,hasMore:false})));
  const read=fixture(Array.from({length:51},(_,i)=>published('x-'+i)));
  await assert.rejects(collectNewsSitemap(async q=>{const data=await read(q);return q.page===2?{...data,total:52}:data;}));
});
test('XML sitemap escapes reserved characters and omits unknown lastmod',()=>{
  const xml=renderNewsSitemap([{url:'https://vapmart.id/berita?a=1&b=2'},{url:newsArticleUrl('safe'),lastModified:date}]);
  assert.match(xml,/^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.ok(xml.includes('a=1&amp;b=2'));
  assert.ok(xml.includes('<lastmod>'+date+'</lastmod>'));
  assert.equal((xml.match(/<lastmod>/g)||[]).length,1);
});

test('editorial metadata overrides search and social copy without changing article headline or canonical',()=>{
 const article=published('safe',{seo:{title:'Judul pencarian',description:'Deskripsi khusus pencarian.',noindex:true}});
 const meta=articleMetadata(article,true);
 assert.equal(meta.title,'Judul pencarian');
 assert.equal(meta.description,'Deskripsi khusus pencarian.');
 assert.equal(meta.openGraph?.title,'Judul pencarian');
 assert.equal(meta.alternates?.canonical,newsArticleUrl('safe'));
 assert.deepEqual(meta.robots,noIndex);
 assert.equal(articleStructuredData(article)?.headline,article.title);
 assert.deepEqual(articleMetadata({...article,seo:{title:'',description:'',noindex:false}},false).robots,noIndex);
 assert.equal(articleMetadata({...article,seo:{title:'',description:'',noindex:false}},true).title,article.title);
});
test('sitemap excludes opted-out published articles without breaking source pagination',async()=>{
 const excluded=published('excluded',{seo:{title:'',description:'',noindex:true}});
 assert.deepEqual(await collectNewsSitemap(fixture([excluded])),[]);
 const rows=Array.from({length:51},(_,i)=>published('entry-'+i,{seo:{title:'',description:'',noindex:i<50}}));
 const entries=await collectNewsSitemap(fixture(rows));
 assert.deepEqual(entries.map(e=>e.url),[newsArticleUrl('entry-50')]);
 await assert.rejects(collectNewsSitemap(fixture([excluded,excluded])));
});

test('unreviewed or opted-out articles remain excluded from metadata and sitemap',async()=>{
 for(const item of [published('manual',{editorialEducation:false}),published('missing',{editorialEducation:undefined}),published('unspecified',{seo:undefined})]){
  assert.deepEqual(articleMetadata(item,true).robots,noIndex);
  assert.deepEqual(await collectNewsSitemap(fixture([item])),[]);
 }
});
test('product crawl exceptions cannot expose the entire catalog or malformed paths',()=>{
 const rules=newsRobots(false,['charger','../admin']).rules as {allow:string[];disallow:string};
 assert.ok(rules.allow.includes('/product/charger$'));
 assert.ok(rules.allow.includes('/product/charger?'));
 assert.equal(rules.disallow,'/');
 assert.ok(!rules.allow.includes('/product/'));
 assert.ok(!rules.allow.some(p=>p.includes('admin')));
});
