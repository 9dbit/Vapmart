import {NextRequest,NextResponse} from 'next/server';
const id='[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const adminDetail=new RegExp('^articles/'+id+'$','i');
const adminState=new RegExp('^articles/'+id+'/state$','i');
const seoJobAction=new RegExp('^seo-studio/jobs/'+id+'/(approve|cancel|retry)$','i');
const seoIndexReview=new RegExp('^seo-studio/indexing/'+id+'/review$','i');
const publicDetail=/^articles\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export async function contentProxy(req:NextRequest,segments:string[],scope:'admin'|'public'){
  const path=segments.join('/');
  const methods=scope==='public'?(path==='website'||path==='articles'||path.length<=129&&publicDetail.test(path)?['GET']:[]):
    path==='seo-studio'?['GET']:path==='seo-studio/settings'||path==='seo-studio/provider'||path==='seo-studio/image-provider'?['PATCH']:path==='seo-studio/provider/verify'||path==='seo-studio/image-provider/verify'||seoIndexReview.test(path)?['POST']:path==='seo-studio/plan'||seoJobAction.test(path)?['POST']:path==='website'?['GET','PATCH']:path==='articles'?['GET','POST']:adminDetail.test(path)?['GET','PATCH']:adminState.test(path)?['POST']:[];
  if(!methods.length)return NextResponse.json({message:'Route tidak ditemukan'},{status:404});
  if(!methods.includes(req.method))return NextResponse.json({message:'Metode tidak didukung'},{status:405,headers:{allow:methods.join(', ')}});
  const authorization=req.headers.get('authorization')||'';
  if(scope==='admin'&&!/^Bearer [A-Za-z0-9._~+/=-]+$/.test(authorization))return NextResponse.json({message:'Silakan masuk kembali'},{status:401});
  const base=process.env.API_INTERNAL_URL;
  if(!base)return NextResponse.json({message:'Layanan belum dikonfigurasi'},{status:503});
  let body:Uint8Array|undefined;
  if(req.method!=='GET'){
    if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return NextResponse.json({message:'JSON diperlukan'},{status:415});
    const limit=1048576;
    if(Number(req.headers.get('content-length')||0)>limit)return NextResponse.json({message:'Payload terlalu besar'},{status:413});
    const reader=req.body?.getReader(),chunks:Uint8Array[]=[];let length=0;
    if(reader)try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();return NextResponse.json({message:'Payload terlalu besar'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
    body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
  }
  try{
    const response=await fetch(new URL('/v1/'+(scope==='admin'?'admin/':'')+'content/'+path+req.nextUrl.search,base),{
      method:req.method,headers:{...(scope==='admin'?{authorization}:{}),...(body?{'content-type':'application/json'}:{})},
      ...(body?{body:body as BodyInit}:{}),cache:'no-store',signal:AbortSignal.timeout(15000),
    });
    return new Response(await response.text(),{status:response.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
  }catch{return NextResponse.json({message:'Layanan belum merespons. Perubahan Anda belum dibuang; coba lagi.'},{status:503});}
}
