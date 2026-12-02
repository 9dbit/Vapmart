import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/content-cms',endpoint='/api/admin/content/seo-studio';
await mkdir(OUT,{recursive:true});
assert.equal((await fetch(BASE+endpoint)).status,401);
assert.equal((await fetch(BASE+endpoint,{headers:{authorization:'Bearer fixture-buyer'}})).status,403);
assert.equal((await fetch(BASE+'/api/content/seo-studio')).status,404);
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const session={access_token:'fixture-admin',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id:'39000000-0000-4000-8000-000000009999',aud:'authenticated',role:'authenticated',email:'content-admin@example.invalid',email_confirmed_at:'2026-12-02T00:00:00Z',created_at:'2026-12-02T00:00:00Z',app_metadata:{},user_metadata:{}}};
await context.addInitScript(value=>localStorage.setItem('vapmart-customer-auth-v1',JSON.stringify(value)),session);
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
try{
 await page.goto(BASE+'/admin/articles');
 await page.getByRole('link',{name:'SEO Studio',exact:true}).click();
 await page.waitForURL(BASE+'/admin/articles/seo-studio');
 await page.getByRole('heading',{name:'SEO Studio',exact:true}).waitFor();
 await page.getByText('Belum ada jadwal. Buat kalender untuk memulai.',{exact:true}).waitFor();
 assert.equal(await page.locator('#va-studio-enabled').inputValue(),'off');
 assert.equal(await page.locator('#va-studio-frequency').inputValue(),'3');
 await page.getByRole('button',{name:'Simpan konfigurasi',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Konfigurasi tersimpan.'}).waitFor();
 await page.locator('#va-provider-model').fill('disposable-test-model');
 await page.locator('#va-provider-key-action').selectOption('replace');
 assert.equal(await page.locator('#va-provider-key').getAttribute('type'),'password');
 assert.equal(await page.getByRole('button',{name:'Simpan provider',exact:true}).isDisabled(),true,'encryption unavailable must block key setup');
 await page.locator('#va-provider-key-action').selectOption('keep');
 await page.getByRole('button',{name:'Simpan provider',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Konfigurasi provider tersimpan.'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Uji koneksi',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Buat kalender',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Kalender topik berhasil disiapkan.'}).waitFor();
 assert.equal(await page.locator('.va-studio-job').count(),9);
 await page.locator('.va-studio-job').first().getByRole('button',{name:'Batalkan',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Jadwal dibatalkan.'}).waitFor();
 assert.equal(await page.locator('.va-studio-job').first().locator('.va-article-state').textContent(),'Dibatalkan');
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});
  const geometry=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
  assert.ok(geometry.document<=geometry.viewport+2,JSON.stringify(geometry));
  await page.screenshot({path:OUT+'/seo-studio-'+width+'.png',fullPage:true,animations:'disabled'});
 }
 await page.reload();await page.locator('.va-studio-job').first().waitFor();
 assert.equal(await page.locator('.va-studio-job').count(),9);
 assert.equal(await page.locator('#va-studio-enabled').inputValue(),'off');
 assert.equal(await page.locator('#va-provider-model').inputValue(),'disposable-test-model');
 assert.deepEqual(errors,[]);
 await writeFile(OUT+'/seo-studio-report.json',JSON.stringify({pass:true,productionWrites:false,privateProxy:true,calendar:true,defaultOff:true,cancel:true,settingsPersistence:true,responsive:true},null,2));
 console.log('SEO_STUDIO_BROWSER_PASS');
}catch(error){await page.screenshot({path:OUT+'/seo-studio-failure.png',fullPage:true}).catch(()=>{});throw error;}
finally{await context.close();await browser.close();}
