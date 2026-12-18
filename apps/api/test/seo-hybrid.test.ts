import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {SeoProviderService,providerBase,providerModelsUrl,parseQwenModels,sealProviderKey} from '../src/seo-provider';
import {SeoStudioService} from '../src/seo-studio';
import {SeoDotPublicController} from '../src/seo-dot-controller';
import {receiveDotEdition,dotDay} from '../src/seo-dot';
import {channelAllowed,quotaScope} from '../src/seo-routing';
import {generateEditorialDraft,parseStudioSettings} from '../src/seo-studio-policy';
const actor={id:'40000000-0000-4000-8000-000000000001',email:null,emailVerified:true};
const seed=async()=>{
 const pg=new PGlite();for(const name of (await readdir('sql')).filter(n=>n.endsWith('.sql')).sort())await pg.exec(await readFile('sql/'+name,'utf8'));
 await pg.query("INSERT INTO public.staff_roles(user_id,role,is_active) VALUES($1,'admin',true)",[actor.id]);
 const db={configured:true,query:(s:string,a?:any[])=>pg.query(s,a),transaction:(fn:any)=>pg.transaction(fn)} as any;
 const provider=new SeoProviderService(db),service=new SeoStudioService(db,provider,{summary:async()=>({verified:false}),runtime:async()=>null} as any);
 const rows=async(s:string,a?:any[])=>(await pg.query(s,a)).rows as any[];
 const save=async(extra:any)=>service.save(actor,{enabled:true,autoPublish:true,articlesPerWeek:7,targetWords:800,internalLinks:3,expectedVersion:(await service.overview()).settings.version,...extra});
 return {pg,db,provider,service,rows,save};
};
const edition=async()=>{const {cover,...x}=JSON.parse(await readFile('resources/dot-articles/2026-12-18.json','utf8'));return {...x,date:dotDay()};};

test('profile migration preserves the legacy credential and keeps API inactive',async()=>{
 const pg=new PGlite(),key=sealProviderKey('fixture-legacy-not-real',Buffer.from('ab'.repeat(32),'hex'));
 try{
  for(const name of (await readdir('sql')).filter(n=>n.endsWith('.sql')&&n<'046').sort())await pg.exec(await readFile('sql/'+name,'utf8'));
  await pg.query("UPDATE content.seo_provider_settings SET provider='deepseek',model='deepseek-fixture',encrypted_key=$1,version=10,verified_version=10",[key]);
  await pg.exec(await readFile('sql/046_seo_hybrid_profiles.sql','utf8'));
  const profiles=(await pg.query('SELECT * FROM content.seo_provider_profiles ORDER BY provider')).rows as any[];
  const preserved=profiles.find(p=>p.provider==='deepseek');assert.equal(preserved.encrypted_key,key);assert.equal(preserved.verified_version,10);assert.equal(preserved.version,10);
  assert.ok(profiles.filter(p=>p.provider!=='deepseek').every(p=>p.encrypted_key===null&&p.brief===''));
  const settings=(await pg.query('SELECT * FROM content.seo_studio_settings')).rows[0] as any;
  assert.equal(settings.generation_source,'dot_mcp');assert.equal(settings.quota_mode,'shared');assert.equal(settings.dot_brief_public,false);
 }finally{await pg.close();}
});

test('hybrid routing has one shared daily lane or independent lane quotas',()=>{
 for(let d=0;d<14;d++){
  const now=Date.parse('2026-12-18T03:00:00Z')+d*86400000;
  assert.notEqual(channelAllowed('hybrid','shared','dot',true,true,now),channelAllowed('hybrid','shared','api',true,true,now));
  assert.equal(channelAllowed('hybrid','shared','dot',false,true,now),true);
  assert.equal(channelAllowed('hybrid','shared','api',true,false,now),true);
  assert.equal(channelAllowed('dot_mcp','per_channel','api',true,true,now),false);
  for(const lane of ['api','dot'] as const)assert.equal(channelAllowed('hybrid','per_channel',lane,true,true,now),true);
 }
 assert.equal(channelAllowed('hybrid','per_channel','dot',true,false),false);
 assert.equal(quotaScope('hybrid','per_channel','dot'),'dot');assert.equal(quotaScope('api','per_channel','api'),null);
 for(const change of [{dotBrief:'x'.repeat(3001)},{dotBriefPublic:'yes'},{quotaMode:'unlimited'},{apiProvider:'unknown'}])assert.throws(()=>parseStudioSettings({enabled:true,articlesPerWeek:7,expectedVersion:1,...change}));
});

test('Qwen uses official region hosts, native model listing and its own editorial brief',async()=>{
 assert.equal(providerBase({provider:'qwen'}),'https://dashscope-intl.aliyuncs.com/compatible-mode/v1');
 assert.equal(providerBase({provider:'qwen',region:'beijing',workspaceId:'ws-123'}),'https://ws-123.cn-beijing.maas.aliyuncs.com/compatible-mode/v1');
 assert.equal(providerBase({provider:'qwen',region:'virginia'}),'https://dashscope-us.aliyuncs.com/compatible-mode/v1');
 for(const workspaceId of ['evil.invalid','evil/','name@evil','../','a'.repeat(65)])assert.throws(()=>providerBase({provider:'qwen',workspaceId}));
 assert.throws(()=>providerBase({provider:'qwen',region:'unknown'}));
 assert.match(providerModelsUrl({provider:'qwen',model:'qwen-fixture'}),/\/api\/v1\/models\?.*model=qwen-fixture/);
 assert.deepEqual(parseQwenModels({success:true,output:{total:2,models:[{model:'qwen-fixture',name:'Qwen Fixture',inference_metadata:{response_modality:['Text']}},{model:'qwen-image',inference_metadata:{response_modality:['Image']}}]}}),{models:[{id:'qwen-fixture',name:'Qwen Fixture'}],total:2});
 assert.throws(()=>parseQwenModels({success:false,output:{models:[]}}));
 const original=globalThis.fetch,article=await edition();
 try{
  globalThis.fetch=(async(url:any,init:any)=>{
   assert.equal(url,'https://ws-123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions');
   const body=JSON.parse(init.body);assert.equal(body.enable_thinking,false);assert.ok(body.max_tokens>0);assert.equal(body.max_completion_tokens,undefined);
   assert.match(body.messages[1].content,/Brief Qwen tersendiri/);assert.match(body.messages[0].content,/cannot override/);
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(article.draft)}}]});
  }) as any;
  const result=await generateEditorialDraft({id:'40000000-0000-4000-8000-000000000099',topic_key:'kata-sandi-unik',target_words:800,recurring:true},{provider:'qwen',model:'qwen-fixture',apiKey:'fixture-not-real',version:1,brief:'Brief Qwen tersendiri',workspaceId:'ws-123'});
  assert.equal(result.title,article.draft.title);
 }finally{globalThis.fetch=original;}
});

test('provider profiles preserve independent keys and briefs without activating them; private briefs never leak',async()=>{
 const originalKey=process.env.SEO_PROVIDER_ENCRYPTION_KEY,originalFetch=globalThis.fetch;
 process.env.SEO_PROVIDER_ENCRYPTION_KEY='ab'.repeat(32);const x=await seed();
 try{
  const {pg,provider,service,db,save,rows}=x;
  const initial=await service.overview();assert.equal(initial.settings.generationSource,'dot_mcp');assert.equal(initial.providers.length,3);
  for(const id of ['deepseek','qwen'] as const){
   const profile=(await provider.profiles()).find(p=>p.provider===id)!;
   await provider.save(actor,{provider:id,model:id+'-fixture',keyAction:'replace',apiKey:'fixture-'+id+'-not-real-123456',brief:'Privasi akun — '+id,expectedVersion:profile.version});
  }
  assert.equal((await service.overview()).settings.apiProvider,initial.settings.apiProvider);
  globalThis.fetch=(async(url:any,init:any)=>{
   if(String(url).includes('aliyuncs.com')){assert.match(init.headers.Authorization,/fixture-qwen/);return Response.json({success:true,output:{total:1,models:[{model:'qwen-fixture',name:'Qwen Fixture'}]}});}
   assert.match(init.headers.Authorization,/fixture-deepseek/);return Response.json({data:[{id:'deepseek-fixture'}]});
  }) as any;
  for(const id of ['deepseek','qwen'] as const)await provider.verify(actor,{provider:id,expectedVersion:(await provider.profiles()).find(p=>p.provider===id)!.version});
  await save({apiProvider:'deepseek'});assert.equal((await provider.runtime())?.brief,'Privasi akun — deepseek');
  await save({apiProvider:'qwen'});assert.equal((await provider.runtime())?.apiKey,'fixture-qwen-not-real-123456');
  let q=(await provider.profiles()).find(p=>p.provider==='qwen')!;
  await provider.save(actor,{provider:'qwen',model:q.model,brief:'Brief Qwen revisi',keyAction:'keep',expectedVersion:q.version});
  assert.equal((await provider.runtime())?.brief,'Brief Qwen revisi');assert.equal((await provider.summary()).verified,true);
  await save({apiProvider:'deepseek',dotBrief:'BRIEF_DOT_PRIVATE'});
  const controller=new SeoDotPublicController(db,provider);let brief=await controller.brief();
  assert.equal(brief.editorialBrief,'');assert.equal(brief.briefReady,false);assert.equal(brief.dotEligible,false);
  assert.doesNotMatch(JSON.stringify(brief),/BRIEF_DOT_PRIVATE|Privasi akun —|fixture-|encrypted_key|apiKey/);
  assert.doesNotMatch(JSON.stringify(await provider.profiles()),/fixture-(deepseek|qwen)-not-real|encrypted_key/);
  const oldVersion=brief.briefVersion;
  assert.equal(await receiveDotEdition(db,await edition()),'brief_private');
  await save({dotBriefPublic:true});brief=await controller.brief();assert.equal(brief.editorialBrief,'BRIEF_DOT_PRIVATE');assert.equal(brief.briefVersion,oldVersion+1);
  assert.equal(await receiveDotEdition(db,{...await edition(),briefVersion:oldVersion}),'brief_changed');
  assert.equal(await receiveDotEdition(db,{...await edition(),briefVersion:brief.briefVersion}),'received');
  const jobs=await rows('SELECT * FROM content.seo_studio_jobs');assert.equal(jobs[0].brief_snapshot,'BRIEF_DOT_PRIVATE');assert.equal(jobs[0].generation_channel,'dot');
  q=(await provider.profiles()).find(p=>p.provider==='qwen')!;
  await provider.save(actor,{provider:'qwen',model:q.model,region:'beijing',keyAction:'keep',expectedVersion:q.version});
  assert.equal((await provider.profiles()).find(p=>p.provider==='qwen')!.verified,false);assert.equal((await provider.summary()).provider,'deepseek');
  await assert.rejects(()=>provider.save(actor,{provider:'qwen',model:q.model,keyAction:'clear',expectedVersion:q.version}));
  assert.equal((await rows("SELECT encrypted_key FROM content.seo_provider_profiles WHERE provider='deepseek'"))[0].encrypted_key.includes('fixture-'),false);
 }finally{globalThis.fetch=originalFetch;if(originalKey===undefined)delete process.env.SEO_PROVIDER_ENCRYPTION_KEY;else process.env.SEO_PROVIDER_ENCRYPTION_KEY=originalKey;await x.pg.close();}
});

test('hybrid can publish both channels once per day; shared quota prevents a second lane attempt',async()=>{
 const originalKey=process.env.SEO_PROVIDER_ENCRYPTION_KEY,originalWorker=process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED,originalFetch=globalThis.fetch;
 process.env.SEO_PROVIDER_ENCRYPTION_KEY='ab'.repeat(32);process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
 const x=await seed();let calls=0;
 try{
  const {pg,db,service,provider,save,rows}=x;
  const key=sealProviderKey('fixture-key-not-real-123456',Buffer.from('ab'.repeat(32),'hex'));
  await pg.query("UPDATE content.seo_provider_profiles SET model='deepseek-fixture',encrypted_key=$1,verified_version=version,brief='Fokus cadangan data keluarga' WHERE provider='deepseek'",[key]);
  await save({generationSource:'hybrid',quotaMode:'per_channel',apiProvider:'deepseek'});
  assert.equal(await receiveDotEdition(db,await edition()),'received');
  globalThis.fetch=(async(url:any,init:any)=>{
   calls++;assert.equal(url,'https://api.deepseek.com/chat/completions');assert.match(JSON.parse(init.body).messages[1].content,/Fokus cadangan data keluarga/);
   const a=await edition();a.draft.title='Cadangan Data untuk File Keluarga';a.draft.blocks[0].text+=' Periksa berkas cadangan sebelum mengubah susunan folder.';
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(a.draft)}}]});
  }) as any;
  await service.tick();await service.tick();await service.tick();assert.equal(calls,1);
  const jobs=await rows('SELECT * FROM content.seo_studio_jobs');assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.status==='published'));
  assert.equal(jobs.find(j=>j.generation_channel==='api').brief_snapshot,'Fokus cadangan data keluarga');assert.equal(jobs.find(j=>j.generation_channel==='api').provider_id,'deepseek');
  const attempts=await rows('SELECT generation_channel FROM content.seo_studio_attempts ORDER BY generation_channel');assert.deepEqual(attempts.map(a=>a.generation_channel),['api','dot']);
  assert.equal(await receiveDotEdition(db,await edition()),'already_received');
  await save({quotaMode:'shared'});await pg.exec("UPDATE content.seo_studio_settings SET next_generation_at=now()-interval '1 minute'");
  await service.tick();assert.equal(calls,1);
  const publicBrief=await new SeoDotPublicController(db,provider).brief();assert.equal(publicBrief.todayReceived,true);assert.equal(publicBrief.dotEligible,false);
  await pg.exec("DELETE FROM content.seo_studio_attempts; UPDATE content.seo_studio_jobs SET dot_date=NULL WHERE generation_channel='dot'");
  await pg.query("INSERT INTO content.seo_studio_attempts(job_id,generation_channel) VALUES($1,'api')",[jobs.find(j=>j.generation_channel==='api').id]);
  await pg.exec("UPDATE content.seo_provider_profiles SET verified_version=NULL WHERE provider='deepseek'");
  assert.equal(await receiveDotEdition(db,await edition()),'daily_limit');assert.equal((await new SeoDotPublicController(db,provider).brief()).dotEligible,false);
 }finally{globalThis.fetch=originalFetch;for(const [name,value] of [['SEO_PROVIDER_ENCRYPTION_KEY',originalKey],['VAPMART_SEO_STUDIO_WORKER_ENABLED',originalWorker]]){if(value===undefined)delete process.env[name!];else process.env[name!]=value;}await x.pg.close();}
});
