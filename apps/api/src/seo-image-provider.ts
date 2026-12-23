import {BadRequestException,ConflictException,Injectable,ServiceUnavailableException} from '@nestjs/common';
import type {PoolClient} from 'pg';
import type {Principal} from './auth';
import {DatabaseService} from './database';
import {assertVersion,requireActor} from './data-integrity';
import {providerMasterKey,sealProviderKey,openProviderKey} from './seo-provider';
import {validateHeroImage,HERO_MAX_BYTES} from './hero-images';
import {MAX_IMAGE_BYTES} from './media';
import * as V from './catalog-validation';

const aad=Buffer.from('vapmart:seo-provider:image:openai:v1');
const select='SELECT model,encrypted_key,version,verified_version,verified_at,updated_at FROM content.seo_image_provider_settings WHERE singleton=true';
type Row={model:string;encrypted_key:string|null;version:number;verified_version:number|null;verified_at:Date|null;updated_at:Date};
type ImageProvider={model:string;apiKey:string;version:number};
type Cover=Awaited<ReturnType<typeof validateHeroImage>>;
export function parseImageProviderUpdate(raw:unknown){
 const x=V.record(raw,['model','keyAction','apiKey','expectedVersion']);
 // Explicit image models, not arbitrary hosts or text models. Verify actual access with the provider.
 if(typeof x.model!=='string'||(x.model!==''&&!/^(?:gpt-image-(?:1|1-mini|1\.5|2(?:\.[0-9]+)?(?:-(?:sunburst|flare))?)(?:-\d{4}-\d{2}-\d{2})?|chatgpt-image-latest)$/.test(x.model)))throw new BadRequestException('Masukkan ID model GPT Image yang didukung.');
 if(!['keep','replace','clear'].includes(x.keyAction))throw new BadRequestException('Aksi API key tidak valid.');
 if(x.keyAction==='replace'){
  if(typeof x.apiKey!=='string'||!/^[A-Za-z0-9_-]{20,512}$/.test(x.apiKey))throw new BadRequestException('Format API key tidak valid.');
 }else if(x.apiKey!==undefined)throw new BadRequestException('API key hanya saat mengganti key.');
 return {model:x.model as string,keyAction:x.keyAction as 'keep'|'replace'|'clear',apiKey:x.keyAction==='replace'?x.apiKey as string:undefined,expectedVersion:V.version(x.expectedVersion)};
}
@Injectable()
export class SeoImageProviderService{
 constructor(private readonly db:DatabaseService){}
 private async row(client?:PoolClient):Promise<Row>{
  const r=client?await client.query(select+' FOR SHARE'):await this.db.query(select);
  if(!r.rows[0])throw new ServiceUnavailableException('Konfigurasi image provider belum tersedia.');
  return r.rows[0] as Row;
 }
 private config(row:Row,verified:boolean):ImageProvider|null{
  const master=providerMasterKey();
  if(!master||!row.model||!row.encrypted_key||(verified&&row.verified_version!==row.version))return null;
  try{return {model:row.model,apiKey:openProviderKey(row.encrypted_key,master,aad),version:row.version};}catch{return null;}
 }
 async summary(){
  const row=await this.row(),master=providerMasterKey();let readable=false;
  if(master&&row.encrypted_key)try{openProviderKey(row.encrypted_key,master,aad);readable=true;}catch{}
  return {provider:'openai',label:'OpenAI Image',visitUrl:'https://platform.openai.com/',model:row.model,hasKey:!!row.encrypted_key,encryptionReady:!!master,credentialReadable:readable,verified:!!this.config(row,true),version:row.version,verifiedAt:row.verified_at,updatedAt:row.updated_at};
 }
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseImageProviderUpdate(raw),master=providerMasterKey();
  if(input.keyAction==='replace'&&!master)throw new ServiceUnavailableException('Kunci enkripsi server belum dikonfigurasi.');
  await this.db.transaction(async c=>{
   const row=(await c.query(select+' FOR UPDATE')).rows[0] as Row;
   assertVersion(row.version,input.expectedVersion);
   const sealed=input.keyAction==='replace'?sealProviderKey(input.apiKey!,master!,aad):input.keyAction==='clear'?null:row.encrypted_key;
   await c.query('UPDATE content.seo_image_provider_settings SET model=$1,encrypted_key=$2,version=version+1,verified_version=NULL,verified_at=NULL,updated_by=$3,updated_at=now() WHERE singleton=true',[input.model,sealed,who]);
  });
 }
 async runtime(client?:PoolClient){return this.config(await this.row(client),true);}
 async verify(actor:Principal,raw:unknown){
  const who=requireActor(actor),x=V.record(raw,['expectedVersion']),expected=V.version(x.expectedVersion);
  const row=await this.row();assertVersion(row.version,expected);const config=this.config(row,false);
  if(!config)throw new BadRequestException('Simpan model gambar dan API key terpisah terlebih dahulu.');
  let ok=false;
  try{
   const response=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(config.model),{headers:{Authorization:'Bearer '+config.apiKey},redirect:'error',signal:AbortSignal.timeout(8000)});
   ok=response.ok;await response.body?.cancel();
  }catch{}
  const r=await this.db.query('UPDATE content.seo_image_provider_settings SET verified_version=$1,verified_at=CASE WHEN $1::int IS NULL THEN NULL ELSE now() END,updated_by=$2,updated_at=now() WHERE singleton=true AND version=$3 RETURNING version',[ok?expected:null,who,expected]);
  if(!r.rows.length)throw new ConflictException('Konfigurasi gambar berubah.');
  if(!ok)throw new BadRequestException('Akses model gambar tidak terverifikasi.');
 }
}
export async function generateSeoCover(topic:string,provider:ImageProvider,jobId:string):Promise<Cover>{
 // The topic has already passed the bounded educational keyword policy; do not pass user/customer data or arbitrary image prompts.
 const prompt='Create a simple editorial illustration of a neutral digital literacy concept: '+topic+'. Generic abstract computer icons or simple device illustrations only. No brands, product advertising, logos, text, people, regulated products, medical claims, or sales messages. Landscape composition, clean and readable.';
 const response=await fetch('https://api.openai.com/v1/images/generations',{
  method:'POST',headers:{Authorization:'Bearer '+provider.apiKey,'Content-Type':'application/json'},
  body:JSON.stringify({model:provider.model,prompt,n:1,size:'1536x1024',quality:'medium',output_format:'webp',output_compression:75,moderation:'auto'}),
  redirect:'error',signal:AbortSignal.timeout(120000)
 });
 if(!response.ok){await response.body?.cancel();throw Error('IMAGE_PROVIDER_RESPONSE');}
 // Bound the response before decoding; no external image URL or redirect is followed.
 const reader=response.body?.getReader();
 if(!reader)throw Error('IMAGE_PROVIDER_EMPTY');
 const chunks:Uint8Array[]=[];let length=0;
 try{
  for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>8*1024*1024){await reader.cancel();throw Error('IMAGE_RESPONSE_TOO_LARGE');}chunks.push(part.value);}
 }finally{reader.releaseLock();}
 const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8')) as {data?:{b64_json?:unknown}[]};
 const encoded=parsed.data?.[0]?.b64_json;
 if(typeof encoded!=='string'||encoded.length>Math.ceil(HERO_MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('IMAGE_INVALID_BASE64');
 const buffer=Buffer.from(encoded,'base64');
 if(buffer.toString('base64')!==encoded||buffer.length>HERO_MAX_BYTES)throw Error('IMAGE_INVALID_BASE64');
 // Use the same strict byte validation and WebP normalization as existing CMS uploads.
 return validateHeroImage({buffer,originalname:'editorial-'+jobId+'.webp',mimetype:'image/webp',size:buffer.length},{maxOutputBytes:MAX_IMAGE_BYTES,enhanceBelow:1200});
}
export async function persistSeoCover(client:PoolClient,who:string,cover:Cover){
 await client.query('SELECT pg_advisory_xact_lock(2026110309)');
 const quota=(await client.query("SELECT count(*) FILTER(WHERE uploaded_by=$1 AND created_at>now()-interval '1 hour')::int recent,coalesce(sum(size_bytes+coalesce(octet_length(original_content),0)),0)::text bytes FROM product.media_assets",[who])).rows[0];
 if(quota.recent>=60||Number(quota.bytes)+cover.original.length+cover.display.length>536870912)throw new BadRequestException('Batas penyimpanan gambar tercapai.');
 const row=(await client.query<{id:string}>('INSERT INTO product.media_assets(uploaded_by,filename,mime_type,size_bytes,content,original_content,original_mime_type) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[who,cover.filename,cover.displayMime,cover.display.length,cover.display,cover.original,cover.mime])).rows[0];
 return row.id;
}
