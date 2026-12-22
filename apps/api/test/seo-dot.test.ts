import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {dotDay,dotEdition,receiveDotEdition} from '../src/seo-dot';
import {SeoStudioService} from '../src/seo-studio';
import {parseGeneratedDraft,parseStudioSettings} from '../src/seo-studio-policy';
const fixture=async()=>{const {cover,...x}=JSON.parse(await readFile('resources/dot-articles/2026-12-18.json','utf8'));return x;};

test('dot envelope accepts only current WIB day, known topic, and bounded editorial content',async()=>{
 const edition=await fixture(),now=Date.parse('2026-12-18T12:00:00Z');
 assert.equal(dotDay(Date.parse('2026-12-18T17:01:00Z')),'2026-12-19');
 assert.equal(dotEdition(edition,now).date,'2026-12-18');
 for(const change of [{date:'../../etc/passwd'},{date:'2026-12-17'},{date:'2026-12-19'},{topicKey:'promo-vape'},{version:2},{secret:'forbidden'}])assert.throws(()=>dotEdition({...edition,...change},now));
 const parsed=parseGeneratedDraft(edition.draft,{id:'12345678-1234-4123-a123-123456789012',topic_key:edition.topicKey,target_words:800,recurring:true});
 assert.equal(parsed.seo?.noindex,true);assert.ok(parsed.blocks.length>4);
 assert.equal(parseStudioSettings({enabled:true,autoPublish:true,generationSource:'dot_mcp',articlesPerWeek:7,expectedVersion:1}).generationSource,'dot_mcp');
 assert.throws(()=>parseStudioSettings({enabled:true,generationSource:'unknown',articlesPerWeek:7,expectedVersion:1}));
});

test('dot delivery uses no AI provider, publishes once, consumes planned topics and honors pause/roles/quotas',async()=>{
 const pg=new PGlite(),originalWorker=process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;
 process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
 try{
  for(const name of (await readdir('sql')).filter(n=>n.endsWith('.sql')).sort())await pg.exec(await readFile('sql/'+name,'utf8'));
  const actor={id:'40000000-0000-4000-8000-000000000001',email:null,emailVerified:true};
  await pg.query("INSERT INTO public.staff_roles(user_id,role,is_active) VALUES($1,'admin',true)",[actor.id]);
  const db={configured:true,query:(s:string,a?:any[])=>pg.query(s,a),transaction:(fn:any)=>pg.transaction(fn)} as any;
  const provider={profiles:async()=>[],summary:async()=>({verified:false}),runtime:async()=>{throw Error('AI API MUST NOT BE USED');}} as any;
  const service=new SeoStudioService(db,provider,provider);
  await service.save(actor,{enabled:true,autoPublish:true,generationSource:'dot_mcp',articlesPerWeek:7,targetWords:800,internalLinks:3,expectedVersion:2});
  const edition={...await fixture(),date:dotDay()};
  await pg.query("INSERT INTO content.seo_studio_jobs(topic_key,topic_title,generate_at,created_by) VALUES($1,'Membuat kata sandi unik dan mudah dikelola',now()-interval '10 days',$2)",[edition.topicKey,actor.id]);
  const outcomes=await Promise.all([receiveDotEdition(db,edition),receiveDotEdition(db,edition)]);
  assert.deepEqual(outcomes.sort(),['already_received','received']);
  let jobs=(await pg.query('SELECT * FROM content.seo_studio_jobs')).rows as any[];
  assert.equal(jobs.length,1);assert.equal(jobs[0].topic_key,edition.topicKey);assert.equal(jobs[0].auto_cover,false);assert.equal(jobs[0].status,'approved');
  await service.tick();
  let articles=(await pg.query('SELECT * FROM content.articles')).rows as any[];
  assert.equal(articles.length,1);assert.equal(articles[0].status,'published');assert.equal(articles[0].seo_noindex,false);assert.equal(articles[0].editorial_education,true);
  await pg.exec("UPDATE content.articles SET title='Judul yang telah disunting admin',version=version+1");
  assert.equal(await receiveDotEdition(db,edition),'already_received');
  assert.equal(((await pg.query('SELECT title FROM content.articles')).rows[0] as any).title,'Judul yang telah disunting admin');
  const tomorrow=Date.now()+86400000,next={...edition,date:dotDay(tomorrow),topicKey:'kenali-phishing',draft:{...edition.draft,title:'Mengenali Pesan Phishing dalam Aktivitas Harian'}};
  await pg.exec("UPDATE content.seo_studio_settings SET next_generation_at=now()-interval '1 minute',enabled=false");
  assert.equal(await receiveDotEdition(db,next,tomorrow),'paused');
  await pg.exec("UPDATE content.seo_studio_settings SET enabled=true; UPDATE public.staff_roles SET is_active=false");
  assert.equal(await receiveDotEdition(db,next,tomorrow),'admin_inactive');
  await pg.exec('UPDATE public.staff_roles SET is_active=true');
  assert.equal(await receiveDotEdition(db,next,tomorrow),'daily_limit');
  await pg.exec("UPDATE content.seo_studio_attempts SET started_at=now()-interval '8 days'");
  assert.equal(await receiveDotEdition(db,next,tomorrow),'duplicate_content');
  await assert.rejects(()=>receiveDotEdition(db,{...next,draft:{...next.draft,title:'Promo vape'}},tomorrow));
  await pg.exec("UPDATE content.seo_studio_settings SET generation_source='api'");
  assert.equal(await receiveDotEdition(db,next,tomorrow),'paused');
  assert.equal((await pg.query("SELECT * FROM content.cms_audit WHERE action='dot_mcp_receive'")).rows.length,1);
 }finally{if(originalWorker===undefined)delete process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;else process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED=originalWorker;await pg.close();}
});

test('vape cover alt text is accepted now that vape education is in scope',async()=>{
 const edition=await fixture(),now=Date.parse('2026-12-18T12:00:00Z');
 const withCover={...edition,cover:{alt:'Desain pod vape modern dengan aksen ungu magenta',sha256:'ab'.repeat(32)}};
 const parsed=dotEdition(withCover,now);
 assert.equal(parsed.cover?.alt,'Desain pod vape modern dengan aksen ungu magenta');
});
