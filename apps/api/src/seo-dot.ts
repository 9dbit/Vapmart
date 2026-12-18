import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import type {DatabaseService} from './database';
import {editorialTopics,parseGeneratedDraft,editorialBodyHash,normalizedEditorialTitle,nextAutomaticSlot} from './seo-studio-policy';
import {SeoProviderService} from './seo-provider';
import {channelAllowed,quotaScope} from './seo-routing';
import {validateHeroImage} from './hero-images';
import {persistSeoCover} from './seo-image-provider';
import sharp from 'sharp';
import * as V from './catalog-validation';

export const dotDay=(now=Date.now())=>new Date(now+7*3600000).toISOString().slice(0,10);
export function dotEdition(raw:unknown,now=Date.now()){
 const x=V.record(raw,['version','date','topicKey','draft','briefVersion','cover']);
 if(x.version!==1||x.date!==dotDay(now)||!editorialTopics.some(t=>t.key===x.topicKey))throw Error('DOT_EDITION_INVALID');
 if(x.briefVersion!==undefined&&(!Number.isInteger(x.briefVersion)||x.briefVersion<1))throw Error('DOT_BRIEF_VERSION_INVALID');
 let cover:{alt:string;sha256:string}|undefined;
 if(x.cover!==undefined){
  const c=V.record(x.cover,['alt','sha256']);
  if(typeof c.alt!=='string'||c.alt.trim().length<10||c.alt.length>240||/[<>]|https?:\/\/|www\./i.test(c.alt)||/(vape|vaping|nikotin|nicotine|rokok|tobacco)/i.test(c.alt)||typeof c.sha256!=='string'||!/^[a-f0-9]{64}$/.test(c.sha256))throw Error('DOT_COVER_INVALID');
  cover={alt:c.alt.trim(),sha256:c.sha256};
 }
 if(JSON.stringify(raw).length>50000)throw Error('DOT_EDITION_TOO_LARGE');
 return {date:x.date as string,topicKey:x.topicKey as string,draft:x.draft,...(cover?{cover}:{}),...(x.briefVersion!==undefined?{briefVersion:x.briefVersion as number}:{})};
}
export async function loadDotEdition(now=Date.now()){
 try{
  const body=await readFile(join(__dirname,'resources','dot-articles',dotDay(now)+'.json'),'utf8');
  if(body.length>50000)throw Error('DOT_EDITION_TOO_LARGE');
  return dotEdition(JSON.parse(body),now);
 }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}
}
export async function validateDotCover(bytes:Buffer,sha256:string){
 if(bytes.length>2097152||createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('DOT_COVER_HASH_OR_SIZE');
 const meta=await sharp(bytes,{limitInputPixels:16777216}).metadata();
 if(meta.format!=='webp'||(meta.pages??1)!==1||!meta.width||!meta.height||meta.width<1200||meta.height<675||meta.width/meta.height<1.45||meta.width/meta.height>1.85)throw Error('DOT_COVER_GEOMETRY');
 return validateHeroImage({buffer:bytes,size:bytes.length,originalname:'vapmart-journal.webp',mimetype:'image/webp'});
}
async function readCover(edition:ReturnType<typeof dotEdition>,bytes?:Buffer){
 if(!edition.cover)return null;
 const path=join(__dirname,'resources','dot-articles',edition.date+'.webp');
 if(!bytes&&(await stat(path)).size>2097152)throw Error('DOT_COVER_TOO_LARGE');
 return validateDotCover(bytes??await readFile(path),edition.cover.sha256);
}
function editionId(day:string){const h=createHash('sha256').update('vapmart-dot:'+day).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}

// Trusted delivery comes from the deployed repository, never an unauthenticated HTTP write.
// One immutable delivery per WIB day; published or edited content is never overwritten.
export async function receiveDotEdition(db:DatabaseService,raw:unknown,now=Date.now(),coverBytes?:Buffer){
 const edition=dotEdition(raw,now);
 return db.transaction(async c=>{
  const s=(await c.query('SELECT * FROM content.seo_studio_settings WHERE singleton=true FOR UPDATE')).rows[0];
  if(!['dot_mcp','hybrid'].includes(s.generation_source)||!s.enabled||!s.auto_publish||!s.auto_publish_by)return 'paused';
  if(!(await c.query("SELECT 1 FROM public.staff_roles WHERE user_id=$1 AND role='admin' AND is_active=true FOR SHARE",[s.auto_publish_by])).rows.length)return 'admin_inactive';
  const existing=(await c.query('SELECT * FROM content.seo_studio_jobs WHERE dot_date=$1::date FOR UPDATE',[edition.date])).rows[0];
  if(existing){
   // Adding a first cover never rewrites article text or replaces an admin's image.
   // Version + title checks leave any edited, archived, or reviewed edition untouched.
   if(!edition.cover||!s.dot_cover_required)return 'already_received';
   const a=(await c.query('SELECT * FROM content.articles WHERE id=$1 FOR UPDATE',[existing.article_id])).rows[0];
   if(!a||a.cover_asset_id||!['draft','published'].includes(a.status)||!['approved','published'].includes(existing.status)||a.title!==(edition.draft as any)?.title||a.version!==existing.approved_version+(a.status==='published'?1:0))return 'already_received';
   const cover=await readCover(edition,coverBytes);if(!cover)return 'cover_required';
   const mediaId=await persistSeoCover(c,s.auto_publish_by,cover);
   const after=(await c.query('UPDATE content.articles SET cover_asset_id=$2,cover_alt=$3,version=version+1,updated_by=$4,updated_at=now() WHERE id=$1 RETURNING *',[a.id,mediaId,edition.cover.alt,s.auto_publish_by])).rows[0];
   if(a.status==='draft')await c.query('UPDATE content.seo_studio_jobs SET approved_version=$2 WHERE id=$1',[existing.id,after.version]);
   await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,before_data,after_data) VALUES('article',$1,$2,'dot_cover_attach',$3::jsonb,$4::jsonb)",[a.id,s.auto_publish_by,JSON.stringify(a),JSON.stringify(after)]);
   return 'cover_added';
  }
  const dotReady=!s.dot_brief||s.dot_brief_public;
  if(!dotReady)return 'brief_private';
  if((s.dot_brief||edition.briefVersion!==undefined)&&edition.briefVersion!==s.dot_brief_version)return 'brief_changed';
  const apiReady=s.generation_source==='hybrid'&&s.quota_mode==='shared'?!!await new SeoProviderService(db).runtime(c):false;
  if(!channelAllowed(s.generation_source,s.quota_mode,'dot',apiReady,dotReady,now))return 'api_turn';
  const scope=quotaScope(s.generation_source,s.quota_mode,'dot');
  if(s.next_generation_at&&new Date(s.next_generation_at).getTime()>now)return 'not_due';
  if((await c.query("SELECT 1 FROM content.seo_studio_attempts WHERE ($1::text IS NULL OR generation_channel=$1) AND (started_at AT TIME ZONE 'Asia/Jakarta')::date=(now() AT TIME ZONE 'Asia/Jakarta')::date LIMIT 1",[scope])).rows.length)return 'daily_limit';
  const week=(await c.query("SELECT count(*)::int AS n FROM content.seo_studio_attempts WHERE ($1::text IS NULL OR generation_channel=$1) AND date_trunc('week',started_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta')",[scope])).rows[0].n;
  if(week>=s.articles_per_week)return 'weekly_limit';
  if(s.dot_cover_required&&!edition.cover)return 'cover_required';
  const cover=await readCover(edition,coverBytes);
  const pending=(await c.query("SELECT * FROM content.seo_studio_jobs WHERE topic_key=$1 AND status='planned' AND generate_at<=now() FOR UPDATE",[edition.topicKey])).rows[0];
  const jobId=pending?.id??editionId(edition.date);
  const input=parseGeneratedDraft(edition.draft,{id:jobId,topic_key:edition.topicKey,target_words:s.target_words,recurring:true});
  const contentHash=editorialBodyHash(input);
  const priorTitles=(await c.query('SELECT title FROM content.articles WHERE editorial_education ORDER BY created_at DESC LIMIT 1000')).rows;
  if(priorTitles.some(a=>normalizedEditorialTitle(a.title)===normalizedEditorialTitle(input.title)))return 'duplicate_title';
  if((await c.query('SELECT 1 FROM content.seo_studio_jobs WHERE content_hash=$1',[contentHash])).rows.length)return 'duplicate_content';
  if(!pending)await c.query("INSERT INTO content.seo_studio_jobs(id,topic_key,topic_title,generate_at,created_by,recurring) VALUES($1,$2,$3,now(),$4,true)",[jobId,'dot-'+edition.date,input.title,s.auto_publish_by]);
  await c.query('INSERT INTO content.seo_studio_attempts(job_id,generation_channel) VALUES($1,\'dot\')',[jobId]);
  const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const a=(await c.query("INSERT INTO content.articles(request_key,request_hash,title,slug,excerpt,cover_alt,blocks,created_by,updated_by,seo_title,seo_description,seo_noindex,related_limit,editorial_education) VALUES($1,$2,$3,$4,$5,'',$6::jsonb,$7,$7,$8,$9,true,$10,true) RETURNING *",[jobId,fingerprint,input.title,input.slug,input.excerpt,JSON.stringify(input.blocks),s.auto_publish_by,input.seo?.title??'',input.seo?.description??'',s.internal_links])).rows[0];
  if(cover){
   const mediaId=await persistSeoCover(c,s.auto_publish_by,cover);
   await c.query('UPDATE content.articles SET cover_asset_id=$2,cover_alt=$3 WHERE id=$1',[a.id,mediaId,edition.cover!.alt]);
  }
  await c.query("UPDATE content.seo_studio_jobs SET status='approved',dot_date=$2::date,article_id=$3,content_hash=$4,auto_publish=true,auto_cover=$11,target_words=$5,internal_links=$6,approved_by=$7,approved_version=$8,publish_at=now(),topic_title=$9,generation_channel='dot',provider_id='dot',brief_snapshot=$10,error_code=NULL,updated_at=now() WHERE id=$1",[jobId,edition.date,a.id,contentHash,s.target_words,s.internal_links,s.auto_publish_by,a.version,input.title,s.dot_brief,!!cover]);
  await c.query('UPDATE content.seo_studio_settings SET next_generation_at=$1 WHERE singleton=true',[nextAutomaticSlot(s.articles_per_week,now)]);
  await c.query("INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,after_data) VALUES('article',$1,$2,'dot_mcp_receive',$3::jsonb)",[a.id,s.auto_publish_by,JSON.stringify({articleId:a.id,jobId,date:edition.date,source:'dot_mcp',contentHash})]);
  return 'received';
 });
}
