'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useContentAdmin} from './content-admin-shell';
import {CatalogNotice} from './catalog-admin-shell';
import {ArticleBody,articleDate} from './article-body';
import {emptyArticleSeo,type Article,type ArticleBlock,type ArticleStatus,type ArticleSeo} from '@/lib/content-types';
import {ArticleSeoEditor} from './article-seo-editor';

type Draft=Pick<Article,'title'|'slug'|'excerpt'|'coverUrl'|'coverAlt'|'blocks'>&{seo:ArticleSeo};
const emptyDraft=():Draft=>({title:'',slug:'',excerpt:'',coverUrl:'',coverAlt:'',blocks:[],seo:{...emptyArticleSeo}});
const asDraft=(article:Article):Draft=>({title:article.title,slug:article.slug,excerpt:article.excerpt,coverUrl:article.coverUrl,coverAlt:article.coverAlt,blocks:article.blocks,seo:{...(article.seo??emptyArticleSeo)}});
const blockLabels:Record<ArticleBlock['type'],string>={paragraph:'Paragraf',heading:'Subjudul',list:'Daftar',quote:'Kutipan'};
const statusLabels:Record<ArticleStatus,string>={draft:'Draft',published:'Terbit',archived:'Arsip'};
const slugFrom=(title:string)=>title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,120).replace(/-$/,'');

export function ArticleEditor({id}:{id?:string}){
  const {request,upload}=useContentAdmin(),router=useRouter();
  const [article,setArticle]=useState<Article|null>(null),[draft,setDraft]=useState<Draft>(emptyDraft),[baseline,setBaseline]=useState(JSON.stringify(emptyDraft()));
  const [loading,setLoading]=useState(!!id),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [revision,setRevision]=useState(0),[preview,setPreview]=useState(false),[slugEdited,setSlugEdited]=useState(false),[blockType,setBlockType]=useState<ArticleBlock['type']>('paragraph');
  const requestKey=useRef(''),allowNavigation=useRef(false);
  const dirty=JSON.stringify(draft)!==baseline;
  const archived=article?.status==='archived';
  useEffect(()=>{allowNavigation.current=false},[id]);
  useEffect(()=>{
    if(!id){setLoading(false);return;}
    let live=true;setLoading(true);setError('');
    request<Article>('articles/'+id).then(result=>{if(!live)return;const next=asDraft(result);setArticle(result);setDraft(next);setBaseline(JSON.stringify(next));setSlugEdited(true);}).catch(e=>{if(live)setError((e as Error).message)}).finally(()=>{if(live)setLoading(false)});
    return()=>{live=false};
  },[id,revision]);
  useEffect(()=>{
    if(!dirty)return;
    const unload=(e:BeforeUnloadEvent)=>{if(allowNavigation.current)return;e.preventDefault();e.returnValue='';};
    const navigation=(e:MouseEvent)=>{
      if(allowNavigation.current||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!(e.target instanceof Element))return;
      const link=e.target.closest<HTMLAnchorElement>('a[href]');
      const adminButton=e.target.closest('.vma27-side-link,.vma27-signout');
      if(link){if(link.target==='_blank'||link.hasAttribute('download')||link.getAttribute('href')?.startsWith('#')||link.href===window.location.href)return;}
      if(!link&&!adminButton)return;
      if(!window.confirm('Perubahan artikel belum disimpan. Tinggalkan halaman ini?')){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}
    };
    window.addEventListener('beforeunload',unload);document.addEventListener('click',navigation,true);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',navigation,true)};
  },[dirty]);
  const change=<K extends keyof Draft>(key:K,value:Draft[K])=>{setDraft(current=>({...current,[key]:value}));setMessage('');};
  function titleChange(title:string){setDraft(current=>({...current,title,...(!slugEdited&&!article?{slug:slugFrom(title)}:{})}));setMessage('');}
  function blockChange(index:number,key:'text'|'type',value:string){setDraft(current=>({...current,blocks:current.blocks.map((block,n)=>n===index?{...block,[key]:value}:block)}));setMessage('');}
  function addBlock(){if(draft.blocks.length>=100)return;change('blocks',[...draft.blocks,{id:crypto.randomUUID(),type:blockType,text:''}]);}
  function moveBlock(index:number,direction:-1|1){const next=[...draft.blocks],other=index+direction;if(other<0||other>=next.length)return;[next[index],next[other]]=[next[other],next[index]];change('blocks',next);}
  function payload():Draft{return {...draft,title:draft.title.trim(),slug:draft.slug.trim(),excerpt:draft.excerpt.trim(),coverAlt:draft.coverAlt.trim(),seo:{title:draft.seo.title.trim(),description:draft.seo.description.trim(),noindex:draft.seo.noindex},blocks:draft.blocks.filter(b=>b.text.trim()).map(b=>({...b,text:b.text.trim()}))};}
  function validate(next:Draft,publish:boolean){
    if(next.title.length<3||next.title.length>160)throw Error('Isi judul artikel sepanjang 3–160 karakter.');
    if(next.excerpt.length>320)throw Error('Ringkasan maksimal 320 karakter.');
    if(next.seo.title.length>70||next.seo.description.length>170||/[\x00-\x1f\x7f]/.test(next.seo.title+next.seo.description))throw Error('Meta title dan description harus satu baris, dengan panjang maksimal 70 dan 170 karakter.');
    if(next.blocks.reduce((sum,block)=>sum+block.text.length,0)>100000)throw Error('Isi artikel maksimal 100.000 karakter.');
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(next.slug)||next.slug.length>120)throw Error('Alamat artikel hanya boleh berisi huruf kecil, angka, dan tanda hubung.');
    if(next.coverUrl&&!next.coverAlt)throw Error('Isi deskripsi gambar agar gambar sampul dapat dipahami semua pembaca.');
    if(publish&&next.excerpt.length<10)throw Error('Isi ringkasan minimal 10 karakter sebelum menerbitkan.');
    if(publish&&next.blocks.filter(b=>b.type!=='heading').reduce((sum,b)=>sum+b.text.length,0)<20)throw Error('Isi artikel minimal 20 karakter sebelum menerbitkan.');
  }
  async function save(publish=false){
    setError('');setMessage('');setBusy(true);
    let persisted:Article|null=null;
    try{
      const next=payload();validate(next,publish||article?.status==='published');
      if(!requestKey.current)requestKey.current=crypto.randomUUID();
      let saved=article&&!dirty?article:await request<Article>(article?'articles/'+article.id:'articles',article?{...next,expectedVersion:article.version}:{...next,idempotencyKey:requestKey.current},article?'PATCH':'POST');
      // Retain the successfully stored draft if the separate publish request fails.
      const stored=asDraft(saved);setArticle(saved);setDraft(stored);setBaseline(JSON.stringify(stored));
      persisted=saved;
      if(publish&&saved.status!=='published'){
        saved=await request<Article>('articles/'+saved.id+'/state',{expectedVersion:saved.version,status:'published'});
        setArticle(saved);
      }
      setMessage(publish?'Artikel diterbitkan dan dapat dibaca melalui menu Berita.':saved.status==='published'?'Perubahan artikel tersimpan dan tampil di Berita.':'Draft artikel tersimpan.');
      if(!id){allowNavigation.current=true;router.replace('/admin/articles/'+saved.id);}
    }catch(e){setError((publish&&persisted?'Artikel sudah tersimpan. Publikasi belum dapat dikonfirmasi: ':'')+(e as Error).message);}finally{setBusy(false);}
  }
  async function changeStatus(status:ArticleStatus){
    if(!article||dirty)return;
    setBusy(true);setError('');setMessage('');
    try{
      const saved=await request<Article>('articles/'+article.id+'/state',{expectedVersion:article.version,status});
      setArticle(saved);
      setMessage(status==='archived'?'Artikel diarsipkan dan tidak tampil di Berita.':status==='draft'?'Artikel menjadi draft dan tidak tampil di Berita.':'Artikel diterbitkan.');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function uploadCover(file:File|null){
    if(!file)return;setBusy(true);setError('');setMessage('');
    try{const coverUrl=await upload(file);setDraft(current=>({...current,coverUrl}));setMessage('Gambar siap. Simpan artikel untuk menerapkan gambar sampul.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function submit(e:FormEvent){e.preventDefault();void save();}
  if(loading)return <p className="vc-panel" role="status">Memuat artikel…</p>;
  if(id&&!article)return <section className="vc-panel"><CatalogNotice error={error||'Artikel tidak ditemukan.'}/><div className="vc-actions"><button type="button" onClick={()=>setRevision(x=>x+1)}>Coba lagi</button><Link className="vc-button" href="/admin/articles">Kembali ke artikel</Link></div></section>;
  return <div className="va-article-editor">
    <div className="vc-toolbar"><Link className="vc-button" href="/admin/articles">← Semua artikel</Link><div className="vc-actions">{article&&<span className={'va-article-state is-'+article.status}>{statusLabels[article.status]}</span>}{article&&<button type="button" disabled={busy} onClick={()=>{if(dirty&&!window.confirm('Muat ulang artikel dan buang perubahan yang belum disimpan?'))return;if(id)setRevision(value=>value+1);else{allowNavigation.current=true;router.replace('/admin/articles/'+article.id)}}}>Muat ulang</button>}<button type="button" aria-pressed={preview} onClick={()=>setPreview(value=>!value)}>{preview?'Tutup pratinjau':'Pratinjau artikel'}</button>{article?.status==='published'&&<Link className="vc-button" href={'/berita/'+article.slug} target="_blank" rel="noopener noreferrer">Lihat artikel ↗</Link>}</div></div>
    <CatalogNotice error={error} message={message}/>
    {archived&&<p className="vc-notice">Artikel berada di arsip. Kembalikan ke draft untuk mengedit dan menerbitkannya kembali.</p>}
    <div className={'va-article-editor-layout'+(preview?' has-preview':'')}>
      <form onSubmit={submit} className="va-article-form" aria-label="Editor artikel">
        <fieldset className="va-article-fields" disabled={busy||archived}>
          <section className="vc-panel"><div className="va-article-panel-heading"><h2>{article?'Edit artikel':'Artikel baru'}</h2><span className="vc-muted">{dirty?'Perubahan belum disimpan':article?'Tersimpan':'Draft baru'}</span></div>
            <div className="vc-grid"><label className="vc-wide">Judul artikel<input autoComplete="off" required minLength={3} maxLength={160} value={draft.title} onChange={e=>titleChange(e.target.value)} placeholder="Tulis judul artikel"/></label>
              <label className="vc-wide">Alamat artikel<div className="va-article-slug"><span>/berita/</span><input id="va-article-slug" aria-label="Alamat artikel" autoComplete="off" required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={!!article?.publishedAt} value={draft.slug} onChange={e=>{setSlugEdited(true);change('slug',e.target.value)}} aria-describedby="va-slug-help"/></div><small id="va-slug-help" className="vc-muted">{article?.publishedAt?'Alamat tetap agar tautan artikel yang pernah diterbitkan tidak terputus.':'Terisi dari judul. Gunakan huruf kecil, angka, dan tanda hubung.'}</small></label>
              <label className="vc-wide">Ringkasan<textarea rows={3} maxLength={320} value={draft.excerpt} onChange={e=>change('excerpt',e.target.value)} placeholder="Pengantar singkat yang tampil di halaman Berita"/><small className="vc-muted">{draft.excerpt.length}/320 karakter · Minimal 10 karakter untuk diterbitkan.</small></label>
            </div>
          </section>
          <ArticleSeoEditor title={draft.title} excerpt={draft.excerpt} slug={draft.slug} coverUrl={draft.coverUrl} coverAlt={draft.coverAlt} seo={draft.seo} status={article?.status} onChange={value=>change('seo',value)}/>
          <section className="vc-panel"><h2>Gambar sampul</h2><p className="vc-muted">Opsional. JPG, PNG, atau WebP maksimal 1,5 MiB.</p>
            {draft.coverUrl&&<div className="va-cover-editor"><img src={draft.coverUrl} alt={draft.coverAlt||'Pratinjau gambar sampul'} width={640} height={400}/><button type="button" onClick={()=>{change('coverUrl','');change('coverAlt','')}}>Hapus gambar sampul</button></div>}
            <label className="va-cover-upload">{draft.coverUrl?'Ganti gambar':'Unggah gambar'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void uploadCover(e.currentTarget.files?.[0]||null);e.currentTarget.value=''}}/></label>
            {draft.coverUrl&&<label className="va-cover-alt">Deskripsi gambar<input required maxLength={240} value={draft.coverAlt} onChange={e=>change('coverAlt',e.target.value)} placeholder="Jelaskan apa yang terlihat pada gambar"/></label>}
          </section>
          <section className="vc-panel"><div className="va-article-panel-heading"><h2>Isi artikel</h2><span className="vc-muted">{draft.blocks.length}/100 bagian</span></div><p className="vc-muted">Tambahkan bagian, lalu atur urutannya. Tidak perlu menulis kode.</p>
            {draft.blocks.length===0&&<div className="va-block-empty">Mulai dengan menambahkan paragraf atau subjudul.</div>}
            <div className="va-article-blocks">{draft.blocks.map((block,index)=><div className="va-article-block" key={block.id}>
              <div className="va-block-toolbar"><label className="va-block-kind"><span className="sr-only">Jenis bagian {index+1}</span><select aria-label={'Jenis bagian '+(index+1)} value={block.type} onChange={e=>blockChange(index,'type',e.target.value)}>{Object.entries(blockLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><span className="va-block-number">{index+1}</span><div className="vc-actions"><button type="button" disabled={index===0} aria-label={'Naikkan bagian '+(index+1)} onClick={()=>moveBlock(index,-1)}>↑</button><button type="button" disabled={index===draft.blocks.length-1} aria-label={'Turunkan bagian '+(index+1)} onClick={()=>moveBlock(index,1)}>↓</button><button type="button" aria-label={'Hapus bagian '+(index+1)} onClick={()=>change('blocks',draft.blocks.filter((_,n)=>n!==index))}>Hapus</button></div></div>
              <label><span className="sr-only">{blockLabels[block.type]} {index+1}</span><textarea maxLength={10000} rows={block.type==='heading'?2:5} value={block.text} onChange={e=>blockChange(index,'text',e.target.value)} placeholder={block.type==='list'?'Tulis satu poin pada setiap baris':block.type==='heading'?'Tulis subjudul':block.type==='quote'?'Tulis kutipan':'Tulis isi paragraf'}/></label>
              {block.type==='list'&&<small className="vc-muted">Setiap baris menjadi satu poin daftar.</small>}
            </div>)}</div>
            <div className="va-add-block"><label><span className="sr-only">Jenis bagian baru</span><select aria-label="Jenis bagian baru" value={blockType} onChange={e=>setBlockType(e.target.value as ArticleBlock['type'])}>{Object.entries(blockLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><button type="button" onClick={addBlock} disabled={draft.blocks.length>=100}>+ Tambah bagian</button></div>
          </section>
        </fieldset>
        <div className="va-article-savebar"><div><strong>{busy?'Menyimpan…':dirty?'Ada perubahan belum disimpan':article?'Semua perubahan tersimpan':'Siap menjadi draft'}</strong><small>{article?.status==='published'?'Menyimpan perubahan akan memperbarui artikel yang tampil di Berita.':'Artikel tampil di website setelah diterbitkan.'}</small></div><div className="vc-actions">
          {!archived&&<button className="vc-button" type="submit" disabled={busy||(!dirty&&!!article)}>{article?.status==='published'?'Simpan perubahan':'Simpan draft'}</button>}
          {!archived&&article?.status!=='published'&&<button type="button" className="vc-primary" disabled={busy} onClick={()=>void save(true)}>Terbitkan artikel</button>}
          {archived&&<button type="button" className="vc-primary" disabled={busy} onClick={()=>void changeStatus('draft')}>Kembalikan ke draft</button>}
        </div></div>
      </form>
      {preview&&<aside className="va-preview-panel" aria-label="Pratinjau artikel"><div className="va-preview-heading"><strong>Pratinjau</strong><span>Perubahan yang belum disimpan</span></div><article className="vm-article-preview"><header className="vm-article-heading"><span className="vm-news-eyebrow">BERITA VAPMART</span><h1>{draft.title||'Judul artikel'}</h1>{draft.excerpt&&<p className="vm-article-excerpt">{draft.excerpt}</p>}<div className="vm-article-meta"><span>Vapmart</span><span>{article?.publishedAt?articleDate(article.publishedAt):'Belum diterbitkan'}</span></div></header>{draft.coverUrl&&<figure className="vm-article-cover"><img src={draft.coverUrl} alt={draft.coverAlt} width={640} height={400}/></figure>}<ArticleBody blocks={draft.blocks.filter(block=>block.text.trim())} editorialEducation={article?.editorialEducation}/>{!draft.blocks.some(block=>block.text.trim())&&<p className="vc-muted">Isi artikel akan tampil di sini.</p>}</article></aside>}
    </div>
    {article&&!archived&&<section className="vc-panel va-article-management"><div><h2>Kelola publikasi</h2><p className="vc-muted">{dirty?'Simpan perubahan sebelum mengubah status artikel.':'Artikel yang menjadi draft atau diarsipkan tidak dapat diakses pembaca.'}</p></div><div className="vc-actions">{article.status==='published'&&<button type="button" disabled={busy||dirty} onClick={()=>void changeStatus('draft')}>Kembalikan ke draft</button>}<button type="button" disabled={busy||dirty} onClick={()=>void changeStatus('archived')}>Arsipkan artikel</button></div></section>}
  </div>;
}
