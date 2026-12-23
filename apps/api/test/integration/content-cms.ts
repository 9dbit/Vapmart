import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
import {defaultWebsiteConfig} from '../../src/content-validation';
const {createFixture}=require('../../../../scripts/cp39-fixture-server.cjs');

test('CMS HTTP lifecycle, permissions, conflict protection and persistence on disposable loopback PostgreSQL',async()=>{
 const database=new URL(process.env.DATABASE_URL||'http://invalid');
 if(process.env.CP39_LOCAL_TEST!=='1'||database.hostname!=='127.0.0.1'||!database.pathname.startsWith('/vapmart_cp39_'))throw Error('Refuse any database except disposable CP39 loopback test database');
 let fixture=await createFixture();let db=fixture.db;
 const originalWebsite=(await db.query('SELECT * FROM content.website_settings WHERE singleton=true')).rows[0];
 const originalAudit=Number((await db.query('SELECT coalesce(max(id),0)::text AS n FROM content.cms_audit')).rows[0].n);
 const prefix='cms-'+randomUUID();const ids:string[]=[];let mediaId:string|undefined;
 const admin='/v1/admin/content',pub='/v1/content';
 const call=async(path:string,method='GET',data?:unknown,token='fixture-admin')=>{
  const response=await fetch(fixture.base+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(data!==undefined?{'content-type':'application/json'}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await response.text();let body:any;try{body=JSON.parse(raw);}catch{}
  return {status:response.status,body,raw,cache:response.headers.get('cache-control')};
 };
 const fields=(article:any)=>({title:article.title,slug:article.slug,excerpt:article.excerpt,coverUrl:article.coverUrl,coverAlt:article.coverAlt,blocks:article.blocks});
 try{
  const anonymousWebsite=await call(pub+'/website','GET',undefined,'');assert.equal(anonymousWebsite.status,200,anonymousWebsite.raw);
  assert.equal(anonymousWebsite.cache,'no-store');
  assert.deepEqual(Object.keys(anonymousWebsite.body).sort(),['config','updatedAt','version']);
  const empty=await call(pub+'/articles','GET',undefined,'');assert.equal(empty.status,200,empty.raw);assert.ok(empty.body.items.every((a:any)=>a.status==='published'));
  const baselineCount=empty.body.total;
  for(const path of ['/website','/articles']){
   assert.equal((await call(admin+path,'GET',undefined,'')).status,401);
   assert.equal((await call(admin+path,'GET',undefined,'fixture-buyer')).status,403);
  }
  assert.equal((await call(admin+'/articles','POST',{},'')).status,401);
  assert.equal((await call(admin+'/website','PATCH',{},'fixture-buyer')).status,403);
  assert.equal((await call(pub+'/articles?status=draft','GET',undefined,'')).status,400,'public caller cannot enable draft filtering');
  assert.equal((await call(pub+'/articles?limit=100000','GET',undefined,'')).status,400);

  const originalVersion=anonymousWebsite.body.version;
  const changedConfig={...structuredClone(defaultWebsiteConfig),productsTitle:'Pilihan pengujian CMS',productsPerCategory:4,
   sections:[...defaultWebsiteConfig.sections].reverse(),socials:{...defaultWebsiteConfig.socials,instagram:'https://www.instagram.com/example.store/'}};
  let website=await call(admin+'/website','PATCH',{config:changedConfig,expectedVersion:originalVersion});assert.equal(website.status,200,website.raw);
  assert.equal(website.body.version,originalVersion+1);
  assert.deepEqual((await call(pub+'/website','GET',undefined,'')).body.config,changedConfig);
  assert.equal((await call(admin+'/website','PATCH',{config:changedConfig,expectedVersion:originalVersion})).status,409,'stale operator cannot overwrite website');
  assert.equal((await call(admin+'/website','PATCH',{config:{...changedConfig,categoryIds:[randomUUID()]},expectedVersion:website.body.version})).status,400);
  const category=(await db.query('SELECT id FROM product.categories WHERE is_active=true ORDER BY id LIMIT 1')).rows[0];assert.ok(category);
  website=await call(admin+'/website','PATCH',{config:{...changedConfig,categoryIds:[category.id]},expectedVersion:website.body.version});assert.equal(website.status,200,website.raw);
  const websiteRace=await Promise.all(['A','B'].map(s=>call(admin+'/website','PATCH',{config:{...website.body.config,productsTitle:'Bersamaan '+s},expectedVersion:website.body.version})));
  assert.deepEqual(websiteRace.map(x=>x.status).sort(),[200,409]);website=await call(admin+'/website');

  const input={idempotencyKey:randomUUID(),title:'Panduan pengujian '+prefix,slug:prefix,excerpt:'',coverUrl:'',coverAlt:'',blocks:[]};
  const creates=await Promise.all([call(admin+'/articles','POST',input),call(admin+'/articles','POST',input)]);
  assert.deepEqual(creates.map(x=>x.status),[201,201]);assert.equal(creates[0].body.id,creates[1].body.id,'retrying create must not duplicate articles');
  let article=creates[0].body;ids.push(article.id);assert.equal(article.status,'draft');assert.equal(article.publishedAt,null);assert.deepEqual(article.seo,{title:'',description:'',noindex:false});
  assert.equal((await call(pub+'/articles','GET',undefined,'')).body.total,baselineCount);
  assert.equal((await call(pub+'/articles/'+prefix,'GET',undefined,'')).status,404,'draft content is private');
  assert.equal((await call(admin+'/articles/'+article.id,'GET',undefined,'fixture-buyer')).status,403);
  assert.equal((await call(admin+'/articles','POST',{...input,title:'Changed retry'})).status,409);
  assert.equal((await call(admin+'/articles','POST',{...input,idempotencyKey:randomUUID()})).status,409,'slugs are unique');
  assert.equal((await call(admin+'/articles/'+article.id+'/state','POST',{status:'published',expectedVersion:article.version})).status,400,'incomplete draft cannot be published');
  assert.equal((await call(admin+'/articles/'+article.id,'PATCH',{...fields(article),coverUrl:'/api/media/'+randomUUID(),coverAlt:'Missing media',expectedVersion:article.version})).status,400);

  const png=await sharp({create:{width:1000,height:1000,channels:3,background:'#8310e8'}}).png().toBuffer();
  const upload=await call('/v1/admin/media','POST',{filename:'cms-cover.png',mimeType:'image/png',base64:png.toString('base64')});assert.equal(upload.status,201,upload.raw);mediaId=upload.body.id;
  const body=[{id:randomUUID(),type:'heading',text:'Membaca status pesanan'},{id:randomUUID(),type:'paragraph',text:'Periksa status pesanan melalui halaman akun yang tersedia di website.'},
   {id:randomUUID(),type:'list',text:'Buka akun\nPilih pesanan\nLihat status pengiriman'},{id:randomUUID(),type:'quote',text:'Teks <script>alert(1)</script> tidak dijalankan sebagai HTML.'}];
  const revised=await call(admin+'/articles/'+article.id,'PATCH',{...fields(article),slug:prefix+'-guide',excerpt:'Panduan mengakses informasi pesanan dan pengiriman.',coverUrl:'/api/media/'+mediaId,coverAlt:'Sampul panduan pesanan',blocks:body,seo:{title:'Panduan akun SEO',description:'Deskripsi khusus SEO.',noindex:true},expectedVersion:article.version});
  assert.equal(revised.status,200,revised.raw);article=revised.body;assert.deepEqual(article.blocks,body);assert.deepEqual(article.seo,{title:'Panduan akun SEO',description:'Deskripsi khusus SEO.',noindex:true});
  const savedFields=fields(article);
  assert.equal((await call(admin+'/articles/'+article.id,'PATCH',{...savedFields,expectedVersion:1})).status,409);
  const published=await call(admin+'/articles/'+article.id+'/state','POST',{status:'published',expectedVersion:article.version});assert.equal(published.status,201,published.raw);article=published.body;
  assert.ok(article.publishedAt);const firstPublishedAt=article.publishedAt;
  const visible=await call(pub+'/articles/'+article.slug,'GET',undefined,'');assert.equal(visible.status,200,visible.raw);assert.deepEqual(visible.body.blocks,body);assert.deepEqual(visible.body.seo,article.seo);
  assert.ok(!('created_by' in visible.body)&&!('request_key' in visible.body),'public payload excludes operator and request metadata');
  const listing=await call(pub+'/articles?page=1&pageSize=50','GET',undefined,'');assert.equal(listing.body.total,baselineCount+1);
  assert.deepEqual(listing.body.items.find((a:any)=>a.id===article.id).blocks,[],'list responses are summaries');
  assert.equal((await call(admin+'/articles?status=published&q='+encodeURIComponent(prefix))).body.items.length,1);
  assert.equal((await call(admin+'/articles?q='+encodeURIComponent('%'+prefix))).body.items.length,0,'search escapes wildcard characters');
  assert.equal((await call(admin+'/articles/'+article.id,'PATCH',{...savedFields,slug:prefix+'-changed',expectedVersion:article.version})).status,400,'published links stay stable');
  assert.equal((await call(admin+'/articles/'+article.id,'PATCH',{...savedFields,blocks:[],expectedVersion:article.version})).status,400,'published edit cannot empty the article');
  const races=await Promise.all(['A','B'].map(s=>call(admin+'/articles/'+article.id,'PATCH',{...savedFields,title:'Artikel bersamaan '+s,expectedVersion:article.version})));
  assert.deepEqual(races.map(x=>x.status).sort(),[200,409]);article=(await call(admin+'/articles/'+article.id)).body;
  assert.equal((await call(pub+'/articles/'+article.slug,'GET',undefined,'')).body.title,article.title,'saved live edit becomes visible');
  assert.deepEqual(article.seo,{title:'Panduan akun SEO',description:'Deskripsi khusus SEO.',noindex:true},'legacy update payload must preserve SEO settings');

  // Re-running the real migration runner and restarting Nest must retain content and website settings.
  const expectedWebsite=(await call(pub+'/website','GET',undefined,'')).body;
  execFileSync(process.execPath,['dist/migrate.js'],{env:process.env,stdio:'pipe'});
  await fixture.app.close();fixture=await createFixture();db=fixture.db;
  assert.deepEqual((await call(pub+'/website','GET',undefined,'')).body,expectedWebsite);
  assert.deepEqual((await call(pub+'/articles/'+article.slug,'GET',undefined,'')).body,article);

  const unpublish=await call(admin+'/articles/'+article.id+'/state','POST',{status:'draft',expectedVersion:article.version});assert.equal(unpublish.status,201,unpublish.raw);article=unpublish.body;
  assert.equal((await call(pub+'/articles/'+article.slug,'GET',undefined,'')).status,404);
  assert.equal((await call(pub+'/articles','GET',undefined,'')).body.total,baselineCount);
  assert.equal((await call(admin+'/articles/'+article.id,'PATCH',{...fields(article),slug:prefix+'-new',expectedVersion:article.version})).status,400,'unpublishing does not unlock an existing public URL');
  const archive=await call(admin+'/articles/'+article.id+'/state','POST',{status:'archived',expectedVersion:article.version});assert.equal(archive.status,201,archive.raw);article=archive.body;
  assert.equal((await call(admin+'/articles?status=archived&q='+encodeURIComponent(prefix))).body.total,0,'title changed during edit, search follows current title');
  assert.equal((await call(admin+'/articles/'+article.id)).body.status,'archived');
  assert.equal((await call(pub+'/articles/'+article.slug,'GET',undefined,'')).status,404);
  const restored=await call(admin+'/articles/'+article.id+'/state','POST',{status:'published',expectedVersion:article.version});assert.equal(restored.status,201,restored.raw);article=restored.body;
  assert.equal(article.publishedAt,firstPublishedAt,'republishing retains original publication date');
  assert.equal((await call(pub+'/articles/'+article.slug,'GET',undefined,'')).status,200);
  const raceCreate=await call(admin+'/articles','POST',{...fields(article),idempotencyKey:randomUUID(),slug:prefix+'-publish-race'});
  assert.equal(raceCreate.status,201,raceCreate.raw);const racing=raceCreate.body;ids.push(racing.id);
  const publishRace=await Promise.all([
   call(admin+'/articles/'+racing.id,'PATCH',{...fields(racing),blocks:[],expectedVersion:racing.version}),
   call(admin+'/articles/'+racing.id+'/state','POST',{status:'published',expectedVersion:racing.version}),
  ]);
  assert.equal(publishRace.filter(r=>r.status===409).length,1,'concurrent edit and publish cannot both succeed');
  const raced=(await call(admin+'/articles/'+racing.id)).body;
  assert.ok((raced.status==='published'&&raced.blocks.length>0)||(raced.status==='draft'&&raced.blocks.length===0),'publish validates the same row version that it commits');
  assert.equal((await call(pub+'/articles/'+raced.slug,'GET',undefined,'')).status,raced.status==='published'?200:404);
  const actions=(await db.query('SELECT action FROM content.cms_audit WHERE entity_id=$1 ORDER BY id',[article.id])).rows.map((r:any)=>r.action);
  assert.deepEqual(actions,['create_draft','update','publish','update','unpublish','archive','publish']);
  assert.ok((await db.query('SELECT count(*)::int AS n FROM content.cms_audit WHERE entity_type=\'website\' AND id>$1',[originalAudit])).rows[0].n>=3);
  console.log('CMS_CONTENT_HTTP_PASS',{permissions:true,coverUpload:true,createIdempotency:true,privateDrafts:true,publication:true,atomicPublishRace:true,unpublish:true,archiveRestore:true,versionConflicts:true,stableSlug:true,websiteEditing:true,migrationAndRestartPersistence:true});
 }finally{
  await db.query('DELETE FROM content.cms_audit WHERE entity_id=ANY($1::uuid[]) OR (entity_type=\'website\' AND id>$2)',[ids,originalAudit]);
  await db.query('DELETE FROM content.articles WHERE id=ANY($1::uuid[])',[ids]);
  if(mediaId)await db.query('DELETE FROM product.media_assets WHERE id=$1',[mediaId]);
  await db.query('UPDATE content.website_settings SET config=$1::jsonb,version=$2,updated_by=$3,updated_at=$4 WHERE singleton=true',[JSON.stringify(originalWebsite.config),originalWebsite.version,originalWebsite.updated_by,originalWebsite.updated_at]);
  await fixture.app.close();
 }
});
