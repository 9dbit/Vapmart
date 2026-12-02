'use client';
import Link from 'next/link';
export default function NewsError({reset}:{reset:()=>void}){return <main className="main-container vm-news-page"><section className="vm-news-empty" role="alert"><h1>Artikel belum dapat dimuat</h1><p>Koneksi sedang bermasalah. Coba muat kembali halaman ini.</p><div className="vm-news-actions"><button className="vm-news-button" type="button" onClick={reset}>Coba lagi</button><Link href="/berita">Kembali ke berita</Link></div></section></main>;}
