import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

// Deliberately use only the disposable CMS test environment.
const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/content-cms';
const require=createRequire(resolve('apps/api/package.json')),sharp=require('sharp');
await mkdir(OUT,{recursive:true});
async function post(path,body){
  const res=await fetch(BASE+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer fixture-admin'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.ok(res.ok,path+' returned '+res.status);
  return res.json();
}
const png=await sharp({create:{width:480,height:720,channels:3,background:'#8310e8'}}).png().toBuffer();
const asset=await post('/api/admin/media',{filename:'portrait-fixture.png',mimeType:'image/png',base64:png.toString('base64')});
const coverUrl='/api/media/'+asset.id;
const draft=await post('/api/admin/content/articles',{idempotencyKey:randomUUID(),title:'Geometri gambar fixture',slug:'perf-fixture-'+randomUUID().slice(0,8),excerpt:'Artikel lokal untuk verifikasi tata letak gambar.',coverUrl,coverAlt:'Sampul potret pengujian',blocks:[{id:randomUUID(),type:'paragraph',text:'Konten pengujian lokal memastikan tahap pemuatan gambar tidak menggeser isi artikel.'}]});
const article=await post('/api/admin/content/articles/'+draft.id+'/state',{expectedVersion:draft.version,status:'published'});
const browser=await chromium.launch({headless:true});
const report=[];
try{
 for(const width of [390,1440]){
   const context=await browser.newContext({viewport:{width,height:900}});
   await context.addInitScript(()=>{
     const result={lcp:null,cls:0,windowStart:null,lastShift:null,windowSum:0};
     window.__newsPerf=result;
     try{new PerformanceObserver(list=>{for(const entry of list.getEntries())result.lcp=entry.startTime;}).observe({type:'largest-contentful-paint',buffered:true});}catch{}
     try{new PerformanceObserver(list=>{for(const e of list.getEntries()){
       if(e.hadRecentInput)continue;
       if(result.windowStart===null||e.startTime-result.lastShift>=1000||e.startTime-result.windowStart>=5000){result.windowStart=e.startTime;result.windowSum=0;}
       result.windowSum+=e.value;result.lastShift=e.startTime;result.cls=Math.max(result.cls,result.windowSum);
     }}).observe({type:'layout-shift',buffered:true});}catch{}
   });
   await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
   const page=await context.newPage();
   try{
     let release;const gate=new Promise(resolve=>{release=resolve});
     await context.route('**'+coverUrl,async route=>{await gate;await route.continue();});
     const stage=page.locator('.vm-article-cover'),img=stage.locator('img');
     try{
       const response=await page.goto(BASE+'/berita/'+article.slug,{waitUntil:'domcontentloaded'});
       assert.equal(response.status(),200);
       await stage.waitFor();
       const before=await stage.boundingBox();
       assert.ok(before.width>0&&before.height>0,'Reserve stage before image is loaded');
       assert.equal(await img.getAttribute('fetchpriority'),'high');
       assert.equal(await img.getAttribute('decoding'),'async');
       release();
       await img.evaluate(async image=>{await image.decode();});
       assert.ok(await img.evaluate(image=>image.naturalHeight>0));
       const after=await stage.boundingBox();
       assert.ok(Math.abs(before.height-after.height)<=1,JSON.stringify({before,after}));
       assert.ok(Math.abs(before.width-after.width)<=1,JSON.stringify({before,after}));
       assert.equal(await img.evaluate(image=>getComputedStyle(image).objectFit),'contain');
       await page.waitForLoadState('load');
       await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
       const lab=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {ttfbMs:Math.round(n.responseStart),fcpMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,lcpMs:window.__newsPerf?.lcp??null,cls:window.__newsPerf?.cls??null};});
       report.push({width,coverHeightBefore:before.height,coverHeightAfter:after.height,...lab});
       await page.screenshot({path:OUT+'/performance-cover-'+width+'.png',animations:'disabled'});
     }finally{release();}
     await context.unroute('**'+coverUrl);
     await page.goto(BASE+'/berita',{waitUntil:'domcontentloaded'});
     const first=page.locator('.vm-news-card').first().locator('img');
     await first.waitFor();
     assert.equal(await first.getAttribute('loading'),'eager');
     assert.equal(await first.getAttribute('fetchpriority'),'high');
     assert.equal(await first.getAttribute('decoding'),'async');
     const later=page.locator('.vm-news-card:not(:first-child) img');
     for(const image of await later.all())assert.equal(await image.getAttribute('loading'),'lazy');
   }finally{await context.close();}
 }
 await writeFile(OUT+'/news-performance-report.json',JSON.stringify({pass:true,productionWrites:false,environment:'local Chromium, unthrottled, mock external widget',geometryStable:true,imagePriority:true,labSamples:report,note:'LCP and CLS are synthetic observations, not field Core Web Vitals. No INP claim.'},null,2));
 console.log('NEWS_PERFORMANCE_GEOMETRY_PASS',JSON.stringify(report));
}finally{await browser.close();}
