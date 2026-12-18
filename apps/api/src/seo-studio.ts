import {BadRequestException,ConflictException,Injectable,Logger,NotFoundException,OnModuleDestroy,OnModuleInit} from '@nestjs/common';
import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {DatabaseService} from './database';
import {SeoProviderService} from './seo-provider';
import {SeoImageProviderService,generateSeoCover,persistSeoCover} from './seo-image-provider';
import type {Principal} from './auth';
import {requireActor,assertVersion} from './data-integrity';
import {requireUuid} from './warehouses';
import {parseArticle} from './content-validation';
import {editorialTopics,generateEditorialDraft,generationSlots,parseApproval,parseKeywordPlan,parseStudioSettings,studioWorkerEnabled,validateEditorialCopy,editorialBodyHash,nextAutomaticSlot,normalizedEditorialTitle} from './seo-studio-policy';
import * as V from './catalog-validation';
import {loadDotEdition,receiveDotEdition} from './seo-dot';
import {channelAllowed,quotaScope} from './seo-routing';

const settingsQuery='SELECT dot_cover_required AS "dotCoverRequired", (SELECT CASE WHEN provider=\'unconfigured\' THEN \'openai\' ELSE provider END FROM content.seo_provider_settings WHERE singleton=true) AS "apiProvider",quota_mode AS "quotaMode",dot_brief AS "dotBrief",dot_brief_public AS "dotBriefPublic",dot_brief_version AS "dotBriefVersion",next_api_generation_at AS "nextApiGenerationAt",generation_source AS "generationSource",auto_publish AS "autoPublish",auto_publish_by AS "autoPublishBy",next_generation_at AS "nextGenerationAt",enabled,articles_per_week AS "articlesPerWeek",target_words AS "targetWords",internal_links AS "internalLinks",auto_cover AS "autoCover",version,updated_at AS "updatedAt" FROM content.seo_studio_settings WHERE singleton=true';
const jobColumns='generation_channel AS "generationChannel",provider_id AS "providerId",dot_date AS "dotDate",auto_publish AS "autoPublish",recurring,id,topic_key AS "topicKey",topic_title AS "topicTitle",target_words AS "targetWords",internal_links AS "internalLinks",auto_cover AS "autoCover",generate_at AS "generateAt",status,article_id AS "articleId",publish_at AS "publishAt",published_at AS "publishedAt",approved_version AS "approvedVersion",error_code AS "errorCode",updated_at AS "updatedAt"';

@Injectable()
export class SeoStudioService implements OnModuleInit,OnModuleDestroy {
 private timer?:ReturnType<typeof setInterval>;
 private busy=false;
 private readonly logger=new Logger(SeoStudioService.name);
 constructor(private readonly db:DatabaseService,private readonly provider:SeoProviderService,private readonly imageProvider:SeoImageProviderService){}
 onModuleInit(){
  if(!studioWorkerEnabled())return;
  this.timer=setInterval(()=>{void this.tick().catch(()=>this.logger.warn('SEO_STUDIO_TICK_FAILED'));},60000);
  this.timer.unref();
 }
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 async overview(){
  const settings=(await this.db.query(settingsQuery)).rows[0];
  const jobs=(await this.db.query('SELECT '+jobColumns+" FROM content.seo_studio_jobs ORDER BY (status IN ('planned','generating','review','approved','failed')) DESC,generate_at,id LIMIT 100")).rows;
  const provider=await this.provider.summary();
  const imageProvider=await this.imageProvider.summary();
  const indexing=(await this.db.query(`SELECT a.id,a.title,a.slug,a.version,a.seo_noindex AS "noindex",a.published_at AS "publishedAt",
   coalesce(r.reviewed_version=a.version,false) AS reviewed,r.reviewed_at AS "reviewedAt"
   FROM content.articles a LEFT JOIN content.seo_indexing_review r ON r.article_id=a.id
   WHERE a.editorial_education=true AND a.status='published' ORDER BY a.published_at DESC,a.id LIMIT 100`)).rows.map(a=>({...a,url:'https://vapmart.id/berita/'+a.slug}));
  return {settings,workerEnabled:studioWorkerEnabled(),providerConfigured:provider.verified,provider,providers:await this.provider.profiles(),imageProvider,indexing,mode:settings.autoPublish?'automatic':'review',jobs,availableTopics:editorialTopics.length};
 }
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseStudioSettings(raw);
  await this.db.transaction(async c=>{
   const before=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
   assertVersion(before.version,input.expectedVersion);
   const automatic=input.autoPublish??before.autoPublish;
   const activation=automatic&&(!before.autoPublish||!before.enabled&&input.enabled);
   const nextAt=activation?new Date().toISOString():input.articlesPerWeek!==before.articlesPerWeek?nextAutomaticSlot(input.articlesPerWeek):before.nextGenerationAt;
   const brief=input.dotBrief??before.dotBrief,shared=input.dotBriefPublic??before.dotBriefPublic;
   await c.query('UPDATE content.seo_studio_settings SET enabled=$1,articles_per_week=$2,target_words=coalesce($4,target_words),internal_links=coalesce($5,internal_links),auto_cover=coalesce($6,auto_cover),auto_publish=$7,auto_publish_by=$8,next_generation_at=$9,generation_source=$10,quota_mode=$11,dot_brief=$12,dot_brief_public=$13,dot_brief_version=dot_brief_version+CASE WHEN dot_brief<>$12 OR dot_brief_public<>$13 THEN 1 ELSE 0 END,next_api_generation_at=$14,dot_cover_required=$15,version=version+1,updated_by=$3,updated_at=now() WHERE singleton=true',[input.enabled,input.articlesPerWeek,who,input.targetWords??null,input.internalLinks??null,input.autoCover??null,automatic,automatic?who:null,nextAt,input.generationSource??before.generationSource,input.quotaMode??before.quotaMode,brief,shared,activation?nextAt:input.articlesPerWeek!==before.articlesPerWeek?nextAt:before.nextApiGenerationAt,input.dotCoverRequired??before.dotCoverRequired]);
   if(input.apiProvider)await c.query('UPDATE content.seo_provider_settings SET provider=$1,version=version+1,updated_by=$2,updated_at=now() WHERE singleton=true AND provider<>$1',[input.apiProvider,who]);
   const after=(await c.query(settingsQuery)).rows[0];
   await c.query('INSERT INTO content.seo_studio_settings_audit(actor_id,before_data,after_data) VALUES($1,$2::jsonb,$3::jsonb)',[who,JSON.stringify(before),JSON.stringify(after)]);
  });
  return this.overview();
 }
 async plan(actor:Principal,raw:unknown){
  const who=requireActor(actor),requested=parseKeywordPlan(raw),startNow=V.record(raw,['keywords','startNow']).startNow===true;
  await this.db.transaction(async c=>{
   const settings=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
   const existing=(await c.query('SELECT topic_key,topic_title,status,generate_at FROM content.seo_studio_jobs')).rows;
   const keys=new Set(existing.map(r=>r.topic_key)),titles=new Set(existing.map(r=>String(r.topic_title).normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase()));
   const topics=(requested??editorialTopics).filter(t=>!keys.has(t.key)&&!titles.has(t.title.normalize('NFKC').toLowerCase()));
   if(!topics.length)throw new ConflictException('Semua keyword sudah pernah dijadwalkan.');
   if(existing.filter(j=>!['published','cancelled'].includes(j.status)).length+topics.length>100)throw new ConflictException('Antrean aktif maksimal 100 keyword; selesaikan atau batalkan jadwal lama.');
   if(startNow&&existing.some(j=>['planned','generating'].includes(j.status)))throw new ConflictException('Antrean generasi masih aktif. Jadwalkan batch berikutnya tanpa mulai sekarang.');
   const latest=existing.filter(j=>['planned','generating'].includes(j.status)).reduce((max,j)=>Math.max(max,Date.parse(j.generate_at)),Date.now());
   const slots=generationSlots(settings.articlesPerWeek,latest);
   for(let i=0;i<topics.length;i++){
    const t=topics[i],at=i===0&&startNow?new Date().toISOString():new Date(Date.parse(slots[i%slots.length])+Math.floor(i/slots.length)*7*86400000).toISOString();
    await c.query('INSERT INTO content.seo_studio_jobs(topic_key,topic_title,generate_at,created_by,target_words,internal_links,auto_cover) VALUES($1,$2,$3,$4,$5,$6,$7)',[t.key,t.title,at,who,requested?settings.targetWords:null,settings.internalLinks,settings.autoCover]);
   }
  });
  return this.overview();
 }
 async approve(actor:Principal,id:string,raw:unknown){
  const who=requireActor(actor),input=parseApproval(raw);
  requireUuid(id,'jadwal');
  await this.db.transaction(async c=>{
   const settings=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
   const job=(await c.query('SELECT * FROM content.seo_studio_jobs WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!job)throw new NotFoundException('Jadwal tidak ditemukan.');
   if(job.status!=='review')throw new ConflictException('Hanya draft yang menunggu review dapat dijadwalkan.');
   const a=(await c.query('SELECT * FROM content.articles WHERE id=$1 FOR UPDATE',[job.article_id])).rows[0];
   if(!a||a.status!=='draft')throw new ConflictException('Artikel bukan draft.');
   assertVersion(a.version,input.expectedVersion);
   validateEditorialCopy(this.inputFromRow(a),job.target_words??undefined);
   if(job.auto_cover&&!a.cover_asset_id)throw new BadRequestException('Cover harus diperiksa sebelum persetujuan.');
   const count=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_jobs WHERE status IN ('approved','published') AND ($2::text IS NULL OR generation_channel=$2) AND date_trunc('week',publish_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',$1::timestamptz AT TIME ZONE 'Asia/Jakarta')",[input.publishAt,quotaScope(settings.generationSource,settings.quotaMode,job.generation_channel)])).rows[0].n;
   if(count>=settings.articlesPerWeek)throw new ConflictException('Batas publikasi mingguan tercapai.');
   await c.query("UPDATE content.seo_studio_jobs SET status='approved',auto_publish=false,approved_by=$2,approved_version=$3,publish_at=$4,error_code=NULL,updated_at=now() WHERE id=$1",[id,who,a.version,input.publishAt]);
  });
  return this.overview();
 }
 async cancel(actor:Principal,id:string,raw:unknown){
  requireActor(actor);requireUuid(id,'jadwal');V.record(raw,[]);
  await this.db.transaction(async c=>{
   await c.query(settingsQuery+' FOR UPDATE');
   const row=(await c.query("UPDATE content.seo_studio_jobs SET status='cancelled',updated_at=now() WHERE id=$1 AND status IN ('planned','generating','review','approved','failed') RETURNING id",[id])).rows[0];
   if(!row)throw new ConflictException('Jadwal tidak dapat dibatalkan.');
  });
  return this.overview();
 }
 async retry(actor:Principal,id:string,raw:unknown){
  const who=requireActor(actor);requireUuid(id,'jadwal');V.record(raw,[]);
  await this.db.transaction(async c=>{
   await c.query(settingsQuery+' FOR UPDATE');
   const row=(await c.query("UPDATE content.seo_studio_jobs SET status='planned',created_by=$2,generate_at=now(),claimed_at=NULL,error_code=NULL,updated_at=now() WHERE id=$1 AND status='failed' AND article_id IS NULL RETURNING id",[id,who])).rows[0];
   if(!row)throw new ConflictException('Hanya kegagalan generasi tanpa artikel yang dapat diulang.');
  });
  return this.overview();
 }
 async reviewIndexing(actor:Principal,id:string,raw:unknown){
  const who=requireActor(actor),x=V.record(raw,['expectedVersion']);requireUuid(id,'artikel');
  await this.db.transaction(async c=>{
   const a=(await c.query("SELECT id,version,seo_noindex,status,editorial_education FROM content.articles WHERE id=$1 FOR SHARE",[id])).rows[0];
   if(!a||!a.editorial_education||a.status!=='published'||a.seo_noindex)throw new BadRequestException('Artikel belum layak ditandai sebagai diperiksa untuk indexing.');
   assertVersion(a.version,V.version(x.expectedVersion));
   await c.query('INSERT INTO content.seo_indexing_review(article_id,reviewed_version,reviewed_by) VALUES($1,$2,$3) ON CONFLICT(article_id) DO UPDATE SET reviewed_version=excluded.reviewed_version,reviewed_by=excluded.reviewed_by,reviewed_at=now()',[id,a.version,who]);
  });
  return this.overview();
 }
 private inputFromRow(a:any){
  return parseArticle({expectedVersion:a.version,title:a.title,slug:a.slug,excerpt:a.excerpt,coverUrl:a.cover_asset_id?'/api/media/'+a.cover_asset_id:'',coverAlt:a.cover_alt,blocks:a.blocks,seo:{title:a.seo_title,description:a.seo_description,noindex:a.seo_noindex}},true);
 }
 private async isActiveAdmin(c:PoolClient,id:string){
  return (await c.query("SELECT 1 FROM public.staff_roles WHERE user_id=$1 AND role='admin' AND is_active=true FOR SHARE",[id])).rows.length>0;
 }
 private async publishOne(){
  await this.db.transaction(async c=>{
   const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];if(!s?.enabled)return;
   const perChannel=s.generationSource==='hybrid'&&s.quotaMode==='per_channel';
   const job=(await c.query(`SELECT * FROM content.seo_studio_jobs j WHERE status='approved' AND publish_at<=now()
    AND (NOT auto_publish OR ($2='hybrid' OR generation_channel=CASE WHEN $2='dot_mcp' THEN 'dot' ELSE 'api' END))
    AND (SELECT count(*) FROM content.seo_studio_jobs p WHERE p.status='published' AND (NOT $1::boolean OR p.generation_channel=j.generation_channel) AND date_trunc('week',p.published_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta'))<$3
    AND (NOT j.auto_publish OR NOT EXISTS(SELECT 1 FROM content.seo_studio_jobs p WHERE p.status='published' AND (NOT $1::boolean OR p.generation_channel=j.generation_channel) AND (p.published_at AT TIME ZONE 'Asia/Jakarta')::date=(now() AT TIME ZONE 'Asia/Jakarta')::date))
    ORDER BY publish_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[perChannel,s.generationSource,s.articlesPerWeek])).rows[0];
   if(!job)return;
   if(job.auto_publish&&(!s.autoPublish||job.approved_by!==s.autoPublishBy)){
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='AUTO_PUBLISH_PAUSED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   if(!job.auto_publish&&Date.parse(job.publish_at)<Date.now()-86400000){
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='SCHEDULE_EXPIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   const a=(await c.query('SELECT * FROM content.articles WHERE id=$1 FOR UPDATE',[job.article_id])).rows[0];
   // Check the exact approved version and the approver's current admin role.
   if(!a||a.status!=='draft'||a.version!==job.approved_version||!await this.isActiveAdmin(c,job.approved_by)){
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='REVIEW_REQUIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   try{validateEditorialCopy(this.inputFromRow(a),job.target_words??undefined);if(job.auto_cover&&!a.cover_asset_id)throw Error('MISSING_COVER');}catch{
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='QUALITY_REVIEW_REQUIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   const after=(await c.query("UPDATE content.articles SET status='published',published_at=coalesce(published_at,now()),seo_noindex=CASE WHEN $3 THEN false ELSE seo_noindex END,version=version+1,updated_by=$2,updated_at=now() WHERE id=$1 RETURNING *",[a.id,job.approved_by,job.auto_publish])).rows[0];
   await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,before_data,after_data) VALUES('article',$1,$2,$3,$4::jsonb,$5::jsonb)",[a.id,job.approved_by,job.auto_publish?'automatic_publish':'scheduled_publish',JSON.stringify(a),JSON.stringify(after)]);
   await c.query("UPDATE content.seo_studio_jobs SET status='published',published_at=now(),error_code=NULL,updated_at=now() WHERE id=$1",[job.id]);
  });
 }
 private async generateOne(){
  const claimed=await this.db.transaction(async c=>{
   const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];if(!s?.enabled)return null;
   if(s.generationSource==='dot_mcp')return null;
   const provider=await this.provider.runtime(c);if(!provider)return null;
   if(!channelAllowed(s.generationSource,s.quotaMode,'api',true,!s.dotBrief||s.dotBriefPublic))return null;
   const scope=quotaScope(s.generationSource,s.quotaMode,'api');
   const claimedThisWeek=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_attempts WHERE ($1::text IS NULL OR generation_channel=$1) AND date_trunc('week',started_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta')",[scope])).rows[0].n;
   if(claimedThisWeek>=s.articlesPerWeek)return null;
   if(s.autoPublish){
    const nextAt=scope==='api'?s.nextApiGenerationAt:s.nextGenerationAt;
    if(nextAt&&Date.parse(nextAt)>Date.now())return null;
    if(!s.autoPublishBy||!await this.isActiveAdmin(c,s.autoPublishBy))return null;
    if((await c.query("SELECT 1 FROM content.seo_studio_jobs WHERE auto_publish AND status IN ('generating','approved') AND ($1::text IS NULL OR generation_channel=$1) LIMIT 1",[scope])).rows.length)return null;
    if((await c.query("SELECT 1 FROM content.seo_studio_attempts WHERE ($1::text IS NULL OR generation_channel=$1) AND (started_at AT TIME ZONE 'Asia/Jakarta')::date=(now() AT TIME ZONE 'Asia/Jakarta')::date LIMIT 1",[scope])).rows.length)return null;
   }
   let row=(await c.query("SELECT * FROM content.seo_studio_jobs WHERE status='planned' AND generate_at<=now() ORDER BY generate_at,id LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
   if(!row&&s.autoPublish){
    // Keep a rolling single-job queue; don't overtake existing future manual topics.
    if((await c.query("SELECT 1 FROM content.seo_studio_jobs WHERE status IN ('planned','generating') LIMIT 1")).rows.length)return null;
    if(s.autoCover&&!await this.imageProvider.runtime(c))return null;
    const count=(await c.query('SELECT count(*)::int AS n FROM content.seo_studio_jobs')).rows[0].n;
    const topic=editorialTopics[count%editorialTopics.length];
    row=(await c.query("INSERT INTO content.seo_studio_jobs(topic_key,topic_title,generate_at,created_by,target_words,internal_links,auto_cover,recurring) VALUES($1,$2,now(),$3,$4,$5,$6,true) RETURNING *",['auto-'+randomUUID(),topic.title,s.autoPublishBy,s.targetWords,s.internalLinks,s.autoCover])).rows[0];
   }
   if(!row)return null;
   if(!await this.isActiveAdmin(c,row.created_by)){
    await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='ADMIN_REVOKED',updated_at=now() WHERE id=$1",[row.id]);return null;
   }
   const imageProvider=row.auto_cover?await this.imageProvider.runtime(c):null;
   if(row.auto_cover&&!imageProvider){await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='IMAGE_PROVIDER_REQUIRED',updated_at=now() WHERE id=$1",[row.id]);return null;}
   await c.query('INSERT INTO content.seo_studio_attempts(job_id) VALUES($1)',[row.id]);
   if(s.autoPublish)await c.query('UPDATE content.seo_studio_settings SET '+(scope==='api'?'next_api_generation_at':'next_generation_at')+'=$1 WHERE singleton=true',[nextAutomaticSlot(s.articlesPerWeek)]);
   const recentTitles=(await c.query('SELECT title FROM content.articles WHERE editorial_education ORDER BY created_at DESC LIMIT 250')).rows.map(r=>r.title as string);
   const token=randomUUID();
   const targetWords=row.target_words??(s.autoPublish?s.targetWords:null);
   await c.query("UPDATE content.seo_studio_jobs SET status='generating',claimed_at=now(),claim_token=$2,auto_publish=$3,target_words=$4,generation_channel='api',provider_id=$5,brief_snapshot=$6,updated_at=now() WHERE id=$1",[row.id,token,s.autoPublish,targetWords,provider.provider,provider.brief??'']);return {job:{...row,target_words:targetWords,auto_publish:s.autoPublish,automation_actor:s.autoPublishBy,claim_token:token,recent_titles:recentTitles,editorialBrief:provider.brief??''},provider,imageProvider};
  });
  if(!claimed)return;
  const {job,provider,imageProvider}=claimed;
  try{
   const input=await generateEditorialDraft(job,provider);
   const cover=imageProvider?await generateSeoCover(job.topic_title,imageProvider,job.id):null;
   await this.db.transaction(async c=>{
    const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
    const live=(await c.query('SELECT * FROM content.seo_studio_jobs WHERE id=$1 FOR UPDATE',[job.id])).rows[0];
    if(live?.status!=='generating'||live.claim_token!==job.claim_token)return;
    if(!s?.enabled||!await this.isActiveAdmin(c,live.created_by)){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='STUDIO_PAUSED',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const normalizedTitle=normalizedEditorialTitle(input.title);
    const priorTitles=(await c.query('SELECT title FROM content.articles WHERE editorial_education ORDER BY created_at DESC LIMIT 1000')).rows;
    if(priorTitles.some(row=>normalizedEditorialTitle(row.title)===normalizedTitle)){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='DUPLICATE_TITLE',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const contentHash=editorialBodyHash(input);
    if((await c.query('SELECT 1 FROM content.seo_studio_jobs WHERE content_hash=$1 AND id<>$2 LIMIT 1',[contentHash,job.id])).rows.length){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='DUPLICATE_CONTENT',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const currentProvider=await this.provider.runtime(c);
    if(!currentProvider||currentProvider.provider!==provider.provider||currentProvider.version!==provider.version||s.generationSource==='dot_mcp'){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='PROVIDER_CHANGED',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    if(imageProvider){
     const currentImage=await this.imageProvider.runtime(c);
     if(!currentImage||currentImage.version!==imageProvider.version){await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='IMAGE_PROVIDER_CHANGED',updated_at=now() WHERE id=$1",[job.id]);return;}
    }
    const coverId=cover?await persistSeoCover(c,live.created_by,cover):null;
    const coverAlt=cover?'Ilustrasi editorial: '+job.topic_title:'';
    const fingerprint=createHash('sha256').update(JSON.stringify({...input,coverUrl:coverId?'/api/media/'+coverId:'',coverAlt})).digest('hex');
    const article=(await c.query("INSERT INTO content.articles(request_key,request_hash,title,slug,excerpt,cover_asset_id,cover_alt,blocks,created_by,updated_by,seo_title,seo_description,seo_noindex,related_limit,editorial_education) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$9,$10,$11,true,$12,true) RETURNING *",[job.id,fingerprint,input.title,input.slug,input.excerpt,coverId,coverAlt,JSON.stringify(input.blocks),live.created_by,input.seo?.title??'',input.seo?.description??'',live.internal_links??3])).rows[0];
    await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,after_data) VALUES('article',$1,$2,'seo_generate_draft',$3::jsonb)",[article.id,live.created_by,JSON.stringify(article)]);
    const auto=job.auto_publish&&s.autoPublish&&job.automation_actor===s.autoPublishBy&&await this.isActiveAdmin(c,s.autoPublishBy);
    await c.query("UPDATE content.seo_studio_jobs SET status=$4,article_id=$2,content_hash=$3,approved_by=$5,approved_version=$6,publish_at=$7,topic_title=CASE WHEN recurring THEN $8 ELSE topic_title END,error_code=NULL,updated_at=now() WHERE id=$1",[job.id,article.id,contentHash,auto?'approved':'review',auto?s.autoPublishBy:null,auto?article.version:null,auto?new Date().toISOString():null,input.title]);
    if(auto)await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,after_data) VALUES('article',$1,$2,'seo_auto_schedule',$3::jsonb)",[article.id,s.autoPublishBy,JSON.stringify({jobId:job.id,articleVersion:article.version,settingsVersion:s.version})]);
   });
  }catch{
   // Never log provider body, secret, generated article, or customer information.
   await this.db.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='GENERATION_REVIEW_REQUIRED',updated_at=now() WHERE id=$1 AND status='generating' AND claim_token=$2",[job.id,job.claim_token]);
  }
 }
 async tick(){
  if(this.busy||!studioWorkerEnabled()||!this.db.configured)return;
  this.busy=true;
  try{
   await this.db.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='GENERATION_INTERRUPTED',updated_at=now() WHERE status='generating' AND claimed_at<now()-interval '10 minutes'");
   const settings=(await this.db.query(settingsQuery)).rows[0];
   if(settings?.enabled&&settings.autoPublish&&['dot_mcp','hybrid'].includes(settings.generationSource)){
    try{const edition=await loadDotEdition();if(edition)await receiveDotEdition(this.db,{version:1,...edition});}catch{this.logger.warn('DOT_DELIVERY_INVALID');}
   }
   await this.publishOne();
   await this.generateOne();
  }finally{this.busy=false;}
 }
}
