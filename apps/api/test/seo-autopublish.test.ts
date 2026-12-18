import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {SeoStudioService} from '../src/seo-studio';
import {parseProviderUpdate} from '../src/seo-provider';
import {nextAutomaticSlot,parseGeneratedDraft,parseStudioSettings} from '../src/seo-studio-policy';

test('automatic mode is explicit, fixed WIB slots skip backlog, recurring slugs follow generated titles',()=>{
 const settings={enabled:true,articlesPerWeek:7,expectedVersion:1};
 assert.equal(parseStudioSettings({...settings,autoPublish:true}).autoPublish,true);
 assert.throws(()=>parseStudioSettings({...settings,autoPublish:'true'}));
 assert.equal(nextAutomaticSlot(7,Date.parse('2026-12-18T04:00:00Z')),'2026-12-19T02:00:00.000Z');
 assert.equal(nextAutomaticSlot(3,Date.parse('2026-12-18T04:00:00Z')),'2026-12-21T02:00:00.000Z');
 assert.equal(nextAutomaticSlot(7,Date.parse('2026-12-18T01:59:59Z')),'2026-12-18T02:00:00.000Z');
 assert.throws(()=>nextAutomaticSlot(99));
 const body=('Susun folder berdasarkan kebutuhan pribadi dan periksa isi sebelum memindahkan berkas. ').repeat(15);
 const article=parseGeneratedDraft({title:'Menata arsip digital',excerpt:'Panduan mengelola arsip pribadi secara teratur.',metaTitle:'Menata arsip digital',metaDescription:'Langkah menyusun arsip digital secara teratur.',blocks:[{type:'paragraph',text:body},{type:'heading',text:'Mulai dari folder utama'},{type:'paragraph',text:body},{type:'heading',text:'Pemeriksaan berkala'},{type:'paragraph',text:body}]},{id:'12345678-1234-4123-a123-123456789012',topic_key:'auto-fixture',recurring:true});
 assert.equal(article.slug,'menata-arsip-digital-12345678');
});

test('provider model field rejects credentials instead of persisting them',()=>{
 assert.throws(()=>parseProviderUpdate({provider:'openai',model:'sk-fixture-not-a-real-key',keyAction:'keep',expectedVersion:1}));
});

test('automatic publishing: migrations, missing key, recurring queue, daily limits, edit/pause/revocation guards and audit',async()=>{
 const pg=new PGlite();
 const originalFetch=globalThis.fetch,originalWorker=process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;
 process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
 try{
  for(const name of (await readdir('sql')).filter(n=>n.endsWith('.sql')).sort())await pg.exec(await readFile('sql/'+name,'utf8'));
  await pg.exec("UPDATE content.seo_studio_settings SET generation_source='api'");
  const actor={id:'40000000-0000-4000-8000-000000000001',emailVerified:true,email:null};
  await pg.query("INSERT INTO public.staff_roles(user_id,role,is_active) VALUES($1,'admin',true)",[actor.id]);
  let ready=false,calls=0,mode='valid';
  const db={configured:true,query:(sql:string,args?:any[])=>pg.query(sql,args),transaction:(fn:any)=>pg.transaction(fn)};
  const provider={profiles:async()=>[],summary:async()=>({verified:ready}),runtime:async()=>ready?{provider:'openai',model:'gpt-fixture',apiKey:'fixture-key-not-real',version:1}:null};
  const images={summary:async()=>({verified:false}),runtime:async()=>null};
  const service=new SeoStudioService(db as any,provider as any,images as any);
  const save=async(autoPublish:boolean,enabled=true)=>service.save(actor as any,{autoPublish,enabled,articlesPerWeek:7,targetWords:800,internalLinks:3,autoCover:false,expectedVersion:(await service.overview()).settings.version});
  const rows=async(sql:string,args?:any[])=>(await pg.query(sql,args)).rows as any[];
  const nextDay=async()=>{await pg.exec("UPDATE content.seo_studio_attempts SET started_at=now()-interval '8 days'; UPDATE content.seo_studio_jobs SET published_at=now()-interval '8 days' WHERE status='published'; UPDATE content.seo_studio_settings SET next_generation_at=now()-interval '1 minute';");};
  globalThis.fetch=(async(input:any,init:any)=>{
   assert.equal(String(input),'https://api.openai.com/v1/chat/completions');calls++;
   assert.equal(JSON.parse(init.body).model,'gpt-fixture');
   if(mode==='pause')await save(false);
   const title=mode==='invalid'?'Promo vape':`Privasi akun digital edisi ${mode==='duplicate'?1:calls}`;
   const paragraph=('Periksa pengaturan akun secara berkala serta simpan catatan perubahan di tempat pribadi yang terlindungi. ').repeat(15)+' Catatan '+calls;
   const result={title,excerpt:'Panduan kebiasaan digital untuk melindungi privasi akun pribadi.',metaTitle:'Privasi akun digital',metaDescription:'Langkah praktis meninjau pengaturan privasi dan kebiasaan digital.',blocks:[{type:'paragraph',text:paragraph},{type:'heading',text:'Tinjau pengaturan akun'},{type:'paragraph',text:paragraph},{type:'heading',text:'Catat perubahan secara teratur'},{type:'paragraph',text:paragraph}]};
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]}),{status:200,headers:{'content-type':'application/json'}});
  }) as typeof fetch;
  assert.equal((await service.overview()).mode,'review');
  await save(true);await service.tick();
  assert.equal(calls,0);assert.equal((await rows('SELECT * FROM content.seo_studio_jobs')).length,0);
  ready=true;await Promise.all([service.tick(),service.tick()]);
  assert.equal(calls,1);
  let jobs=await rows('SELECT * FROM content.seo_studio_jobs ORDER BY created_at');
  assert.equal(jobs[0].status,'approved');assert.equal(jobs[0].auto_publish,true);assert.equal(jobs[0].recurring,true);
  assert.equal((await rows('SELECT * FROM content.articles'))[0].seo_noindex,true);
  await pg.exec("UPDATE content.seo_studio_jobs SET publish_at=now()-interval '1 second' WHERE status='approved'");
  await service.tick();
  let articles=await rows('SELECT * FROM content.articles');
  assert.equal(articles[0].status,'published');assert.equal(articles[0].seo_noindex,false);assert.equal(articles[0].editorial_education,true);
  assert.match(articles[0].slug,/^privasi-akun-digital-edisi-1-[0-9a-f]{8}$/);
  await service.tick();assert.equal(calls,1);
  await pg.exec("UPDATE content.seo_studio_settings SET next_generation_at=now()-interval '1 minute'");await service.tick();assert.equal(calls,1,'no same-day backlog burst');
  await nextDay();await service.tick();assert.equal(calls,2,'empty queue replenishes');
  await pg.exec("UPDATE content.articles SET version=version+1 WHERE status='draft'; UPDATE content.seo_studio_jobs SET publish_at=now()-interval '1 second' WHERE status='approved'");
  await service.tick();assert.equal((await rows("SELECT * FROM content.seo_studio_jobs WHERE error_code='REVIEW_REQUIRED'")).length,1);
  await nextDay();mode='pause';await service.tick();
  assert.equal(calls,3);assert.equal((await rows("SELECT * FROM content.seo_studio_jobs WHERE status='review'")).length,2,'mode change during generation prevents publication');
  await nextDay();await save(true);mode='invalid';await service.tick();
  assert.equal(calls,4);assert.equal((await rows("SELECT * FROM content.seo_studio_jobs WHERE error_code='GENERATION_REVIEW_REQUIRED'")).length,1);
  assert.equal((await rows('SELECT * FROM content.articles')).length,3,'invalid output never creates an article');
  await nextDay();mode='duplicate';await service.tick();
  assert.equal(calls,5);assert.equal((await rows("SELECT * FROM content.seo_studio_jobs WHERE error_code='DUPLICATE_TITLE'")).length,1);
  await nextDay();await save(true,false);await service.tick();assert.equal(calls,5,'global pause stops all generation');
  await save(true);await pg.exec('UPDATE public.staff_roles SET is_active=false');await service.tick();assert.equal(calls,5,'revoked author cannot automate');
  await pg.exec('UPDATE public.staff_roles SET is_active=true; UPDATE content.seo_studio_attempts SET started_at=now()');
  await pg.exec("INSERT INTO content.seo_studio_attempts(job_id,started_at) SELECT id,now() FROM content.seo_studio_jobs LIMIT 2");
  await service.tick();assert.equal(calls,5,'weekly quota stops attempts');
  assert.equal((await rows("SELECT * FROM content.cms_audit WHERE action='automatic_publish'")).length,1);
  await nextDay();mode='valid';
  await pg.query("INSERT INTO content.seo_studio_jobs(topic_key,topic_title,generate_at,created_by) VALUES('kata-sandi-unik','Membuat kata sandi unik dan mudah dikelola',now()-interval '10 days',$1),('kenali-phishing','Mengenali tanda pesan phishing',now()-interval '9 days',$1)",[actor.id]);
  await service.tick();assert.equal(calls,6);
  const legacy=(await rows("SELECT * FROM content.seo_studio_jobs WHERE topic_key='kata-sandi-unik'"))[0];
  assert.equal(legacy.status,'approved');assert.equal(legacy.recurring,false);assert.equal(legacy.target_words,800,'legacy queue uses the configured word target');
  await pg.exec("UPDATE content.seo_studio_jobs SET publish_at=now()-interval '1 second' WHERE status='approved'");
  await service.tick();assert.equal(calls,6,'legacy backlog still limited to one per day');
  assert.equal((await rows("SELECT * FROM content.seo_studio_jobs WHERE topic_key='kenali-phishing'"))[0].status,'planned');
  assert.ok((await rows('SELECT * FROM content.seo_studio_settings_audit')).length>=4);
  await assert.rejects(()=>service.save(actor as any,{enabled:true,articlesPerWeek:7,autoPublish:true,expectedVersion:1}));
 }finally{
  globalThis.fetch=originalFetch;
  if(originalWorker===undefined)delete process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;else process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED=originalWorker;
  await pg.close();
 }
});
