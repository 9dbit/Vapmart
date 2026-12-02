import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Article} from '../src/lib/content-types';
import {selectRelatedArticles} from '../src/lib/related-news';

const date='2026-12-02T00:00:00.000Z';
const article=(slug:string,title:string,excerpt='',overrides:Partial<Article>={}):Article=>({id:slug,slug,title,excerpt,coverUrl:'',coverAlt:'',blocks:[],status:'published',version:1,publishedAt:date,createdAt:date,updatedAt:date,...overrides});
const current=article('current','Panduan alamat pesanan','Informasi pengiriman dan alamat pesanan.');

test('related news ranks shared title words above excerpt matches and excludes unrelated results',()=>{
  const items=[article('weak','Informasi layanan','Alamat'),article('strong','Alamat pesanan',''),article('other','Desain taman','')];
  const result=selectRelatedArticles(current,items);
  assert.equal(result.heading,'Bacaan terkait');
  assert.deepEqual(result.items.map(a=>a.slug),['strong','weak']);
});
test('fallback is explicitly other news and preserves recent source order with a three-item limit',()=>{
  const items=['one','two','three','four'].map(slug=>article(slug,'Desain taman'));
  const result=selectRelatedArticles(current,items);
  assert.equal(result.heading,'Berita lainnya');
  assert.deepEqual(result.items.map(a=>a.slug),['one','two','three']);
});
test('related news excludes drafts, archived, current, duplicate and malformed articles',()=>{
  const valid=article('valid','Alamat pesanan');
  const items=[current,article('alias','Alamat','',{id:current.id}),article('draft','Alamat','',{status:'draft'}),article('archive','Alamat','',{status:'archived'}),article('../admin','Alamat'),article('bad-date','Alamat','',{publishedAt:'bad'}),valid,{...valid,id:'duplicate'},{...valid,slug:'duplicate-id'}];
  assert.deepEqual(selectRelatedArticles(current,items).items.map(a=>a.slug),['valid']);
  assert.deepEqual(selectRelatedArticles(current,[current]).items,[]);
});
test('ranking ignores case and diacritics and does not count common connective words',()=>{
  const input=article('a','Café dan taman');
  const items=[article('b','CAFE'),article('c','dan untuk Vapmart')];
  assert.deepEqual(selectRelatedArticles(input,items).items.map(a=>a.slug),['b']);
});
