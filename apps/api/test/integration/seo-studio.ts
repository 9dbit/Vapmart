import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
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
 const originalProfiles=(await db.query('SELECT * FROM content.seo_provider_profiles')).rows;
 const originalImage=(await db.query('SELECT * FROM content.seo_image_provider_settings')).rows[0];
 const fixtureKey='disposable-test-key-1234567890',imageKey='disposable-image-key-1234567890';
 const coverBytes=await sharp({create:{width:160,height:100,channels:3,background:'#8310e8'}}).webp().toBuffer();
 let providerCalls=0,imageCalls=0;
 try{
  await db.query("UPDATE content.seo_studio_settings SET generation_source='api'");
  assert.equal((await call(base,'GET',undefined,'')).status,401);
  assert.equal((await call(base,'GET',undefined,'fixture-buyer')).status,403);
  assert.equal((await call('/v1/content/seo-studio','GET',undefined,'')).status,404);
  let status=await ok(base);
  assert.equal(status.settings.enabled,false);
  assert.equal(status.settings.articlesPerWeek,3);
  assert.equal(status.workerEnabled,false);
  assert.equal(status.providerConfigured,false);
  assert.equal(status.jobs.length,0);
  status=await ok(base+'/settings','PATCH',{enabled:false,articlesPerWeek:3,apiProvider:'deepseek',targetWords:500,internalLinks:2,autoCover:true,expectedVersion:status.settings.version});
  const keywords=['privasi akun digital','cadangan data pribadi'];
  status=await ok(base+'/plan','POST',{keywords});
  assert.equal(status.jobs.length,2);assert.equal(status.jobs[0].targetWords,500);assert.equal(status.jobs[0].internalLinks,2);assert.equal(status.jobs[0].autoCover,true);
  assert.equal((await call(base+'/plan','POST',{keywords})).status,409);
  assert.equal((await call(base+'/plan','POST',{keywords:['promo vape keamanan akun']})).status,400);
  const [first,second]=status.jobs;
  await db.query("UPDATE content.seo_studio_jobs SET generate_at=now()-interval '1 second' WHERE id=$1",[first.id]);
  await studio.tick();
  assert.equal((await ok(base)).jobs.find((j:any)=>j.id===first.id).status,'planned');
  process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
  assert.equal((await call(base+'/provider','PATCH',{provider:'deepseek',model:'deepseek-flash',keyAction:'replace',apiKey:fixtureKey,expectedVersion:status.provider.version})).status,503);
  process.env.SEO_PROVIDER_ENCRYPTION_KEY='a1'.repeat(32);
  globalThis.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
   if(String(input)==='https://api.deepseek.com/models'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+fixtureKey);
    return new Response(JSON.stringify({data:[{id:'deepseek-flash',name:'DeepSeek Flash',output_modalities:['text']},{id:'deepseek-v4-pro',output_modalities:['text']}]}),{status:200});
   }
   if(String(input)==='https://api.deepseek.com/chat/completions'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+fixtureKey);
    const request=JSON.parse(String(init?.body));assert.equal(request.model,'deepseek-flash');assert.equal(request.thinking.type,'disabled');assert.ok(request.max_tokens>0);assert.equal(request.max_completion_tokens,undefined);
    providerCalls++;
    assert.equal(init?.redirect,'error');
    const article={title:'Kebiasaan digital yang teratur',excerpt:'Panduan edukasi untuk meninjau kebiasaan digital secara berkala.',metaTitle:'Kebiasaan digital teratur',metaDescription:'Langkah meninjau kebiasaan digital pribadi.',blocks:[{type:'paragraph',text:('Tinjau pengaturan pribadi dengan cermat dan periksa kembali pilihan sebelum menyimpan perubahan. ').repeat(14)},{type:'heading',text:'Langkah awal'},{type:'paragraph',text:('Tinjau pengaturan pribadi dengan cermat dan periksa kembali pilihan sebelum menyimpan perubahan. ').repeat(14)},{type:'heading',text:'Pemeriksaan berkala'},{type:'paragraph',text:('Tinjau pengaturan pribadi dengan cermat dan periksa kembali pilihan sebelum menyimpan perubahan. ').repeat(14)}]};
    return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(article)}}]}),{status:200});
   }
   if(String(input)==='https://api.openai.com/v1/models/gpt-image-2'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+imageKey);return new Response(JSON.stringify({id:'gpt-image-2'}),{status:200});
   }
   if(String(input)==='https://api.openai.com/v1/images/generations'){
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+imageKey);imageCalls++;
    const request=JSON.parse(String(init?.body));assert.equal(request.model,'gpt-image-2');assert.equal(request.n,1);assert.equal(request.output_format,'webp');
    return new Response(JSON.stringify({data:[{b64_json:coverBytes.toString('base64')}]}),{status:200});
   }
   throw Error('Unexpected external fetch in fixture');
  };
  status=await ok(base+'/provider','PATCH',{provider:'deepseek',model:'deepseek-flash',keyAction:'replace',apiKey:fixtureKey,expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,true);assert.equal(status.provider.verified,false);
  assert.ok(!JSON.stringify(status).includes(fixtureKey));
  const stored=(await db.query("SELECT encrypted_key FROM content.seo_provider_profiles WHERE provider='deepseek'")).rows[0].encrypted_key;
  assert.match(stored,/^v1\./);assert.ok(!stored.includes(fixtureKey));
  assert.equal((await call(base+'/provider','PATCH',{model:'other-model',keyAction:'keep',expectedVersion:status.provider.version-1})).status,409);
  assert.equal((await call(base+'/provider','PATCH',{model:'other-model',keyAction:'keep',expectedVersion:status.provider.version},'fixture-buyer')).status,403);
  status=await ok(base+'/provider/verify','POST',{expectedVersion:status.provider.version});
  assert.equal(status.provider.verified,true);assert.equal(status.providerConfigured,true);
  assert.ok(!JSON.stringify(status).includes(fixtureKey));assert.equal(status.provider.label,'DeepSeek');assert.equal(status.provider.visitUrl,'https://platform.deepseek.com/');assert.equal(status.provider.availableModels.length,2);
  const openai=status.providers.find((p:any)=>p.provider==='openai');
  const edited=await ok(base+'/provider','PATCH',{provider:'openai',model:'gpt-test-model',keyAction:'keep',expectedVersion:openai.version});
  assert.equal(edited.provider.provider,'deepseek');assert.equal(edited.providers.find((p:any)=>p.provider==='openai').hasKey,false);
  status=await ok(base+'/image-provider','PATCH',{model:'gpt-image-2',keyAction:'replace',apiKey:imageKey,expectedVersion:status.imageProvider.version});
  assert.equal(status.imageProvider.verified,false);assert.ok(!JSON.stringify(status).includes(imageKey));
  status=await ok(base+'/image-provider/verify','POST',{expectedVersion:status.imageProvider.version});assert.equal(status.imageProvider.verified,true);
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
  assert.equal(article.seo.noindex,true);assert.equal(article.editorialEducation,true);assert.equal(article.relatedLimit,2);assert.match(article.coverUrl,/^\/api\/media\//);assert.equal(imageCalls,1);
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
  article=await ok(cms+'/'+article.id);status=await ok(base);assert.equal(status.indexing.length,1);assert.equal(status.indexing[0].noindex,true);
  assert.equal((await call(base+'/indexing/'+article.id+'/review','POST',{expectedVersion:article.version})).status,400);
  article=await ok(cms+'/'+article.id,'PATCH',{title:article.title,slug:article.slug,excerpt:article.excerpt,coverUrl:article.coverUrl,coverAlt:article.coverAlt,blocks:article.blocks,seo:{...article.seo,noindex:false},expectedVersion:article.version});
  status=await ok(base+'/indexing/'+article.id+'/review','POST',{expectedVersion:article.version});assert.equal(status.indexing[0].reviewed,true);assert.equal(status.indexing[0].url,'https://vapmart.id/berita/'+article.slug);
  await studio.tick();
  assert.equal((await db.query("SELECT count(*)::int AS n FROM content.cms_audit WHERE entity_id=$1 AND action='scheduled_publish'",[article.id])).rows[0].n,1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM content.seo_studio_attempts')).rows[0].n,1);
  await ok(base+'/jobs/'+second.id+'/cancel','POST',{});
  assert.equal((await ok(base)).jobs.find((j:any)=>j.id===second.id).status,'cancelled');
  status=await ok(base);
  status=await ok(base+'/provider','PATCH',{model:'changed-model',keyAction:'keep',expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,true);assert.equal(status.provider.verified,false);
  assert.equal((await db.query("SELECT encrypted_key FROM content.seo_provider_profiles WHERE provider='deepseek'")).rows[0].encrypted_key,stored);
  status=await ok(base+'/provider','PATCH',{model:'changed-model',keyAction:'clear',expectedVersion:status.provider.version});
  assert.equal(status.provider.hasKey,false);assert.equal(status.providerConfigured,false);
  console.log('SEO_STUDIO_HTTP_SCHEDULER_PASS',{auth:true,defaultOff:true,calendar:true,providerMocked:true,review:true,versionConflict:true,pause:true,scheduledPublish:true,exactlyOnce:true,cancel:true});
 }finally{
  globalThis.fetch=nativeFetch;
  for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
  const ids=(await db.query('SELECT article_id FROM content.seo_studio_jobs WHERE article_id IS NOT NULL')).rows.map((r:any)=>r.article_id);
  const mediaIds=(await db.query('SELECT cover_asset_id FROM content.articles WHERE id=ANY($1::uuid[]) AND cover_asset_id IS NOT NULL',[ids])).rows.map((r:any)=>r.cover_asset_id);
  await db.query('DELETE FROM content.seo_indexing_review WHERE article_id=ANY($1::uuid[])',[ids]);
  await db.query('DELETE FROM content.seo_studio_attempts');
  await db.query('DELETE FROM content.seo_studio_jobs');
  await db.query('DELETE FROM content.cms_audit WHERE entity_id=ANY($1::uuid[])',[ids]);
  await db.query('DELETE FROM content.articles WHERE id=ANY($1::uuid[])',[ids]);
  await db.query('DELETE FROM product.media_assets WHERE id=ANY($1::uuid[])',[mediaIds]);
  await db.query('UPDATE content.seo_studio_settings SET enabled=$1,articles_per_week=$2,version=$3,updated_by=$4,updated_at=$5,target_words=$6,internal_links=$7,auto_cover=$8 WHERE singleton=true',[original.enabled,original.articles_per_week,original.version,original.updated_by,original.updated_at,original.target_words,original.internal_links,original.auto_cover]);
  await db.query('UPDATE content.seo_provider_settings SET model=$1,encrypted_key=$2,version=$3,verified_version=$4,verified_at=$5,updated_by=$6,updated_at=$7,provider=$8,available_models=$9::jsonb WHERE singleton=true',[originalProvider.model,originalProvider.encrypted_key,originalProvider.version,originalProvider.verified_version,originalProvider.verified_at,originalProvider.updated_by,originalProvider.updated_at,originalProvider.provider,JSON.stringify(originalProvider.available_models)]);
  for(const p of originalProfiles)await db.query('UPDATE content.seo_provider_profiles SET model=$2,encrypted_key=$3,version=$4,verified_version=$5,verified_at=$6,updated_by=$7,updated_at=$8,available_models=$9::jsonb,brief=$10,region=$11,workspace_id=$12 WHERE provider=$1',[p.provider,p.model,p.encrypted_key,p.version,p.verified_version,p.verified_at,p.updated_by,p.updated_at,JSON.stringify(p.available_models),p.brief,p.region,p.workspace_id]);
  await db.query('UPDATE content.seo_image_provider_settings SET model=$1,encrypted_key=$2,version=$3,verified_version=$4,verified_at=$5,updated_by=$6,updated_at=$7 WHERE singleton=true',[originalImage.model,originalImage.encrypted_key,originalImage.version,originalImage.verified_version,originalImage.verified_at,originalImage.updated_by,originalImage.updated_at]);
  await fixture.app.close();
 }
});
