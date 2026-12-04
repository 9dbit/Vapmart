import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/content-cms';
await mkdir(OUT,{recursive:true});
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light',reducedMotion:'reduce'});
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:'39000000-0000-4000-8000-000000009999',aud:'authenticated',role:'authenticated',email:'theme-admin@example.invalid',email_confirmed_at:'2026-12-02T00:00:00Z',created_at:'2026-12-02T00:00:00Z',app_metadata:{},user_metadata:{}}};
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const waitMode=async(scope,mode)=>page.waitForFunction(({scope,mode})=>document.documentElement.dataset.vapmartThemeScope===scope&&document.documentElement.dataset.vapmartColorMode===mode&&document.documentElement.style.colorScheme===mode,{scope,mode});
const choose=async(value,mode)=>{await page.getByRole('combobox',{name:'Tema admin',exact:true}).selectOption(value);await waitMode('admin',mode);};
const color=async(selector,property='backgroundColor')=>page.locator(selector).first().evaluate((e,p)=>getComputedStyle(e)[p],property);
const verifyGeometry=async()=>{const g=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,control:document.querySelector('.vma-theme-control').getBoundingClientRect().right}));assert.ok(g.document<=g.viewport+2&&g.control<=g.viewport+1,JSON.stringify(g));};
try{
 await page.goto(BASE+'/admin');
 await page.getByRole('heading',{name:'Selamat datang kembali.',exact:true}).waitFor();
 await waitMode('admin','dark');
 assert.equal(await color('.vma27-access-page'),'rgb(16, 16, 16)');
 assert.equal(await color('.vma27-access-card'),'rgb(31, 31, 31)');
 assert.equal(await color('html'),'rgb(16, 16, 16)');
 assert.equal(await color('body'),'rgb(16, 16, 16)');
 assert.equal(await color('.vma27-access-footer a','color'),'rgb(196, 154, 255)');
 for(const width of [390,1200]){
  await page.setViewportSize({width,height:800});
  const bounds=await page.locator('.vma27-access-page').boundingBox();
  assert.ok(bounds&&bounds.height>=800,'admin canvas must fill viewport at '+width);
  await verifyGeometry();
  await page.screenshot({path:OUT+'/admin-graphite-login-'+width+'.png',fullPage:true,animations:'disabled'});
 }
 await page.setViewportSize({width:1440,height:1000});
 await choose('light','light');await page.reload();await waitMode('admin','light');
 assert.equal(await color('html'),'rgb(247, 246, 250)');
 assert.equal(await color('body'),'rgb(247, 246, 250)');
 await page.getByRole('combobox',{name:'Tema admin',exact:true}).waitFor();
 assert.equal(await page.getByRole('combobox',{name:'Tema admin',exact:true}).inputValue(),'light');
 await choose('dark','dark');
 await page.evaluate(s=>{localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(s));localStorage.setItem('vapmart.color-mode.v1','light');},session);
 await page.goto(BASE+'/admin/articles/seo-studio');
 await page.getByRole('heading',{name:'SEO Studio',exact:true}).waitFor();
 await page.locator('#va-provider-model').waitFor();
 await waitMode('admin','dark');
 assert.equal(await color('.vma27-workspace'),'rgb(16, 16, 16)');
 assert.equal(await color('.vma27-sidebar'),'rgb(23, 23, 23)');
 assert.equal(await color('.vma27-topbar'),'rgb(23, 23, 23)');
 assert.equal(await color('.va-seo-studio .vc-panel'),'rgb(31, 31, 31)');
 assert.equal(await color('#va-provider-model'),'rgb(22, 22, 22)');
 assert.equal(await color('#va-provider-model','color'),'rgb(242, 242, 242)');
 assert.equal(await color('.vma27-side-symbol','color'),'rgb(196, 154, 255)');
 const audit=await page.evaluate(()=>{
  const rgb=value=>value.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number)??[];
  const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>{const x=luminance(rgb(a)),y=luminance(rgb(b));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const button=document.querySelector('.va-seo-studio .vc-primary'),style=getComputedStyle(button),field=getComputedStyle(document.querySelector('#va-provider-model')),panel=getComputedStyle(document.querySelector('.va-seo-studio .vc-panel'));
  return {primary:contrast(style.color,style.backgroundColor),field:contrast(field.color,field.backgroundColor),panel:contrast(panel.color,panel.backgroundColor)};
 });
 assert.ok(Object.values(audit).every(n=>n>=4.5),'WCAG AA sample text contrast: '+JSON.stringify(audit));
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});await verifyGeometry();
  await page.screenshot({path:OUT+'/admin-graphite-'+width+'.png',fullPage:true,animations:'disabled'});
 }
 await choose('system','light');
 await page.emulateMedia({colorScheme:'dark'});await waitMode('admin','dark');
 await page.emulateMedia({colorScheme:'light'});await waitMode('admin','light');
 await choose('dark','dark');
 // Client-side navigation must restore the distinct storefront preference.
 await page.getByRole('link',{name:'Lihat website',exact:true}).click();
 await page.waitForURL(BASE+'/');await waitMode('storefront','light');
 assert.equal(await page.evaluate(()=>localStorage.getItem('vapmart.color-mode.v1')),'light');
 assert.equal(await page.evaluate(()=>localStorage.getItem('vapmart.admin-color-mode.v1')),'dark');
 await page.goto(BASE+'/admin/articles/seo-studio');await waitMode('admin','dark');
 await page.getByRole('heading',{name:'SEO Studio',exact:true}).waitFor();
 await page.reload();await waitMode('admin','dark');

 // Verify the legacy banner manager shares Graphite tokens, including tabs and form.
 await page.goto(BASE+'/admin/banners');
 await page.locator('.vh-root[aria-busy="false"]').waitFor();
 await waitMode('admin','dark');
 for(const selector of ['.vh-list','.vh-editor','.vh-stats>div'])assert.equal(await color(selector),'rgb(31, 31, 31)',selector);
 assert.equal(await color('.vh-preview'),'rgb(41, 41, 41)');
 assert.equal(await color('.vh-tabs a[aria-current=page]'),'rgb(118, 37, 199)');
 assert.equal(await color('.vh-tabs a:not([aria-current=page])'),'rgb(41, 41, 41)');
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});await verifyGeometry();
  await page.screenshot({path:OUT+'/admin-graphite-banner-'+width+'.png',animations:'disabled'});
 }
 // Produce only a synthetic draft order in the same disposable PostgreSQL fixture.
 // Opening an invoice can create its immutable snapshot, so never run this against live.
 assert.equal(process.env.PAYMENT_MODE,'disabled');
 const require=createRequire(import.meta.url),{createFixture}=require('./cp39-fixture-server.cjs');
 const {ProductsService}=require('../apps/api/dist/products'),{WarehouseService}=require('../apps/api/dist/warehouses');
 const f=await createFixture(0);let orderId;
 try{
  const suffix=randomUUID().slice(0,8),admin=f.users['fixture-admin'];
  const product=await f.app.get(ProductsService).create({name:'QA Desk Tray '+suffix,slug:'qa-tray-'+suffix,sku:'QA-TRAY-'+suffix.toUpperCase(),category:'home',description:'Synthetic desk accessory for isolated invoice rendering.',image_url:'https://example.invalid/tray.webp',price_idr:100000,stock_qty:0,weight_grams:500,length_cm:20,width_cm:10,height_cm:5},admin);
  const warehouse=(await f.db.query("SELECT id FROM product.warehouses WHERE code='CP39-A'")).rows[0];
  await f.app.get(WarehouseService).adjust(admin,{warehouseId:warehouse.id,productId:product.id,delta:3,reason:'receipt',notes:'Disposable UI fixture',idempotencyKey:randomUUID()});
  await f.db.query('UPDATE product.products SET is_active=true WHERE id=$1',[product.id]);
const orderRow=await f.db.query("INSERT INTO product.orders(customer_user_id,status,currency,total_idr,subtotal_idr,discount_idr,voucher_discount_idr,promotion_discount_idr,shipping_fee_idr,idempotency_key,request_hash,contact_name,contact_email,contact_phone,address_line,city,province,postal_code,shipping_method,payment_method,payment_status,expires_at) VALUES($1,'pending','IDR',115000,100000,0,0,0,15000,$2,$3,'Invoice Fixture','invoice@example.invalid','081234567890','Jalan Pengujian Nomor 39','KOTA BANDUNG','JAWA BARAT','40115','standard','bank_transfer','pending',now()+interval '24 hours') RETURNING id",[f.users['fixture-buyer'].id,randomUUID(),randomUUID()]);
  orderId=orderRow.rows[0].id;
  await f.db.query("INSERT INTO product.order_items(order_id,product_id,quantity,unit_price_idr,product_name,sku,brand_id,ownership_scope) VALUES($1,$2,1,100000,$3,$4,NULL,'platform')",[orderId,product.id,'QA Desk Tray '+suffix,'QA-TRAY-'+suffix.toUpperCase()]);
  assert.ok(orderId);
 }finally{await f.app.close();}
 await page.goto(BASE+'/admin/orders/'+orderId);
 await page.locator('.vo-badge').waitFor();
 assert.equal(await color('.vo-badge'),'rgb(41, 41, 41)');
 await page.goto(BASE+'/admin/orders/'+orderId+'/invoice');
 await page.locator('.vm-invoice').waitFor();
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});await verifyGeometry();
  assert.equal(await color('.vm-invoice'),'rgb(255, 255, 255)');
  assert.equal(await color('.vm-invoice h2','color'),'rgb(34, 34, 34)');
  assert.equal(await color('.vm-invoice h3','color'),'rgb(34, 34, 34)');
  assert.equal(await color('.vm-invoice td','color'),'rgb(34, 34, 34)');
  await page.screenshot({path:OUT+'/admin-graphite-invoice-'+width+'.png',animations:'disabled'});
 }
 await page.emulateMedia({media:'print'});
 assert.equal(await color('.vm-invoice h2','color'),'rgb(34, 34, 34)');
 assert.equal(await color('.vm-invoice .vm-invoice-note','color'),'rgb(102, 102, 102)');
 await page.emulateMedia({media:'screen'});
 console.log('ADMIN_GRAPHITE_BANNER_INVOICE_PASS');
 await page.goto(BASE+'/admin/settings');
 await page.locator('.vm-xendit-head p').waitFor();
 await choose('dark','dark');
 assert.equal(await color('.vm-xendit-head p','color'),'rgb(196, 154, 255)');
 await choose('light','light');
 await page.goto(BASE+'/admin/media');
 await page.locator('.vml-root').waitFor();
 assert.equal(await color('.vml-tools','color'),'rgb(94, 90, 100)');
 await choose('dark','dark');
 await page.goto(BASE+'/admin?tab=shipping');
 await page.locator('.vm-pin-help').waitFor();
 assert.equal(await color('.vm-pin'),'rgb(41, 41, 41)');
 assert.equal(await color('.vm-pin-help','color'),'rgb(184, 184, 184)');
 assert.equal(await color('.vma26-gate-row strong','color'),'rgb(196, 154, 255)');
 await choose('light','light');
 assert.equal(await color('.vma27-sidebar-section','color'),'rgb(94, 90, 100)');
 assert.equal(await color('.vm-pin-help','color'),'rgb(94, 90, 100)');
 await choose('dark','dark');
 await page.goto(BASE+'/admin/website');
 await page.locator('.vwe-preview-frame').waitFor();
 assert.equal(await color('.vwe-preview-frame .vm-home-section-head>a','color'),'rgb(196, 154, 255)');
 console.log('ADMIN_GRAPHITE_SECONDARY_CONTRAST_PASS');


 assert.deepEqual(errors,[]);
 await writeFile(OUT+'/admin-graphite-report.json',JSON.stringify({pass:true,contrast:audit,independentPreferences:true,systemTheme:true,defaultDark:true,geometry:true},null,2));
 console.log('ADMIN_GRAPHITE_THEME_PASS',JSON.stringify(audit));
}catch(error){await page.screenshot({path:OUT+'/admin-graphite-failure.png',fullPage:true}).catch(()=>{});throw error;}
finally{await context.close();await browser.close();}
