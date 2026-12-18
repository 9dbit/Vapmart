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
 deepseek:{label:'DeepSeek',base:'https://api.deepseek.com',visitUrl:'https://platform.deepseek.com/'},
 qwen:{label:'Qwen',base:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',visitUrl:'https://modelstudio.console.alibabacloud.com/'}
} as const;
export type TextProvider=keyof typeof textProviders;
type ProviderId=TextProvider|'unconfigured';
type ModelInfo={id:string;name:string};
const select='SELECT * FROM content.seo_provider_profiles WHERE provider=$1';
type Row={provider:ProviderId;model:string;encrypted_key:string|null;version:number;verified_version:number|null;verified_at:Date|null;updated_at:Date;available_models:ModelInfo[];brief:string;region:string;workspace_id:string};
export type SeoProviderConfig={provider:TextProvider;model:string;apiKey:string;version:number;brief?:string;region?:string;workspaceId?:string};
export function modelProvider(model:string):TextProvider|null{
 if(/^qwen/i.test(model))return 'qwen';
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
 const x=V.record(raw,['provider','model','keyAction','apiKey','expectedVersion','brief','region','workspaceId']);
 if(x.provider!==undefined&&!['openai','deepseek','qwen'].includes(x.provider))throw new BadRequestException('Pilih provider yang didukung.');
 if(typeof x.model!=='string'||(x.model!==''&&!(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/).test(x.model)))throw new BadRequestException('Model AI tidak valid.');
 if(/^sk[-_]/i.test(x.model))throw new BadRequestException('Masukkan API key di kolom API key, bukan Model AI.');
 if(!['keep','replace','clear'].includes(x.keyAction))throw new BadRequestException('Aksi API key tidak valid.');
 if(x.keyAction==='replace'){
  if(typeof x.apiKey!=='string'||!(/^[A-Za-z0-9_-]{20,512}$/).test(x.apiKey))throw new BadRequestException('Format API key tidak valid.');
 }else if(x.apiKey!==undefined)throw new BadRequestException('API key hanya dapat dikirim saat mengganti key.');
 if(x.brief!==undefined&&(typeof x.brief!=='string'||x.brief.length>3000))throw new BadRequestException('Brief maksimal 3.000 karakter.');
 if(x.region!==undefined&&!['singapore','beijing','virginia'].includes(x.region))throw new BadRequestException('Region Qwen tidak valid.');
 if(x.workspaceId!==undefined&&(typeof x.workspaceId!=='string'||!/^([A-Za-z0-9][A-Za-z0-9-]{0,63})?$/.test(x.workspaceId)))throw new BadRequestException('Workspace ID Qwen tidak valid.');
 const inferred=modelProvider(x.model);
 if(x.provider&&inferred&&inferred!==x.provider)throw new BadRequestException('Model tidak cocok dengan provider.');
 return {provider:(x.provider??inferred??undefined) as TextProvider|undefined,model:x.model as string,keyAction:x.keyAction as 'keep'|'replace'|'clear',apiKey:x.keyAction==='replace'?x.apiKey as string:undefined,expectedVersion:V.version(x.expectedVersion),...(x.brief!==undefined?{brief:x.brief as string}:{}),...(x.region!==undefined?{region:x.region as string}:{}),...(x.workspaceId!==undefined?{workspaceId:x.workspaceId as string}:{})};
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
export function parseQwenModels(raw:unknown):{models:ModelInfo[];total:number}{
 const x=raw as any;
 if(!x||x.success!==true||!Array.isArray(x.output?.models)||!Number.isInteger(x.output.total)||x.output.total<0)throw Error('INVALID_MODEL_LIST');
 const data=x.output.models.filter((m:any)=>typeof m.model==='string'&&/^qwen/i.test(m.model)&&(!Array.isArray(m.inference_metadata?.response_modality)||m.inference_metadata.response_modality.includes('Text'))).map((m:any)=>({id:m.model,name:m.name}));
 return {models:data.length?parseAvailableModels({data}):[],total:x.output.total};
}
export function providerModelsUrl(config:Pick<SeoProviderConfig,'provider'|'region'|'workspaceId'|'model'>,page=1){
 if(config.provider!=='qwen')return providerBase(config)+'/models';
 const query=new URLSearchParams({providers:'qwen',capabilities:'TG',page_no:String(page),page_size:'20',language:'en-US'});
 if(config.model)query.set('model',config.model);
 return new URL('/api/v1/models?'+query,providerBase(config)).toString();
}
export function providerBase(config:Pick<SeoProviderConfig,'provider'|'region'|'workspaceId'>){
 if(config.provider!=='qwen')return textProviders[config.provider].base;
 const region=config.region??'singapore';
 const regions:Record<string,{legacy:string;zone:string}>={singapore:{legacy:'dashscope-intl.aliyuncs.com',zone:'ap-southeast-1'},beijing:{legacy:'dashscope.aliyuncs.com',zone:'cn-beijing'},virginia:{legacy:'dashscope-us.aliyuncs.com',zone:'us-east-1'}};
 const r=regions[region];if(!r)throw Error('INVALID_REGION');
 if(config.workspaceId&&!/^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/.test(config.workspaceId))throw Error('INVALID_WORKSPACE');
 return 'https://'+(config.workspaceId?config.workspaceId+'.'+r.zone+'.maas.aliyuncs.com':r.legacy)+'/compatible-mode/v1';
}
@Injectable()
export class SeoProviderService {
 constructor(private readonly db:DatabaseService){}
 private async row(client:Pick<DatabaseService,'query'>=this.db,provider?:string):Promise<Row>{
  const selected=provider??(await client.query('SELECT provider FROM content.seo_provider_settings WHERE singleton=true')).rows[0]?.provider;
  const r=(await client.query(select,[selected==='unconfigured'?'openai':selected])).rows[0];
  if(!r)throw new ServiceUnavailableException('Profil provider belum tersedia.');return r as Row;
 }
 private summarize(row:Row){
  const master=providerMasterKey();let readable=false;
  if(master&&row.encrypted_key)try{openProviderKey(row.encrypted_key,master);readable=true;}catch{}
  const meta=row.provider==='unconfigured'?null:textProviders[row.provider];
  return {provider:row.provider,label:meta?.label??'Pilih provider',visitUrl:meta?.visitUrl??null,availableModels:row.available_models,model:/^sk[-_]/i.test(row.model)?'':row.model,hasKey:!!row.encrypted_key,encryptionReady:!!master,credentialReadable:readable,
   verified:!!meta&&readable&&!!row.model&&row.verified_version===row.version,version:row.version,verifiedAt:row.verified_at,updatedAt:row.updated_at,source:'railway-backend-runtime' as const,brief:row.brief,region:row.region,workspaceId:row.workspace_id};
 }
 async summary(){return this.summarize(await this.row());}
 async profiles(){return (await this.db.query('SELECT * FROM content.seo_provider_profiles ORDER BY provider')).rows.map(r=>this.summarize(r as Row));}
 async save(actor:Principal,raw:unknown){
  const who=requireActor(actor),input=parseProviderUpdate(raw),master=providerMasterKey();
  if(input.keyAction==='replace'&&!master)throw new ServiceUnavailableException('Kunci enkripsi server belum dikonfigurasi.');
  await this.db.transaction(async c=>{
   const selected=input.provider??(await this.row(c)).provider;
   const row=(await c.query(select+' FOR UPDATE',[selected])).rows[0] as Row;
   if(!row)throw new BadRequestException('Pilih profil provider.');assertVersion(row.version,input.expectedVersion);
   if(modelProvider(input.model)&&modelProvider(input.model)!==selected)throw new BadRequestException('Model tidak cocok dengan provider.');
   const region=input.region??row.region,workspace=input.workspaceId??row.workspace_id;
   const same=input.keyAction==='keep'&&row.model===input.model&&row.region===region&&row.workspace_id===workspace;
   const verified=same&&row.verified_version===row.version?row.version+1:null;
   const sealed=input.keyAction==='replace'?sealProviderKey(input.apiKey!,master!):input.keyAction==='clear'?null:row.encrypted_key;
   await c.query('UPDATE content.seo_provider_profiles SET model=$2,encrypted_key=$3,available_models=$4::jsonb,version=version+1,verified_version=$5,verified_at=CASE WHEN $5::int IS NULL THEN NULL ELSE verified_at END,updated_by=$6,updated_at=now(),brief=$7,region=$8,workspace_id=$9 WHERE provider=$1',[selected,input.model,sealed,JSON.stringify(same?row.available_models:[]),verified,who,input.brief??row.brief,region,workspace]);
  });return this.summary();
 }
 private config(row:Row,requireVerified:boolean):SeoProviderConfig|null{
  const master=providerMasterKey();
  if(!master||row.provider==='unconfigured'||!row.encrypted_key||(requireVerified&&(!row.model||row.verified_version!==row.version)))return null;
  try{return {provider:row.provider,model:row.model,apiKey:openProviderKey(row.encrypted_key,master),version:row.version,brief:row.brief,region:row.region,workspaceId:row.workspace_id};}catch{return null;}
 }
 async runtime(client?:PoolClient){return this.config(await this.row(client??this.db),true);}
 async verify(actor:Principal,raw:unknown){
  const who=requireActor(actor),x=V.record(raw,['expectedVersion','provider']),expected=V.version(x.expectedVersion);
  if(x.provider!==undefined&&!['openai','deepseek','qwen'].includes(x.provider))throw new BadRequestException('Provider tidak valid.');
  const row=await this.row(this.db,x.provider);assertVersion(row.version,expected);const config=this.config(row,false);
  if(!config)throw new BadRequestException('Simpan API key profil ini terlebih dahulu.');
  let models:ModelInfo[]=[];
  try{
   const timeout=AbortSignal.timeout(12000);
   for(let page=1;page<=10;page++){
    const response=await fetch(providerModelsUrl(config,page),{headers:{Authorization:'Bearer '+config.apiKey},redirect:'error',signal:timeout});
    if(!response.ok){await response.body?.cancel();throw Error('MODEL_LIST_FAILED');}
    const body=await response.text();if(body.length>2000000)throw Error('MODEL_LIST_TOO_LARGE');
    if(config.provider!=='qwen'){models=parseAvailableModels(JSON.parse(body));break;}
    const parsed=parseQwenModels(JSON.parse(body));models.push(...parsed.models);
    if(page*20>=parsed.total)break;
   }
  }catch{models=[];}
  const ok=models.some(m=>m.id===config.model);
  const result=await this.db.query('UPDATE content.seo_provider_profiles SET available_models=$1::jsonb,verified_version=$2,verified_at=CASE WHEN $2::int IS NULL THEN NULL ELSE now() END,updated_by=$3,updated_at=now() WHERE provider=$5 AND version=$4 RETURNING version',[JSON.stringify(models),ok?expected:null,who,expected,row.provider]);
  if(!result.rows.length)throw new ConflictException('Profil sudah berubah. Muat ulang dan uji kembali.');
  if(!models.length)throw new BadRequestException('Key atau daftar model belum dapat diverifikasi. Periksa region, workspace dan akses project.');
  return this.summary();
 }
}
