import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Do not run against a live database or arbitrary web host.
const db=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||db.hostname!=='127.0.0.1'||!db.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const BASE='http://127.0.0.1:3000',OUT='artifacts/content-cms',prefix='related-qa-'+randomUUID().slice(0,8);
await mkdir(OUT,{recursive:true});
async function api(path,method='GET',body,admin=true){
  const res=await fetch(BASE+path,{method,headers:{'content-type':'application/json',...(admin?{authorization:'Bearer fixture-admin'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
  assert.ok(res.ok,method+' '+path+' failed: '+res.status);
  return res.json();
}
const setState=(article,status)=>api('/api/admin/content/articles/'+article.id+'/state','POST',{status,expectedVersion:article.version});
async function create(suffix,title,excerpt,status='published'){
  const article=await api('/api/admin/content/articles','POST',{idempotencyKey:randomUUID(),slug:prefix+'-'+suffix,title,excerpt,coverUrl:'',coverAlt:'',blocks:[{id:randomUUID(),type:'paragraph',text:'Konten fixture lokal untuk memeriksa navigasi artikel dan visibilitas.'}]});
  return status==='draft'?article:setState(article,status);
}
const current=await create('current','Monstera philodendron perawatan','Monstera philodendron penyiraman daun.');
const strong=await create('strong','Monstera philodendron pot','Monstera philodendron media tanam.');
const weak=await create('weak','Penyiraman daun','Monstera kelembapan.');
await create('draft','Monstera philodendron rahasia draft','Monstera philodendron.', 'draft');
await create('archive','Monstera philodendron rahasia arsip','Monstera philodendron.', 'archived');
const fallback=await create('fallback','Astronomi galaksi nebula','Teleskop kosmologi bintang.');
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.route('https://chatvice.app/api/widget/chatvice.js?*',route=>route.fulfill({contentType:'application/javascript',body:'window.fixtureCare=true;'}));
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const region=page.locator('.vm-related-news'),cards=region.locator('.vm-related-card');
async function visit(article){
  const res=await page.goto(BASE+'/berita/'+article.slug);
  assert.equal(res.status(),200);
  await page.getByRole('heading',{name:article.title,exact:true}).waitFor();
  await region.waitFor();
}
async function slugs(){return cards.evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));}
async function geometry(){
  const sizes=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,section:document.querySelector('.vm-related-news').getBoundingClientRect().width}));
  assert.ok(sizes.document<=sizes.viewport+1,JSON.stringify(sizes));
  assert.ok(sizes.section<=sizes.viewport+1,JSON.stringify(sizes));
}
try{
  await visit(current);
  assert.equal(await region.locator('h2').textContent(),'Bacaan terkait');
  assert.deepEqual(await slugs(),['/berita/'+strong.slug,'/berita/'+weak.slug]);
  for(const width of [390,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});
    await page.evaluate(theme=>document.documentElement.dataset.vapmartColorMode=theme,theme);
    await geometry();
    await region.screenshot({path:OUT+'/related-'+width+'-'+theme+'.png',animations:'disabled'});
  }
  await cards.first().click();
  await page.waitForURL(BASE+'/berita/'+strong.slug);
  await page.getByRole('heading',{name:strong.title,exact:true}).waitFor();
  await visit(fallback);
  assert.equal(await region.locator('h2').textContent(),'Berita lainnya');
  assert.equal(await cards.count(),3);
  assert.ok((await slugs()).every(href=>!href.includes('-draft')&&!href.includes('-archive')&&href!=='/berita/'+fallback.slug));
  await setState(strong,'draft');
  await visit(current);
  assert.deepEqual(await slugs(),['/berita/'+weak.slug]);
  assert.deepEqual(errors,[]);
  await writeFile(OUT+'/related-report.json',JSON.stringify({pass:true,productionWrites:false,relevanceRanking:true,privateStatesExcluded:true,latestFallback:true,navigation:true,mobileDarkLight:true,unpublishRemoval:true},null,2));
  console.log('RELATED_NEWS_BROWSER_PASS');
}catch(error){
  await page.screenshot({path:OUT+'/related-failure.png',fullPage:true}).catch(()=>{});
  throw error;
}finally{await context.close();await browser.close();}
