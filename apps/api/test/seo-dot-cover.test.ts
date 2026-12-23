import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import sharp from 'sharp';
import {dotDay,dotEdition,receiveDotEdition,validateDotCover} from '../src/seo-dot';
import {SeoStudioService} from '../src/seo-studio';
const actor='40000000-0000-4000-8000-000000000001';
const asset=()=>readFile('resources/dot-articles/2026-12-18.webp');
const edition=async()=>({...JSON.parse(await readFile('resources/dot-articles/2026-12-18.json','utf8')),date:dotDay()});

test('original cover contract checks actual WebP, digest, size, landscape geometry and safe alt text',async()=>{
 const bytes=await asset(),e=await edition();
 assert.equal(createHash('sha256').update(bytes).digest('hex'),e.cover.sha256);
 const image=await validateDotCover(bytes,e.cover.sha256);assert.equal(image.displayMime,'image/webp');
 // 1536x1024 cover is upscaled to reach the 1200px short-side enhancement target.
 assert.equal(image.width,1800);assert.equal(image.height,1200);
 await assert.rejects(()=>validateDotCover(bytes,'0'.repeat(64)));
 const small=await sharp({create:{width:600,height:400,channels:3,background:'#ae26d9'}}).webp().toBuffer();
 await assert.rejects(()=>validateDotCover(small,createHash('sha256').update(small).digest('hex')));
 const png=await sharp(bytes).png().toBuffer();await assert.rejects(()=>validateDotCover(png,createHash('sha256').update(png).digest('hex')));
 for(const change of [{alt:'x'},{sha256:'../file'},{url:'https://example.com/image.webp'},{alt:'<img src=x> illustration'}])assert.throws(()=>dotEdition({...e,cover:{...e.cover,...change}}));
});

test('authorized migration activates lifestyle brief and covers; missing or invalid cover never publishes; covers persist once',async()=>{
 const pg=new PGlite(),worker=process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED='true';
 try{
  for(const f of (await readdir('sql')).filter(f=>f.endsWith('.sql')&&f<'047').sort())await pg.exec(await readFile('sql/'+f,'utf8'));
  await pg.query("INSERT INTO public.staff_roles(user_id,role,is_active) VALUES($1,'admin',true)",[actor]);
  await pg.query("UPDATE content.seo_studio_settings SET auto_publish=true,auto_publish_by=$1,enabled=true,generation_source='dot_mcp',articles_per_week=7,target_words=800",[actor]);
  await pg.exec(await readFile('sql/047_dot_editorial_covers.sql','utf8'));
  const s=(await pg.query('SELECT * FROM content.seo_studio_settings')).rows[0] as any;
  assert.equal(s.dot_cover_required,true);assert.equal(s.dot_brief_public,true);assert.match(s.dot_brief,/lifestyle digital, technology, dan gadget/);assert.equal(s.articles_per_week,7);
  assert.equal((await pg.query('SELECT * FROM content.seo_studio_settings_audit')).rows.length,1);
  const db={configured:true,query:(sql:string,a?:any[])=>pg.query(sql,a),transaction:(fn:any)=>pg.transaction(fn)} as any;
  const e={...await edition(),briefVersion:s.dot_brief_version},bytes=await asset();const {cover,...noCover}=e;
  assert.equal(await receiveDotEdition(db,noCover),'cover_required');
  await assert.rejects(()=>receiveDotEdition(db,{...e,cover:{...cover,sha256:'0'.repeat(64)}},Date.now(),bytes));
  assert.equal((await pg.query('SELECT * FROM content.articles')).rows.length,0);assert.equal((await pg.query('SELECT * FROM content.seo_studio_attempts')).rows.length,0);
  assert.equal(await receiveDotEdition(db,e,Date.now(),bytes),'received');
  const noApi={runtime:async()=>{throw Error('NO API')},summary:async()=>({verified:false})} as any;
  const service=new SeoStudioService(db,noApi,noApi);await service.tick();
  let a=(await pg.query('SELECT * FROM content.articles')).rows[0] as any;assert.equal(a.status,'published');assert.ok(a.cover_asset_id);assert.equal(a.cover_alt,e.cover.alt);assert.equal(a.seo_noindex,false);
  assert.equal(await receiveDotEdition(db,e,Date.now(),bytes),'already_received');assert.equal((await pg.query('SELECT * FROM product.media_assets')).rows.length,1);
  // Simulate the unedited legacy published edition with no cover.
  await pg.query('UPDATE content.articles SET cover_asset_id=NULL,cover_alt=\'\' WHERE id=$1',[a.id]);
  assert.equal(await receiveDotEdition(db,e,Date.now(),bytes),'cover_added');
  const added=(await pg.query('SELECT * FROM content.articles')).rows[0] as any;assert.equal(added.title,a.title);assert.deepEqual(added.blocks,a.blocks);assert.equal(added.version,a.version+1);
  assert.equal((await pg.query("SELECT * FROM content.cms_audit WHERE action='dot_cover_attach'")).rows.length,1);
  await pg.query('UPDATE content.articles SET cover_asset_id=NULL,version=version+1 WHERE id=$1',[a.id]);
  assert.equal(await receiveDotEdition(db,e,Date.now(),bytes),'already_received','admin edits prevent cover backfill');
 }finally{if(worker===undefined)delete process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED;else process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED=worker;await pg.close();}
});
