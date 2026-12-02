'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useContentAdmin} from './content-admin-shell';
import {CatalogNotice} from './catalog-admin-shell';
import {articleDate,ArticlePlaceholder} from './article-body';
import type {ArticleList,ArticleStatus} from '@/lib/content-types';

const labels:Record<ArticleStatus,string>={draft:'Draft',published:'Terbit',archived:'Arsip'};
export function ArticleAdminList(){
  const {request}=useContentAdmin();
  const [data,setData]=useState<ArticleList|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const [q,setQ]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let live=true;setLoading(true);setError('');
    const query=new URLSearchParams({page:String(page),pageSize:'20',q:search,status});
    request<ArticleList>('articles?'+query).then(result=>{if(live)setData(result)}).catch(e=>{if(live){setError((e as Error).message);setData(null)}}).finally(()=>{if(live)setLoading(false)});
    return()=>{live=false};
  },[page,search,status,revision]);
  return <div className="va-articles-admin">
    <div className="vc-toolbar"><div><h2>Semua artikel</h2><p className="vc-muted">Draft tersimpan di admin. Hanya artikel berstatus Terbit yang muncul di Berita.</p></div><div className="vc-actions"><Link href="/admin/articles/seo-studio" className="vc-button">SEO Studio</Link><Link href="/admin/articles/new" className="vc-button vc-primary">+ Buat artikel</Link></div></div>
    <form className="va-article-filters vc-panel" onSubmit={e=>{e.preventDefault();setSearch(q.trim());setPage(1)}}>
      <label>Cari artikel<input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Judul atau ringkasan" maxLength={100}/></label>
      <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">Semua status</option><option value="draft">Draft</option><option value="published">Terbit</option><option value="archived">Arsip</option></select></label>
      <button type="submit" disabled={loading}>Cari</button>
    </form>
    <CatalogNotice error={error}/>{error&&<button type="button" onClick={()=>setRevision(x=>x+1)}>Coba lagi</button>}
    {loading?<p role="status" className="vc-panel">Memuat artikel…</p>:data&&<>
      {data.items.length===0?<section className="vc-panel va-article-empty"><ArticlePlaceholder/><h3>{search||status?'Tidak ada artikel yang sesuai':'Mulai dari artikel pertamamu'}</h3><p className="vc-muted">{search||status?'Coba kata pencarian atau status lainnya.':'Tulis panduan, informasi produk, atau kabar toko. Kamu dapat menyimpannya sebagai draft sebelum diterbitkan.'}</p>{!search&&!status&&<Link className="vc-button vc-primary" href="/admin/articles/new">Buat artikel</Link>}</section>:
        <div className="va-article-list">{data.items.map(article=><article className="vc-panel va-article-row" key={article.id}>
          <div className="va-article-thumb">{article.coverUrl?<img src={article.coverUrl} alt="" loading="lazy" width={180} height={120}/>:<ArticlePlaceholder/>}</div>
          <div className="va-article-row-copy"><span className={'va-article-state is-'+article.status}>{labels[article.status]}</span><h3><Link href={'/admin/articles/'+article.id}>{article.title}</Link></h3><p>{article.excerpt||'Ringkasan belum diisi.'}</p><small>Diperbarui {articleDate(article.updatedAt)}</small></div>
          <div className="vc-actions"><Link className="vc-button vc-primary" href={'/admin/articles/'+article.id}>Edit artikel</Link>{article.status==='published'&&<Link className="vc-button" href={'/berita/'+article.slug} target="_blank" rel="noopener noreferrer">Lihat artikel ↗</Link>}</div>
        </article>)}</div>}
      <div className="vc-pagination"><button type="button" disabled={page===1} onClick={()=>setPage(x=>x-1)}>Sebelumnya</button><span>Halaman {page} · {data.total} artikel</span><button type="button" disabled={!data.hasMore} onClick={()=>setPage(x=>x+1)}>Berikutnya</button></div>
    </>}
  </div>;
}
