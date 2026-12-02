import {BadRequestException,ConflictException,Injectable,ServiceUnavailableException} from '@nestjs/common';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {DatabaseService} from './database';
import {requireActor,assertVersion} from './data-integrity';
import type {Principal} from './auth';
import type {PoolClient} from 'pg';
import * as V from './catalog-validation';

const aad=Buffer.from('vapmart:seo-provider:openai:v1');
const select='SELECT model,encrypted_key,version,verified_version,verified_at,updated_at FROM content.seo_provider_settings WHERE singleton=true';
type Row={model:string;encrypted_key:string|null;version:number;verified_version:number|null;verified_at:Date|null;updated_at:Date};
export type SeoProviderConfig={model:string;apiKey:string;version:number};

export function providerMasterKey(value=process.env.SEO_PROVIDER_ENCRYPTION_KEY):Buffer|null {
 return typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value)?Buffer.from(value,'hex'):null;
}
export function sealProviderKey(value:string,key:Buffer):string {
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(aad);
 const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),ciphertext.toString('base64url')].join('.');
}
export function openProviderKey(value:string,key:Buffer):string {
 const [version,iv,tag,body,...rest]=value.split('.');
 if(version!=='v1'||!iv||!tag||!body||rest.length)throw Error('INVALID_PROVIDER_CIPHERTEXT');
 const nonce=Buffer.from(iv,'base64url'),authTag=Buffer.from(tag,'base64url');
 if(nonce.length!==12||authTag.length!==16)throw Error('INVALID_PROVIDER_CIPHERTEXT');
 const decipher=createDecipheriv('aes-256-gcm',key,nonce);
 decipher.setAAD(aad);decipher.setAuthTag(authTag);
 return Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString('utf8');
}
export function parseProviderUpdate(raw:unknown){
 const x=V.record(raw,['model','keyAction','apiKey','expectedVersion']);
 if(typeof x.model!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/).test(x.model))throw new BadRequestException('Model AI tidak valid.');
 if(!['keep','replace','clear'].includes(x.keyAction))throw new BadRequestException('Aksi API key tidak valid.');
 if(x.keyAction==='replace'){
  if(typeof x.apiKey!=='string'||!(/^[A-Za-z0-9_-]{20,512}$/).test(x.apiKey))throw new BadRequestException('Format API key tidak valid.');
 }else if(x.apiKey!==undefined)throw new BadRequestException('API key hanya dapat dikirim saat mengganti key.');
 return {model:x.model as string,keyAction:x.keyAction as 'keep'|'replace'|'clear',apiKey:x.keyAction==='replace'?x.apiKey as string:undefined,expectedVersion:V.version(x.expectedVersion)};
}
@Injectable()
export class SeoProviderService {
 constructor(private readonly db:DatabaseService){}
 private async row(client:Pick<DatabaseService,'query'>=this.db):Promise<Row>{
  const r=(await client.query(select)).rows[0];
  if(!r)throw new ServiceUnavailableException('Konfigurasi provider belum tersedia.');
  return r as Row;
 }
 async summary(){
  const row=await this.row(),master=providerMasterKey();
  let readable=false;
  if(master&&row.encrypted_key)try{openProviderKey(row.encrypted_key,master);readable=true;}catch{}
  return {provider:'openai' as const,model:row.model,hasKey:!!row.encrypted_key,encryptionReady:!!master,credentialReadable:readable,
   verified:readable&&!!row.model&&row.verified_version===row.version,version:row.version,
   verifiedAt:row.verified_at,updatedAt:row.updated_at,source:'railway-backend-runtime' as const};
 }
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseProviderUpdate(raw),master=providerMasterKey();
  if(input.keyAction==='replace'&&!master)throw new ServiceUnavailableException('Kunci enkripsi server belum dikonfigurasi.');
  await this.db.transaction(async c=>{
   const row=(await c.query(select+' FOR UPDATE')).rows[0] as Row;
   assertVersion(row.version,input.expectedVersion);
   const sealed=input.keyAction==='replace'?sealProviderKey(input.apiKey!,master!):input.keyAction==='clear'?null:row.encrypted_key;
   await c.query('UPDATE content.seo_provider_settings SET model=$1,encrypted_key=$2,version=version+1,verified_version=NULL,verified_at=NULL,updated_by=$3,updated_at=now() WHERE singleton=true',[input.model,sealed,who]);
  });
  return this.summary();
 }
 private config(row:Row,requireVerified:boolean):SeoProviderConfig|null{
  const master=providerMasterKey();
  if(!master||!row.model||!row.encrypted_key||(requireVerified&&row.verified_version!==row.version))return null;
  try{return {model:row.model,apiKey:openProviderKey(row.encrypted_key,master),version:row.version};}catch{return null;}
 }
 async runtime(client?:PoolClient){
  const row=client?(await client.query(select+' FOR SHARE')).rows[0] as Row:await this.row();
  return this.config(row,true);
 }
 async verify(actor:Principal,raw:unknown){
  const who=requireActor(actor),x=V.record(raw,['expectedVersion']),expected=V.version(x.expectedVersion);
  const row=await this.row();assertVersion(row.version,expected);
  const config=this.config(row,false);
  if(!config)throw new BadRequestException('Simpan model dan API key terlebih dahulu. Pastikan enkripsi backend siap.');
  let ok=false;
  try{
   const response=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(config.model),{headers:{Authorization:'Bearer '+config.apiKey},redirect:'error',signal:AbortSignal.timeout(8000)});
   ok=response.ok;
   await response.body?.cancel();
  }catch{}
  const result=await this.db.query('UPDATE content.seo_provider_settings SET verified_version=$1,verified_at=CASE WHEN $1::int IS NULL THEN NULL ELSE now() END,updated_by=$2,updated_at=now() WHERE singleton=true AND version=$3 RETURNING version',[ok?expected:null,who,expected]);
  if(!result.rows.length)throw new ConflictException('Konfigurasi sudah berubah. Muat ulang dan uji kembali.');
  if(!ok)throw new BadRequestException('Provider tidak dapat memverifikasi akses model. Periksa key, nama model, dan akses project.');
  return this.summary();
 }
}
