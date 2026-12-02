import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
const {createFixture,users}=require('../../../../scripts/cp39-fixture-server.cjs');
const {SeoStudioService}=require('../../dist/seo-studio');

test('SEO Studio private calendar, AI draft and exact-version auto-publication on disposable PostgreSQL',async()=>{
 const database=new URL(process.env.DATABASE_URL||'http://invalid');
 if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Disposable CP39 fixture required');
 const keys=['VAPMART_SEO_STUDIO_WORKER_ENABLED','SEO_PROVIDER_ENCRYPTION_KEY'] as const;
 const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 for(const k of keys)delete process.env[k];
 const fixture=await createFixture(),db=fixture.db,studio=fixture.app.get(SeoStudioService),nativeFetch=globalThis.fetch;
 const base='/v1/admin/content/seo-studio',cms='/v1/admin/content/articles',pub='/v1/content/articles';
 const call=async(path:string,method='GET',body?:unknown,token='fixture-admin')=>{
  const res=await nativeFetch(fixture.base+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:res.status,data:await res.json()};
 };
 const ok=async(path:string,method='GET',body?:unknown)=>{const r=await call(path,method,body);assert.ok(r.status>=200&&r.status<300,JSON.stringify(r));return r.data;};
 const original=(await db.query('SELECT * FROM content.seo_studio_settings')).rows[0];
 const originalProvider=(await db.query('SELECT * FROM content.seo_provider_settings')).rows[0];
 const fixtureKey='disposable-test-key-1234567890';
 let providerCalls=0;
 try{
  assert.equal((await call(base,'GET',undefined,'')).status,401);
  assert.equal((await call(base,'GET',undefined,'fixture-buyer')).status,403);
  assert.equal((await call('/v1/content/seo-studio','GET',undefined,'')).status,404);
  let status=await ok(base);
  assert.equal(status.settings.enabled,false);
  assert.equal(status.settings.articlesPerWeek,3);
  assert.equal(status.workerEnabled,false);
  assert.equal(status.providerConfigured,false);
  assert.equal(status.jobs.length,0);
  status=await ok(base+'/plan','POST',{});
  assert.equal(status.jobs.length,9);
  assert.equal((await call(base+'/plan','POST',{})).status,409);
  const [first,second]=status.jobs;
  await db.query("UPDATE content.seo_studio_jobs SET generate_at=now()-interval '1 second' WHERE id=$1",[first.id]);
  await studio.tick();
  assert.equal((await ok(base)).jobs.find((j:any)=>j.id===first.id).status,'planned');
  process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
  assert.equal((await call(base+'/provider','PATCH',{model:'disposable-test-model',keyAction:'replace',apiKey:fixtureKey,expectedVersion:status.provider.version})).status,503);
  process.env.SEO_PROVIDER_ENCRYPTION_KEY='a1'.repeat(32);
  globalThis.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
   if(String(input)==='https://api.openai.com/v1/models/disposable-test-model'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+fixtureKey);
    return new Response(JSON.stringify({id:'disposable-test-model'}),{status:200});
   }
   if(String(input)==='https://api.openai.com/v1/chat/completions'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+fixtureKey);
    assert.equal(JSON.parse(String(init?.body)).model,'disposable-test-model');
    providerCalls++;
    assert.equal(init?.redirect,'error');
    const article={title:'Kebiasaan digital yang teratur',excerpt:'Panduan edukasi untuk meninjau kebiasaan digital secara berkala.',metaTitle:'Kebiasaan digital teratur',metaDescription:'Langkah meninjau kebiasaan digital pribadi.',blocks:Array.from({length:5},(_,i)=>({type:'paragraph',text:('Tinjau pengaturan pribadi dengan cermat dan periksa kembali pilihan sebelum menyimpan perubahan. ').repeat(6)+' Bagian '+i}))};
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(article)}}]}),{status:200});
   }
   throw Error('Unexpected external fetch in fixture');
  };
  status=await ok(base+'/provider','PATCH',{model:'disposable-test-model',keyAction:'replace',apiKey:fixtureKey,expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,true);assert.equal(status.provider.verified,false);
  assert.ok(!JSON.stringify(status).includes(fixtureKey));
  const stored=(await db.query('SELECT encrypted_key FROM content.seo_provider_settings')).rows[0].encrypted_key;
  assert.match(stored,/^v1\./);assert.ok(!stored.includes(fixtureKey));
  assert.equal((await call(base+'/provider','PATCH',{model:'other-model',keyAction:'keep',expectedVersion:status.provider.version-1})).status,409);
  assert.equal((await call(base+'/provider','PATCH',{model:'other-model',keyAction:'keep',expectedVersion:status.provider.version},'fixture-buyer')).status,403);
  status=await ok(base+'/provider/verify','POST',{expectedVersion:status.provider.version});
  assert.equal(status.provider.verified,true);assert.equal(status.providerConfigured,true);
  assert.ok(!JSON.stringify(status).includes(fixtureKey));
  await studio.tick();
  assert.equal(providerCalls,0,'disabled database setting must prevent generation');
  status=await ok(base+'/settings','PATCH',{enabled:true,articlesPerWeek:3,expectedVersion:status.settings.version});
  assert.equal((await call(base+'/settings','PATCH',{enabled:true,articlesPerWeek:3,expectedVersion:1})).status,409);
  await Promise.all([studio.tick(),studio.tick()]);
  assert.equal(providerCalls,1,'overlapping tick must not duplicate generation');
  let job=(await ok(base)).jobs.find((j:any)=>j.id===first.id);
  assert.equal(job.status,'review');
  let article=await ok(cms+'/'+job.articleId);
  assert.equal(article.status,'draft');
  assert.equal(article.seo.noindex,true);
  assert.equal((await call(pub+'/'+article.slug,'GET',undefined,'')).status,404);
  await studio.tick();assert.equal(providerCalls,1);
  const approval=()=>({expectedVersion:article.version,publishAt:new Date(Date.now()+3600000).toISOString()});
  assert.equal((await call(base+'/jobs/'+job.id+'/approve','POST',{...approval(),expectedVersion:article.version+1})).status,409);
  await ok(base+'/jobs/'+job.id+'/approve','POST',approval());
  await studio.tick();
  assert.equal((await ok(cms+'/'+article.id)).status,'draft');
  // Editing after approval invalidates the exact reviewed version.
  const {title,slug,excerpt,coverUrl,coverAlt,blocks,seo,version}=article;
  article=await ok(cms+'/'+article.id,'PATCH',{title:title+' revisi',slug,excerpt,coverUrl,coverAlt,blocks,seo,expectedVersion:version});
  await db.query("UPDATE content.seo_studio_jobs SET publish_at=now()-interval '1 second' WHERE id=$1",[job.id]);
  await studio.tick();
  job=(await ok(base)).jobs.find((j:any)=>j.id===job.id);
  assert.equal(job.status,'review');
  assert.equal(job.errorCode,'REVIEW_REQUIRED');
  await ok(base+'/jobs/'+job.id+'/approve','POST',approval());
  await db.query("UPDATE content.seo_studio_jobs SET publish_at=now()-interval '1 second' WHERE id=$1",[job.id]);
  status=await ok(base);
  await ok(base+'/settings','PATCH',{enabled:false,articlesPerWeek:3,expectedVersion:status.settings.version});
  await studio.tick();
  assert.equal((await ok(cms+'/'+article.id)).status,'draft','pause prevents scheduled publication');
  status=await ok(base);
  await ok(base+'/settings','PATCH',{enabled:true,articlesPerWeek:3,expectedVersion:status.settings.version});
  await studio.tick();
  assert.equal((await ok(cms+'/'+article.id)).status,'published');
  assert.equal((await call(pub+'/'+article.slug,'GET',undefined,'')).status,200);
  await studio.tick();
  assert.equal((await db.query("SELECT count(*)::int AS n FROM content.cms_audit WHERE entity_id=$1 AND action='scheduled_publish'",[article.id])).rows[0].n,1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM content.seo_studio_attempts')).rows[0].n,1);
  await ok(base+'/jobs/'+second.id+'/cancel','POST',{});
  assert.equal((await ok(base)).jobs.find((j:any)=>j.id===second.id).status,'cancelled');
  status=await ok(base);
  status=await ok(base+'/provider','PATCH',{model:'changed-model',keyAction:'keep',expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,true);assert.equal(status.provider.verified,false);
  assert.equal((await db.query('SELECT encrypted_key FROM content.seo_provider_settings')).rows[0].encrypted_key,stored);
  status=await ok(base+'/provider','PATCH',{model:'changed-model',keyAction:'clear',expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,false);assert.equal(status.providerConfigured,false);
  console.log('SEO_STUDIO_HTTP_SCHEDULER_PASS',{auth:true,defaultOff:true,calendar:true,providerMocked:true,review:true,versionConflict:true,pause:true,scheduledPublish:true,exactlyOnce:true,cancel:true});
 }finally{
  globalThis.fetch=nativeFetch;
  for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
  const ids=(await db.query('SELECT article_id FROM content.seo_studio_jobs WHERE article_id IS NOT NULL')).rows.map((r:any)=>r.article_id);
  await db.query('DELETE FROM content.seo_studio_attempts');
  await db.query('DELETE FROM content.seo_studio_jobs');
  await db.query('DELETE FROM content.cms_audit WHERE entity_id=ANY($1::uuid[])',[ids]);
  await db.query('DELETE FROM content.articles WHERE id=ANY($1::uuid[])',[ids]);
  await db.query('UPDATE content.seo_studio_settings SET enabled=$1,articles_per_week=$2,version=$3,updated_by=$4,updated_at=$5 WHERE singleton=true',[original.enabled,original.articles_per_week,original.version,original.updated_by,original.updated_at]);
  await db.query('UPDATE content.seo_provider_settings SET model=$1,encrypted_key=$2,version=$3,verified_version=$4,verified_at=$5,updated_by=$6,updated_at=$7 WHERE singleton=true',[originalProvider.model,originalProvider.encrypted_key,originalProvider.version,originalProvider.verified_version,originalProvider.verified_at,originalProvider.updated_by,originalProvider.updated_at]);
  await fixture.app.close();
 }
});
