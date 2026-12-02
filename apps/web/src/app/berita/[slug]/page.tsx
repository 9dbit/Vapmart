import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {cache} from 'react';
import {getArticle} from '@/lib/content-api';
import {ArticleBody,articleDate} from '@/components/article-body';
import {NewsPageStart} from '@/components/news-page-start';

export const dynamic='force-dynamic';
const articleBySlug=cache(getArticle);
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
  const {slug}=await params;
  try{
    const article=await articleBySlug(slug);
    if(!article)return {title:'Artikel tidak ditemukan'};
    return {title:article.title,description:article.excerpt,alternates:{canonical:'https://vapmart.id/berita/'+article.slug},openGraph:{type:'article',title:article.title,description:article.excerpt,publishedTime:article.publishedAt||undefined,modifiedTime:article.updatedAt,images:article.coverUrl?[{url:'https://vapmart.id'+article.coverUrl,alt:article.coverAlt}]:[]}};
  }catch{return {title:'Berita Vapmart'};}
}

export default async function ArticlePage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  const article=await articleBySlug(slug);
  if(!article)notFound();
  return <main className="main-container vm-news-page vm-news-detail">
    <NewsPageStart routeKey={'article:'+article.slug}/>
    <nav className="vm-news-breadcrumb" aria-label="Breadcrumb"><Link href="/">Beranda</Link><span aria-hidden="true">/</span><Link href="/berita">Berita</Link><span aria-hidden="true">/</span><span aria-current="page">Artikel</span></nav>
    <article className="vm-article">
      <header className="vm-article-heading"><span className="vm-news-eyebrow">BERITA VAPMART</span><h1>{article.title}</h1><p className="vm-article-excerpt">{article.excerpt}</p><div className="vm-article-meta"><span>Vapmart</span><span aria-hidden="true">·</span><time dateTime={article.publishedAt||undefined}>{articleDate(article.publishedAt)}</time></div></header>
      {article.coverUrl&&<figure className="vm-article-cover"><img src={article.coverUrl} alt={article.coverAlt} width={1200} height={750} fetchPriority="high"/></figure>}
      <ArticleBody blocks={article.blocks}/>
      <footer className="vm-article-footer"><Link href="/berita">← Semua berita</Link><Link href="/catalog" className="vm-news-button">Jelajahi produk</Link></footer>
    </article>
  </main>;
}
