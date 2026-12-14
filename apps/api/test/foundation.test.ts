import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanProduct, categories } from '../src/products';
import { readBearer } from '../src/auth';

const good = { slug: 'lifestyle-item', name: 'Lifestyle Item', category: 'lifestyle', price_idr: 150000, stock_qty: 2 };

test('accepts a non-nicotine product in an explicit category', () => {
  assert.equal(cleanProduct(good).price_idr, 150000);
  assert.ok(categories.includes('lifestyle'));
});
test('accepts SKU and allows null for previously seeded demonstration rows', () => {
  assert.equal(cleanProduct({...good,sku:'HOME-001'}).sku,'HOME-001');
  assert.equal(cleanProduct({...good,sku:null}).sku,null);
});
test('rejects lowercase SKU while keeping review keywords in private drafts', () => {
  assert.throws(()=>cleanProduct({...good,sku:'home-001'}),/Invalid SKU/);
  assert.equal(cleanProduct({...good,slug:'not-vape-accessory'}).is_active,false);
  assert.equal(cleanProduct({...good,sku:'NOT-VAPE-001'}).is_active,false);
});
test('does not trust browser-submitted pricing fields', () => {
  assert.throws(() => cleanProduct({ ...good, browser_price: 1 }), /Unknown product field/);
});
test('does not accept negative integer money', () => {
  assert.throws(() => cleanProduct({ ...good, price_idr: -1 }), /Invalid price_idr/);
});
test('does not accept fractional stock', () => {
  assert.throws(() => cleanProduct({ ...good, stock_qty: 1.5 }), /Invalid stock_qty/);
});
test('draft parser preserves content for human review without publishing', () => {
  assert.equal(cleanProduct({ ...good, description: 'Bukan produk nicotine' }).is_active,false);
});
test('does not permit arbitrary categories', () => {
  assert.throws(() => cleanProduct({ ...good, category: 'restricted' }), /Unsupported category/);
});
test('does not permit javascript image links', () => {
  assert.throws(() => cleanProduct({ ...good, image_url: 'javascript:alert(1)' }), /HTTPS/);
});
test('rejects admin authorization without bearer', () => {
  assert.throws(() => readBearer('role: admin'), /Bearer token required/);
});
test('does not allow unrecognized fields in product patch', () => {
  assert.throws(() => cleanProduct({ customer_id: 'other' }, true), /Unknown product field/);
});
test('requires all product fields for new products', () => {
  assert.throws(() => cleanProduct({ slug: 'a' }), /Missing required/);
});

test('product patches accept valid publication state',()=>{
  assert.deepEqual(cleanProduct({is_active:true},true),{is_active:true});
});
test('product patches reject unsafe inactive toggles',()=>{
  assert.throws(()=>cleanProduct({is_active:'true'},true),/Invalid is_active/);
});
test('patch parser leaves content decisions to the versioned review gate',()=>{
  assert.equal(cleanProduct({description:'Tidak mengandung nicotine'},true).description,'Tidak mengandung nicotine');
});
