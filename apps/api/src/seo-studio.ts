import {BadRequestException,ConflictException,Injectable,Logger,NotFoundException,OnModuleDestroy,OnModuleInit} from '@nestjs/common';
import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {DatabaseService} from './database';
import {SeoProviderService} from './seo-provider';
import type {Principal} from './auth';
import {requireActor,assertVersion} from './data-integrity';
import {requireUuid} from './warehouses';
import {parseArticle} from './content-validation';
import {editorialTopics,generateEditorialDraft,generationSlots,parseApproval,parseStudioSettings,studioWorkerEnabled,validateEditorialCopy,editorialBodyHash} from './seo-studio-policy';
import * as V from './catalog-validation';

const settingsQuery='SELECT enabled,articles_per_week AS "articlesPerWeek",version,updated_at AS "updatedAt" FROM content.seo_studio_settings WHERE singleton=true';
const jobColumns='id,topic_key AS "topicKey",topic_title AS "topicTitle",generate_at AS "generateAt",status,article_id AS "articleId",publish_at AS "publishAt",published_at AS "publishedAt",approved_version AS "approvedVersion",error_code AS "errorCode",updated_at AS "updatedAt"';

@Injectable()
export class SeoStudioService implements OnModuleInit,OnModuleDestroy {
 private timer?:ReturnType<typeof setInterval>;
 private busy=false;
 private readonly logger=new Logger(SeoStudioService.name);
 constructor(private readonly db:DatabaseService,private readonly provider:SeoProviderService){}
 onModuleInit(){
  if(!studioWorkerEnabled())return;
  this.timer=setInterval(()=>{void this.tick().catch(()=>this.logger.warn('SEO_STUDIO_TICK_FAILED'));},60000);
  this.timer.unref();
 }
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 async overview(){
  const settings=(await this.db.query(settingsQuery)).rows[0];
  const jobs=(await this.db.query('SELECT '+jobColumns+' FROM content.seo_studio_jobs ORDER BY generate_at,id LIMIT 100')).rows;
  const provider=await this.provider.summary();
  return {settings,workerEnabled:studioWorkerEnabled(),providerConfigured:provider.verified,provider,mode:'review',jobs,availableTopics:editorialTopics.length};
 }
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseStudioSettings(raw);
  await this.db.transaction(async c=>{
   const before=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
   assertVersion(before.version,input.expectedVersion);
   await c.query('UPDATE content.seo_studio_settings SET enabled=$1,articles_per_week=$2,version=version+1,updated_by=$3,updated_at=now() WHERE singleton=true',[input.enabled,input.articlesPerWeek,who]);
  });
  return this.overview();
 }
 async plan(actor:Principal,raw:unknown){
  const who=requireActor(actor);V.record(raw,[]);
  await this.db.transaction(async c=>{
   const settings=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
   const existing=new Set((await c.query('SELECT topic_key FROM content.seo_studio_jobs')).rows.map(r=>r.topic_key));
   const topics=editorialTopics.filter(t=>!existing.has(t.key));
   if(!topics.length)throw new ConflictException('Semua topik kurasi sudah dijadwalkan.');
   const slots=generationSlots(settings.articlesPerWeek);
   for(let i=0;i<topics.length;i++){
    const t=topics[i],at=new Date(Date.parse(slots[i%slots.length])+Math.floor(i/slots.length)*7*86400000).toISOString();
    await c.query('INSERT INTO content.seo_studio_jobs(topic_key,topic_title,generate_at,created_by) VALUES($1,$2,$3,$4)',[t.key,t.title,at,who]);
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
   validateEditorialCopy(this.inputFromRow(a));
   const count=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_jobs WHERE status IN ('approved','published') AND date_trunc('week',publish_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',$1::timestamptz AT TIME ZONE 'Asia/Jakarta')",[input.publishAt])).rows[0].n;
   if(count>=settings.articlesPerWeek)throw new ConflictException('Batas publikasi mingguan tercapai.');
   await c.query("UPDATE content.seo_studio_jobs SET status='approved',approved_by=$2,approved_version=$3,publish_at=$4,error_code=NULL,updated_at=now() WHERE id=$1",[id,who,a.version,input.publishAt]);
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
 private inputFromRow(a:any){
  return parseArticle({expectedVersion:a.version,title:a.title,slug:a.slug,excerpt:a.excerpt,coverUrl:a.cover_asset_id?'/api/media/'+a.cover_asset_id:'',coverAlt:a.cover_alt,blocks:a.blocks,seo:{title:a.seo_title,description:a.seo_description,noindex:a.seo_noindex}},true);
 }
 private async isActiveAdmin(c:PoolClient,id:string){
  return (await c.query("SELECT 1 FROM public.staff_roles WHERE user_id=$1 AND role='admin' AND is_active=true FOR SHARE",[id])).rows.length>0;
 }
 private async publishOne(){
  await this.db.transaction(async c=>{
   const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];if(!s?.enabled)return;
   const job=(await c.query("SELECT * FROM content.seo_studio_jobs WHERE status='approved' AND publish_at<=now() ORDER BY publish_at,id LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
   if(!job)return;
   if(Date.parse(job.publish_at)<Date.now()-86400000){
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='SCHEDULE_EXPIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   const publishedThisWeek=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_jobs WHERE status='published' AND date_trunc('week',published_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta')")).rows[0].n;
   if(publishedThisWeek>=s.articlesPerWeek)return;
   const a=(await c.query('SELECT * FROM content.articles WHERE id=$1 FOR UPDATE',[job.article_id])).rows[0];
   // Check the exact approved version and the approver's current admin role.
   if(!a||a.status!=='draft'||a.version!==job.approved_version||!await this.isActiveAdmin(c,job.approved_by)){
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='REVIEW_REQUIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   try{validateEditorialCopy(this.inputFromRow(a));}catch{
    await c.query("UPDATE content.seo_studio_jobs SET status='review',approved_by=NULL,approved_version=NULL,publish_at=NULL,error_code='QUALITY_REVIEW_REQUIRED',updated_at=now() WHERE id=$1",[job.id]);return;
   }
   const after=(await c.query("UPDATE content.articles SET status='published',published_at=coalesce(published_at,now()),version=version+1,updated_by=$2,updated_at=now() WHERE id=$1 RETURNING *",[a.id,job.approved_by])).rows[0];
   await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,before_data,after_data) VALUES('article',$1,$2,'scheduled_publish',$3::jsonb,$4::jsonb)",[a.id,job.approved_by,JSON.stringify(a),JSON.stringify(after)]);
   await c.query("UPDATE content.seo_studio_jobs SET status='published',published_at=now(),error_code=NULL,updated_at=now() WHERE id=$1",[job.id]);
  });
 }
 private async generateOne(){
  const claimed=await this.db.transaction(async c=>{
   const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];if(!s?.enabled)return null;
   const provider=await this.provider.runtime(c);if(!provider)return null;
   const claimedThisWeek=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_attempts WHERE date_trunc('week',started_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta')")).rows[0].n;
   if(claimedThisWeek>=s.articlesPerWeek)return null;
   const row=(await c.query("SELECT * FROM content.seo_studio_jobs WHERE status='planned' AND generate_at<=now() ORDER BY generate_at,id LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
   if(!row)return null;
   if(!await this.isActiveAdmin(c,row.created_by)){
    await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='ADMIN_REVOKED',updated_at=now() WHERE id=$1",[row.id]);return null;
   }
   await c.query('INSERT INTO content.seo_studio_attempts(job_id) VALUES($1)',[row.id]);
   const token=randomUUID();
   await c.query("UPDATE content.seo_studio_jobs SET status='generating',claimed_at=now(),claim_token=$2,updated_at=now() WHERE id=$1",[row.id,token]);return {job:{...row,claim_token:token},provider};
  });
  if(!claimed)return;
  const {job,provider}=claimed;
  try{
   const input=await generateEditorialDraft(job,provider);
   await this.db.transaction(async c=>{
    const s=(await c.query(settingsQuery+' FOR UPDATE')).rows[0];
    const live=(await c.query('SELECT * FROM content.seo_studio_jobs WHERE id=$1 FOR UPDATE',[job.id])).rows[0];
    if(live?.status!=='generating'||live.claim_token!==job.claim_token)return;
    if(!s?.enabled||!await this.isActiveAdmin(c,live.created_by)){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='STUDIO_PAUSED',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const contentHash=editorialBodyHash(input);
    if((await c.query('SELECT 1 FROM content.seo_studio_jobs WHERE content_hash=$1 AND id<>$2 LIMIT 1',[contentHash,job.id])).rows.length){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='DUPLICATE_CONTENT',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const currentProvider=await this.provider.runtime(c);
    if(!currentProvider||currentProvider.version!==provider.version){
     await c.query("UPDATE content.seo_studio_jobs SET status='failed',error_code='PROVIDER_CHANGED',updated_at=now() WHERE id=$1",[job.id]);return;
    }
    const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const article=(await c.query("INSERT INTO content.articles(request_key,request_hash,title,slug,excerpt,cover_alt,blocks,created_by,updated_by,seo_title,seo_description,seo_noindex) VALUES($1,$2,$3,$4,$5,'',$6::jsonb,$7,$7,$8,$9,true) RETURNING *",[job.id,fingerprint,input.title,input.slug,input.excerpt,JSON.stringify(input.blocks),live.created_by,input.seo?.title??'',input.seo?.description??''])).rows[0];
    await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,after_data) VALUES('article',$1,$2,'seo_generate_draft',$3::jsonb)",[article.id,live.created_by,JSON.stringify(article)]);
    await c.query("UPDATE content.seo_studio_jobs SET status='review',article_id=$2,content_hash=$3,error_code=NULL,updated_at=now() WHERE id=$1",[job.id,article.id,contentHash]);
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
   await this.publishOne();
   await this.generateOne();
  }finally{this.busy=false;}
 }
}
