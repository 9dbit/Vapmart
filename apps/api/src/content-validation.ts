import {BadRequestException} from '@nestjs/common';
import * as V from './catalog-validation';
import {requireUuid} from './warehouses';

export const homeSectionIds=['hero','categories','products','membership','brands'] as const;
export type HomeSectionId=typeof homeSectionIds[number];
export const socialPlatforms=['facebook','instagram','youtube','tiktok'] as const;
export type SocialPlatform=typeof socialPlatforms[number];
export interface WebsiteConfig {
 sections:{id:HomeSectionId;visible:boolean}[];
 categoriesTitle:string;productsTitle:string;categoryIds:string[];productsPerCategory:number;
 membershipTitle:string;membershipText:string;membershipButtonText:string;brandTitle:string;footerText:string;
 socials:Record<SocialPlatform,string>;
}
export const defaultWebsiteConfig:WebsiteConfig={
 sections:homeSectionIds.map(id=>({id,visible:true})),
 categoriesTitle:'Belanja berdasarkan kategori',productsTitle:'Produk Pilihan',categoryIds:[],productsPerCategory:8,
 membershipTitle:'Belanja lebih seru jadi member.',membershipText:'Akun, Coin, dan benefit dalam satu tempat.',
 membershipButtonText:'Lihat benefit',brandTitle:'Brand Partner',footerText:'Jelajahi brand dan koleksi pilihan di Vapmart.',
 socials:{facebook:'',instagram:'',youtube:'',tiktok:''},
};
export type ArticleBlock={id:string;type:'paragraph'|'heading'|'list'|'quote';text:string};
export type ArticleStatus='draft'|'published'|'archived';
export interface ArticleSeo {title:string;description:string;noindex:boolean;}
export interface ArticleInput {title:string;slug:string;excerpt:string;coverUrl:string;coverAlt:string;blocks:ArticleBlock[];seo?:ArticleSeo;}

function line(value:unknown,label:string,min:number,max:number){
 const text=V.text(value,label,min,max);
 if(/[\r\n\t\x7f]/.test(text))throw new BadRequestException(label+' harus satu baris.');
 return text;
}
export function parseSocialUrl(raw:unknown,platform:SocialPlatform):string {
 const value=line(raw,'Tautan '+platform,0,500);if(!value)return '';
 let url:URL;try{url=new URL(value);}catch{throw new BadRequestException('Tautan '+platform+' tidak valid.');}
 const allowed=[platform+'.com','www.'+platform+'.com'];
 if(url.protocol!=='https:'||!allowed.includes(url.hostname)||url.username||url.password||url.port||url.hash)
  throw new BadRequestException('Gunakan tautan HTTPS profil resmi '+platform+'.');
 const path=url.pathname.replace(/\/$/,'');
 const isFacebookId=platform==='facebook'&&path==='/profile.php'&&/^\?id=\d{5,30}$/.test(url.search);
 if(!path||path==='/'||!/^\/[A-Za-z0-9_@./-]+$/.test(path)||path.includes('//')||path.includes('/../')||
   /^\/(?:login|share|sharer|watch|reel|reels|p|tv|explore|search)(?:\/|\.|$)/i.test(path)||
   (url.search&&!isFacebookId))throw new BadRequestException('Masukkan tautan profil '+platform+', bukan halaman utama atau tautan berbagi.');
 if(platform==='instagram'&&!/^\/[A-Za-z0-9_.]+$/.test(path))throw new BadRequestException('Tautan profil Instagram tidak valid.');
 if(platform==='tiktok'&&!/^\/@[A-Za-z0-9_.]+$/.test(path))throw new BadRequestException('Tautan TikTok harus menuju profil @pengguna.');
 if(platform==='youtube'&&!/^\/(?:@[A-Za-z0-9_.-]+|(?:channel|c|user)\/[A-Za-z0-9_.-]+)$/.test(path))throw new BadRequestException('Tautan YouTube harus menuju channel.');
 return url.href;
}
export function parseWebsiteConfig(raw:unknown):WebsiteConfig {
 const x=V.record(raw,['sections','categoriesTitle','productsTitle','categoryIds','productsPerCategory','membershipTitle','membershipText','membershipButtonText','brandTitle','footerText','socials']);
 if(!Array.isArray(x.sections)||x.sections.length!==homeSectionIds.length)throw new BadRequestException('Susunan harus memuat kelima bagian beranda.');
 const sections=x.sections.map((value:unknown)=>{
  const s=V.record(value,['id','visible']);
  if(!homeSectionIds.includes(s.id)||typeof s.visible!=='boolean')throw new BadRequestException('Bagian beranda tidak valid.');
  return {id:s.id as HomeSectionId,visible:s.id==='categories'?true:s.visible as boolean};
 });
 if(new Set(sections.map(s=>s.id)).size!==homeSectionIds.length||!sections.find(s=>s.id==='products')?.visible)
  throw new BadRequestException('Bagian harus unik dan produk wajib ditampilkan.');
 if(!Array.isArray(x.categoryIds)||x.categoryIds.length>50)throw new BadRequestException('Pilih maksimal 50 kategori.');
 const categoryIds=x.categoryIds.map((id:unknown)=>requireUuid(id,'kategori').toLowerCase());
 if(new Set(categoryIds).size!==categoryIds.length)throw new BadRequestException('Kategori tidak boleh berulang.');
 const socials=V.record(x.socials,[...socialPlatforms]);
 return {sections,categoriesTitle:line(x.categoriesTitle,'Judul kategori',1,100),productsTitle:line(x.productsTitle,'Judul produk',1,100),
  categoryIds,productsPerCategory:V.integer(x.productsPerCategory,'Produk per kategori',2,12),
  membershipTitle:line(x.membershipTitle,'Judul member',1,140),membershipText:V.text(x.membershipText,'Teks member',1,500),
  membershipButtonText:line(x.membershipButtonText,'Teks tombol member',1,50),brandTitle:line(x.brandTitle,'Judul brand',1,100),
  footerText:V.text(x.footerText,'Teks footer',1,300),socials:Object.fromEntries(socialPlatforms.map(p=>[p,parseSocialUrl(socials[p],p)])) as Record<SocialPlatform,string>};
}
export function parseWebsiteSave(raw:unknown){
 const x=V.record(raw,['config','expectedVersion']);return {config:parseWebsiteConfig(x.config),expectedVersion:V.version(x.expectedVersion)};
}
export function parseArticleSeo(raw:unknown):ArticleSeo{
 const x=V.record(raw,['title','description','noindex']);
 if(typeof x.noindex!=='boolean')throw new BadRequestException('Pengaturan indexing artikel tidak valid.');
 return {title:line(x.title,'Meta title',0,70),description:line(x.description,'Meta description',0,170),noindex:x.noindex};
}
export function parseArticle(raw:unknown,editing=false):ArticleInput&{expectedVersion?:number;idempotencyKey?:string} {
 const x=V.record(raw,['title','slug','excerpt','coverUrl','coverAlt','blocks','seo',editing?'expectedVersion':'idempotencyKey']);
 const coverUrl=line(x.coverUrl,'Gambar sampul',0,100);
 if(coverUrl){
  const match=/^\/api\/media\/([0-9a-f-]{36})$/i.exec(coverUrl);
  if(!match)throw new BadRequestException('Unggah gambar sampul melalui media Vapmart.');
  requireUuid(match[1],'gambar sampul');
 }
 const coverAlt=line(x.coverAlt,'Deskripsi gambar',coverUrl?1:0,240);
 if(!Array.isArray(x.blocks)||x.blocks.length>100)throw new BadRequestException('Artikel maksimal 100 blok.');
 const blocks:ArticleBlock[]=x.blocks.map((rawBlock:unknown)=>{
  const b=V.record(rawBlock,['id','type','text']);
  if(!['paragraph','heading','list','quote'].includes(b.type))throw new BadRequestException('Jenis blok artikel tidak valid.');
  const text=V.text(b.text,'Isi blok',1,10000);if(/\x7f/.test(text))throw new BadRequestException('Isi blok tidak valid.');
  return {id:requireUuid(b.id,'blok artikel').toLowerCase(),type:b.type,text};
 });
 if(new Set(blocks.map(b=>b.id)).size!==blocks.length)throw new BadRequestException('ID blok artikel tidak boleh berulang.');
 if(blocks.reduce((n,b)=>n+b.text.length,0)>100000)throw new BadRequestException('Isi artikel maksimal 100.000 karakter.');
 return {title:line(x.title,'Judul artikel',3,160),slug:V.slug(x.slug),excerpt:V.text(x.excerpt,'Ringkasan artikel',0,320),
  coverUrl:coverUrl.toLowerCase(),coverAlt,blocks,...(x.seo===undefined?{}:{seo:parseArticleSeo(x.seo)}),...(editing?{expectedVersion:V.version(x.expectedVersion)}:{idempotencyKey:requireUuid(x.idempotencyKey,'kunci penyimpanan').toLowerCase()})};
}
export function requirePublishable(article:ArticleInput){
 if(article.excerpt.trim().length<10||article.blocks.filter(b=>b.type!=='heading').reduce((n,b)=>n+b.text.trim().length,0)<20)
  throw new BadRequestException('Lengkapi ringkasan minimal 10 karakter dan isi artikel minimal 20 karakter sebelum menerbitkan.');
}
export function parseArticleState(raw:unknown){
 const x=V.record(raw,['status','expectedVersion']);
 if(!['draft','published','archived'].includes(x.status))throw new BadRequestException('Status artikel tidak valid.');
 return {status:x.status as ArticleStatus,expectedVersion:V.version(x.expectedVersion)};
}
export function parseArticleQuery(raw:Record<string,unknown>,publicAccess=false){
 V.record(raw,publicAccess?['page','pageSize']:['page','pageSize','q','status']);
 const number=(key:string,fallback:number,max:number)=>{
  const value=raw[key]??String(fallback);
  if(typeof value!=='string'||!/^\d{1,6}$/.test(value)||Number(value)<1||Number(value)>max)throw new BadRequestException('Filter '+key+' tidak valid.');
  return Number(value);
 };
 const q=V.text(raw.q??'','Pencarian artikel',0,120),status=V.text(raw.status??'','Status artikel',0,20);
 if(status&&!['draft','published','archived'].includes(status))throw new BadRequestException('Status artikel tidak valid.');
 return {page:number('page',1,100000),pageSize:number('pageSize',publicAccess?12:20,50),q,status};
}
