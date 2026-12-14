import {BadRequestException,ConflictException,NotFoundException} from '@nestjs/common';
import type {Principal} from './auth';
import type {DatabaseService} from './database';
import {assertVersion,requireActor} from './data-integrity';
import {inventoryLock,requireUuid} from './warehouses';
import * as V from './catalog-validation';
type Reader={query:(sql:string,values?:any[])=>Promise<{rows:any[]}>};
export async function assertCatalogContent(q:Reader,p:Record<string,any>){
 const r=await q.query('SELECT product.catalog_content_allowed($1::jsonb) AS allowed',[JSON.stringify(p)]);
 if(r.rows[0]?.allowed!==true)throw new ConflictException({code:'CONTENT_REVIEW_REQUIRED',message:'Persetujuan konten admin diperlukan. Buka Pemeriksaan konten, periksa produk dan semua varian, lalu setujui. Jika konten produk tayang berubah, nonaktifkan dahulu untuk menyimpan dan meninjau ulang.'});
}
export async function reviewSettings(q:Reader){
 return (await q.query('SELECT mode,version,updated_at FROM product.catalog_review_settings WHERE singleton=true')).rows[0];
}
export async function saveReviewSettings(db:DatabaseService,actor:Principal,raw:unknown){
 const who=requireActor(actor),x=V.record(raw,['mode','expectedVersion']);
 if(!['all','flagged'].includes(x.mode))throw new BadRequestException('Pilih pemeriksaan semua produk atau produk ditandai.');
 return db.transaction(async c=>{
  await inventoryLock(c);
  const before=(await c.query('SELECT * FROM product.catalog_review_settings WHERE singleton=true FOR UPDATE')).rows[0];
  assertVersion(before.version,V.version(x.expectedVersion));
  const after=(await c.query('UPDATE product.catalog_review_settings SET mode=$1,version=version+1,updated_by=$2,updated_at=now() WHERE singleton=true RETURNING mode,version,updated_at',[x.mode,who])).rows[0];
  await audit(c,who,who,'content_review_settings',before,after);return after;
 });
}
async function audit(q:Reader,who:string,id:string,action:string,before:any,after:any){
 await q.query("INSERT INTO product.catalog_audit(actor_id,entity_type,entity_id,action,before_data,after_data) VALUES($1,'content_review',$2,$3,$4::jsonb,$5::jsonb)",[who,id,action,JSON.stringify(before),JSON.stringify(after)]);
}
async function rows(q:Reader,id:string,lock=false){
 const items=(await q.query('SELECT * FROM product.products WHERE (id=$1 OR parent_product_id=$1) AND archived_at IS NULL ORDER BY id'+(lock?' FOR UPDATE':''),[id])).rows;
 if(!items.some(p=>p.id===id&&!p.parent_product_id))throw new NotFoundException('Produk utama tidak ditemukan.');
 return items;
}
export async function contentReview(q:Reader,id:string){
 requireUuid(id,'produk');const products=await rows(q,id);
 const reviews=(await q.query('SELECT product_id,decision,reviewer_id,notes,reviewed_at,snapshot FROM product.catalog_content_reviews WHERE product_id=ANY($1::uuid[])',[products.map(p=>p.id)])).rows;
 const results=[];
 for(const p of products){
  const r=reviews.find(r=>r.product_id===p.id);
  const state=(await q.query('SELECT product.catalog_content_allowed($1::jsonb) AS allowed, product.catalog_content_snapshot($1::jsonb)=$2::jsonb AS current',[JSON.stringify(p),r?JSON.stringify(r.snapshot):null])).rows[0];
  const flags=JSON.stringify([p.name,p.description,p.slug,p.sku,p.attributes,p.option_values,p.category,p.image_url,p.gallery_urls]).match(new RegExp(V.restrictedCatalog.source,'gi'))||[];
  results.push({id:p.id,name:p.name,version:p.edit_version,enabled:p.id===id||p.is_active,allowed:state.allowed===true,decision:r?.decision||'pending',current:state.current===true,reviewerId:r?.reviewer_id,reviewedAt:r?.reviewed_at,notes:r?.notes,flags:[...new Set(flags.map(s=>s.toLowerCase()))]});
 }
 return {settings:await reviewSettings(q),items:results};
}
export function parseReviewDecision(raw:unknown){
 const x=V.record(raw,['decision','notes','confirmed','versions']);
 if(!['approved','rejected'].includes(x.decision)||x.confirmed!==true)throw new BadRequestException('Konfirmasi hasil pemeriksaan admin diperlukan.');
 const notes=V.text(x.notes,'Catatan pemeriksaan',10,1000);
 if(!Array.isArray(x.versions)||!x.versions.length||x.versions.length>201)throw new BadRequestException('Versi produk diperlukan.');
 const versions=x.versions.map((raw:unknown)=>{const v=V.record(raw,['id','version']);return {id:requireUuid(v.id,'produk'),version:V.version(v.version)};});
 if(new Set(versions.map(v=>v.id)).size!==versions.length)throw new BadRequestException('Versi produk ganda.');
 return {decision:x.decision as 'approved'|'rejected',notes,versions};
}
export async function decideContentReview(db:DatabaseService,actor:Principal,id:string,raw:unknown){
 const who=requireActor(actor);requireUuid(id,'produk');const x=parseReviewDecision(raw);
 return db.transaction(async c=>{
  await inventoryLock(c);const products=await rows(c,id,true);
  if(products.length!==x.versions.length)throw new ConflictException('Varian berubah. Muat ulang dan periksa kembali.');
  for(const p of products){const v=x.versions.find(v=>v.id===p.id);if(!v)throw new ConflictException('Varian berubah. Muat ulang.');assertVersion(p.edit_version,v.version);}
  const prior=(await c.query('SELECT * FROM product.catalog_content_reviews WHERE product_id=ANY($1::uuid[])',[products.map(p=>p.id)])).rows;
  // Rejection hides the family immediately. Approval alone never publishes it.
  if(x.decision==='rejected')await c.query('UPDATE product.products SET is_active=false,edit_version=edit_version+1,updated_at=now() WHERE id=$1',[id]);
  for(const p of products)await c.query(`INSERT INTO product.catalog_content_reviews(product_id,decision,snapshot,reviewer_id,notes)
   VALUES($1,$2,product.catalog_content_snapshot($3::jsonb),$4,$5)
   ON CONFLICT(product_id) DO UPDATE SET decision=excluded.decision,snapshot=excluded.snapshot,reviewer_id=excluded.reviewer_id,notes=excluded.notes,reviewed_at=now()`,[p.id,x.decision,JSON.stringify(p),who,x.notes]);
  await audit(c,who,id,'content_'+x.decision,prior,{decision:x.decision,notes:x.notes,versions:x.versions,attestation:x.decision==='approved'?'Admin confirmed products are not prohibited':'Admin rejected content'});
  return {decision:x.decision};
 });
}
