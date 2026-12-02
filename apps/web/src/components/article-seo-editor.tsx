'use client';
import {useState} from 'react';
import {emptyArticleSeo,type ArticleSeo,type ArticleStatus} from '@/lib/content-types';
import {articleSeoCopy,canonicalOrigin,validNewsSlug} from '@/lib/news-seo';

type Props={title:string;excerpt:string;slug:string;coverUrl:string;coverAlt:string;seo?:ArticleSeo;status?:ArticleStatus;onChange:(value:ArticleSeo)=>void};

export function ArticleSeoEditor({title,excerpt,slug,coverUrl,coverAlt,seo=emptyArticleSeo,status,onChange}:Props){
  const [tab,setTab]=useState<'search'|'social'>('search');
  const copy=articleSeoCopy({title,excerpt,seo});
  const canonical=validNewsSlug(slug)?canonicalOrigin+'/berita/'+slug:'';
  const checks=[
    {label:'Judul meta 30–60 karakter (termasuk nama Vapmart)',pass:copy.title.trim().length+10>=30&&copy.title.trim().length+10<=60&&!!copy.title.trim()},
    {label:'Deskripsi meta 70–160 karakter',pass:copy.description.trim().length>=70&&copy.description.trim().length<=160},
    {label:'Alamat artikel valid',pass:!!canonical},
    {label:'Sampul dengan deskripsi gambar',pass:!!coverUrl&&!!coverAlt.trim()},
  ];
  const score=Math.round(checks.filter(check=>check.pass).length/checks.length*100);
  const previewTitle=copy.title.trim()||'Judul artikel';
  const previewDescription=copy.description.trim()||'Deskripsi artikel akan tampil di sini.';
  function change<K extends keyof ArticleSeo>(key:K,value:ArticleSeo[K]){onChange({...seo,[key]:value});}
  return <section className="vc-panel va-seo-panel" aria-label="Pengaturan SEO artikel">
    <div className="va-article-panel-heading"><h2>SEO &amp; berbagi</h2><span className="vc-muted">Kelengkapan {score}%</span></div>
    <p className="vc-muted">Atur judul dan deskripsi hasil pencarian. Kosongkan untuk menggunakan judul dan ringkasan artikel.</p>
    <div className="vc-grid">
      <label className="vc-wide">Meta title<input autoComplete="off" maxLength={70} value={seo.title} onChange={e=>change('title',e.target.value)} placeholder={title||'Gunakan judul artikel'}/><small className="vc-muted">{seo.title.length}/70 karakter. Saran panjang hasil pencarian: 30–60 karakter, termasuk nama Vapmart.</small></label>
      <label className="vc-wide">Meta description<textarea rows={3} maxLength={170} value={seo.description} onChange={e=>change('description',e.target.value)} placeholder={excerpt||'Gunakan ringkasan artikel'}/><small className="vc-muted">{seo.description.length}/170 karakter. Saran: 70–160 karakter.</small></label>
      <label className="vc-wide">Canonical URL<input readOnly value={canonical} placeholder="Isi alamat artikel terlebih dahulu"/><small className="vc-muted">Otomatis dari alamat artikel. Tidak dapat diarahkan ke domain lain.</small></label>
      <label className="vc-wide">Visibilitas mesin pencari<select value={seo.noindex?'exclude':'inherit'} onChange={e=>change('noindex',e.target.value==='exclude')}><option value="inherit">Ikuti pengaturan global website</option><option value="exclude">Kecualikan artikel dari indeks (noindex)</option></select><small className="vc-muted">{status==='published'?'Artikel sudah diterbitkan.':'Draft dan arsip tidak tersedia untuk publik.'} Pengaturan global tetap menentukan apakah indexing diizinkan. Noindex bukan pengaturan privasi.</small></label>
    </div>
    <div className="va-seo-tabs" role="group" aria-label="Jenis pratinjau SEO">
      <button type="button" aria-pressed={tab==='search'} onClick={()=>setTab('search')}>Hasil pencarian</button>
      <button type="button" aria-pressed={tab==='social'} onClick={()=>setTab('social')}>Berbagi sosial</button>
    </div>
    <div className={'va-seo-preview is-'+tab} aria-label={tab==='search'?'Pratinjau hasil pencarian':'Pratinjau berbagi sosial'}>
      {tab==='social'&&coverUrl&&<img src={coverUrl} alt={coverAlt} width={640} height={400}/>}
      <div className="va-seo-preview-copy"><small>vapmart.id {tab==='search'?'› Berita':''}</small>
      <strong>{previewTitle}{tab==='search'?' | VapMart':''}</strong><p>{previewDescription}</p>
      {canonical&&tab==='search'&&<span>{canonical}</span>}</div>
    </div>
    <p className="vc-muted va-seo-disclaimer">Simulasi tampilan. Mesin pencari atau platform sosial dapat menampilkan teks yang berbeda.</p>
    <ul className="va-seo-checks">{checks.map(check=><li key={check.label}><span aria-hidden="true">{check.pass?'✓':'○'}</span>{check.label}<small>{check.pass?'Lengkap':'Perlu tinjau'}</small></li>)}</ul>
    <p className="vc-muted">Skor hanya menilai kelengkapan dasar, bukan prediksi ranking Google.</p>
  </section>;
}
