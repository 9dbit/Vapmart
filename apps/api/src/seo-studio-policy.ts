import {BadRequestException} from '@nestjs/common';
import {createHash} from 'node:crypto';
import {parseArticle,requirePublishable} from './content-validation';
import type {ArticleInput} from './content-validation';
import * as V from './catalog-validation';

export const editorialTopics=[
 {key:'kata-sandi-unik',title:'Membuat kata sandi unik dan mudah dikelola'},
 {key:'kenali-phishing',title:'Mengenali tanda pesan phishing'},
 {key:'privasi-akun',title:'Memeriksa pengaturan privasi akun digital'},
 {key:'cadangan-data',title:'Membuat kebiasaan mencadangkan data pribadi'},
 {key:'wifi-publik',title:'Menjaga privasi saat menggunakan Wi-Fi publik'},
 {key:'perbarui-perangkat',title:'Mengapa pembaruan perangkat lunak penting'},
 {key:'organisasi-file',title:'Merapikan file digital secara praktis'},
 {key:'izin-aplikasi',title:'Memahami dan meninjau izin aplikasi'},
 {key:'layar-perangkat',title:'Merawat layar perangkat elektronik dengan aman'},
] as const;
export const modes=[1,3,5,7] as const;
export function studioWorkerEnabled(value=process.env.VAPMART_SEO_STUDIO_WORKER_ENABLED){return value==='true';}
export function studioProviderReady(){return !!(process.env.SEO_ARTICLE_AI_API_KEY?.trim()&&process.env.SEO_ARTICLE_AI_MODEL?.trim());}
export function parseStudioSettings(raw:unknown){
 const x=V.record(raw,['enabled','articlesPerWeek','expectedVersion']);
 if(typeof x.enabled!=='boolean'||!modes.includes(x.articlesPerWeek))throw new BadRequestException('Konfigurasi SEO Studio tidak valid.');
 return {enabled:x.enabled as boolean,articlesPerWeek:x.articlesPerWeek as number,expectedVersion:V.version(x.expectedVersion)};
}
export function parseApproval(raw:unknown,now=Date.now()){
 const x=V.record(raw,['expectedVersion','publishAt']);
 if(typeof x.publishAt!=='string'||! /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x.publishAt))throw new BadRequestException('Jadwal wajib ISO UTC.');
 const at=Date.parse(x.publishAt);
 if(!Number.isFinite(at)||at<now+60000||at>now+30*86400000)throw new BadRequestException('Jadwalkan antara satu menit dan 30 hari mendatang.');
 return {expectedVersion:V.version(x.expectedVersion),publishAt:new Date(at).toISOString()};
}
// Schedule generation slots at 09:00 WIB, from the next local day.
export function generationSlots(count:number,now=Date.now()):string[]{
 if(!modes.includes(count as typeof modes[number]))throw new BadRequestException('Frekuensi tidak valid.');
 const day=86400000,offset=7*3600000,start=Math.floor((now+offset)/day)*day+day+9*3600000-offset;
 return Array.from({length:count},(_,i)=>new Date(start+Math.floor(i*7/count)*day).toISOString());
}
export function editorialBodyHash(article:ArticleInput){
 return createHash('sha256').update(article.blocks.map(b=>b.text).join(' ').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()).digest('hex');
}
export function validateEditorialCopy(article:ArticleInput){
 requirePublishable(article);
 const text=[article.title,article.slug,article.excerpt,article.seo?.title||'',article.seo?.description||'',...article.blocks.map(b=>b.text)].join(' ').normalize('NFKC');
 // A conservative gate for neutral digital-literacy articles, not a claim of comprehensive fact checking.
 if(/https?:\/\/|www\.|<[^>]*>|\b(?:nikotin|nicotine|vape|vaping|rokok|tobacco|liquid vape|pod vape|e-cigarette|e cigarette|diskon|promo|beli sekarang|checkout|kode voucher)\b/i.test(text))
  throw new BadRequestException('Konten di luar cakupan edukasi digital atau memerlukan tinjauan.');
 if(article.coverUrl||article.coverAlt)throw new BadRequestException('Sampul otomatis belum tersedia; gunakan artikel teks untuk jadwal ini.');
 const words=article.blocks.filter(b=>b.type!=='heading').map(b=>b.text).join(' ').trim().split(/\s+/).length;
 if(words<250||words>1500||article.blocks.length<4)throw new BadRequestException('Artikel edukasi perlu 250–1.500 kata dan minimal empat blok.');
 return {words};
}
function stableUuid(seed:string){
 const h=createHash('sha256').update(seed).digest('hex');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);
}
export function parseGeneratedDraft(raw:unknown,job:{id:string;topic_key:string}){
 const x=V.record(raw,['title','excerpt','metaTitle','metaDescription','blocks']);
 if(!Array.isArray(x.blocks)||x.blocks.length>20)throw new BadRequestException('Format artikel AI tidak valid.');
 const blocks=x.blocks.map((rawBlock:unknown,i:number)=>{
  const b=V.record(rawBlock,['type','text']);
  if(!['paragraph','heading','list'].includes(b.type))throw new BadRequestException('Jenis blok AI tidak valid.');
  return {id:stableUuid(job.id+':'+i),type:b.type,text:b.text};
 });
 const result=parseArticle({idempotencyKey:job.id,title:x.title,slug:job.topic_key,excerpt:x.excerpt,coverUrl:'',coverAlt:'',blocks,seo:{title:x.metaTitle,description:x.metaDescription,noindex:true}});
 validateEditorialCopy(result);
 return result;
}
export async function generateEditorialDraft(job:{id:string;topic_key:string}){
 const topic=editorialTopics.find(t=>t.key===job.topic_key);
 if(!topic||!studioProviderReady())throw Error('PROVIDER_UNAVAILABLE');
 // No customer information, catalog data, or arbitrary user prompts are supplied.
 const res=await fetch('https://api.openai.com/v1/chat/completions',{
  method:'POST',headers:{Authorization:'Bearer '+process.env.SEO_ARTICLE_AI_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({model:process.env.SEO_ARTICLE_AI_MODEL,messages:[
   {role:'system',content:'Write original neutral Indonesian digital-literacy education. No store promotion, products, sales, regulated goods, medical advice, unverifiable facts, invented citations, HTML, URLs, or external links. Use conditional wording where facts depend on context. Return a JSON object with title (max 160 chars), excerpt (10-320 chars), metaTitle (max 70 chars), metaDescription (max 170 chars), blocks (array of objects with type paragraph, heading, or list and text). Target 500-800 words in the body. Never claim to be a human expert.'},
   {role:'user',content:topic.title}],response_format:{type:'json_object'},max_completion_tokens:2500}),
  redirect:'error',signal:AbortSignal.timeout(60000)
 });
 if(!res.ok)throw Error('PROVIDER_RESPONSE');
 const body=await res.json() as {choices?:{message?:{content?:unknown};finish_reason?:string}[]};
 const answer=body.choices?.[0];
 if(answer?.finish_reason!=='stop'||typeof answer.message?.content!=='string'||answer.message.content.length>30000)throw Error('PROVIDER_INVALID_OUTPUT');
 return parseGeneratedDraft(JSON.parse(answer.message.content),job);
}
