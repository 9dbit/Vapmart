import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const BASE='https://vapmart-web-staging.up.railway.app';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 let deployed=false;
 for(let i=0;i<42;i++){
  try{
   const r=await page.goto(BASE+'/',{waitUntil:'domcontentloaded',timeout:20000});
   const login=await page.request.get(BASE+'/brand/login',{timeout:10000});
   if(r?.status()===200&&await page.locator('.vm-storefront-restored').count()===1&&login.status()===200){deployed=true;break;}
  }catch(e){console.log('Waiting for restored storefront',i,String(e).slice(0,120));}
  await sleep(7000);
 }
 assert.ok(deployed,'Restored homepage and brand login not deployed');
 const [websiteResponse,heroResponse,categoryResponse,productResponse]=await Promise.all([
  page.request.get(BASE+'/api/content/website'),page.request.get(BASE+'/api/hero-banners'),
  page.request.get(BASE+'/api/catalog/categories'),page.request.get(BASE+'/api/products')
 ]);
 assert.equal(websiteResponse.status(),200,'published homepage settings must be available');
 assert.equal(heroResponse.status(),200,'hero source must be available');
 assert.equal(categoryResponse.status(),200,'live category source must be available');
 assert.equal(productResponse.status(),200,'live product source must be available');
 const website=(await websiteResponse.json()).config,heroSlides=(await heroResponse.json()).items;
 const liveCategories=(await categoryResponse.json()).items,liveProducts=(await productResponse.json()).items;
 const visible=id=>website.sections.some(section=>section.id===id&&section.visible);
 assert.equal(await page.locator('.vm-carousel-slide').count(),visible('hero')?heroSlides.length:0,'home uses the configured live hero list');
 const categoryLinks=await page.locator('.vm-trendora-category').evaluateAll(links=>links.map(link=>({href:link.getAttribute('href'),name:link.textContent.trim()})));
 for(const link of categoryLinks){
  const slug=new URL(link.href,'https://local.invalid').searchParams.get('category');
  assert.ok(liveCategories.some(category=>category.slug===slug&&category.name===link.name),'category shortcut must link to a real active category');
 }
 if(!visible('categories'))assert.equal(categoryLinks.length,0,'hidden category navigation stays hidden');
 assert.equal(await page.locator('.vm-reference-news-card').count(),0,'archived editorial grid was removed from home');
 assert.equal(await page.locator('main .vm-restored-reference-card').count(),0,'home does not substitute historical photographs for live products');
 assert.equal(await page.locator('.vm-home-products').count(),1,'product section remains the homepage focus');
 const productCards=page.locator('.vm-home-product-group .vm-product-card');
 if(liveProducts.length===0)assert.equal(await productCards.count(),0,'empty live catalog must not create synthetic product cards');
 if(liveProducts.length>0&&website.categoryIds.length===0)assert.ok(await productCards.count()>0,'live products appear in automatic category mode');
 assert.equal(await page.locator('footer a[href="/berita"]').count(),1,'footer has a Berita entry');
 assert.equal(await page.locator('footer a[href="/berita"]').evaluate(e=>e.previousElementSibling?.textContent),'Metode pembayaran di checkout','Berita follows payment information');
 assert.equal((await page.request.get(BASE+'/berita')).status(),200,'news listing is reachable');
 const socialLinks=page.locator('.vm-footer-social>a');
 assert.equal(await socialLinks.count(),Object.values(website.socials).filter(Boolean).length,'only configured social profiles are linked');
 assert.equal(await socialLinks.locator('svg').count(),await socialLinks.count(),'social marks use vector logos');
 await page.waitForFunction(()=>[...document.querySelectorAll('.vm-carousel-slide[aria-hidden="false"] img,.vm-trendora-category-image img')].every(image=>image instanceof HTMLImageElement&&image.complete&&image.naturalWidth>0),null,{timeout:16000});
 await page.goto(BASE+'/brand-partner',{waitUntil:'domcontentloaded',timeout:30000});
 assert.equal(await page.locator('.vm-reference-card').count(),0,'brand page must not display archived products');
 await page.goto(BASE+'/catalog',{waitUntil:'domcontentloaded',timeout:30000});
 assert.equal(await page.locator('.product-card').filter({hasText:'DEMO'}).count(),0,'seed demo products must not appear in public catalog');
 await page.locator('.vm-restored-catalog-reference .vm-restored-reference-card').first().waitFor();
 await page.waitForTimeout(350);
 const archiveCards=page.locator('.vm-restored-catalog-reference .vm-restored-reference-card');
 const archiveSources=await archiveCards.locator('img').evaluateAll(images=>images.map(i=>i.getAttribute('src')||''));
 const archiveUnique=[...new Set(archiveSources)];
 console.log('STOREFRONT_ARCHIVE_DIAGNOSTIC',{cards:await archiveCards.count(),images:archiveSources.length,uniqueImages:archiveUnique.length});
 assert.equal(archiveUnique.length,19,'read-only gallery preserves 19 distinct historic product images');
 await page.goto(BASE+'/product-category/pod',{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForURL(/\/catalog(?:\?|$)/,{timeout:15000});
 await page.goto(BASE+'/asset-review',{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForURL(/\/catalog(?:\?|$)/,{timeout:15000});
 await page.goto(BASE+'/brand/login',{waitUntil:'domcontentloaded',timeout:30000});
 await page.getByText('Brand Partner',{exact:false}).first().waitFor();
 await page.locator('.vm-brand-portal-root').waitFor();
 assert.equal(await page.locator('.legacy-header').count(),0,'brand login must be separate from customer storefront');
 assert.equal(await page.locator('.legacy-footer').count(),0,'brand login must hide storefront footer');
 await page.goto(BASE+'/brand/accept',{waitUntil:'domcontentloaded',timeout:30000});
 await page.locator('.vm-brand-portal-root').waitFor();
 assert.equal(await page.locator('.legacy-header').count(),0,'brand invitation page must have isolated shell');
 assert.ok(await page.getByText('Join your', {exact:false}).first().isVisible(),'brand invite acceptance entry renders');
 let unifiedAdminReady=false;
 for(let attempt=0;attempt<65;attempt++){
  try{
   await page.goto(BASE+'/admin/login',{waitUntil:'domcontentloaded',timeout:20000});
   if(new URL(page.url()).pathname==='/admin'&&await page.locator('.vma27-access-page').count()>0){unifiedAdminReady=true;break;}
  }catch(e){console.log('Waiting for unified admin UI',attempt,String(e).slice(0,110));}
  await sleep(6000);
 }
 assert.ok(unifiedAdminReady,'Railway must serve canonical /admin login before UI assertions');
 await page.locator('.vma27-access-page').waitFor();
 assert.equal(await page.locator('.legacy-header').count(),0,'unified admin must hide customer header');
 assert.equal(await page.locator('.legacy-footer').count(),0,'unified admin must hide customer footer');
 assert.equal(await page.locator('.vma27-sidebar').count(),0,'anonymous visitor must never see admin navigation');
 assert.ok(await page.getByText('Selamat datang kembali.',{exact:false}).first().isVisible(),'admin login rendered at /admin');
 const fields=page.locator('.vma27-access-form input');
 if(await fields.count()===2){
  assert.equal(await fields.nth(0).getAttribute('autocomplete'),'username');
  assert.equal(await fields.nth(1).getAttribute('autocomplete'),'current-password');
  assert.equal(await fields.nth(1).getAttribute('type'),'password','password hidden by default');
  assert.ok((await fields.nth(0).evaluate(e=>parseFloat(getComputedStyle(e).fontSize)))>=16,'admin email input must be readable');
 }
 const deniedAdmin=await page.request.get(BASE+'/api/admin/status');
 assert.equal(deniedAdmin.status(),401,'staff authorization requires bearer token');
 const [config,anonBrand,anonAccess,anonCourier,archive]=await Promise.all([
  page.request.get(BASE+'/api/shipping/config'),
  page.request.get(BASE+'/api/brand-portal/me'),
  page.request.get(BASE+'/api/admin/brand-access/25f397b8-564f-46f4-971e-bc1d333ac1d0'),
  page.request.post(BASE+'/api/shipping/rates',{data:{destinationPostalCode:'40115',items:[]}}),
  page.request.get(BASE+'/api/archive')
 ]);
 assert.equal(config.status(),200,'shipping config route must work');
 const cfg=await config.json();assert.equal(cfg.paymentEnabled,false);assert.equal(cfg.bookingEnabled,false);
 assert.equal(anonBrand.status(),401,'brand data must require authenticated session');
 assert.equal(anonAccess.status(),401,'admin brand assignments must require admin token');
 assert.equal(anonCourier.status(),401,'courier rate requests must require authenticated session');
 assert.equal(archive.status(),404,'legacy archive API must not be publicly exposed');
 await page.setViewportSize({width:390,height:844});
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded',timeout:30000});
 if(visible('hero')&&heroSlides.length){
  await page.waitForFunction(()=>{
   const first=document.querySelector('.vm-carousel-slide img');
   return first instanceof HTMLImageElement&&first.complete&&first.naturalWidth>0;
  },null,{timeout:14000});
  const mobileBanner=await page.locator('.vm-carousel-slide img').first().evaluate(image=>image.currentSrc);
  assert.ok(mobileBanner.endsWith(heroSlides[0].mobile),'mobile breakpoint loads the configured mobile banner image');
 }
 const mobile=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth}));
 assert.ok(mobile.scrollWidth<=mobile.innerWidth+3,'homepage mobile overflow '+JSON.stringify(mobile));
 await page.goto(BASE+'/brand/login',{waitUntil:'domcontentloaded',timeout:30000});
 const brandMobile=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth}));
 assert.ok(brandMobile.scrollWidth<=brandMobile.innerWidth+3,'brand login mobile overflow');
 await page.goto(BASE+'/admin',{waitUntil:'domcontentloaded',timeout:30000});
 await page.locator('.vma27-access-page').waitFor();
 const adminMobile=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth}));
 assert.ok(adminMobile.scrollWidth<=adminMobile.innerWidth+3,'admin login mobile overflow '+JSON.stringify(adminMobile));
 assert.equal(await page.locator('.vma27-sidebar').count(),0,'admin mobile nav must stay hidden for anonymous sessions');
 console.log('VAPMART_ADMIN_UNIFIED_ACCESS_UI_SMOKE_SUCCESS',{mobile,brandMobile,adminMobile,banners:heroSlides.length,categories:categoryLinks.length,homepage:'products-by-category',news:'footer-link',catalogArchive:'read-only',booking:false});
}finally{await browser.close();}
