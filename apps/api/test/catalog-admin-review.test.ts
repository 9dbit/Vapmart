import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {assertCatalogContent,contentReview,decideContentReview,saveReviewSettings,parseReviewDecision} from '../src/catalog-content-review';
import {CatalogWorkspaceService} from '../src/catalog-workspace';
import {ProductsService} from '../src/products';
const actor={id:'40000000-0000-4000-8000-000000000001',emailVerified:true,email:null};
test('manual review gates publication, keeps decisions versioned, and protects database writes',async()=>{
 const pg=new PGlite();
 try{
  for(const f of (await readdir('sql')).filter(f=>/^\d+.*\.sql$/.test(f)).sort())await pg.exec(await readFile('sql/'+f,'utf8'));
  const db:any={query:(sql:string,args?:any[])=>pg.query(sql,args),transaction:(fn:any)=>pg.transaction(t=>fn({query:(sql:string,args?:any[])=>t.query(sql,args)}))};
  const insert=async(name:string,parent:string|null=null)=>{
   const r:any=await pg.query(`INSERT INTO product.products(name,slug,sku,description,category,price_idr,stock_qty,product_type,parent_product_id,attributes,option_values,image_url,gallery_urls,weight_grams,length_cm,width_cm,height_cm)
    VALUES($1,'test-'||gen_random_uuid(),'SKU-'||upper(gen_random_uuid()::text),'Tas perjalanan, bukan produk vape.','accessories',100000,0,$2,$3,'[]','{}','https://example.invalid/a.webp',ARRAY['https://example.invalid/b.webp','https://example.invalid/c.webp'],100,10,10,10) RETURNING *`,[name,parent?'variation':'simple',parent]);return r.rows[0];
  };
  let p=await insert('Tas perjalanan');
  const review=async(id:string,decision='approved')=>{
   const state=await contentReview(db,id);
   return decideContentReview(db,actor,id,{decision,confirmed:true,notes:decision==='approved'?'Tas kain biasa, bukan barang terlarang.':'Produk belum dapat disetujui oleh admin.',versions:state.items.map(p=>({id:p.id,version:p.version}))});
  };
  await assert.rejects(()=>assertCatalogContent(db,p),/Persetujuan konten/);
  await assert.rejects(()=>pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[p.id]),/Persetujuan konten/);
  await assert.rejects(()=>decideContentReview(db,{...actor,emailVerified:false},p.id,{}));
  const old=await contentReview(db,p.id);
  await pg.query('UPDATE product.products SET edit_version=edit_version+1 WHERE id=$1',[p.id]);
  await assert.rejects(()=>decideContentReview(db,actor,p.id,{decision:'approved',confirmed:true,notes:'Isi telah diperiksa admin.',versions:old.items.map(p=>({id:p.id,version:p.version}))}),/operator lain/);
  await review(p.id);
  assert.equal((await pg.query<any>('SELECT is_active FROM product.products WHERE id=$1',[p.id])).rows[0].is_active,false,'approval alone must not publish');
  p=(await pg.query<any>('SELECT * FROM product.products WHERE id=$1',[p.id])).rows[0];
  await assertCatalogContent(db,p);
  await assert.rejects(()=>new CatalogWorkspaceService(db).state(actor,p.id,{active:true,expectedVersion:p.edit_version}),/verified_warehouse/);
  await assert.rejects(()=>new ProductsService(db).update(p.id,{expected_version:p.edit_version,is_active:true},actor),/verified_warehouse/);
  const wh=await pg.query<any>("INSERT INTO product.warehouses(code,name,address_line,city,province,postal_code,is_dispatch_enabled) VALUES('REVIEW-QA','Gudang Uji','Jalan Uji 123','Jakarta','DKI Jakarta','12345',true) RETURNING id");
  await pg.query('INSERT INTO product.warehouse_stock(warehouse_id,product_id,on_hand,reserved) VALUES($1,$2,0,0)',[wh.rows[0].id,p.id]);
  const service=new CatalogWorkspaceService(db);
  assert.equal((await service.bulkPreview(actor,{items:[{id:p.id,expectedVersion:p.edit_version}]})).ready,1);
  assert.equal((await service.bulkPublish(actor,{items:[{id:p.id,expectedVersion:p.edit_version}]})).published,1);
  await pg.query('UPDATE product.products SET price_idr=120000 WHERE id=$1',[p.id]);
  await assert.rejects(()=>pg.query("UPDATE product.products SET description='Changed description' WHERE id=$1",[p.id]),/Persetujuan konten/);
  await review(p.id,'rejected');
  assert.equal((await pg.query<any>('SELECT is_active FROM product.products WHERE id=$1',[p.id])).rows[0].is_active,false);
  await assert.rejects(()=>pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[p.id]),/Persetujuan konten/);
  await review(p.id);
  await pg.query("UPDATE product.products SET image_url='https://example.invalid/changed.webp' WHERE id=$1",[p.id]);
  assert.equal((await contentReview(db,p.id)).items[0].current,false);
  await assert.rejects(()=>pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[p.id]),/Persetujuan konten/);
  const parent=await insert('Tas berwarna');await pg.query("UPDATE product.products SET product_type='variable' WHERE id=$1",[parent.id]);
  await review(parent.id);const child=await insert('Tas biru',parent.id);await pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[child.id]);
  await assert.rejects(()=>pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[parent.id]),/varian aktif/);
  await review(parent.id);await pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[parent.id]);
  await assert.rejects(()=>pg.query("UPDATE product.products SET sku='CHANGED-SKU' WHERE id=$1",[child.id]),/Persetujuan konten/);
  await assert.rejects(()=>saveReviewSettings(db,actor,{mode:'off',expectedVersion:1}));
  await saveReviewSettings(db,actor,{mode:'flagged',expectedVersion:1});
  await assert.rejects(()=>saveReviewSettings(db,actor,{mode:'all',expectedVersion:1}),/operator lain/);
  const neutral=await insert('Tas kain polos');await pg.query("UPDATE product.products SET description='Tas kain polos' WHERE id=$1",[neutral.id]);
  await pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[neutral.id]);
  await review(neutral.id,'rejected');await assert.rejects(()=>pg.query('UPDATE product.products SET is_active=true WHERE id=$1',[neutral.id]),/Persetujuan konten/);
  assert.ok(Number((await pg.query<any>("SELECT count(*) FROM product.catalog_audit WHERE entity_type='content_review'")).rows[0].count)>=6);
 }finally{await pg.close();}
});
test('review requires explicit confirmation, notes and unique versions',()=>{
 const v={decision:'approved',confirmed:true,notes:'Barang sudah diperiksa.',versions:[{id:actor.id,version:1}]};
 assert.equal(parseReviewDecision(v).decision,'approved');
 for(const x of [{...v,confirmed:false},{...v,notes:''},{...v,decision:'bypass'},{...v,versions:[...v.versions,...v.versions]}])assert.throws(()=>parseReviewDecision(x));
});
