import Link from 'next/link';
import type {Metadata} from 'next';
import {cache} from 'react';
import {listMetadata,newsPageNumber,isIndexableArticle} from '@/lib/news-seo';
import {getArticles} from '@/lib/content-api';
import type {ArticleList} from '@/lib/content-types';
import {ArticlePlaceholder,articleDate} from '@/components/article-body';
import {NewsPageStart} from '@/components/news-page-start';

export const dynamic='force-dynamic';
const readPage=cache(async(page:number):Promise<ArticleList|null>=>{
  try{return await getArticles({page,pageSize:12});}catch{return null;}
});
export async function generateMetadata({searchParams}:{searchParams:Promise<{page?:string}>}):Promise<Metadata>{
  const page=newsPageNumber((await searchParams).page);
  const data=await readPage(page);
  return listMetadata(page,!!data?.items.length&&data.items.every(isIndexableArticle));
}

export default async function NewsPage({searchParams}:{searchParams:Promise<{page?:string}>}){
  const params=await searchParams;
  const page=newsPageNumber(params.page);
  const data=await readPage(page);
  return <main className="main-container vm-news-page">
    <NewsPageStart routeKey={'berita:'+page}/>
    <nav className="vm-news-breadcrumb" aria-label="Breadcrumb"><Link href="/">Beranda</Link><span aria-hidden="true">/</span><span aria-current="page">Berita</span></nav>
    <header className="vm-news-heading"><span className="vm-news-eyebrow">DARI VAPMART</span><h1>Berita</h1><p>Artikel, panduan, dan kabar terbaru untuk menemani pilihanmu.</p></header>
    {!data?<section className="vm-news-empty" role="alert"><ArticlePlaceholder/><h2>Berita belum dapat dimuat</h2><p>Koneksi sedang bermasalah. Silakan coba kembali.</p><a className="vm-news-button" href={'/berita'+(page>1?'?page='+page:'')}>Coba lagi</a></section>:
      data.items.length>0?<><div className="vm-news-grid">{data.items.map((article,index)=><article className="vm-news-card" key={article.id}>
        <Link href={'/berita/'+article.slug} className="vm-news-cover" tabIndex={-1} aria-hidden="true">{article.coverUrl?<img src={article.coverUrl} alt="" loading={index===0?'eager':'lazy'} fetchPriority={index===0?'high':'auto'} decoding="async" width={640} height={400}/>:<ArticlePlaceholder/>}</Link>
        <div className="vm-news-card-copy"><time dateTime={article.publishedAt||undefined}>{articleDate(article.publishedAt)}</time><h2><Link href={'/berita/'+article.slug}>{article.title}</Link></h2><p>{article.excerpt}</p><Link className="vm-news-read" href={'/berita/'+article.slug} aria-label={'Baca '+article.title}>Baca artikel <span aria-hidden="true">→</span></Link></div>
      </article>)}</div><nav className="vm-news-pagination" aria-label="Halaman berita">{page>1&&<Link href={page===2?'/berita':'/berita?page='+(page-1)}>← Sebelumnya</Link>}<span aria-current="page">Halaman {page}</span>{data.hasMore&&<Link href={'/berita?page='+(page+1)}>Berikutnya →</Link>}</nav></>:
      <section className="vm-news-empty"><ArticlePlaceholder/><h2>{page>1?'Halaman ini belum berisi artikel':'Artikel segera hadir'}</h2><p>{page>1?'Temukan artikel yang sudah diterbitkan pada halaman pertama.':'Kami sedang menyiapkan informasi dan panduan untukmu. Sementara itu, jelajahi produk pilihan Vapmart.'}</p><Link className="vm-news-button" href={page>1?'/berita':'/catalog'}>{page>1?'Lihat semua berita':'Jelajahi produk'}</Link></section>}
  </main>;
}
