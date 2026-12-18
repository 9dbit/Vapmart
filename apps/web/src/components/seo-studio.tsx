'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useContentAdmin} from './content-admin-shell';
import {CatalogNotice} from './catalog-admin-shell';
import {ArticleBody} from './article-body';
import type {Article} from '@/lib/content-types';

type Job={generationChannel:'dot'|'api';providerId:string|null;dotDate:string|null;autoPublish:boolean;recurring:boolean;id:string;topicKey:string;topicTitle:string;targetWords:number|null;internalLinks:number|null;autoCover:boolean;generateAt:string;status:string;articleId:string|null;publishAt:string|null;approvedVersion:number|null;errorCode:string|null};
type ProviderId='openai'|'deepseek'|'qwen'|'unconfigured';
type Credential={label:string;visitUrl:string|null;model:string;hasKey:boolean;encryptionReady:boolean;credentialReadable:boolean;verified:boolean;version:number;verifiedAt:string|null};
type Provider=Credential&{brief:string;region:string;workspaceId:string;provider:ProviderId;availableModels:{id:string;name:string}[]};
type IndexItem={id:string;title:string;url:string;version:number;noindex:boolean;reviewed:boolean;publishedAt:string};
type Studio={providers:Provider[];provider:Provider;imageProvider:Credential;settings:{generationSource:'api'|'dot_mcp'|'hybrid';quotaMode:'shared'|'per_channel';apiProvider:Exclude<ProviderId,'unconfigured'>;dotBrief:string;dotBriefPublic:boolean;dotCoverRequired:boolean;nextApiGenerationAt:string|null;autoPublish:boolean;nextGenerationAt:string|null;enabled:boolean;articlesPerWeek:number;targetWords:number;internalLinks:number;autoCover:boolean;version:number};workerEnabled:boolean;providerConfigured:boolean;mode:'review'|'automatic';jobs:Job[];availableTopics:number;indexing:IndexItem[]};
type KeyAction='keep'|'replace'|'clear';
const stateLabels:Record<string,string>={planned:'Terjadwal',generating:'Membuat draft',review:'Perlu review',approved:'Disetujui',published:'Terbit',failed:'Perlu tindakan',cancelled:'Dibatalkan'};
const fmt=(iso:string|null)=>iso?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(iso))+' WIB':'–';
const providerLinks={openai:'https://platform.openai.com/',deepseek:'https://platform.deepseek.com/',qwen:'https://modelstudio.console.alibabacloud.com/'};
const providerNames={openai:'OpenAI',deepseek:'DeepSeek',qwen:'Qwen'};

function suggestedDate(jobs:Job[],frequency:number){
 const future=jobs.filter(j=>j.status==='approved'&&j.publishAt).map(j=>Date.parse(j.publishAt!)).filter(Number.isFinite);
 const latest=Math.max(Date.now(),...future);
 const day=86400000,offset=7*3600000;
 const next=Math.floor((latest+offset)/day)*day+Math.max(1,future.length?Math.floor(7/frequency):1)*day+9*3600000;
 return new Date(next).toISOString().slice(0,16);
}
function KeyFields({prefix,action,setAction,secret,setSecret}:{prefix:string;action:KeyAction;setAction:(value:KeyAction)=>void;secret:string;setSecret:(value:string)=>void}){
 return <>
  <label className="vc-wide">Pengaturan API key<select id={prefix+'-key-action'} aria-label={prefix==='va-provider'?'Pengaturan API key':'Pengaturan API key gambar'} value={action} onChange={e=>{setAction(e.target.value as KeyAction);setSecret('');}}><option value="keep">Pertahankan key tersimpan</option><option value="replace">Pasang / ganti API key</option><option value="clear">Hapus API key</option></select></label>
  {action==='replace'&&<label className="vc-wide">API key baru<input id={prefix+'-key'} aria-label={prefix==='va-provider'?'API key baru':'API key gambar baru'} type="password" autoComplete="new-password" spellCheck={false} required minLength={20} maxLength={512} value={secret} onChange={e=>setSecret(e.target.value)}/><small className="vc-muted">Masukkan key hanya untuk provider yang dipilih. Jangan kirim melalui chat atau screenshot.</small></label>}
 </>;
}
export function SeoStudio(){
 const {request}=useContentAdmin();
 const [data,setData]=useState<Studio|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [generationSource,setGenerationSource]=useState<'api'|'dot_mcp'|'hybrid'>('dot_mcp');
 const [dotCoverRequired,setDotCoverRequired]=useState(false);
 const [quotaMode,setQuotaMode]=useState<'shared'|'per_channel'>('shared'),[apiProvider,setApiProvider]=useState<Exclude<ProviderId,'unconfigured'>>('openai'),[dotBrief,setDotBrief]=useState(''),[dotBriefPublic,setDotBriefPublic]=useState(false);
 const [profileBrief,setProfileBrief]=useState(''),[region,setRegion]=useState('singapore'),[workspaceId,setWorkspaceId]=useState('');
 const [enabled,setEnabled]=useState(false),[frequency,setFrequency]=useState(3),[targetWords,setTargetWords]=useState(800),[internalLinks,setInternalLinks]=useState(3),[autoCover,setAutoCover]=useState(false),[autoPublish,setAutoPublish]=useState(false),[keywords,setKeywords]=useState(''),[startNow,setStartNow]=useState(false);
 const [provider,setProvider]=useState<ProviderId>('unconfigured'),[model,setModel]=useState(''),[keyAction,setKeyAction]=useState<KeyAction>('keep'),[apiKey,setApiKey]=useState('');
 const [imageModel,setImageModel]=useState(''),[imageKeyAction,setImageKeyAction]=useState<KeyAction>('keep'),[imageKey,setImageKey]=useState('');
 const [selected,setSelected]=useState<Job|null>(null),[article,setArticle]=useState<Article|null>(null),[date,setDate]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [indexingOpen,setIndexingOpen]=useState<boolean|null>(null);
 function apply(next:Studio){
  if(!Array.isArray(next.providers)||!next.imageProvider||!next.provider.availableModels||!Array.isArray(next.indexing))throw Error('Backend SEO belum sinkron dengan versi dashboard. Muat ulang setelah deployment selesai.');
  setData(next);setGenerationSource(next.settings.generationSource??'api');setEnabled(next.settings.enabled);setFrequency(next.settings.articlesPerWeek);setTargetWords(next.settings.targetWords);setInternalLinks(next.settings.internalLinks);setAutoCover(next.settings.autoCover);setAutoPublish(next.settings.autoPublish??false);
  setQuotaMode(next.settings.quotaMode);setApiProvider(next.settings.apiProvider);setDotBrief(next.settings.dotBrief);setDotBriefPublic(next.settings.dotBriefPublic);setDotCoverRequired(next.settings.dotCoverRequired);
  editProfile(next.providers.find(p=>p.provider===provider)??next.provider);
  setImageModel(next.imageProvider.model);setImageKeyAction('keep');setImageKey('');
 }
 function editProfile(p:Provider){setProvider(p.provider);setModel(p.model);setProfileBrief(p.brief);setRegion(p.region);setWorkspaceId(p.workspaceId);setKeyAction('keep');setApiKey('');}
 async function checkIndexing(){
  try{const r=await fetch('/robots.txt',{cache:'no-store'});if(!r.ok){setIndexingOpen(null);return;}const body=await r.text();setIndexingOpen(body.includes('Allow: /berita/')&&body.includes('Sitemap: https://vapmart.id/sitemap.xml'));}catch{setIndexingOpen(null);}
 }
 useEffect(()=>{let live=true;request<Studio>('seo-studio').then(x=>{if(live)apply(x)}).catch(e=>{if(live)setError((e as Error).message)});void checkIndexing();return()=>{live=false};},[]);
 // Poll only job/indexing summaries; do not replace unsaved form settings or credential state.
 useEffect(()=>{
  if(busy||!data)return;
  let live=true;
  const timer=setInterval(()=>{if(document.visibilityState==='visible')request<Studio>('seo-studio').then(next=>{if(live&&Array.isArray(next.indexing))setData(current=>current?{...current,jobs:next.jobs,indexing:next.indexing}:current);}).catch(()=>{});},30000);
  return()=>{live=false;clearInterval(timer);};
 },[busy,!!data]);
 async function perform(action:()=>Promise<Studio>,success:string|((next:Studio)=>string)){
  setBusy(true);setError('');setMessage('');
  try{const next=await action();apply(next);setMessage(typeof success==='function'?success(next):success);setSelected(null);setArticle(null);setConfirmed(false);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);setApiKey('');setImageKey('');}
 }
 async function review(job:Job){
  if(!job.articleId)return;
  setSelected(job);setArticle(null);setConfirmed(false);setDate(suggestedDate(data?.jobs??[],data?.settings.articlesPerWeek??3));setBusy(true);setError('');
  try{setArticle(await request<Article>('articles/'+job.articleId));}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const selectedProvider=data?.providers.find(p=>p.provider===provider)??data?.provider;
 const keywordList=keywords.split('\n').map(t=>t.trim()).filter(Boolean);
 const newUrls=data?.indexing.filter(item=>!item.reviewed&&!item.noindex)??[];
 const pendingIndexing=data?.indexing.filter(item=>!item.reviewed).length??0;
 async function copyUrls(urls:string[]){
  setError('');
  try{await navigator.clipboard.writeText(urls.join('\n'));setMessage('URL disalin. Periksa melalui URL Inspection di Search Console.');}catch{setError('Clipboard tidak tersedia. Salin URL langsung dari daftar.');}
 }
 return <div className="va-seo-studio">
  <div className="vc-toolbar"><div><h2>SEO Studio</h2><p className="vc-muted">Artikel edukasi umum dengan pilihan publikasi otomatis atau review admin.</p></div><Link href="/admin/articles" className="vc-button">Daftar artikel</Link></div>
  <CatalogNotice error={error}/>{message&&<p role="status" className="vc-panel">{message}</p>}
  {!data?<section className="vc-panel"><p role="status">Memuat konfigurasi SEO Studio…</p><button disabled={busy} onClick={()=>perform(()=>request('seo-studio'),'Data diperbarui.')}>Muat ulang</button></section>:<>
  <section className="vc-panel"><div className="va-article-panel-heading"><h2>Konfigurasi auto post</h2><span className="vc-muted">{data.settings.autoPublish?'Terbit otomatis':'Review & Approve'}</span></div>
   <div className="va-studio-status"><span>Worker: {data.workerEnabled?'Aktif':'Belum diaktifkan pada server'}</span><span>Text: {data.settings.generationSource==='dot_mcp'?'dot melalui MCP':data.settings.generationSource==='hybrid'?'dot + '+data.provider.label:data.provider.verified?data.provider.label+' / '+data.provider.model:'Belum terverifikasi'}</span><span>Image: {data.settings.generationSource==='dot_mcp'?(data.settings.dotCoverRequired?'Cover orisinal dot':'Cover opsional dot'):data.imageProvider.verified?data.imageProvider.model:'Belum terverifikasi'}</span></div>
   <p className="vc-muted">Mode otomatis menerbitkan artikel edukasi umum yang lolos pemeriksaan isi tanpa approval per artikel. Kuota bersama membatasi total satu artikel per hari. Kuota per jalur mengizinkan satu artikel dot dan satu artikel API per hari. Setelah antrean habis, topik baru dibuat otomatis. Jadwal rutin pukul 09.00 WIB; jadwal tertinggal tidak ditumpuk.</p>
   {data.settings.enabled&&data.settings.generationSource!=='dot_mcp'&&!data.provider.verified&&<p role="status">Menunggu API key dan model teks yang terverifikasi. Jalur API belum berjalan. Dalam mode gabungan, dot tetap dapat berjalan jika brief dan kuotanya siap.</p>}
   {data.settings.generationSource==='hybrid'&&data.settings.quotaMode==='per_channel'&&<p className="vc-muted">Slot API berikutnya: {fmt(data.settings.nextApiGenerationAt)}</p>}
   {data.settings.dotBrief&&!data.settings.dotBriefPublic&&data.settings.generationSource!=='api'&&<p role="status">Jalur dot dijeda: brief khusus belum dibagikan.</p>}
   {data.settings.autoPublish&&data.settings.nextGenerationAt&&<p className="vc-muted">Slot berikutnya: {fmt(data.settings.nextGenerationAt)}. Jika slot sudah lewat, satu artikel diproses saat provider dan kuota siap.</p>}
   <form className="vc-grid" onSubmit={e=>{e.preventDefault();void perform(()=>request('seo-studio/settings',{generationSource,quotaMode,apiProvider,dotBrief,dotBriefPublic,dotCoverRequired,enabled,articlesPerWeek:frequency,targetWords,internalLinks,autoCover,autoPublish,expectedVersion:data.settings.version},'PATCH'),'Konfigurasi tersimpan.');}}>
    <label>Otomatisasi<select id="va-studio-enabled" aria-label="Otomatisasi" value={enabled?'on':'off'} onChange={e=>setEnabled(e.target.value==='on')}><option value="off">OFF / jeda worker</option><option value="on">ON / jalankan otomatisasi</option></select></label>
    <label>Sumber artikel<select aria-label="Sumber artikel" value={generationSource} onChange={e=>setGenerationSource(e.target.value as 'api'|'dot_mcp'|'hybrid')}><option value="dot_mcp">dot melalui MCP — tanpa API key AI</option><option value="api">Provider API saja</option><option value="hybrid">dot MCP + API</option></select></label>
    {generationSource!=='dot_mcp'&&<label>API yang digunakan<select aria-label="API yang digunakan" value={apiProvider} onChange={e=>setApiProvider(e.target.value as Exclude<ProviderId,'unconfigured'>)}>{Object.entries(providerNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select><small className="vc-muted">Memakai key, model dan brief profil yang dipilih di bawah.</small></label>}
    {generationSource==='hybrid'&&<label>Pembagian kuota<select aria-label="Pembagian kuota" value={quotaMode} onChange={e=>setQuotaMode(e.target.value as 'shared'|'per_channel')}><option value="shared">Total bersama — dot dan API bergantian</option><option value="per_channel">Kuota masing-masing — dot dan API berjalan sendiri</option></select><small className="vc-muted">{quotaMode==='shared'?`Total maksimal ${frequency} artikel/minggu. Giliran berganti per hari WIB; jika API belum siap, dot mengambil giliran.`:`Maksimal ${frequency} artikel dot + ${frequency} artikel API per minggu.`}</small></label>}
    <label>Mode publikasi<select aria-label="Mode publikasi" value={autoPublish?'automatic':'review'} onChange={e=>setAutoPublish(e.target.value==='automatic')}><option value="review">Review admin per artikel</option><option value="automatic">Terbit otomatis — artikel umum</option></select></label>
    <label>Artikel per minggu<select id="va-studio-frequency" aria-label="Artikel per minggu" value={frequency} onChange={e=>setFrequency(Number(e.target.value))}>{[1,3,5,7].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <label>Target jumlah kata<select id="va-studio-words" aria-label="Target jumlah kata" value={targetWords} onChange={e=>setTargetWords(Number(e.target.value))}>{[500,800,1000,1500].map(n=><option key={n} value={n}>{n.toLocaleString('id-ID')} kata</option>)}</select></label>
    <label>Auto internal linking<select id="va-studio-links" aria-label="Auto internal linking" value={internalLinks} onChange={e=>setInternalLinks(Number(e.target.value))}><option value={0}>OFF</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>Maksimal {n} bacaan terkait</option>)}</select></label>
    <label className="vc-wide">Brief khusus dot<textarea aria-label="Brief khusus dot" maxLength={3000} rows={5} value={dotBrief} onChange={e=>setDotBrief(e.target.value)} placeholder="Contoh: Untuk pembaca pemula, bahas privasi akun dengan bahasa santai dan langkah yang mudah diikuti."/><small className="vc-muted">{dotBrief.length}/3.000 karakter. Kosongkan untuk memakai arahan literasi digital umum.</small></label>
    <label className="va-studio-confirm vc-wide"><input type="checkbox" checked={dotBriefPublic} onChange={e=>setDotBriefPublic(e.target.checked)}/> Bagikan brief ini ke dot melalui endpoint editorial publik.</label>
    <p className="vc-muted vc-wide">Brief dot yang dibagikan dapat dibaca publik. Isi hanya arahan editorial. Brief yang terisi tetapi belum dibagikan menjeda jalur dot; brief API tetap privat dan hanya dikirim ke provider pilihan.</p>
    <label className="va-studio-confirm vc-wide"><input type="checkbox" checked={dotCoverRequired} onChange={e=>setDotCoverRequired(e.target.checked)}/> Wajibkan cover orisinal dot sebelum artikel diterbitkan.</label>
    <p className="vc-muted vc-wide">Dot membuat gambar sesuai pembahasan melalui ChatGPT, tanpa API key gambar. Gunakan brief dot untuk mengatur gaya, komposisi dan tipografi. Jika gambar belum siap, edisi menunggu.</p>
    <label className="vc-wide">Cover API<select id="va-studio-cover" aria-label="Cover AI" disabled={generationSource==='dot_mcp'} value={autoCover?'on':'off'} onChange={e=>setAutoCover(e.target.value==='on')}><option value="off">OFF / upload manual</option><option value="on">ON / satu cover per artikel</option></select><small className="vc-muted">Cover otomatis hanya untuk jalur API. Aktifkan setelah image provider terverifikasi. Tautan otomatis hanya menuju artikel edukasi terbit yang relevan.</small></label>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy}>Simpan konfigurasi</button><button type="button" disabled={busy} onClick={()=>{void perform(()=>request('seo-studio'),'Data diperbarui.');void checkIndexing();}}>Refresh</button></div>
   </form>
  </section>
  {data.settings.generationSource!=='api'&&<section className="vc-panel" aria-label="dot MCP"><h2>dot melalui MCP</h2><p>Artikel ditulis oleh dot dan dikirim melalui koneksi MCP GitHub–Railway. Tidak membutuhkan API key model AI. Artikel yang diterima akan mengikuti mode publikasi dan kuota tersimpan.</p><p>Pengiriman membutuhkan beberapa menit. Jadwal dot dikelola di ChatGPT; OFF pada dashboard menghentikan penerimaan dan publikasi. Riwayat artikel tetap dapat diperiksa di kalender.</p></section>}
  {selectedProvider&&<section className="vc-panel" aria-label="AI Provider">
   <div className="va-article-panel-heading"><h2>Profil API &amp; brief</h2><span className="vc-muted">{selectedProvider.verified?'Koneksi dan model terverifikasi':'Belum terverifikasi'}</span></div>
   <p className="vc-muted">Key, model dan brief disimpan terpisah untuk setiap provider. Simpan sebelum berpindah profil. Mengedit profil di sini tidak mengganti API yang sedang digunakan. Pilih jalur aktif di Konfigurasi auto post.</p>
   <div className="va-studio-status"><span>{selectedProvider.label}</span><span>Enkripsi: {selectedProvider.encryptionReady?'Siap':'Perlu kunci server Railway'}</span><span>API key: {selectedProvider.hasKey?(selectedProvider.credentialReadable?'Tersimpan':'Tidak dapat dibuka'):'Belum dipasang'}</span>{provider!=='unconfigured'&&<a className="vc-button" href={providerLinks[provider]} target="_blank" rel="noopener noreferrer">Visit {providerNames[provider]} ↗</a>}</div>
   <form className="vc-grid" autoComplete="off" onSubmit={e=>{e.preventDefault();if(provider==='unconfigured')return;if(keyAction==='clear'&&!window.confirm('Hapus API key profil ini?'))return;void perform(()=>request('seo-studio/provider',{provider,model:model.trim(),brief:profileBrief,region,workspaceId:workspaceId.trim(),keyAction,...(keyAction==='replace'?{apiKey}:{}),expectedVersion:selectedProvider.version},'PATCH'),'Profil dan brief tersimpan. Perubahan koneksi atau model memerlukan uji koneksi.');}}>
    <label className="vc-wide">Profil provider<select id="va-text-provider" aria-label="Profil provider" value={provider} disabled={busy} onChange={e=>{const p=data.providers.find(p=>p.provider===e.target.value);if(p)editProfile(p);}}><option value="unconfigured" disabled>Pilih provider</option>{Object.entries(providerNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label className="vc-wide">Brief khusus {provider!=='unconfigured'?providerNames[provider]:'provider'}<textarea aria-label="Brief khusus provider" maxLength={3000} rows={5} value={profileBrief} onChange={e=>setProfileBrief(e.target.value)} placeholder="Tentukan pembaca, fokus topik, gaya bahasa, contoh, dan hal yang perlu dihindari."/><small className="vc-muted">{profileBrief.length}/3.000 karakter. Berlaku hanya untuk profil ini; tetap dalam cakupan literasi digital umum.</small></label>
    {provider==='qwen'&&<><label>Region Qwen<select aria-label="Region Qwen" value={region} onChange={e=>setRegion(e.target.value)}><option value="singapore">Singapore</option><option value="beijing">China (Beijing)</option><option value="virginia">US (Virginia)</option></select></label><label>Workspace ID Qwen<input aria-label="Workspace ID Qwen" maxLength={64} value={workspaceId} onChange={e=>setWorkspaceId(e.target.value)} placeholder="Opsional untuk endpoint lama"/><small className="vc-muted">Gunakan region dan workspace yang sesuai dengan API key Alibaba Cloud Model Studio.</small></label></>}
    <label className="vc-wide">Model AI<input id="va-provider-model" aria-label="Model AI" autoComplete="off" maxLength={120} list="va-provider-models" value={model} onChange={e=>setModel(e.target.value)} placeholder="Kosongkan untuk deteksi daftar model"/><datalist id="va-provider-models">{selectedProvider.availableModels.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</datalist></label>
    {selectedProvider.availableModels.length>0&&<label className="vc-wide">Model terdeteksi<select aria-label="Model terdeteksi" value={selectedProvider.availableModels.some(m=>m.id===model)?model:''} onChange={e=>setModel(e.target.value)}><option value="">Pilih dari hasil deteksi</option>{selectedProvider.availableModels.map(m=><option key={m.id} value={m.id}>{m.name===m.id?m.id:m.name+' ('+m.id+')'}</option>)}</select></label>}
    <KeyFields prefix="va-provider" action={keyAction} setAction={setKeyAction} secret={apiKey} setSecret={setApiKey}/>
    <div className="vc-actions vc-wide"><button className="vc-primary" type="submit" disabled={busy||provider==='unconfigured'||(keyAction==='replace'&&(!selectedProvider.encryptionReady||!apiKey))}>Simpan profil &amp; brief</button><button type="button" disabled={busy||provider==='unconfigured'||!selectedProvider.credentialReadable||model.trim()!==selectedProvider.model||region!==selectedProvider.region||workspaceId.trim()!==selectedProvider.workspaceId||keyAction!=='keep'} onClick={()=>perform(()=>request('seo-studio/provider/verify',{provider,expectedVersion:selectedProvider.version}),next=>next.providers.find(p=>p.provider===provider)?.verified?'Koneksi dan model terverifikasi. Generasi berjalan jika jalur API diaktifkan.':'Provider terhubung. Pilih model terdeteksi, simpan, lalu uji kembali.')}>Uji koneksi</button></div>
   </form>
   {selectedProvider.verifiedAt&&<p className="vc-muted">Verifikasi terakhir: {fmt(selectedProvider.verifiedAt)}. Uji koneksi membaca daftar model; hasil generasi tetap diperiksa saat artikel dibuat.</p>}
  </section>}
  <section className="vc-panel" aria-label="AI Image Provider">
   <div className="va-article-panel-heading"><h2>AI Image Provider</h2><span className="vc-muted">{data.imageProvider.verified?'Model terverifikasi':'Belum terverifikasi'}</span></div>
   <div className="va-studio-status"><span>{data.imageProvider.label}{data.imageProvider.model?' · '+data.imageProvider.model:''}</span><span>API key: {data.imageProvider.hasKey?(data.imageProvider.credentialReadable?'Tersimpan':'Tidak dapat dibuka'):'Belum dipasang'}</span>{data.imageProvider.visitUrl&&<a className="vc-button" href={data.imageProvider.visitUrl} target="_blank" rel="noopener noreferrer">Visit {data.imageProvider.label} ↗</a>}</div>
   <p className="vc-muted">Image provider menggunakan key terpisah dari provider teks. Saat ini satu cover landscape per artikel, dioptimalkan ke WebP. DeepSeek digunakan untuk teks, bukan output gambar.</p>
   <form className="vc-grid" autoComplete="off" onSubmit={e=>{e.preventDefault();if(imageKeyAction==='clear'&&!window.confirm('Hapus key gambar tersimpan?'))return;void perform(()=>request('seo-studio/image-provider',{model:imageModel.trim(),keyAction:imageKeyAction,...(imageKeyAction==='replace'?{apiKey:imageKey}:{}),expectedVersion:data.imageProvider.version},'PATCH'),'Konfigurasi gambar tersimpan. Uji koneksi sebelum membuat cover.');}}>
    <label className="vc-wide">Model gambar<input id="va-image-model" aria-label="Model gambar" autoComplete="off" maxLength={120} value={imageModel} onChange={e=>setImageModel(e.target.value)} placeholder="ID model GPT Image yang tersedia"/></label>
    <KeyFields prefix="va-image" action={imageKeyAction} setAction={setImageKeyAction} secret={imageKey} setSecret={setImageKey}/>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy||(imageKeyAction==='replace'&&(!data.imageProvider.encryptionReady||!imageKey))}>Simpan image provider</button><button type="button" disabled={busy||!data.imageProvider.credentialReadable||!data.imageProvider.model||imageModel.trim()!==data.imageProvider.model||imageKeyAction!=='keep'} onClick={()=>perform(()=>request('seo-studio/image-provider/verify',{expectedVersion:data.imageProvider.version}),'Akses model gambar terverifikasi. Uji generasi akan dilakukan oleh job cover pertama.')}>Uji model gambar</button></div>
   </form>
  </section>
  <section className="vc-panel" aria-label="Keyword dan kalender">
   <div className="va-article-panel-heading"><h2>Keyword queue &amp; calendar</h2></div>
   <p className="vc-muted">Masukkan satu keyword edukasi digital nonpromosi per baris. Maksimal 30 per batch. Jadwal baru mengikuti frekuensi tersimpan dan menghindari keyword duplikat. Keyword tidak dikirim ke provider sampai worker aktif.</p>
   <form className="vc-grid" onSubmit={e=>{e.preventDefault();if(!keywordList.length||keywordList.length>30)return;void perform(async()=>{const next=await request<Studio>('seo-studio/plan',{keywords:keywordList,startNow});setKeywords('');setStartNow(false);return next;},'Kalender keyword berhasil disiapkan.');}}>
    <label className="vc-wide">Daftar keyword<textarea id="va-studio-keywords" aria-label="Daftar keyword" rows={5} value={keywords} maxLength={3650} onChange={e=>setKeywords(e.target.value)} placeholder={'privasi akun digital\ncadangan data pribadi\nkeamanan internet'}/><small className="vc-muted">{keywordList.length}/30 keyword</small></label>
    <label className="va-studio-confirm vc-wide"><input type="checkbox" checked={startNow} onChange={e=>setStartNow(e.target.checked)}/> Mulai keyword pertama segera setelah worker, provider, dan kuota siap (mengikuti mode publikasi tersimpan).</label>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy||keywordList.length===0||keywordList.length>30}>Jadwalkan keyword</button><button type="button" disabled={busy} onClick={()=>perform(()=>request('seo-studio/plan',{}),'Kalender topik berhasil disiapkan.')}>Buat kalender contoh</button></div>
   </form>
   {data.jobs.length===0?<p>Belum ada jadwal. Buat kalender untuk memulai.</p>:<div className="va-studio-jobs">{data.jobs.map(job=><article key={job.id} className="va-studio-job">
     <div><small className="va-article-state">{job.autoPublish&&job.status==='approved'?'Siap terbit otomatis':stateLabels[job.status]||job.status}</small><h3>{job.topicTitle}</h3><small>{job.generationChannel==='dot'?'Ditulis dot · dikirim melalui MCP':job.providerId?'API · '+job.providerId:'Antrean topik'}</small><p>Generate: {fmt(job.generateAt)}{job.publishAt&&(' · Publish: '+fmt(job.publishAt))}</p><small>{job.targetWords??800} kata · Maks. {job.internalLinks??3} tautan · {job.autoCover?(job.generationChannel==='dot'?'Cover orisinal dot':'Cover API'):'Cover manual'}</small>{job.errorCode&&<p className="vc-muted">Perlu diperiksa: {job.errorCode}</p>}</div>
     <div className="vc-actions">
      {job.articleId&&<Link className="vc-button" href={'/admin/articles/'+job.articleId}>Edit artikel</Link>}
      {job.status==='review'&&<button className="vc-primary" disabled={busy} onClick={()=>review(job)}>Review &amp; jadwalkan</button>}
      {job.status==='failed'&&!job.articleId&&<button disabled={busy} onClick={()=>perform(()=>request('seo-studio/jobs/'+job.id+'/retry',{}),'Generasi dijadwalkan ulang.')}>Coba lagi</button>}
      {!['published','cancelled'].includes(job.status)&&<button disabled={busy} onClick={()=>{if(window.confirm('Batalkan jadwal? Artikel draft tidak akan dihapus.'))void perform(()=>request('seo-studio/jobs/'+job.id+'/cancel',{}),'Jadwal dibatalkan.');}}>Batalkan</button>}
     </div>
    </article>)}</div>}
  </section>
  {selected&&article&&<section className="vc-panel" aria-label="Review artikel terjadwal">
   <div className="va-article-panel-heading"><h2>Review sebelum publikasi</h2><span>Versi {article.version}</span></div>
   <p className="vc-muted">Periksa seluruh isi, gambar, akurasi fakta, hak penggunaan, relevansi dan metadata. Perubahan setelah persetujuan memerlukan review ulang.</p>
   <h3>{article.title}</h3><p>{article.excerpt}</p>{article.coverUrl&&<img className="va-studio-cover-preview" src={article.coverUrl} alt={article.coverAlt} width={1200} height={800}/>}
   <p>Jumlah kata: {article.blocks.filter(b=>b.type!=='heading').map(b=>b.text).join(' ').trim().split(/\s+/).length}</p>
   <p>Meta title: {article.seo?.title||article.title}</p><p>Meta description: {article.seo?.description||article.excerpt}</p><p>Indexing: {article.seo?.noindex?'Noindex':'Ikuti pengaturan global'}</p><ArticleBody blocks={article.blocks}/>
   <form className="vc-grid" onSubmit={e=>{e.preventDefault();if(!confirmed||!date)return;const at=new Date(date+':00+07:00');if(!Number.isFinite(at.getTime())){setError('Tanggal tidak valid');return;}void perform(()=>request('seo-studio/jobs/'+selected.id+'/approve',{expectedVersion:article.version,publishAt:at.toISOString()}),'Versi artikel disetujui dan dijadwalkan.');}}>
    <label className="vc-wide">Jadwal publikasi (WIB)<input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="va-studio-confirm vc-wide"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Saya telah meninjau seluruh isi dan menyetujui publikasi versi ini.</label>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy||!confirmed||!date}>Setujui jadwal</button><button type="button" onClick={()=>{setSelected(null);setArticle(null);setConfirmed(false);}}>Tutup review</button></div>
   </form>
  </section>}
  <section className="vc-panel" aria-label="Indexing notification">
   <div className="va-article-panel-heading"><h2>Google Search Console</h2><span className="va-article-state" aria-live="polite">{pendingIndexing} URL perlu diperiksa</span></div>
   <div className="va-studio-status"><span>Robots berita: {indexingOpen===true?'Terbuka':indexingOpen===false?'OFF':'Belum terverifikasi'}</span><a className="vc-button" href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Buka Search Console ↗</a><a className="vc-button" href="/sitemap.xml" target="_blank" rel="noopener noreferrer">Sitemap ↗</a></div>
   <p className="vc-muted">Artikel otomatis yang terbit masuk sitemap dan dapat ditemukan Google tanpa pengajuan per artikel. Daftar menampilkan hingga 100 artikel terbaru. URL Inspection tersedia untuk pemeriksaan; status diperiksa bukan bukti Google sudah mengindeks.</p>
   {indexingOpen!==true&&<p className="vc-muted">Indexing global belum terbuka atau belum terverifikasi. Jangan ajukan URL sampai robots dan sitemap siap.</p>}
   <div className="vc-actions"><button disabled={busy||!newUrls.length||indexingOpen!==true} onClick={()=>copyUrls(newUrls.map(a=>a.url))}>Salin URL baru</button><button disabled={busy} onClick={()=>{void perform(()=>request('seo-studio'),'Daftar URL diperbarui.');void checkIndexing();}}>Refresh URL</button></div>
   {data.indexing.length===0?<p>Belum ada artikel terbit untuk diperiksa.</p>:<div className="va-studio-jobs">{data.indexing.map(item=><article className="va-studio-job" key={item.id}>
    <div><small className="va-article-state">{item.noindex?'Noindex':item.reviewed?'Diperiksa':indexingOpen===true?'Perlu diperiksa':'Menunggu indexing'}</small><h3>{item.title}</h3><a className="va-studio-url" href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a><p>Terbit {fmt(item.publishedAt)}</p></div>
    <div className="vc-actions"><button onClick={()=>copyUrls([item.url])}>Salin URL</button>{item.noindex?<Link className="vc-button" href={'/admin/articles/'+item.id}>Review metadata</Link>:!item.reviewed&&<button disabled={busy||indexingOpen!==true} onClick={()=>{if(window.confirm('Tandai sudah diperiksa di Search Console? Ini bukan konfirmasi Google sudah mengindeks.'))void perform(()=>request('seo-studio/indexing/'+item.id+'/review',{expectedVersion:item.version}),'Pemeriksaan URL dicatat.');}}>Tandai diperiksa</button>}</div>
   </article>)}</div>}
  </section>
  </>}
 </div>;
}
