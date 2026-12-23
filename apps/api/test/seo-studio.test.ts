import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {editorialTopics,generationSlots,nextAutomaticSlot,parseApproval,parseGeneratedDraft,parseKeywordPlan,parseStudioSettings,studioWorkerEnabled} from '../src/seo-studio-policy';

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
 assert.deepEqual(parseStudioSettings({enabled:false,articlesPerWeek:3,expectedVersion:1}),{generationSource:undefined,autoPublish:undefined,enabled:false,articlesPerWeek:3,targetWords:undefined,internalLinks:undefined,autoCover:undefined,expectedVersion:1});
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
 assert.doesNotThrow(()=>parseGeneratedDraft({...sample(),title:'Promo nicotine'},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),excerpt:'https://outside.example'},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),blocks:[{type:'paragraph',text:'Pendek'}]},job));
 assert.throws(()=>parseGeneratedDraft({...sample(),status:'published'},job));
});

test('manual keyword queue is bounded and deterministic with neutral editorial scope',()=>{
 const a=parseKeywordPlan({keywords:['privasi akun digital','cadangan data pribadi']})!;
 assert.equal(a.length,2);assert.deepEqual(a,parseKeywordPlan({keywords:['privasi akun digital','cadangan data pribadi']}));
 assert.throws(()=>parseKeywordPlan({keywords:['privasi akun',' PRIVASI AKUN ']}));
 assert.doesNotThrow(()=>parseKeywordPlan({keywords:['promo vape keamanan akun']}));
 assert.throws(()=>parseKeywordPlan({keywords:['https://example.invalid privasi akun']}));
 assert.throws(()=>parseKeywordPlan({keywords:Array(31).fill('privasi akun')}));
 const settings=parseStudioSettings({enabled:false,articlesPerWeek:3,targetWords:1500,internalLinks:5,autoCover:true,expectedVersion:1});
 assert.equal(settings.targetWords,1500);assert.equal(settings.internalLinks,5);assert.equal(settings.autoCover,true);
 assert.throws(()=>parseStudioSettings({enabled:false,articlesPerWeek:3,targetWords:999,expectedVersion:1}));
 const job={id:randomUUID(),topic_key:a[0].key,target_words:500};
 const body=('Susun folder berdasarkan kebutuhan pribadi dan periksa isi sebelum memindahkan berkas. ').repeat(14);
 const article={...sample(),blocks:[{type:'paragraph',text:body},{type:'heading',text:'Langkah awal'},{type:'paragraph',text:body},{type:'heading',text:'Pemeriksaan berkala'},{type:'paragraph',text:body}]};
 assert.doesNotThrow(()=>parseGeneratedDraft(article,job));
 assert.throws(()=>parseGeneratedDraft(sample(),job),'new jobs require structured subheadings');
});

test('start-now is explicit and requires a manual keyword batch',()=>{assert.throws(()=>parseKeywordPlan({startNow:true}));assert.throws(()=>parseKeywordPlan({keywords:['privasi akun'],startNow:'true'}));assert.equal(parseKeywordPlan({keywords:['privasi akun'],startNow:true})?.length,1);});

test('vape education topics, medical and commercial wording are all allowed now that keyword limits are removed',()=>{
 for(const key of ['jenis-pod-system','tren-rasa-liquid','teknologi-coil','salt-freebase','pemula-vape','brand-open-system'])
  assert.ok(editorialTopics.some(t=>t.key===key),key+' must be a valid editorial topic');
 const vape=parseKeywordPlan({keywords:['tren rasa liquid vape','teknologi coil','perbedaan pod system']})!;
 assert.equal(vape.length,3);
 const job={id:randomUUID(),topic_key:'tren-rasa-liquid'};
 const body=('Pelajari perbedaan jenis pod system dan cara memilih liquid sesuai preferensi pribadi. ').repeat(12);
 const vapeArticle={title:'Tren rasa liquid vape',excerpt:'Panduan edukasi tren rasa liquid untuk pemula.',metaTitle:'Tren rasa liquid vape',metaDescription:'Edukasi tren rasa liquid.',blocks:[{type:'paragraph',text:body},{type:'heading',text:'Jenis rasa populer'},{type:'paragraph',text:body},{type:'heading',text:'Cara memilih rasa'},{type:'paragraph',text:body}]};
 assert.doesNotThrow(()=>parseGeneratedDraft(vapeArticle,job));
 assert.doesNotThrow(()=>parseGeneratedDraft({...sample(),title:'Vape lebih sehat'},job));
 assert.doesNotThrow(()=>parseGeneratedDraft({...sample(),title:'Menyembuhkan batuk dengan vape'},job));
 assert.doesNotThrow(()=>parseKeywordPlan({keywords:['harga liquid vape']}));
 assert.doesNotThrow(()=>parseKeywordPlan({keywords:['promo pod vape']}));
});
