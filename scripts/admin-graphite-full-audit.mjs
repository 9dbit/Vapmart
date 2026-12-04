import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_')||process.env.PAYMENT_MODE!=='disabled')throw Error('Only an isolated loopback QA database with disabled payment is allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/admin-graphite-full';
const require=createRequire(import.meta.url),{createFixture}=require('./cp39-fixture-server.cjs');
const {ProductsService}=require('../apps/api/dist/products'),{WarehouseService}=require('../apps/api/dist/warehouses');
await mkdir(OUT,{recursive:true});
const f=await createFixture(4100);
let browser;
const report={source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),environment:'isolated Chromium, Next, Nest and disposable PostgreSQL; synthetic records',productionWrites:false,results:[]};
const request=async(path,body,token='fixture-admin')=>{
 const r=await fetch(f.base+path,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Fixture API '+path+' returned '+r.status+': '+(await r.text()).slice(0,400));
 return r.json();
};
try{
 const suffix=randomUUID().slice(0,8),admin=f.users['fixture-admin'];
 const product=await f.app.get(ProductsService).create({name:'QA Desk Organizer '+suffix,slug:'qa-organizer-'+suffix,sku:'QA-ORG-'+suffix.toUpperCase(),category:'home',description:'Synthetic desk organizer for isolated UI verification.',image_url:'https://example.invalid/qa.webp',price_idr:100000,stock_qty:0,weight_grams:500,length_cm:20,width_cm:10,height_cm:5},admin);
 const wh=(await f.db.query("SELECT id FROM product.warehouses WHERE code='CP39-A'")).rows[0];
 await f.app.get(WarehouseService).adjust(admin,{warehouseId:wh.id,productId:product.id,delta:10,reason:'receipt',notes:'Disposable visual audit',idempotencyKey:randomUUID()});
 await f.db.query('UPDATE product.products SET is_active=true WHERE id=$1',[product.id]);
 const order=await request('/v1/checkout/orders',{items:[{productId:product.id,quantity:1}],name:'Visual QA Fixture',phone:'081234567890',address:'Jalan Pengujian Nomor 39',city:'KOTA BANDUNG',province:'JAWA BARAT',postalCode:'40115',paymentMethod:'bank_transfer',idempotencyKey:randomUUID()},'fixture-buyer');
 const article=await request('/v1/admin/content/articles',{idempotencyKey:randomUUID(),title:'Panduan antarmuka '+suffix,slug:'qa-interface-'+suffix,excerpt:'Catatan pengujian tampilan lokal.',coverUrl:'',coverAlt:'',blocks:[{id:randomUUID(),type:'paragraph',text:'Teks contoh untuk pengujian keterbacaan antarmuka.'}]});
 assert.ok(product.id&&order.id&&article.id,'Fixture record IDs missing');
 const routes=[
  ['overview','/admin','Ringkasan'],['login-redirect','/admin/login','Ringkasan'],
  ['products','/admin/products','Produk & SKU'],['product-new','/admin/products/new','Produk & SKU'],['product-detail','/admin/products/'+product.id,'Produk & SKU'],
  ['product-archive','/admin/products/arsip','Produk & SKU'],['product-categories','/admin/products/categories','Produk & SKU'],['product-import','/admin/products/import','Produk & SKU'],['product-reviews','/admin/products/reviews','Produk & SKU'],
  ['articles','/admin/articles','Artikel & Berita'],['article-new','/admin/articles/new','Artikel & Berita'],['article-detail','/admin/articles/'+article.id,'Artikel & Berita'],['seo-studio','/admin/articles/seo-studio','Artikel & Berita'],
  ['website','/admin/website','Tampilan Website'],['media','/admin/media','Media & Aset'],['banners','/admin/banners','Media & Aset'],
  ['orders','/admin/orders','Pesanan'],['order-detail','/admin/orders/'+order.id,'Pesanan'],['invoice','/admin/orders/'+order.id+'/invoice','Pesanan'],
  ['vouchers','/admin/vouchers','Voucher & Promo'],['promotions','/admin/promotions','Voucher & Promo'],['promotion-analytics','/admin/promotions/analytics','Voucher & Promo'],['settings','/admin/settings','Pengaturan'],
  ['brands','/admin?tab=brands','Brand & Akses'],['warehouses','/admin?tab=warehouses','Gudang & Stok'],['fulfillment','/admin?tab=fulfillment','Fulfillment'],['courier','/admin?tab=courier','Courier Ops'],['shipping','/admin?tab=shipping','Pengiriman'],['legacy-products','/admin?tab=products','Produk & SKU'],['legacy-orders','/admin?tab=orders','Pesanan']
 ];
 const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:admin.id,aud:'authenticated',role:'authenticated',email:'visual-admin@example.invalid',email_confirmed_at:'2026-12-04T00:00:00Z',created_at:'2026-12-04T00:00:00Z',app_metadata:{},user_metadata:{}}};
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light',reducedMotion:'reduce'});
 // Never let synthetic browser sessions contact production or a real provider.
 await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.request().url().includes('chatvice.js')?r.fulfill({contentType:'application/javascript',body:''}):r.abort());
 await context.addInitScript(s=>{localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(s));localStorage.setItem('vapmart.admin-color-mode.v1','dark');},session);
 context.setDefaultTimeout(12000);
 const page=await context.newPage();
 const settle=async()=>{await page.waitForLoadState('networkidle',{timeout:3500}).catch(()=>{});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));};
 const audit=async()=>page.evaluate(()=>{
  const rgb=v=>{const n=v.match(/[\d.]+/g)?.map(Number);return n?.length>=3?[n[0],n[1],n[2],n[3]??1]:null;};
  const over=(a,b)=>[a[0]*a[3]+b[0]*(1-a[3]),a[1]*a[3]+b[1]*(1-a[3]),a[2]*a[3]+b[2]*(1-a[3]),1];
  const lum=c=>c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
  const label=e=>e.tagName.toLowerCase()+[...e.classList].slice(0,3).map(c=>'.'+c).join('');
  const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&s.visibility==='visible'&&Number(s.opacity)>.79;};
  const selectors='.vma27-workspace,.vma27-sidebar,.vma27-topbar,.vma26-panel,.vma26-kpis>div,.vma26-editor,.vc-panel,.vc-product,.vc-voucher-card,.vc-promo-card,.vc-dialog,.vc-table th,.vc-analytics-kpi,.vc-analytics-filter,.vml-card,.vml-detail,.vml-stats>div,.vpr-dialog,.vm-ops-stats>div,.vm-xendit-panel,.vm-carrier-group,.vm-carrier-option,.va-studio-job,.va-article-savebar,.va-preview-panel,.vwe-actions,.vwe-preview,.vh-list,.vh-editor,.vh-stats>div,.vh-row,.vo-preview,.vo-product-results>div,.vawb-dialog,.vma26-access-card';
  const surfaces=[...document.querySelectorAll(selectors)].filter(visible).flatMap(e=>{
    if(e.closest('.vm-invoice,.vm-article-preview,.vwe-preview-scroll'))return [];
    const s=getComputedStyle(e),c=rgb(s.backgroundColor);
    if(!c||c[3]<.85)return [];
    const tint=Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3)),bright=Math.max(...c.slice(0,3));
    return tint>5||bright>85?[{selector:label(e),color:s.backgroundColor,reason:tint>5?'non-neutral':'light surface'}]:[];
  });
  const contrasts=[];
  for(const e of document.querySelectorAll('.vma27-workspace *,.vma27-access-page *')){
   if(!(e instanceof HTMLElement)||!visible(e)||e.closest('[aria-hidden=true],[disabled],svg,.vm-article-cover,canvas')||e.matches('input,select,textarea,option')||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().length>1))continue;
   let ancestors=[],n=e,unsafe=false;
   while(n){const s=getComputedStyle(n);if(s.backgroundImage!=='none'||Number(s.opacity)<.79){unsafe=true;break;}ancestors.unshift(s);n=n.parentElement;}
   if(unsafe)continue;
   let bg=[255,255,255,1];for(const s of ancestors){const c=rgb(s.backgroundColor);if(c)bg=over(c,bg);}
   const s=getComputedStyle(e),fg=rgb(s.color);if(!fg)continue;
   const a=lum(over(fg,bg)),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   const size=parseFloat(s.fontSize),weight=parseFloat(s.fontWeight),threshold=size>=24||(size>=18.66&&weight>=700)?3:4.5;
   if(ratio<threshold)contrasts.push({selector:label(e),ratio:Math.round(ratio*100)/100,foreground:s.color,background:bg.slice(0,3).map(Math.round),threshold});
  }
  const dedup=(arr,key)=>[...new Map(arr.map(x=>[key(x),x])).values()];
  const control=document.querySelector('.vma-theme-control')?.getBoundingClientRect(),invoice=document.querySelector('.vm-invoice');
  return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,theme:document.documentElement.dataset.vapmartColorMode,scope:document.documentElement.dataset.vapmartThemeScope,canvas:getComputedStyle(document.documentElement).backgroundColor,cardCount:document.querySelectorAll(selectors).length,activeMenu:document.querySelector('.vma27-side-link[aria-current=page]')?.innerText?.trim(),heading:[...document.querySelectorAll('main h1,main h2')].slice(0,5).map(e=>e.innerText.trim().slice(0,100)),themeControlFits:!!control&&control.right<=innerWidth+1&&control.left>=0,overflow:document.documentElement.scrollWidth>innerWidth+2,surfaces:dedup(surfaces,x=>x.selector+'|'+x.color).slice(0,20),contrast:dedup(contrasts.sort((a,b)=>a.ratio-b.ratio),x=>x.selector+'|'+x.ratio).slice(0,15),invoice:invoice?{paper:getComputedStyle(invoice).backgroundColor,heading:getComputedStyle(invoice.querySelector('h2')).color}:null,alerts:[...document.querySelectorAll('main [role=alert]')].filter(visible).map(e=>e.innerText.slice(0,160)).slice(0,6)};
 });
 let activeResult;
 page.on('pageerror',e=>activeResult?.errors.push(e.message.slice(0,240)));
 page.on('response',r=>{const u=new URL(r.url());if(activeResult&&u.hostname==='127.0.0.1'&&u.pathname.startsWith('/api/')&&r.status()>=400)activeResult.httpErrors.push({path:u.pathname,status:r.status()});});
 for(const [name,path,expected] of routes){
  const result={name,path:path.replace(/\/[0-9a-f-]{36}/g,'/[fixture-id]'),expected,errors:[],httpErrors:[],screens:[]};
  report.results.push(result);activeResult=result;
  try{
   await page.setViewportSize({width:1440,height:1000});
   const response=await page.goto(BASE+path,{waitUntil:'domcontentloaded',timeout:20000});
   result.status=response?.status();
   await page.locator('.vma27-workspace').waitFor({timeout:12000});
   await page.getByRole('combobox',{name:'Tema admin',exact:true}).waitFor();
   if(name==='invoice')await page.locator('.vm-invoice').waitFor({timeout:12000});
   await settle();
   const theme=page.getByRole('combobox',{name:'Tema admin',exact:true});
   for(const mode of ['dark','light']){
    await theme.selectOption(mode);
    await page.waitForFunction(m=>document.documentElement.dataset.vapmartColorMode===m&&document.documentElement.dataset.vapmartThemeScope==='admin',mode);
    for(const width of [1440,390]){
     await page.setViewportSize({width,height:width===390?844:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     const observed=await audit();result.screens.push({mode,...observed,...(mode==='light'?{surfaces:[]}:{} )});
     if(mode==='dark')await page.screenshot({path:OUT+'/'+name+'-'+width+'.png',animations:'disabled'});
    }
   }
   result.rendered=true;
   result.navigationMatches=result.screens.every(screen=>screen.activeMenu?.includes(expected));
  }catch(e){result.errors.push(String(e).slice(0,350));result.rendered=false;await page.screenshot({path:OUT+'/'+name+'-failure.png'}).catch(()=>{});}
  // This is an observational audit: record all pages even if some have defects.
  const dark=result.screens.filter(s=>s.mode==='dark');
  console.log('ADMIN_AUDIT_PAGE '+JSON.stringify({name,result:result.rendered?'rendered':'blocked',status:result.status,activeMenu:dark[0]?.activeMenu,heading:dark[0]?.heading,overflow:result.screens.filter(s=>s.overflow||!s.themeControlFits).map(s=>[s.mode,s.width,s.scrollWidth]),surfaceIssues:dark.flatMap(s=>s.surfaces).slice(0,8),contrastIssues:result.screens.flatMap(s=>s.contrast.map(c=>({...c,mode:s.mode,width:s.width}))).sort((a,b)=>a.ratio-b.ratio).slice(0,8),invoice:dark[0]?.invoice,httpErrors:result.httpErrors.slice(0,6),errors:result.errors.slice(0,4)}));
 }
 activeResult=undefined;
 await context.close();
 const guest=await browser.newContext({viewport:{width:1200,height:800},reducedMotion:'reduce'});
 await guest.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const login=await guest.newPage();
 await login.goto(BASE+'/admin/login');await login.locator('.vma27-access-card').waitFor();
 report.guest={loginRedirect:new URL(login.url()).pathname,protected:false,theme:await login.locator('html').getAttribute('data-vapmart-color-mode')};
 await login.goto(BASE+'/admin/articles/seo-studio');await login.waitForURL(BASE+'/admin');await login.locator('.vma27-access-card').waitFor();report.guest.protected=true;
 await guest.close();
 report.summary={attempted:report.results.length,rendered:report.results.filter(r=>r.rendered).length,screenChecks:report.results.reduce((sum,r)=>sum+r.screens.length,0),overflowPages:report.results.filter(r=>r.screens.some(s=>s.overflow||!s.themeControlFits)).map(r=>r.name),tintedPages:report.results.filter(r=>r.screens.some(s=>s.mode==='dark'&&s.surfaces.length)).map(r=>r.name),contrastCandidatePages:report.results.filter(r=>r.screens.some(s=>s.contrast.length)).map(r=>r.name),navigationIssues:report.results.filter(r=>r.rendered&&!r.navigationMatches).map(r=>r.name),errorPages:report.results.filter(r=>r.errors.length||r.httpErrors.length).map(r=>r.name),guest:report.guest};
 console.log('ADMIN_AUDIT_SUMMARY '+JSON.stringify(report.summary));
 // Structural gates. The heuristic contrast scan is diagnostic, not a full WCAG certification.
 assert.equal(report.summary.rendered,30,'All admin route patterns and tab variants must render');
 assert.equal(report.summary.screenChecks,120,'All four combinations per route must be measured');
 assert.deepEqual(report.summary.overflowPages,[],'No document-level horizontal overflow');
 assert.deepEqual(report.summary.navigationIssues,[],'Correct active navigation');
 assert.deepEqual(report.summary.errorPages,[],'No browser runtime or failed API requests');
 assert.deepEqual(report.summary.tintedPages,[],'Audited admin cards must remain graphite');
 assert.equal(report.guest.protected,true,'Protected routes must require login');
 const invoice=report.results.find(r=>r.name==='invoice');
 for(const shot of invoice.screens.filter(s=>s.mode==='dark')){
  assert.equal(shot.invoice?.paper,'rgb(255, 255, 255)');
  assert.equal(shot.invoice?.heading,'rgb(34, 34, 34)');
 }
 console.log('ADMIN_GRAPHITE_FULL_REGRESSION_PASS');

}finally{await writeFile(OUT+'/report.json',JSON.stringify(report,null,2));await browser?.close();await f.app.close();}
