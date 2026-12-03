import {BadRequestException,ConflictException,Injectable,NotFoundException} from '@nestjs/common';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {Principal} from './auth';
import {DatabaseService} from './database';
import {assertVersion,requireActor} from './data-integrity';
import {requireUuid} from './warehouses';
import {slug as validateSlug} from './catalog-validation';
import {validateEditorialCopy} from './seo-studio-policy';
import {parseArticle,parseArticleQuery,parseArticleState,parseWebsiteSave,requirePublishable,type ArticleInput} from './content-validation';

const articleColumns=`id,title,slug,excerpt,CASE WHEN cover_asset_id IS NULL THEN '' ELSE '/api/media/'||cover_asset_id::text END AS "coverUrl",
 cover_alt AS "coverAlt",jsonb_build_object('title',seo_title,'description',seo_description,'noindex',seo_noindex) AS seo,related_limit AS "relatedLimit",editorial_education AS "editorialEducation",status,version,published_at AS "publishedAt",created_at AS "createdAt",updated_at AS "updatedAt"`;
const articleSelect='SELECT '+articleColumns+',blocks FROM content.articles';
const articleSummary='SELECT '+articleColumns+",'[]'::jsonb AS blocks FROM content.articles";
type QueryClient=Pick<DatabaseService,'query'>;

@Injectable()
export class ContentCmsService {
 constructor(private readonly db:DatabaseService){}
 async website(client:QueryClient=this.db){
  const row=(await client.query('SELECT config,version,updated_at AS "updatedAt" FROM content.website_settings WHERE singleton=true')).rows[0];
  if(!row)throw new NotFoundException('Pengaturan website belum tersedia.');
  return row;
 }
 private async audit(client:PoolClient,actor:string,kind:'website'|'article',id:string|null,action:string,before:unknown,after:unknown){
  await client.query('INSERT INTO content.cms_audit(entity_type,entity_id,actor_id,action,before_data,after_data) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
   [kind,id,actor,action,before?JSON.stringify(before):null,JSON.stringify(after)]);
 }
 async saveWebsite(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseWebsiteSave(raw);
  return this.db.transaction(async client=>{
   const before=(await client.query('SELECT config,version,updated_at AS "updatedAt" FROM content.website_settings WHERE singleton=true FOR UPDATE')).rows[0];
   if(!before)throw new NotFoundException('Pengaturan website belum tersedia.');
   assertVersion(before.version,input.expectedVersion);
   if(input.config.categoryIds.length){
    const found=await client.query('SELECT id FROM product.categories WHERE id=ANY($1::uuid[]) AND is_active=true FOR SHARE',[input.config.categoryIds]);
    if(found.rows.length!==input.config.categoryIds.length)throw new BadRequestException('Salah satu kategori tidak aktif atau sudah dihapus. Muat ulang pilihan kategori.');
   }
   const after=(await client.query('UPDATE content.website_settings SET config=$1::jsonb,version=version+1,updated_by=$2,updated_at=now() WHERE singleton=true RETURNING config,version,updated_at AS "updatedAt"',[JSON.stringify(input.config),who])).rows[0];
   await this.audit(client,who,'website',null,'update',before,after);return after;
  });
 }
 async articles(query:Record<string,unknown>={},publicAccess=false){
  const p=parseArticleQuery(query,publicAccess),values:unknown[]=[];const clauses:string[]=[];
  if(publicAccess)clauses.push("status='published'");
  else if(p.status){values.push(p.status);clauses.push('status=$'+values.length);}
  if(p.q){values.push('%'+p.q.replace(/[\\%_]/g,'\\$&')+'%');clauses.push('(title ILIKE $'+values.length+" ESCAPE '\\' OR excerpt ILIKE $"+values.length+" ESCAPE '\\')");}
  const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
  const total=Number((await this.db.query('SELECT count(*)::int AS total FROM content.articles'+where,values)).rows[0].total);
  const items=(await this.db.query(articleSummary+where+' ORDER BY '+(publicAccess?'published_at':'updated_at')+' DESC,id DESC LIMIT $'+(values.length+1)+' OFFSET $'+(values.length+2),[...values,p.pageSize,(p.page-1)*p.pageSize])).rows;
  return {items,total,page:p.page,pageSize:p.pageSize,hasMore:p.page*p.pageSize<total};
 }
 async article(idOrSlug:string,publicAccess=false){
  const value=publicAccess?validateSlug(idOrSlug):requireUuid(idOrSlug,'artikel');
  const row=(await this.db.query(articleSelect+(publicAccess?" WHERE slug=$1 AND status='published'":' WHERE id=$1'),[value])).rows[0];
  if(!row)throw new NotFoundException('Artikel tidak ditemukan.');return row;
 }
 private async current(client:PoolClient,id:string,expectedVersion:number){
  requireUuid(id,'artikel');const row=(await client.query(articleSelect+' WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row)throw new NotFoundException('Artikel tidak ditemukan.');assertVersion(row.version,expectedVersion);return row;
 }
 private async cover(client:PoolClient,url:string){
  if(!url)return null;const id=url.slice('/api/media/'.length);
  if((await client.query('SELECT id FROM product.media_assets WHERE id=$1 FOR KEY SHARE',[id])).rows.length!==1)throw new BadRequestException('Gambar sampul belum diunggah atau sudah dihapus.');
  return id;
 }
 private async translateUnique<T>(fn:()=>Promise<T>):Promise<T>{
  try{return await fn();}catch(error){
   if((error as {code?:string})?.code==='23505')throw new ConflictException('Slug artikel sudah digunakan. Pilih slug lain.');
   throw error;
  }
 }
 async createArticle(actor:Principal,raw:unknown){
  const who=requireActor(actor),{idempotencyKey,...input}=parseArticle(raw);
  const fingerprint=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return this.translateUnique(()=>this.db.transaction(async client=>{
   await client.query('SELECT pg_advisory_xact_lock(2026120201)');
   const prior=(await client.query('SELECT id,request_hash,created_by FROM content.articles WHERE request_key=$1',[idempotencyKey])).rows[0];
   if(prior){
    if(prior.request_hash!==fingerprint||prior.created_by!==who)throw new ConflictException('Kunci penyimpanan sudah digunakan untuk artikel lain.');
    return (await client.query(articleSelect+' WHERE id=$1',[prior.id])).rows[0];
   }
   const coverId=await this.cover(client,input.coverUrl);
   const row=(await client.query(`INSERT INTO content.articles(request_key,request_hash,title,slug,excerpt,cover_asset_id,cover_alt,blocks,created_by,updated_by,seo_title,seo_description,seo_noindex)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$9,$10,$11,$12) RETURNING id`,[idempotencyKey,fingerprint,input.title,input.slug,input.excerpt,coverId,input.coverAlt,JSON.stringify(input.blocks),who,input.seo?.title??'',input.seo?.description??'',input.seo?.noindex??false])).rows[0];
   const after=(await client.query(articleSelect+' WHERE id=$1',[row.id])).rows[0];
   await this.audit(client,who,'article',after.id,'create_draft',null,after);return after;
  }));
 }
 async updateArticle(actor:Principal,id:string,raw:unknown){
  const who=requireActor(actor),{expectedVersion,...input}=parseArticle(raw,true);
  return this.translateUnique(()=>this.db.transaction(async client=>{
   const before=await this.current(client,id,expectedVersion!);
   if(before.publishedAt&&input.slug!==before.slug)throw new BadRequestException('Slug artikel yang pernah terbit tidak dapat diubah agar tautannya tetap berlaku.');
   if(before.status==='published'){requirePublishable(input);if(before.editorialEducation)validateEditorialCopy(input);}
   const coverId=await this.cover(client,input.coverUrl);
   await client.query(`UPDATE content.articles SET title=$2,slug=$3,excerpt=$4,cover_asset_id=$5,cover_alt=$6,blocks=$7::jsonb,
    seo_title=coalesce($9,seo_title),seo_description=coalesce($10,seo_description),seo_noindex=coalesce($11,seo_noindex),
    version=version+1,updated_by=$8,updated_at=now() WHERE id=$1`,[id,input.title,input.slug,input.excerpt,coverId,input.coverAlt,JSON.stringify(input.blocks),who,input.seo?.title??null,input.seo?.description??null,input.seo?.noindex??null]);
   const after=(await client.query(articleSelect+' WHERE id=$1',[id])).rows[0];
   await this.audit(client,who,'article',id,'update',before,after);return after;
  }));
 }
 async articleState(actor:Principal,id:string,raw:unknown){
  const who=requireActor(actor),input=parseArticleState(raw);
  return this.db.transaction(async client=>{
   const before=await this.current(client,id,input.expectedVersion);
   if(input.status==='published'){requirePublishable(before as ArticleInput);if(before.editorialEducation)validateEditorialCopy(before as ArticleInput);}
   if(before.status===input.status)return before;
   await client.query(`UPDATE content.articles SET status=$2,published_at=CASE WHEN $2='published' THEN coalesce(published_at,now()) ELSE published_at END,
    version=version+1,updated_by=$3,updated_at=now() WHERE id=$1`,[id,input.status,who]);
   const after=(await client.query(articleSelect+' WHERE id=$1',[id])).rows[0];
   await this.audit(client,who,'article',id,input.status==='published'?'publish':input.status==='archived'?'archive':'unpublish',before,after);return after;
  });
 }
}
