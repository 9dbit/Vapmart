import {BadRequestException,ConflictException,Injectable,ServiceUnavailableException} from '@nestjs/common';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {DatabaseService} from './database';
import {requireActor,assertVersion} from './data-integrity';
import type {Principal} from './auth';
import type {PoolClient} from 'pg';
import * as V from './catalog-validation';

const aad=Buffer.from('vapmart:seo-provider:openai:v1');
export const textProviders={
 openai:{label:'OpenAI',base:'https://api.openai.com/v1',visitUrl:'https://platform.openai.com/'},
 deepseek:{label:'DeepSeek',base:'https://api.deepseek.com',visitUrl:'https://platform.deepseek.com/'}
} as const;
export type TextProvider=keyof typeof textProviders;
type ProviderId=TextProvider|'unconfigured';
type ModelInfo={id:string;name:string};
const select='SELECT provider,model,encrypted_key,version,verified_version,verified_at,updated_at,available_models FROM content.seo_provider_settings WHERE singleton=true';
type Row={provider:ProviderId;model:string;encrypted_key:string|null;version:number;verified_version:number|null;verified_at:Date|null;updated_at:Date;available_models:ModelInfo[]};
export type SeoProviderConfig={provider:TextProvider;model:string;apiKey:string;version:number};
export function modelProvider(model:string):TextProvider|null{
 if(/^deepseek[-_]/i.test(model))return 'deepseek';
 if(/^(gpt-|chatgpt-|o[1-9](-|$))/i.test(model))return 'openai';
 return null;
}
export function providerMasterKey(value=process.env.SEO_PROVIDER_ENCRYPTION_KEY):Buffer|null {
 return typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value)?Buffer.from(value,'hex'):null;
}
export function sealProviderKey(value:string,key:Buffer,context:Buffer=aad):string {
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(context);
 const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),ciphertext.toString('base64url')].join('.');
}
export function openProviderKey(value:string,key:Buffer,context:Buffer=aad):string {
 const [version,iv,tag,body,...rest]=value.split('.');
 if(version!=='v1'||!iv||!tag||!body||rest.length)throw Error('INVALID_PROVIDER_CIPHERTEXT');
 const nonce=Buffer.from(iv,'base64url'),authTag=Buffer.from(tag,'base64url');
 if(nonce.length!==12||authTag.length!==16)throw Error('INVALID_PROVIDER_CIPHERTEXT');
 const decipher=createDecipheriv('aes-256-gcm',key,nonce);
 decipher.setAAD(context);decipher.setAuthTag(authTag);
 return Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString('utf8');
}
export function parseProviderUpdate(raw:unknown){
 const x=V.record(raw,['provider','model','keyAction','apiKey','expectedVersion']);
 if(x.provider!==undefined&&!['openai','deepseek'].includes(x.provider))throw new BadRequestException('Pilih provider yang didukung.');
 if(typeof x.model!=='string'||(x.model!==''&&!(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/).test(x.model)))throw new BadRequestException('Model AI tidak valid.');
 if(/^sk[-_]/i.test(x.model))throw new BadRequestException('Masukkan API key di kolom API key, bukan Model AI.');
 if(!['keep','replace','clear'].includes(x.keyAction))throw new BadRequestException('Aksi API key tidak valid.');
 if(x.keyAction==='replace'){
  if(typeof x.apiKey!=='string'||!(/^[A-Za-z0-9_-]{20,512}$/).test(x.apiKey))throw new BadRequestException('Format API key tidak valid.');
 }else if(x.apiKey!==undefined)throw new BadRequestException('API key hanya dapat dikirim saat mengganti key.');
 const inferred=modelProvider(x.model);
 if(x.provider&&inferred&&inferred!==x.provider)throw new BadRequestException('Model tidak cocok dengan provider.');
 return {provider:(x.provider??inferred??undefined) as TextProvider|undefined,model:x.model as string,keyAction:x.keyAction as 'keep'|'replace'|'clear',apiKey:x.keyAction==='replace'?x.apiKey as string:undefined,expectedVersion:V.version(x.expectedVersion)};
}
export function parseAvailableModels(raw:unknown):ModelInfo[]{
 if(!raw||typeof raw!=='object'||!Array.isArray((raw as any).data))throw Error('INVALID_MODEL_LIST');
 const result:ModelInfo[]=[];const seen=new Set<string>();
 for(const item of (raw as any).data){
  if(!item||typeof item.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(item.id)||seen.has(item.id))continue;
  if(Array.isArray(item.output_modalities)&&!item.output_modalities.includes('text'))continue;
  seen.add(item.id);result.push({id:item.id,name:typeof item.name==='string'?item.name.replace(/[\x00-\x1f\x7f]/g,'').slice(0,120):item.id});
  if(result.length===200)break;
 }
 if(!result.length)throw Error('EMPTY_MODEL_LIST');return result;
}
@Injectable()
export class SeoProviderService {
 constructor(private readonly db:DatabaseService){}
 private async row(client:Pick<DatabaseService,'query'>=this.db):Promise<Row>{
  const r=(await client.query(select)).rows[0];if(!r)throw new ServiceUnavailableException('Konfigurasi provider belum tersedia.');return r as Row;
 }
 async summary(){
  const row=await this.row(),master=providerMasterKey();let readable=false;
  if(master&&row.encrypted_key)try{openProviderKey(row.encrypted_key,master);readable=true;}catch{}
  const meta=row.provider==='unconfigured'?null:textProviders[row.provider];
  return {provider:row.provider,label:meta?.label??'Pilih provider',visitUrl:meta?.visitUrl??null,availableModels:row.available_models,model:/^sk[-_]/i.test(row.model)?'':row.model,hasKey:!!row.encrypted_key,encryptionReady:!!master,credentialReadable:readable,
   verified:!!meta&&readable&&!!row.model&&row.verified_version===row.version,version:row.version,verifiedAt:row.verified_at,updatedAt:row.updated_at,source:'railway-backend-runtime' as const};
 }
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseProviderUpdate(raw),master=providerMasterKey();
  if(input.keyAction==='replace'&&!master)throw new ServiceUnavailableException('Kunci enkripsi server belum dikonfigurasi.');
  await this.db.transaction(async c=>{
   const row=(await c.query(select+' FOR UPDATE')).rows[0] as Row;assertVersion(row.version,input.expectedVersion);
   const provider=input.provider??row.provider;
   if(provider==='unconfigured')throw new BadRequestException('Pilih provider dan pasang kembali API key.');
   if(input.keyAction==='keep'&&row.encrypted_key&&provider!==row.provider)throw new BadRequestException('Ganti API key saat mengganti provider. Key lama tidak dikirim ke provider lain.');
   if(modelProvider(input.model)&&modelProvider(input.model)!==provider)throw new BadRequestException('Model tidak cocok dengan provider.');
   const sealed=input.keyAction==='replace'?sealProviderKey(input.apiKey!,master!):input.keyAction==='clear'?null:row.encrypted_key;
   const models=provider===row.provider&&input.keyAction==='keep'?row.available_models:[];
   await c.query('UPDATE content.seo_provider_settings SET provider=$1,model=$2,encrypted_key=$3,available_models=$4::jsonb,version=version+1,verified_version=NULL,verified_at=NULL,updated_by=$5,updated_at=now() WHERE singleton=true',[provider,input.model,sealed,JSON.stringify(models),who]);
  });return this.summary();
 }
 private config(row:Row,requireVerified:boolean):SeoProviderConfig|null{
  const master=providerMasterKey();
  if(!master||row.provider==='unconfigured'||!row.encrypted_key||(requireVerified&&(!row.model||row.verified_version!==row.version)))return null;
  try{return {provider:row.provider,model:row.model,apiKey:openProviderKey(row.encrypted_key,master),version:row.version};}catch{return null;}
 }
 async runtime(client?:PoolClient){
  const row=client?(await client.query(select+' FOR SHARE')).rows[0] as Row:await this.row();return this.config(row,true);
 }
 async verify(actor:Principal,raw:unknown){
  const who=requireActor(actor),x=V.record(raw,['expectedVersion']),expected=V.version(x.expectedVersion);
  const row=await this.row();assertVersion(row.version,expected);const config=this.config(row,false);
  if(!config)throw new BadRequestException('Pilih provider dan simpan API key terlebih dahulu. Pastikan enkripsi backend siap.');
  let models:ModelInfo[]=[];
  try{
   const response=await fetch(textProviders[config.provider].base+'/models',{headers:{Authorization:'Bearer '+config.apiKey},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(response.ok){const body=await response.text();if(body.length>2000000)throw Error('MODEL_LIST_TOO_LARGE');models=parseAvailableModels(JSON.parse(body));}
   else await response.body?.cancel();
  }catch{}
  const ok=models.some(m=>m.id===config.model);
  const result=await this.db.query('UPDATE content.seo_provider_settings SET available_models=$1::jsonb,verified_version=$2,verified_at=CASE WHEN $2::int IS NULL THEN NULL ELSE now() END,updated_by=$3,updated_at=now() WHERE singleton=true AND version=$4 RETURNING version',[JSON.stringify(models),ok?expected:null,who,expected]);
  if(!result.rows.length)throw new ConflictException('Konfigurasi sudah berubah. Muat ulang dan uji kembali.');
  if(!models.length)throw new BadRequestException('Provider tidak dapat memverifikasi API key. Periksa provider, key, dan akses project.');
  return this.summary();
 }
}
