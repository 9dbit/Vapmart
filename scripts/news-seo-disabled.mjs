import assert from 'node:assert/strict';

const database=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Only disposable CP39 loopback fixtures are allowed');
const base='http://127.0.0.1:3001';
const read=path=>fetch(base+path,{headers:{'User-Agent':'Twitterbot'},signal:AbortSignal.timeout(15000)});
let ready=false;
for(let i=0;i<60;i++){
  try{if((await read('/robots.txt')).ok){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,500));
}
assert.ok(ready,'Disabled-indexing fixture must be running');
const robots=await read('/robots.txt');
const text=await robots.text();
assert.match(text,/Disallow: \/(?:\r?\n|$)/);
assert.equal(text.includes('Allow: /berita'),false);
assert.ok(text.includes('Sitemap: https://vapmart.id/sitemap.xml'));
const sitemap=await read('/sitemap.xml');
assert.equal(sitemap.status,200);
assert.equal((await sitemap.text()).includes('https://vapmart.id/berita'),false);
const list=await read('/api/content/articles');
assert.equal(list.status,200);
const data=await list.json();
assert.ok(data.items.length>0,'Use published fixture content to test fail-closed indexing');
const slug=data.items[0].slug;
assert.match(slug,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
for(const path of ['/','/berita','/berita/'+slug]){
  const res=await read(path);
  assert.equal(res.status,200);
  const html=await res.text();
  assert.match(html,/<meta name="robots" content="noindex, nofollow"\s*\/?\s*>/i,'Expected noindex metadata for '+path);
}
console.log('NEWS_SEO_DISABLED_HTTP_PASS');
