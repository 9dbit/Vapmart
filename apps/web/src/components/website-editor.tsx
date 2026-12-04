'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useContentAdmin} from './content-admin-shell';
import {CatalogNotice} from './catalog-admin-shell';
import {HomeSections,type HomeSectionsProps} from './home-sections';
import {FooterContents} from './footer-contents';
import {defaultWebsiteConfig,type WebsiteConfig,type WebsiteEnvelope,type HomeSectionId,type SocialPlatform} from '@/lib/content-types';
import '../app/website-editor.css';

const sectionLabels:Record<HomeSectionId,string>={hero:'Banner utama',categories:'Navigasi kategori',products:'Produk per kategori',membership:'Vapmart Club',brands:'Brand Partner'};
const socialLabels:Record<SocialPlatform,string>={instagram:'Instagram',facebook:'Facebook',youtube:'YouTube',tiktok:'TikTok'};
const socialHints:Record<SocialPlatform,string>={instagram:'https://www.instagram.com/nama-akun/',facebook:'https://www.facebook.com/nama-akun/',youtube:'https://www.youtube.com/@nama-kanal',tiktok:'https://www.tiktok.com/@nama-akun'};
type PreviewData=Omit<HomeSectionsProps,'config'|'preview'>;

export function WebsiteEditor({previewData}:{previewData:PreviewData}){
  const {request}=useContentAdmin();
  const [saved,setSaved]=useState<WebsiteEnvelope|null>(null),[config,setConfig]=useState<WebsiteConfig>(()=>structuredClone(defaultWebsiteConfig));
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [size,setSize]=useState<'desktop'|'mobile'>('desktop'),[active,setActive]=useState<HomeSectionId>('products');
  const dirty=!!saved&&JSON.stringify(config)!==JSON.stringify(saved.config);
  const dirtyRef=useRef(dirty);dirtyRef.current=dirty;
  const firstLoad=useRef(false);
  async function load(){
    setLoading(true);setError('');setMessage('');
    try{const data=await request<WebsiteEnvelope>('website');setSaved(data);setConfig(structuredClone(data.config));}
    catch(e){setError(e instanceof Error?e.message:'Pengaturan belum dapat dimuat.');}
    finally{setLoading(false);}
  }
  useEffect(()=>{if(!firstLoad.current){firstLoad.current=true;void load();}},[]);
  useEffect(()=>{
    const unload=(e:BeforeUnloadEvent)=>{if(dirtyRef.current){e.preventDefault();e.returnValue='';}};
    const navigate=(e:MouseEvent)=>{
      if(!dirtyRef.current||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const target=e.target instanceof Element?e.target.closest('a[href],.vma27-side-link,.vma27-signout'):null;
      if(!target||target instanceof HTMLAnchorElement&&(target.target==='_blank'||target.getAttribute('href')?.startsWith('#')))return;
      if(!window.confirm('Perubahan tampilan belum disimpan. Tinggalkan halaman?')){e.preventDefault();e.stopImmediatePropagation();}
    };
    window.addEventListener('beforeunload',unload);document.addEventListener('click',navigate,true);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',navigate,true);};
  },[]);
  function update<K extends keyof WebsiteConfig>(key:K,value:WebsiteConfig[K]){setMessage('');setConfig(c=>({...c,[key]:value}));}
  function move(index:number,offset:number){const sections=[...config.sections],next=index+offset;if(next<0||next>=sections.length)return;[sections[index],sections[next]]=[sections[next],sections[index]];update('sections',sections);}
  async function save(e:FormEvent){
    e.preventDefault();if(!saved||busy)return;
    setBusy(true);setError('');setMessage('');
    try{const result=await request<WebsiteEnvelope>('website',{config,expectedVersion:saved.version},'PATCH');setSaved(result);setConfig(structuredClone(result.config));setMessage('Tampilan website tersimpan dan sudah diterapkan.');}
    catch(e){setError(e instanceof Error?e.message:'Perubahan belum dapat disimpan.');}
    finally{setBusy(false);}
  }
  function reload(){if(dirty&&!window.confirm('Buang perubahan yang belum disimpan dan muat versi terbaru?'))return;void load();}
  const categories=previewData.categories.filter(c=>c.is_active);
  const missing=config.categoryIds.filter(id=>!categories.some(c=>c.id===id));
  return <div className="vwe-root">
    <CatalogNotice error={error} message={message}/>
    {loading?<section className="vc-panel" role="status">Memuat pengaturan tampilan...</section>:!saved?<section className="vc-panel"><p>Pengaturan belum tersedia. Coba muat ulang.</p><button type="button" onClick={()=>void load()}>Coba lagi</button></section>:
    <form onSubmit={save}>
      <div className="vwe-actions">
        <div><strong>{dirty?'Ada perubahan belum disimpan':'Tampilan tersimpan'}</strong><small>Ubah isi, urutan bagian, dan pilihan kategori. Pratinjau diperbarui saat Anda mengedit.</small></div>
        <div className="vc-actions"><button type="button" disabled={busy} onClick={reload}>Muat ulang</button><button className="vc-primary" type="submit" disabled={busy||!dirty}>{busy?'Menyimpan...':'Simpan & terapkan'}</button></div>
      </div>
      <div className="vwe-layout">
        <fieldset className="vwe-controls" disabled={busy}>
          <section className="vc-panel"><h2>Susunan halaman depan</h2><p className="vc-muted">Atur posisi dan buka bagian untuk mengedit isinya.</p>
            <ol className="vwe-sections">{config.sections.map((section,index)=><li key={section.id} className={active===section.id?'is-active':''}>
              <button type="button" className="vwe-section-name" onClick={()=>setActive(section.id)} aria-expanded={active===section.id} aria-controls="vwe-section-settings"><span>{String(index+1).padStart(2,'0')}</span>{sectionLabels[section.id]}</button>
              <label className="vwe-toggle"><input type="checkbox" checked={section.id==='categories'?true:section.visible} disabled={section.id==='products'||section.id==='categories'} onChange={e=>update('sections',config.sections.map(s=>s.id===section.id?{...s,visible:e.target.checked}:s))}/><span className="sr-only">{section.id==='categories'?'Navigasi kategori selalu tampil':'Tampilkan '+sectionLabels[section.id]}</span></label>
              <div className="vwe-order"><button type="button" disabled={index===0} aria-label={'Naikkan '+sectionLabels[section.id]} onClick={()=>move(index,-1)}>↑</button><button type="button" disabled={index===config.sections.length-1} aria-label={'Turunkan '+sectionLabels[section.id]} onClick={()=>move(index,1)}>↓</button></div>
            </li>)}</ol>
            <small className="vc-muted">Navigasi kategori dan bagian produk selalu tampil agar ikon kategori tetap mudah ditemukan.</small>
          </section>
          <section className="vc-panel vwe-fields" id="vwe-section-settings" aria-label={'Pengaturan '+sectionLabels[active]}>
            <h2>{sectionLabels[active]}</h2>
            {active==='hero'&&<><p>Ganti gambar desktop dan mobile, urutan slide, serta status tayang dari pengelola banner.</p><Link className="vc-button" href="/admin/banners">Kelola banner utama ↗</Link></>}
            {active==='categories'&&<><label>Judul bagian kategori<input required maxLength={100} value={config.categoriesTitle} onChange={e=>update('categoriesTitle',e.target.value)}/></label><p className="vc-muted">Navigasi mengikuti kategori produk yang ditampilkan. Nama dan gambar kategori bisa diedit melalui Produk & SKU.</p><Link className="vc-button" href="/admin/products/categories">Kelola kategori produk ↗</Link></>}
            {active==='products'&&<><label>Judul bagian produk<input required maxLength={100} value={config.productsTitle} onChange={e=>update('productsTitle',e.target.value)}/></label>
              <label>Jumlah produk per kategori<select aria-label="Jumlah produk per kategori" value={config.productsPerCategory} onChange={e=>update('productsPerCategory',Number(e.target.value))}>{Array.from({length:11},(_,i)=>i+2).map(n=><option key={n} value={n}>{n} produk</option>)}</select></label>
              <label>Kategori yang ditampilkan<select aria-label="Kategori yang ditampilkan" value={config.categoryIds.length?'selected':'all'} onChange={e=>update('categoryIds',e.target.value==='all'?[]:categories.length?[categories[0].id]:[])}><option value="all">Otomatis: semua kategori berisi produk</option><option value="selected" disabled={!categories.length}>Pilih kategori tertentu</option></select></label>
              {previewData.categoryError&&<p className="vc-alert" role="alert">Daftar kategori belum dapat dimuat. Muat ulang halaman untuk mengubah pilihan kategori.</p>}
              {config.categoryIds.length>0&&<div className="vwe-category-picker"><p>Urutan mengikuti pilihan Anda. Klik hapus lalu pilih lagi untuk memindahkan kategori ke akhir.</p>{categories.map(c=><label key={c.id}><input type="checkbox" checked={config.categoryIds.includes(c.id)} onChange={e=>update('categoryIds',e.target.checked?[...config.categoryIds,c.id]:config.categoryIds.filter(id=>id!==c.id))}/><span>{c.name}</span>{config.categoryIds.includes(c.id)&&<small>{config.categoryIds.indexOf(c.id)+1}</small>}</label>)}</div>}
              {missing.length>0&&<div className="vc-alert"><p>Ada kategori yang sudah tidak tersedia. Hapus pilihan ini sebelum menyimpan.</p>{missing.map(id=><button key={id} type="button" onClick={()=>update('categoryIds',config.categoryIds.filter(x=>x!==id))}>Hapus kategori tidak tersedia</button>)}</div>}
              <small className="vc-muted">Kategori kosong tidak ditampilkan. Tombol “Lihat semua” membuka seluruh produk dalam kategori.</small>
            </>}
            {active==='membership'&&<><label>Judul Vapmart Club<input required maxLength={140} value={config.membershipTitle} onChange={e=>update('membershipTitle',e.target.value)}/></label><label>Deskripsi<textarea required rows={3} maxLength={500} value={config.membershipText} onChange={e=>update('membershipText',e.target.value)}/></label><label>Teks tombol<input required maxLength={50} value={config.membershipButtonText} onChange={e=>update('membershipButtonText',e.target.value)}/></label></>}
            {active==='brands'&&<><label>Judul bagian brand<input required maxLength={100} value={config.brandTitle} onChange={e=>update('brandTitle',e.target.value)}/></label><Link className="vc-button" href="/admin?tab=brands">Kelola Brand Partner ↗</Link></>}
          </section>
          <section className="vc-panel vwe-fields"><h2>Footer & media sosial</h2><label>Deskripsi footer<textarea required rows={3} maxLength={300} value={config.footerText} onChange={e=>update('footerText',e.target.value)}/></label><p className="vc-muted">Isi URL akun resmi untuk menampilkan ikon yang bisa diklik. Kosongkan platform yang belum digunakan.</p>
            {(Object.keys(socialLabels) as SocialPlatform[]).map(platform=><label key={platform}>{socialLabels[platform]}<input type="url" inputMode="url" placeholder={socialHints[platform]} maxLength={500} value={config.socials[platform]} onChange={e=>update('socials',{...config.socials,[platform]:e.target.value})}/></label>)}
            <p className="vwe-news-note">Menu <strong>Berita</strong> tampil di bawah informasi metode pembayaran.</p><Link className="vc-button" href="/admin/articles">Kelola artikel & berita ↗</Link>
          </section>
        </fieldset>
        <section className="vwe-preview" aria-label="Pratinjau tampilan website">
          <div className="vwe-preview-toolbar"><div><strong>Pratinjau</strong><small>{dirty?'Perubahan belum diterapkan':'Sesuai pengaturan tersimpan'}</small></div><div className="vwe-size-controls" role="group" aria-label="Ukuran pratinjau"><button type="button" aria-pressed={size==='desktop'} onClick={()=>setSize('desktop')}>Desktop</button><button type="button" aria-pressed={size==='mobile'} onClick={()=>setSize('mobile')}>Mobile</button></div></div>
          <div className="vwe-preview-scroll"><div className="vwe-preview-frame" data-preview-size={size}><HomeSections {...previewData} heroResult={size==='mobile'?{...previewData.heroResult,items:previewData.heroResult.items.map(slide=>({...slide,desktop:slide.mobile}))}:previewData.heroResult} config={config} preview/><div inert><FooterContents config={config}/></div></div></div>
        </section>
      </div>
    </form>}
  </div>;
}
