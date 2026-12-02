import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {editorialTopics,generationSlots,parseApproval,parseGeneratedDraft,parseStudioSettings,studioWorkerEnabled} from '../src/seo-studio-policy';

const now=Date.parse('2026-12-02T10:00:00Z');
const sample=()=>({title:'Menata arsip digital',excerpt:'Panduan edukasi pengelolaan arsip pribadi.',metaTitle:'Menata arsip digital',metaDescription:'Langkah menyusun arsip secara teratur.',blocks:Array.from({length:5},(_,i)=>({type:'paragraph',text:('Susun folder berdasarkan kebutuhan pribadi dan periksa isi sebelum memindahkan berkas. ').repeat(6)+' Bagian '+i}))});

test('SEO Studio worker requires explicit activation, topics are distinct, and WIB schedule is deterministic',()=>{
 assert.equal(studioWorkerEnabled('true'),true);
 for(const value of ['false','TRUE','','1'])assert.equal(studioWorkerEnabled(value),false);
 assert.equal(new Set(editorialTopics.map(t=>t.key)).size,editorialTopics.length);
 assert.deepEqual(generationSlots(3,now),['2026-12-03T02:00:00.000Z','2026-12-05T02:00:00.000Z','2026-12-07T02:00:00.000Z']);
 assert.throws(()=>generationSlots(2,now));
 assert.equal(generationSlots(7,now).length,7);
});

test('SEO Studio validates strict settings and bounded future approval',()=>{
 assert.deepEqual(parseStudioSettings({enabled:false,articlesPerWeek:3,expectedVersion:1}),{enabled:false,articlesPerWeek:3,expectedVersion:1});
 assert.throws(()=>parseStudioSettings({enabled:true,articlesPerWeek:99,expectedVersion:1}));
 assert.throws(()=>parseStudioSettings({enabled:true,articlesPerWeek:3,expectedVersion:1,mode:'auto'}));
 assert.equal(parseApproval({expectedVersion:1,publishAt:'2026-12-03T02:00:00Z'},now).publishAt,'2026-12-03T02:00:00.000Z');
 for(const publishAt of ['2026-12-02T09:00:00Z','2027-03-01T00:00:00Z','2026-12-03T09:00:00+07:00','invalid'])assert.throws(()=>parseApproval({expectedVersion:1,publishAt},now));
});

test('generated drafts default to noindex, retain deterministic idempotency and reject outside-scope text',()=>{
 const job={id:randomUUID(),topic_key:'organisasi-file'};
 const a=parseGeneratedDraft(sample(),job),b=parseGeneratedDraft(sample(),job);
 assert.deepEqual(a,b);
 assert.equal(a.idempotencyKey,job.id);
 assert.equal(a.slug,job.topic_key);
 assert.equal(a.seo?.noindex,true);
 assert.equal(a.coverUrl,'');
 assert.throws(()=>parseGeneratedDraft({...sample(),title:'Promo nicotine'},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),excerpt:'https://outside.example'},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),blocks:[{type:'paragraph',text:'Pendek'}]},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),status:'published'},job));
});
