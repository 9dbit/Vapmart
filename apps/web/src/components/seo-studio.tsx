'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useContentAdmin} from './content-admin-shell';
import {CatalogNotice} from './catalog-admin-shell';
import {ArticleBody} from './article-body';
import type {Article} from '@/lib/content-types';

type Job={id:string;topicKey:string;topicTitle:string;generateAt:string;status:string;articleId:string|null;publishAt:string|null;approvedVersion:number|null;errorCode:string|null};
type Provider={provider:'openai';model:string;hasKey:boolean;encryptionReady:boolean;credentialReadable:boolean;verified:boolean;version:number;verifiedAt:string|null;source:'railway-backend-runtime'};
type Studio={provider:Provider;settings:{enabled:boolean;articlesPerWeek:number;version:number};workerEnabled:boolean;providerConfigured:boolean;mode:'review';jobs:Job[];availableTopics:number};
const stateLabels:Record<string,string>={planned:'Terjadwal',generating:'Membuat draft',review:'Perlu review',approved:'Disetujui',published:'Terbit',failed:'Perlu tindakan',cancelled:'Dibatalkan'};
const fmt=(iso:string|null)=>iso?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(iso))+' WIB':'–';

export function SeoStudio(){
 const {request}=useContentAdmin();
 const [data,setData]=useState<Studio|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [enabled,setEnabled]=useState(false),[frequency,setFrequency]=useState(3);
 const [model,setModel]=useState(''),[keyAction,setKeyAction]=useState<'keep'|'replace'|'clear'>('keep'),[apiKey,setApiKey]=useState('');
 const [selected,setSelected]=useState<Job|null>(null),[article,setArticle]=useState<Article|null>(null),[date,setDate]=useState(''),[confirmed,setConfirmed]=useState(false);
 function apply(next:Studio){setData(next);setEnabled(next.settings.enabled);setFrequency(next.settings.articlesPerWeek);setModel(next.provider.model);setKeyAction('keep');setApiKey('');}
 useEffect(()=>{let live=true;request<Studio>('seo-studio').then(x=>{if(live)apply(x)}).catch(e=>{if(live)setError((e as Error).message)});return()=>{live=false};},[]);
 async function perform(action:()=>Promise<Studio>,success:string){
  setBusy(true);setError('');setMessage('');
  try{apply(await action());setMessage(success);setSelected(null);setArticle(null);setConfirmed(false);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);setApiKey('');}
 }
 async function review(job:Job){
  if(!job.articleId)return;
  setSelected(job);setArticle(null);setConfirmed(false);setDate('');setBusy(true);setError('');
  try{setArticle(await request<Article>('articles/'+job.articleId));}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="va-seo-studio">
  <div className="vc-toolbar"><div><h2>SEO Studio</h2><p className="vc-muted">Kalender editorial, draft AI, dan publikasi terjadwal dengan persetujuan admin.</p></div><Link href="/admin/articles" className="vc-button">Daftar artikel</Link></div>
  <CatalogNotice error={error}/>{message&&<p role="status" className="vc-panel">{message}</p>}
  {!data?<section className="vc-panel"><p role="status">Memuat konfigurasi SEO Studio…</p><button disabled={busy} onClick={()=>perform(()=>request('seo-studio'),'Data diperbarui.')}>Muat ulang</button></section>:<>
  <section className="vc-panel"><div className="va-article-panel-heading"><h2>Konfigurasi</h2><span className="vc-muted">Review &amp; Approve</span></div>
   <div className="va-studio-status"><span>Worker: {data.workerEnabled?'Aktif':'Belum diaktifkan pada server'}</span><span>AI Provider: {data.providerConfigured?'Konfigurasi tersedia':'Belum dikonfigurasi'}</span><span>Topik: {data.availableTopics} kurasi edukasi digital</span></div>
   <p className="vc-muted">Worker memerlukan aktivasi server dan pengaturan di bawah. Draft AI tidak otomatis disetujui. Artikel baru menggunakan noindex; ubah melalui editor jika layak diindeks. Jadwal yang terlambat lebih dari 24 jam perlu disetujui ulang. Pengaturan indexing global tidak berubah.</p>
   <form className="vc-grid" onSubmit={e=>{e.preventDefault();void perform(()=>request('seo-studio/settings',{enabled,articlesPerWeek:frequency,expectedVersion:data.settings.version},'PATCH'),'Konfigurasi tersimpan.');}}>
    <label>Otomatisasi<select id="va-studio-enabled" aria-label="Otomatisasi" value={enabled?'on':'off'} onChange={e=>setEnabled(e.target.value==='on')}><option value="off">OFF / jeda worker</option><option value="on">ON / jalankan jadwal disetujui</option></select></label>
    <label>Artikel per minggu<select id="va-studio-frequency" aria-label="Artikel per minggu" value={frequency} onChange={e=>setFrequency(Number(e.target.value))}>{[1,3,5,7].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy}>Simpan konfigurasi</button><button type="button" disabled={busy} onClick={()=>perform(()=>request('seo-studio'),'Data diperbarui.')}>Refresh</button></div>
   </form>
  </section>
  <section className="vc-panel" aria-label="AI Provider">
   <div className="va-article-panel-heading"><h2>AI Provider</h2><span className="vc-muted">{data.provider.verified?'Model terverifikasi':'Belum terverifikasi'}</span></div>
   <div className="va-studio-status"><span>OpenAI API</span><span>Enkripsi: {data.provider.encryptionReady?'Siap':'Perlu kunci server Railway'}</span><span>API key: {data.provider.hasKey?(data.provider.credentialReadable?'Tersimpan':'Tidak dapat dibuka'):'Belum dipasang'}</span></div>
   <p className="vc-muted">Konfigurasi disimpan terenkripsi pada database backend Railway. Worker membaca perubahan versi langsung tanpa redeploy. Key tidak ditampilkan lagi. Uji akses model setelah setiap perubahan.</p>
   <form className="vc-grid" autoComplete="off" onSubmit={e=>{e.preventDefault();if(keyAction==='clear'&&!window.confirm('Hapus API key tersimpan? Generasi baru akan berhenti.'))return;void perform(()=>request('seo-studio/provider',{model:model.trim(),keyAction,...(keyAction==='replace'?{apiKey}:{}),expectedVersion:data.provider.version},'PATCH'),'Konfigurasi provider tersimpan. Uji koneksi sebelum menjalankan generasi.');}}>
    <label className="vc-wide">Model AI<input id="va-provider-model" aria-label="Model AI" autoComplete="off" required maxLength={120} value={model} onChange={e=>setModel(e.target.value)} placeholder="ID model yang tersedia pada project AI"/></label>
    <label className="vc-wide">Pengaturan API key<select id="va-provider-key-action" aria-label="Pengaturan API key" value={keyAction} onChange={e=>{setKeyAction(e.target.value as typeof keyAction);setApiKey('');}}><option value="keep">Pertahankan key tersimpan</option><option value="replace">Pasang / ganti API key</option><option value="clear">Hapus API key</option></select></label>
    {keyAction==='replace'&&<label className="vc-wide">API key baru<input id="va-provider-key" aria-label="API key baru" type="password" autoComplete="new-password" spellCheck={false} required minLength={20} maxLength={512} value={apiKey} onChange={e=>setApiKey(e.target.value)}/><small className="vc-muted">Masukkan langsung di dashboard; jangan kirim melalui chat atau screenshot.</small></label>}
    <div className="vc-actions vc-wide"><button className="vc-primary" type="submit" disabled={busy||!model.trim()||(keyAction==='replace'&&(!data.provider.encryptionReady||!apiKey))}>Simpan provider</button><button type="button" disabled={busy||!data.provider.credentialReadable||!data.provider.model||model.trim()!==data.provider.model||keyAction!=='keep'} onClick={()=>perform(()=>request('seo-studio/provider/verify',{expectedVersion:data.provider.version}),'Akses model berhasil diverifikasi. Worker menggunakan konfigurasi ini.')}>Uji koneksi</button></div>
   </form>
   {data.provider.verifiedAt&&<p className="vc-muted">Verifikasi terakhir: {fmt(data.provider.verifiedAt)}</p>}
  </section>
  <section className="vc-panel">
   <div className="va-article-panel-heading"><h2>Content calendar</h2><button disabled={busy||data.jobs.length>=data.availableTopics} className="vc-primary" onClick={()=>perform(()=>request('seo-studio/plan',{}),'Kalender topik berhasil disiapkan.')}>Buat kalender</button></div>
   <p className="vc-muted">Topik netral tersedia untuk satu siklus awal. Kalender dibuat pada pukul 09.00 WIB; persetujuan publikasi menentukan waktu tayang yang sebenarnya.</p>
   {data.jobs.length===0?<p>Belum ada jadwal. Buat kalender untuk memulai.</p>:<div className="va-studio-jobs">{data.jobs.map(job=><article key={job.id} className="va-studio-job">
     <div><small className="va-article-state">{stateLabels[job.status]||job.status}</small><h3>{job.topicTitle}</h3><p>Generate: {fmt(job.generateAt)}{job.publishAt&&(' · Publish: '+fmt(job.publishAt))}</p>{job.errorCode&&<small className="vc-muted">Perlu diperiksa: {job.errorCode}</small>}</div>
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
   <p className="vc-muted">Periksa seluruh isi, akurasi fakta, hak penggunaan, relevansi dan metadata. Jika ada perubahan setelah disetujui, jadwal memerlukan persetujuan ulang.</p>
   <h3>{article.title}</h3><p>{article.excerpt}</p><p>Meta title: {article.seo?.title||article.title}</p><p>Meta description: {article.seo?.description||article.excerpt}</p><p>Indexing: {article.seo?.noindex?'Noindex':'Ikuti pengaturan global'}</p><ArticleBody blocks={article.blocks}/>
   <form className="vc-grid" onSubmit={e=>{e.preventDefault();if(!confirmed||!date)return;const at=new Date(date+':00+07:00');if(!Number.isFinite(at.getTime())){setError('Tanggal tidak valid');return;}void perform(()=>request('seo-studio/jobs/'+selected.id+'/approve',{expectedVersion:article.version,publishAt:at.toISOString()}),'Versi artikel disetujui dan dijadwalkan.');}}>
    <label className="vc-wide">Jadwal publikasi (WIB)<input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="va-studio-confirm vc-wide"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Saya telah meninjau seluruh isi dan menyetujui publikasi versi ini.</label>
    <div className="vc-actions vc-wide"><button type="submit" className="vc-primary" disabled={busy||!confirmed||!date}>Setujui jadwal</button><button type="button" onClick={()=>{setSelected(null);setArticle(null);setConfirmed(false);}}>Tutup review</button></div>
   </form>
  </section>}
  </>}
 </div>;
}
