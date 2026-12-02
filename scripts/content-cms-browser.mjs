import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/content-cms';
const require=createRequire(resolve('apps/api/package.json')),sharp=require('sharp');
await mkdir(OUT,{recursive:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ready=false;
for(let i=0;i<60;i++){
  try{const r=await fetch(BASE+'/api/admin/status',{headers:{authorization:'Bearer fixture-admin'},signal:AbortSignal.timeout(1500)});if(r.ok&&(await r.json()).admin===true){ready=true;break;}}catch{}
  await pause(500);
}
assert.ok(ready,'Real Next and fixture API must be running');
const indexing=process.env.VAPMART_NEWS_INDEXING_ENABLED==='true';
const seoFetch=path=>fetch(BASE+path,{headers:{'User-Agent':'Twitterbot'},signal:AbortSignal.timeout(20000)});
const robotsResponse=await seoFetch('/robots.txt');
assert.equal(robotsResponse.status,200);
const robotsText=await robotsResponse.text();
assert.match(robotsText,/Disallow: \/(?:\r?\n|$)/);
if(indexing){
  assert.ok(robotsText.includes('Allow: /berita
const call=async(path,body,method='POST',token='fixture-admin')=>{
  const response=await fetch(BASE+path,{method:body===undefined?'GET':method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  return {status:response.status,data:await response.json()};
};
const ok=async(path,body,method='POST')=>{const r=await call(path,body,method);assert.ok(r.status>=200&&r.status<300,JSON.stringify({path,...r}));return r.data;};
const key='cms-ui-'+randomUUID().slice(0,8),catalog='/api/admin/catalog',content='/api/admin/content';
assert.equal((await call(content+'/website',undefined,'GET','')).status,401);
assert.equal((await call(content+'/articles',undefined,'GET','fixture-buyer')).status,403);
assert.equal((await call(content+'/not-a-route')).status,404);
const lookups=await ok(catalog+'/lookups'),warehouse=lookups.warehouses.find(w=>w.code==='CP39-A');assert.ok(warehouse);
const catA=await ok(catalog+'/categories',{name:'Ruang Kerja '+key,slug:key+'-kerja',active:true,parentId:null,image_url:null,description:''});
const catB=await ok(catalog+'/categories',{name:'Aksesori Harian '+key,slug:key+'-harian',active:true,parentId:null,image_url:null,description:''});
const images=[];
for(const color of ['#8310e8','#d9c5eb','#56416b']){
  const png=await sharp({create:{width:240,height:240,channels:3,background:color}}).png().toBuffer();
  const asset=await ok('/api/admin/media',{filename:'fixture.png',mimeType:'image/png',base64:png.toString('base64')});images.push('/api/media/'+asset.id);
}
const create=async(name,category)=>{
  const product=await ok(catalog+'/products',{requestKey:randomUUID(),product:{name,slug:key+'-'+randomUUID().slice(0,6),sku:(key+'-'+randomUUID().slice(0,6)).toUpperCase(),description:'Perlengkapan sehari-hari untuk pengujian website lokal.',product_type:'simple',attributes:[],categoryIds:[category.id],brand_id:null,fulfillment_owner_brand_id:null,image_url:images[0],gallery_urls:images.slice(1),price_idr:65000,sale_price_idr:null,sale_starts_at:null,sale_ends_at:null,weight_grams:100,length_cm:10,width_cm:8,height_cm:3},variants:[],warehouseStocks:[{warehouseId:warehouse.id,onHand:4,expectedOnHand:0,expectedReserved:0,notes:'Disposable CMS browser fixture'}]});
  await ok(catalog+'/products/'+product.product.id+'/state',{active:true,expectedVersion:product.product.edit_version});return product;
};
// Use the existing catalog publication contract; fixture products pass real validation.
const products=[];
for(const [name,category] of [['Lampu meja '+key,catA],['Rak kecil '+key,catA],['Tempat pena '+key,catA],['Tas harian '+key,catB]])products.push(await create(name,category));
const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:'39000000-0000-4000-8000-000000009999',aud:'authenticated',role:'authenticated',email:'content-admin@example.invalid',email_confirmed_at:'2026-12-02T00:00:00Z',created_at:'2026-12-02T00:00:00Z',app_metadata:{},user_metadata:{}}};
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
await context.addInitScript(value=>localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(value)),session);
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
context.setDefaultTimeout(20000);
const page=await context.newPage(),runtimeErrors=[],routeFailures=[],requests=[],geometry=[];
page.on('pageerror',e=>runtimeErrors.push(e.message));page.on('dialog',d=>d.accept());
page.on('response',response=>{if(response.url().includes('/api/admin/content/')){const path=new URL(response.url()).pathname;requests.push({path,method:response.request().method(),status:response.status()});if([404,405].includes(response.status()))routeFailures.push({path,status:response.status()});}});
const shot=async name=>page.screenshot({path:OUT+'/'+name+'.png',fullPage:true,animations:'disabled'});
const checkGeometry=async label=>{const data=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));assert.ok(data.width<=data.viewport+2,label+JSON.stringify(data));geometry.push({label,...data});};
const checkNewsArrival=async label=>{
  await page.waitForFunction(()=>{
    const title=document.querySelector('main.vm-news-page h1'),header=document.querySelector('header.vm-reference-header');
    if(!title||!header)return false;
    const box=title.getBoundingClientRect();
    return box.top>=header.getBoundingClientRect().bottom-1&&box.bottom<=innerHeight;
  },undefined,{timeout:10000});
  const data=await page.evaluate(()=>({viewport:innerWidth,scrollY,headingTop:document.querySelector('main.vm-news-page h1').getBoundingClientRect().top,headerBottom:document.querySelector('header.vm-reference-header').getBoundingClientRect().bottom}));
  geometry.push({label,...data});
};
const waitStatus=async text=>page.getByRole('status').filter({hasText:text}).first().waitFor();
let articleId,slug;
try{
  await page.goto(BASE+'/admin/website');await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();
  const title='Pilihan untuk sehari-hari '+key;
  await page.getByLabel('Judul bagian produk',{exact:true}).fill(title);
  await page.getByLabel('Jumlah produk per kategori',{exact:true}).selectOption('2');
  await page.getByLabel('Kategori yang ditampilkan',{exact:true}).selectOption('selected');
  await page.locator('.vwe-category-picker label').filter({hasText:catA.name}).getByRole('checkbox').check();
  await page.locator('.vwe-category-picker label').filter({hasText:catB.name}).getByRole('checkbox').check();
  for(const option of await page.locator('.vwe-category-picker label').all()){
    const text=await option.innerText();if(!text.includes(catA.name)&&!text.includes(catB.name))await option.getByRole('checkbox').uncheck();
  }
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByLabel('Instagram',{exact:true}).fill('https://www.instagram.com/vapmart_fixture_only/');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-news-link').isVisible(),true,'footer is visible inside the inert editor preview');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-social a svg').count(),1,'preview reflects configured social icons');
  await page.getByRole('button',{name:'Mobile',exact:true}).click();
  await page.getByRole('button',{name:'Simpan & terapkan',exact:true}).click();
  await waitStatus('Tampilan website tersimpan dan sudah diterapkan.');
  const website=await ok(content+'/website');assert.equal(website.config.productsTitle,title);assert.equal(website.config.productsPerCategory,2);assert.equal(website.config.sections[0].id,'products');assert.deepEqual(new Set(website.config.categoryIds),new Set([catA.id,catB.id]));
  await shot('website-editor-desktop');await checkGeometry('website editor desktop');
  await page.reload();await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul bagian produk',{exact:true}).inputValue(),title);
  await page.setViewportSize({width:390,height:844});await checkGeometry('website editor mobile');await shot('website-editor-mobile');
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await page.locator('[data-home-section]').first().getAttribute('data-home-section'),'products');
  assert.equal(await page.locator('[data-home-category="'+catA.slug+'"] .vm-product-card').count(),2);assert.equal(await page.locator('[data-home-category="'+catB.slug+'"] .vm-product-card').count(),1);
  assert.equal(await page.getByText('Inspirasi & News',{exact:true}).count(),0);assert.equal(await page.getByText(/Dokumentasi artikel/).count(),0);
  assert.equal(await page.locator('footer .vm-footer-news-link').getAttribute('href'),'/berita');
  assert.equal(await page.locator('footer .vm-footer-news-link').evaluate(e=>e.previousElementSibling?.textContent),'Metode pembayaran di checkout');
  const instagram=page.getByRole('link',{name:'Instagram Vapmart (buka tab baru)',exact:true});assert.equal(await instagram.getAttribute('href'),'https://www.instagram.com/vapmart_fixture_only/');assert.equal(await instagram.locator('svg').count(),1);
  for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('home '+width+' '+theme);
    for(const item of await page.locator('.vm-home-product-grid .product-art').all()){const box=await item.boundingBox();assert.ok(Math.abs(box.width-box.height)<2,'square product image');}
    if(width===390||width===1440)await shot('homepage-'+width+'-'+theme);
  }
  // Follow the real footer from the bottom of the homepage. A direct goto
  // misses Next's retained-scroll behavior on the short, empty news page.
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
    await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);
    const newsLink=page.locator('footer .vm-footer-news-link');
    await newsLink.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('footer .vm-footer-news-link')).color==='rgb(131, 16, 232)');
    await page.mouse.move(1,1);await newsLink.focus();
    assert.equal(await newsLink.evaluate(el=>getComputedStyle(el).color),'rgb(131, 16, 232)','footer news focus uses brand purple');
    await newsLink.click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Artikel segera hadir',exact:true}).waitFor();
    await checkNewsArrival('footer to empty news '+width+' '+theme);await shot('news-empty-'+width+'-'+theme);
  }
  // Category links resolve to the active catalog and use the same real filter.
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  await page.locator('[data-home-category="'+catA.slug+'"] .vm-home-category-head a').click();await page.waitForURL('**/catalog?category='+catA.slug);await page.locator('.vm-product-card').first().waitFor();assert.equal(await page.locator('.vm-product-card').count(),3);
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.vapmartColorMode='light');
  await page.goto(BASE+'/admin/articles/new');await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan '+key);slug=await page.getByLabel('Alamat artikel',{exact:false}).inputValue();
  await page.getByLabel(/^Ringkasan/).fill('Panduan melihat alamat dan informasi pesanan melalui akun Vapmart.');
  const cover=await sharp({create:{width:960,height:600,channels:3,background:'#8310e8'}}).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({name:'panduan.png',mimeType:'image/png',buffer:cover});await waitStatus('Gambar siap.');await page.getByLabel('Deskripsi gambar',{exact:true}).fill('Sampul panduan informasi pesanan');
  await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Paragraf 1',{exact:true}).fill('Buka akun untuk melihat informasi alamat dan status pesanan. Perubahan alamat dapat diperiksa sebelum checkout.');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('list');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Daftar 2',{exact:true}).fill('Masuk ke akun\nBuka daftar alamat\nPeriksa informasi pesanan');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('quote');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Kutipan 3',{exact:true}).fill('<script>window.cmsInjected=true</script> Ditampilkan sebagai teks aman.');
  await page.getByRole('button',{name:'Pratinjau artikel',exact:true}).click();await page.getByRole('complementary',{name:'Pratinjau artikel'}).waitFor();assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);
  await page.getByRole('button',{name:'Simpan draft',exact:true}).click();await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);articleId=page.url().split('/').pop();
  assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await assertSitemapArticle(slug,false);
  await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,200);
  await assertSitemapArticle(slug,true);
  await shot('article-editor-published');
  await page.goto(BASE+'/');await page.locator('footer .vm-footer-news-link').click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).waitFor();await checkNewsArrival('footer to published news');await shot('news-desktop');
  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).getByRole('link').click();
  await page.waitForURL(BASE+'/berita/'+slug);
  // The listing and detail share the title. Wait for the detail body, not the
  // previous listing heading, while Next is streaming its loading boundary.
  await page.locator('main.vm-news-detail .vm-article-body ul li').first().waitFor();
  await checkNewsArrival('news listing to article');
  assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);assert.equal(await page.locator('main .vm-article-body script').count(),0);assert.equal(await page.locator('main .vm-article-body ul li').count(),3);
  assert.equal((await page.locator('link[rel=canonical]').getAttribute('href')),'https://vapmart.id/berita/'+slug);
  await page.waitForFunction(expected=>{const meta=document.querySelector('meta[name="robots"]');return meta&&meta.content.includes(expected);},indexing?'index, follow':'noindex, nofollow');
  assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'),'https://vapmart.id/berita/'+slug);
  const structured=JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(structured['@type'],'Article');
  assert.equal(structured.url,'https://vapmart.id/berita/'+slug);
  assert.equal(structured.headline,'Panduan pesanan '+key);
  for(const theme of ['light','dark']){await page.setViewportSize({width:390,height:844});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('article mobile '+theme);await shot('article-mobile-'+theme);}
  // Draft/unpublish/archive must remove both listing and detail, with refresh.
  await page.goto(BASE+'/admin/articles/'+articleId);await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await assertSitemapArticle(slug,false);
  await page.getByRole('button',{name:'Arsipkan artikel',exact:true}).click();await waitStatus('Artikel diarsipkan');await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');
  await assertSitemapArticle(slug,true);
  await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan terbaru '+key);await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();await waitStatus('Perubahan artikel tersimpan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).data.title,'Panduan pesanan terbaru '+key);
  await page.reload();await page.getByLabel('Judul artikel',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul artikel',{exact:true}).inputValue(),'Panduan pesanan terbaru '+key);await checkGeometry('article admin mobile');await shot('article-editor-mobile');
  assert.deepEqual(routeFailures,[]);assert.deepEqual(runtimeErrors,[]);
  await writeFile(OUT+'/report.json',JSON.stringify({pass:true,productionWrites:false,realNextProxy:true,realNestApi:true,realPostgres:true,websiteSaveReload:true,categoryProductLimit:true,sectionReordering:true,footerNews:true,footerNewsPurpleInteraction:true,seoMetadata:true,seoStructuredData:true,seoSitemapLifecycle:true,seoIndexingEnabled:indexing,newsArrivalBelowHeader:true,configuredSocialLink:true,articleImageUpload:true,draftPrivate:true,publish:true,unpublish:true,archiveRestore:true,stableSlug:true,safeTextRendering:true,responsive:geometry,requests},null,2));
  console.log('WEBSITE_NEWS_BROWSER_PASS');
}catch(error){await shot('failure').catch(()=>{});await writeFile(OUT+'/failure.txt',String(error)+'\n'+await page.locator('body').innerText().catch(()=>''));throw error;}
finally{await context.close();await browser.close();}
));
  assert.ok(robotsText.includes('Allow: /sitemap.xml
const call=async(path,body,method='POST',token='fixture-admin')=>{
  const response=await fetch(BASE+path,{method:body===undefined?'GET':method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  return {status:response.status,data:await response.json()};
};
const ok=async(path,body,method='POST')=>{const r=await call(path,body,method);assert.ok(r.status>=200&&r.status<300,JSON.stringify({path,...r}));return r.data;};
const key='cms-ui-'+randomUUID().slice(0,8),catalog='/api/admin/catalog',content='/api/admin/content';
assert.equal((await call(content+'/website',undefined,'GET','')).status,401);
assert.equal((await call(content+'/articles',undefined,'GET','fixture-buyer')).status,403);
assert.equal((await call(content+'/not-a-route')).status,404);
const lookups=await ok(catalog+'/lookups'),warehouse=lookups.warehouses.find(w=>w.code==='CP39-A');assert.ok(warehouse);
const catA=await ok(catalog+'/categories',{name:'Ruang Kerja '+key,slug:key+'-kerja',active:true,parentId:null,image_url:null,description:''});
const catB=await ok(catalog+'/categories',{name:'Aksesori Harian '+key,slug:key+'-harian',active:true,parentId:null,image_url:null,description:''});
const images=[];
for(const color of ['#8310e8','#d9c5eb','#56416b']){
  const png=await sharp({create:{width:240,height:240,channels:3,background:color}}).png().toBuffer();
  const asset=await ok('/api/admin/media',{filename:'fixture.png',mimeType:'image/png',base64:png.toString('base64')});images.push('/api/media/'+asset.id);
}
const create=async(name,category)=>{
  const product=await ok(catalog+'/products',{requestKey:randomUUID(),product:{name,slug:key+'-'+randomUUID().slice(0,6),sku:(key+'-'+randomUUID().slice(0,6)).toUpperCase(),description:'Perlengkapan sehari-hari untuk pengujian website lokal.',product_type:'simple',attributes:[],categoryIds:[category.id],brand_id:null,fulfillment_owner_brand_id:null,image_url:images[0],gallery_urls:images.slice(1),price_idr:65000,sale_price_idr:null,sale_starts_at:null,sale_ends_at:null,weight_grams:100,length_cm:10,width_cm:8,height_cm:3},variants:[],warehouseStocks:[{warehouseId:warehouse.id,onHand:4,expectedOnHand:0,expectedReserved:0,notes:'Disposable CMS browser fixture'}]});
  await ok(catalog+'/products/'+product.product.id+'/state',{active:true,expectedVersion:product.product.edit_version});return product;
};
// Use the existing catalog publication contract; fixture products pass real validation.
const products=[];
for(const [name,category] of [['Lampu meja '+key,catA],['Rak kecil '+key,catA],['Tempat pena '+key,catA],['Tas harian '+key,catB]])products.push(await create(name,category));
const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:'39000000-0000-4000-8000-000000009999',aud:'authenticated',role:'authenticated',email:'content-admin@example.invalid',email_confirmed_at:'2026-12-02T00:00:00Z',created_at:'2026-12-02T00:00:00Z',app_metadata:{},user_metadata:{}}};
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
await context.addInitScript(value=>localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(value)),session);
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
context.setDefaultTimeout(20000);
const page=await context.newPage(),runtimeErrors=[],routeFailures=[],requests=[],geometry=[];
page.on('pageerror',e=>runtimeErrors.push(e.message));page.on('dialog',d=>d.accept());
page.on('response',response=>{if(response.url().includes('/api/admin/content/')){const path=new URL(response.url()).pathname;requests.push({path,method:response.request().method(),status:response.status()});if([404,405].includes(response.status()))routeFailures.push({path,status:response.status()});}});
const shot=async name=>page.screenshot({path:OUT+'/'+name+'.png',fullPage:true,animations:'disabled'});
const checkGeometry=async label=>{const data=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));assert.ok(data.width<=data.viewport+2,label+JSON.stringify(data));geometry.push({label,...data});};
const checkNewsArrival=async label=>{
  await page.waitForFunction(()=>{
    const title=document.querySelector('main.vm-news-page h1'),header=document.querySelector('header.vm-reference-header');
    if(!title||!header)return false;
    const box=title.getBoundingClientRect();
    return box.top>=header.getBoundingClientRect().bottom-1&&box.bottom<=innerHeight;
  },undefined,{timeout:10000});
  const data=await page.evaluate(()=>({viewport:innerWidth,scrollY,headingTop:document.querySelector('main.vm-news-page h1').getBoundingClientRect().top,headerBottom:document.querySelector('header.vm-reference-header').getBoundingClientRect().bottom}));
  geometry.push({label,...data});
};
const waitStatus=async text=>page.getByRole('status').filter({hasText:text}).first().waitFor();
let articleId,slug;
try{
  await page.goto(BASE+'/admin/website');await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();
  const title='Pilihan untuk sehari-hari '+key;
  await page.getByLabel('Judul bagian produk',{exact:true}).fill(title);
  await page.getByLabel('Jumlah produk per kategori',{exact:true}).selectOption('2');
  await page.getByLabel('Kategori yang ditampilkan',{exact:true}).selectOption('selected');
  await page.locator('.vwe-category-picker label').filter({hasText:catA.name}).getByRole('checkbox').check();
  await page.locator('.vwe-category-picker label').filter({hasText:catB.name}).getByRole('checkbox').check();
  for(const option of await page.locator('.vwe-category-picker label').all()){
    const text=await option.innerText();if(!text.includes(catA.name)&&!text.includes(catB.name))await option.getByRole('checkbox').uncheck();
  }
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByLabel('Instagram',{exact:true}).fill('https://www.instagram.com/vapmart_fixture_only/');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-news-link').isVisible(),true,'footer is visible inside the inert editor preview');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-social a svg').count(),1,'preview reflects configured social icons');
  await page.getByRole('button',{name:'Mobile',exact:true}).click();
  await page.getByRole('button',{name:'Simpan & terapkan',exact:true}).click();
  await waitStatus('Tampilan website tersimpan dan sudah diterapkan.');
  const website=await ok(content+'/website');assert.equal(website.config.productsTitle,title);assert.equal(website.config.productsPerCategory,2);assert.equal(website.config.sections[0].id,'products');assert.deepEqual(new Set(website.config.categoryIds),new Set([catA.id,catB.id]));
  await shot('website-editor-desktop');await checkGeometry('website editor desktop');
  await page.reload();await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul bagian produk',{exact:true}).inputValue(),title);
  await page.setViewportSize({width:390,height:844});await checkGeometry('website editor mobile');await shot('website-editor-mobile');
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await page.locator('[data-home-section]').first().getAttribute('data-home-section'),'products');
  assert.equal(await page.locator('[data-home-category="'+catA.slug+'"] .vm-product-card').count(),2);assert.equal(await page.locator('[data-home-category="'+catB.slug+'"] .vm-product-card').count(),1);
  assert.equal(await page.getByText('Inspirasi & News',{exact:true}).count(),0);assert.equal(await page.getByText(/Dokumentasi artikel/).count(),0);
  assert.equal(await page.locator('footer .vm-footer-news-link').getAttribute('href'),'/berita');
  assert.equal(await page.locator('footer .vm-footer-news-link').evaluate(e=>e.previousElementSibling?.textContent),'Metode pembayaran di checkout');
  const instagram=page.getByRole('link',{name:'Instagram Vapmart (buka tab baru)',exact:true});assert.equal(await instagram.getAttribute('href'),'https://www.instagram.com/vapmart_fixture_only/');assert.equal(await instagram.locator('svg').count(),1);
  for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('home '+width+' '+theme);
    for(const item of await page.locator('.vm-home-product-grid .product-art').all()){const box=await item.boundingBox();assert.ok(Math.abs(box.width-box.height)<2,'square product image');}
    if(width===390||width===1440)await shot('homepage-'+width+'-'+theme);
  }
  // Follow the real footer from the bottom of the homepage. A direct goto
  // misses Next's retained-scroll behavior on the short, empty news page.
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
    await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);
    const newsLink=page.locator('footer .vm-footer-news-link');
    await newsLink.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('footer .vm-footer-news-link')).color==='rgb(131, 16, 232)');
    await page.mouse.move(1,1);await newsLink.focus();
    assert.equal(await newsLink.evaluate(el=>getComputedStyle(el).color),'rgb(131, 16, 232)','footer news focus uses brand purple');
    await newsLink.click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Artikel segera hadir',exact:true}).waitFor();
    await checkNewsArrival('footer to empty news '+width+' '+theme);await shot('news-empty-'+width+'-'+theme);
  }
  // Category links resolve to the active catalog and use the same real filter.
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  await page.locator('[data-home-category="'+catA.slug+'"] .vm-home-category-head a').click();await page.waitForURL('**/catalog?category='+catA.slug);await page.locator('.vm-product-card').first().waitFor();assert.equal(await page.locator('.vm-product-card').count(),3);
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.vapmartColorMode='light');
  await page.goto(BASE+'/admin/articles/new');await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan '+key);slug=await page.getByLabel('Alamat artikel',{exact:false}).inputValue();
  await page.getByLabel(/^Ringkasan/).fill('Panduan melihat alamat dan informasi pesanan melalui akun Vapmart.');
  const cover=await sharp({create:{width:960,height:600,channels:3,background:'#8310e8'}}).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({name:'panduan.png',mimeType:'image/png',buffer:cover});await waitStatus('Gambar siap.');await page.getByLabel('Deskripsi gambar',{exact:true}).fill('Sampul panduan informasi pesanan');
  await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Paragraf 1',{exact:true}).fill('Buka akun untuk melihat informasi alamat dan status pesanan. Perubahan alamat dapat diperiksa sebelum checkout.');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('list');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Daftar 2',{exact:true}).fill('Masuk ke akun\nBuka daftar alamat\nPeriksa informasi pesanan');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('quote');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Kutipan 3',{exact:true}).fill('<script>window.cmsInjected=true</script> Ditampilkan sebagai teks aman.');
  await page.getByRole('button',{name:'Pratinjau artikel',exact:true}).click();await page.getByRole('complementary',{name:'Pratinjau artikel'}).waitFor();assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);
  await page.getByRole('button',{name:'Simpan draft',exact:true}).click();await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);articleId=page.url().split('/').pop();
  assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,200);
  await shot('article-editor-published');
  await page.goto(BASE+'/');await page.locator('footer .vm-footer-news-link').click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).waitFor();await checkNewsArrival('footer to published news');await shot('news-desktop');
  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).getByRole('link').click();
  await page.waitForURL(BASE+'/berita/'+slug);
  // The listing and detail share the title. Wait for the detail body, not the
  // previous listing heading, while Next is streaming its loading boundary.
  await page.locator('main.vm-news-detail .vm-article-body ul li').first().waitFor();
  await checkNewsArrival('news listing to article');
  assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);assert.equal(await page.locator('main .vm-article-body script').count(),0);assert.equal(await page.locator('main .vm-article-body ul li').count(),3);
  assert.equal((await page.locator('link[rel=canonical]').getAttribute('href')),'https://vapmart.id/berita/'+slug);
  for(const theme of ['light','dark']){await page.setViewportSize({width:390,height:844});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('article mobile '+theme);await shot('article-mobile-'+theme);}
  // Draft/unpublish/archive must remove both listing and detail, with refresh.
  await page.goto(BASE+'/admin/articles/'+articleId);await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await page.getByRole('button',{name:'Arsipkan artikel',exact:true}).click();await waitStatus('Artikel diarsipkan');await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');
  await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan terbaru '+key);await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();await waitStatus('Perubahan artikel tersimpan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).data.title,'Panduan pesanan terbaru '+key);
  await page.reload();await page.getByLabel('Judul artikel',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul artikel',{exact:true}).inputValue(),'Panduan pesanan terbaru '+key);await checkGeometry('article admin mobile');await shot('article-editor-mobile');
  assert.deepEqual(routeFailures,[]);assert.deepEqual(runtimeErrors,[]);
  await writeFile(OUT+'/report.json',JSON.stringify({pass:true,productionWrites:false,realNextProxy:true,realNestApi:true,realPostgres:true,websiteSaveReload:true,categoryProductLimit:true,sectionReordering:true,footerNews:true,footerNewsPurpleInteraction:true,newsArrivalBelowHeader:true,configuredSocialLink:true,articleImageUpload:true,draftPrivate:true,publish:true,unpublish:true,archiveRestore:true,stableSlug:true,safeTextRendering:true,responsive:geometry,requests},null,2));
  console.log('WEBSITE_NEWS_BROWSER_PASS');
}catch(error){await shot('failure').catch(()=>{});await writeFile(OUT+'/failure.txt',String(error)+'\n'+await page.locator('body').innerText().catch(()=>''));throw error;}
finally{await context.close();await browser.close();}
));
  assert.ok(robotsText.includes('Sitemap: https://vapmart.id/sitemap.xml'));
}else{
  assert.equal(robotsText.includes('Sitemap:'),false);
  assert.equal(robotsText.includes('Allow:'),false);
}
assert.equal((await seoFetch('/sitemap.xml')).status,404,'empty or disabled sitemap is not advertised as a successful document');
const assertSitemapArticle=async(slug,visible)=>{
  const res=await seoFetch('/sitemap.xml');
  if(!indexing||!visible){assert.equal(res.status,404);return;}
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-type')||'',/application\/xml/);
  const xml=await res.text();
  assert.ok(xml.includes('<loc>https://vapmart.id/berita/'+slug+'</loc>'));
  for(const path of ['/admin','/checkout','/akun','/catalog','/product/'])assert.equal(xml.includes('https://vapmart.id'+path),false);
};
const call=async(path,body,method='POST',token='fixture-admin')=>{
  const response=await fetch(BASE+path,{method:body===undefined?'GET':method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  return {status:response.status,data:await response.json()};
};
const ok=async(path,body,method='POST')=>{const r=await call(path,body,method);assert.ok(r.status>=200&&r.status<300,JSON.stringify({path,...r}));return r.data;};
const key='cms-ui-'+randomUUID().slice(0,8),catalog='/api/admin/catalog',content='/api/admin/content';
assert.equal((await call(content+'/website',undefined,'GET','')).status,401);
assert.equal((await call(content+'/articles',undefined,'GET','fixture-buyer')).status,403);
assert.equal((await call(content+'/not-a-route')).status,404);
const lookups=await ok(catalog+'/lookups'),warehouse=lookups.warehouses.find(w=>w.code==='CP39-A');assert.ok(warehouse);
const catA=await ok(catalog+'/categories',{name:'Ruang Kerja '+key,slug:key+'-kerja',active:true,parentId:null,image_url:null,description:''});
const catB=await ok(catalog+'/categories',{name:'Aksesori Harian '+key,slug:key+'-harian',active:true,parentId:null,image_url:null,description:''});
const images=[];
for(const color of ['#8310e8','#d9c5eb','#56416b']){
  const png=await sharp({create:{width:240,height:240,channels:3,background:color}}).png().toBuffer();
  const asset=await ok('/api/admin/media',{filename:'fixture.png',mimeType:'image/png',base64:png.toString('base64')});images.push('/api/media/'+asset.id);
}
const create=async(name,category)=>{
  const product=await ok(catalog+'/products',{requestKey:randomUUID(),product:{name,slug:key+'-'+randomUUID().slice(0,6),sku:(key+'-'+randomUUID().slice(0,6)).toUpperCase(),description:'Perlengkapan sehari-hari untuk pengujian website lokal.',product_type:'simple',attributes:[],categoryIds:[category.id],brand_id:null,fulfillment_owner_brand_id:null,image_url:images[0],gallery_urls:images.slice(1),price_idr:65000,sale_price_idr:null,sale_starts_at:null,sale_ends_at:null,weight_grams:100,length_cm:10,width_cm:8,height_cm:3},variants:[],warehouseStocks:[{warehouseId:warehouse.id,onHand:4,expectedOnHand:0,expectedReserved:0,notes:'Disposable CMS browser fixture'}]});
  await ok(catalog+'/products/'+product.product.id+'/state',{active:true,expectedVersion:product.product.edit_version});return product;
};
// Use the existing catalog publication contract; fixture products pass real validation.
const products=[];
for(const [name,category] of [['Lampu meja '+key,catA],['Rak kecil '+key,catA],['Tempat pena '+key,catA],['Tas harian '+key,catB]])products.push(await create(name,category));
const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:'39000000-0000-4000-8000-000000009999',aud:'authenticated',role:'authenticated',email:'content-admin@example.invalid',email_confirmed_at:'2026-12-02T00:00:00Z',created_at:'2026-12-02T00:00:00Z',app_metadata:{},user_metadata:{}}};
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
await context.addInitScript(value=>localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(value)),session);
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
context.setDefaultTimeout(20000);
const page=await context.newPage(),runtimeErrors=[],routeFailures=[],requests=[],geometry=[];
page.on('pageerror',e=>runtimeErrors.push(e.message));page.on('dialog',d=>d.accept());
page.on('response',response=>{if(response.url().includes('/api/admin/content/')){const path=new URL(response.url()).pathname;requests.push({path,method:response.request().method(),status:response.status()});if([404,405].includes(response.status()))routeFailures.push({path,status:response.status()});}});
const shot=async name=>page.screenshot({path:OUT+'/'+name+'.png',fullPage:true,animations:'disabled'});
const checkGeometry=async label=>{const data=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));assert.ok(data.width<=data.viewport+2,label+JSON.stringify(data));geometry.push({label,...data});};
const checkNewsArrival=async label=>{
  await page.waitForFunction(()=>{
    const title=document.querySelector('main.vm-news-page h1'),header=document.querySelector('header.vm-reference-header');
    if(!title||!header)return false;
    const box=title.getBoundingClientRect();
    return box.top>=header.getBoundingClientRect().bottom-1&&box.bottom<=innerHeight;
  },undefined,{timeout:10000});
  const data=await page.evaluate(()=>({viewport:innerWidth,scrollY,headingTop:document.querySelector('main.vm-news-page h1').getBoundingClientRect().top,headerBottom:document.querySelector('header.vm-reference-header').getBoundingClientRect().bottom}));
  geometry.push({label,...data});
};
const waitStatus=async text=>page.getByRole('status').filter({hasText:text}).first().waitFor();
let articleId,slug;
try{
  await page.goto(BASE+'/admin/website');await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();
  const title='Pilihan untuk sehari-hari '+key;
  await page.getByLabel('Judul bagian produk',{exact:true}).fill(title);
  await page.getByLabel('Jumlah produk per kategori',{exact:true}).selectOption('2');
  await page.getByLabel('Kategori yang ditampilkan',{exact:true}).selectOption('selected');
  await page.locator('.vwe-category-picker label').filter({hasText:catA.name}).getByRole('checkbox').check();
  await page.locator('.vwe-category-picker label').filter({hasText:catB.name}).getByRole('checkbox').check();
  for(const option of await page.locator('.vwe-category-picker label').all()){
    const text=await option.innerText();if(!text.includes(catA.name)&&!text.includes(catB.name))await option.getByRole('checkbox').uncheck();
  }
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByRole('button',{name:'Naikkan Produk per kategori',exact:true}).click();
  await page.getByLabel('Instagram',{exact:true}).fill('https://www.instagram.com/vapmart_fixture_only/');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-news-link').isVisible(),true,'footer is visible inside the inert editor preview');
  assert.equal(await page.locator('.vwe-preview-frame .vm-footer-social a svg').count(),1,'preview reflects configured social icons');
  await page.getByRole('button',{name:'Mobile',exact:true}).click();
  await page.getByRole('button',{name:'Simpan & terapkan',exact:true}).click();
  await waitStatus('Tampilan website tersimpan dan sudah diterapkan.');
  const website=await ok(content+'/website');assert.equal(website.config.productsTitle,title);assert.equal(website.config.productsPerCategory,2);assert.equal(website.config.sections[0].id,'products');assert.deepEqual(new Set(website.config.categoryIds),new Set([catA.id,catB.id]));
  await shot('website-editor-desktop');await checkGeometry('website editor desktop');
  await page.reload();await page.getByLabel('Judul bagian produk',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul bagian produk',{exact:true}).inputValue(),title);
  await page.setViewportSize({width:390,height:844});await checkGeometry('website editor mobile');await shot('website-editor-mobile');
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await page.locator('[data-home-section]').first().getAttribute('data-home-section'),'products');
  assert.equal(await page.locator('[data-home-category="'+catA.slug+'"] .vm-product-card').count(),2);assert.equal(await page.locator('[data-home-category="'+catB.slug+'"] .vm-product-card').count(),1);
  assert.equal(await page.getByText('Inspirasi & News',{exact:true}).count(),0);assert.equal(await page.getByText(/Dokumentasi artikel/).count(),0);
  assert.equal(await page.locator('footer .vm-footer-news-link').getAttribute('href'),'/berita');
  assert.equal(await page.locator('footer .vm-footer-news-link').evaluate(e=>e.previousElementSibling?.textContent),'Metode pembayaran di checkout');
  const instagram=page.getByRole('link',{name:'Instagram Vapmart (buka tab baru)',exact:true});assert.equal(await instagram.getAttribute('href'),'https://www.instagram.com/vapmart_fixture_only/');assert.equal(await instagram.locator('svg').count(),1);
  for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('home '+width+' '+theme);
    for(const item of await page.locator('.vm-home-product-grid .product-art').all()){const box=await item.boundingBox();assert.ok(Math.abs(box.width-box.height)<2,'square product image');}
    if(width===390||width===1440)await shot('homepage-'+width+'-'+theme);
  }
  // Follow the real footer from the bottom of the homepage. A direct goto
  // misses Next's retained-scroll behavior on the short, empty news page.
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
    await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);
    const newsLink=page.locator('footer .vm-footer-news-link');
    await newsLink.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('footer .vm-footer-news-link')).color==='rgb(131, 16, 232)');
    await page.mouse.move(1,1);await newsLink.focus();
    assert.equal(await newsLink.evaluate(el=>getComputedStyle(el).color),'rgb(131, 16, 232)','footer news focus uses brand purple');
    await newsLink.click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Artikel segera hadir',exact:true}).waitFor();
    await checkNewsArrival('footer to empty news '+width+' '+theme);await shot('news-empty-'+width+'-'+theme);
  }
  // Category links resolve to the active catalog and use the same real filter.
  await page.goto(BASE+'/');await page.getByRole('heading',{name:title,exact:true}).waitFor();
  await page.locator('[data-home-category="'+catA.slug+'"] .vm-home-category-head a').click();await page.waitForURL('**/catalog?category='+catA.slug);await page.locator('.vm-product-card').first().waitFor();assert.equal(await page.locator('.vm-product-card').count(),3);
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.documentElement.dataset.vapmartColorMode='light');
  await page.goto(BASE+'/admin/articles/new');await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan '+key);slug=await page.getByLabel('Alamat artikel',{exact:false}).inputValue();
  await page.getByLabel(/^Ringkasan/).fill('Panduan melihat alamat dan informasi pesanan melalui akun Vapmart.');
  const cover=await sharp({create:{width:960,height:600,channels:3,background:'#8310e8'}}).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({name:'panduan.png',mimeType:'image/png',buffer:cover});await waitStatus('Gambar siap.');await page.getByLabel('Deskripsi gambar',{exact:true}).fill('Sampul panduan informasi pesanan');
  await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Paragraf 1',{exact:true}).fill('Buka akun untuk melihat informasi alamat dan status pesanan. Perubahan alamat dapat diperiksa sebelum checkout.');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('list');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Daftar 2',{exact:true}).fill('Masuk ke akun\nBuka daftar alamat\nPeriksa informasi pesanan');
  await page.getByLabel('Jenis bagian baru',{exact:true}).selectOption('quote');await page.getByRole('button',{name:'+ Tambah bagian',exact:true}).click();await page.getByLabel('Kutipan 3',{exact:true}).fill('<script>window.cmsInjected=true</script> Ditampilkan sebagai teks aman.');
  await page.getByRole('button',{name:'Pratinjau artikel',exact:true}).click();await page.getByRole('complementary',{name:'Pratinjau artikel'}).waitFor();assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);
  await page.getByRole('button',{name:'Simpan draft',exact:true}).click();await page.waitForURL(/\/admin\/articles\/[0-9a-f-]{36}$/);articleId=page.url().split('/').pop();
  assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,200);
  await shot('article-editor-published');
  await page.goto(BASE+'/');await page.locator('footer .vm-footer-news-link').click();await page.waitForURL(BASE+'/berita');await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).waitFor();await checkNewsArrival('footer to published news');await shot('news-desktop');
  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.getByRole('heading',{name:'Panduan pesanan '+key,exact:true}).getByRole('link').click();
  await page.waitForURL(BASE+'/berita/'+slug);
  // The listing and detail share the title. Wait for the detail body, not the
  // previous listing heading, while Next is streaming its loading boundary.
  await page.locator('main.vm-news-detail .vm-article-body ul li').first().waitFor();
  await checkNewsArrival('news listing to article');
  assert.equal(await page.evaluate(()=>window.cmsInjected),undefined);assert.equal(await page.locator('main .vm-article-body script').count(),0);assert.equal(await page.locator('main .vm-article-body ul li').count(),3);
  assert.equal((await page.locator('link[rel=canonical]').getAttribute('href')),'https://vapmart.id/berita/'+slug);
  for(const theme of ['light','dark']){await page.setViewportSize({width:390,height:844});await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);await checkGeometry('article mobile '+theme);await shot('article-mobile-'+theme);}
  // Draft/unpublish/archive must remove both listing and detail, with refresh.
  await page.goto(BASE+'/admin/articles/'+articleId);await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).status,404);
  await page.getByRole('button',{name:'Arsipkan artikel',exact:true}).click();await waitStatus('Artikel diarsipkan');await page.getByRole('button',{name:'Kembalikan ke draft',exact:true}).click();await waitStatus('Artikel menjadi draft');await page.getByRole('button',{name:'Terbitkan artikel',exact:true}).click();await waitStatus('Artikel diterbitkan');
  await page.getByLabel('Judul artikel',{exact:true}).fill('Panduan pesanan terbaru '+key);await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();await waitStatus('Perubahan artikel tersimpan');assert.equal((await call('/api/content/articles/'+slug,undefined,'GET','')).data.title,'Panduan pesanan terbaru '+key);
  await page.reload();await page.getByLabel('Judul artikel',{exact:true}).waitFor();assert.equal(await page.getByLabel('Judul artikel',{exact:true}).inputValue(),'Panduan pesanan terbaru '+key);await checkGeometry('article admin mobile');await shot('article-editor-mobile');
  assert.deepEqual(routeFailures,[]);assert.deepEqual(runtimeErrors,[]);
  await writeFile(OUT+'/report.json',JSON.stringify({pass:true,productionWrites:false,realNextProxy:true,realNestApi:true,realPostgres:true,websiteSaveReload:true,categoryProductLimit:true,sectionReordering:true,footerNews:true,footerNewsPurpleInteraction:true,newsArrivalBelowHeader:true,configuredSocialLink:true,articleImageUpload:true,draftPrivate:true,publish:true,unpublish:true,archiveRestore:true,stableSlug:true,safeTextRendering:true,responsive:geometry,requests},null,2));
  console.log('WEBSITE_NEWS_BROWSER_PASS');
}catch(error){await shot('failure').catch(()=>{});await writeFile(OUT+'/failure.txt',String(error)+'\n'+await page.locator('body').innerText().catch(()=>''));throw error;}
finally{await context.close();await browser.close();}
