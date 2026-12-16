import {test} from 'node:test';
import assert from 'node:assert/strict';
import fixtures from './fixtures/reviewed-products.json';
import type {Product} from '../src/lib/types';
import {isIndexableProduct,productMetadata,collectProductSitemap,reviewedProducts} from '../src/lib/product-seo';
import {noIndex} from '../src/lib/news-seo';
const products=fixtures as Product[];
test('reviewed charger and cable protector have canonical indexable metadata',()=>{
 for(const product of products){
  assert.equal(isIndexableProduct(product),true);
  assert.deepEqual(productMetadata(product).robots,{index:true,follow:true});
  assert.equal(productMetadata(product).alternates?.canonical,'https://vapmart.id/product/'+product.slug);
 }
 assert.equal(reviewedProducts.length,2);
});
test('unknown, inactive, renamed, changed-image and changed-variant listings stay noindex',()=>{
 const charger=products[0],cable=products[1];
 for(const p of [null,{...charger,id:'unreviewed'},{...charger,is_active:false},{...charger,name:'Changed content'},{...charger,description:'Changed content'},{...charger,image_url:'/changed'}, {...charger,slug:'other'}, {...charger,product_type:'variation'}, {...cable,variants:[]}, {...cable,variants:cable.variants?.map((v,i)=>i? v:{...v,name:'Changed variant'})}] as (Product|null)[]){
  assert.equal(isIndexableProduct(p),false);
  assert.deepEqual(productMetadata(p).robots,noIndex);
 }
});
test('price, stock and edit-version maintenance do not invalidate content review',()=>{
 for(const p of products)assert.equal(isIndexableProduct({...p,price_idr:90000,stock_qty:0,edit_version:999,variants:p.variants?.map(v=>({...v,price_idr:80000,stock_qty:0}))}),true);
 assert.equal(isIndexableProduct({...products[1],variants:products[1].variants?.slice().reverse()}),true);
});
test('sitemap includes only current eligible pages and fails on source outages',async()=>{
 const entries=await collectProductSitemap(async slug=>products.find(p=>p.slug===slug)??null);
 assert.equal(entries.length,2);
 assert.ok(entries.every(e=>e.lastModified&&e.url.startsWith('https://vapmart.id/product/')));
 assert.deepEqual(await collectProductSitemap(async()=>null),[]);
 assert.deepEqual(await collectProductSitemap(async slug=>{const p=products.find(p=>p.slug===slug)!;return {...p,is_active:false};}),[]);
 await assert.rejects(collectProductSitemap(async()=>{throw Error('offline');}),/offline/);
});
