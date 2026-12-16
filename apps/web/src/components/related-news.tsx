import {isIndexableArticle} from '@/lib/news-seo';
import Link from 'next/link';
import type {Article} from '@/lib/content-types';
import {getArticles} from '@/lib/content-api';
import {selectRelatedArticles} from '@/lib/related-news';
import {ArticlePlaceholder,articleDate} from './article-body';

export async function RelatedNews({article}:{article:Article}){
  if(article.relatedLimit===0)return null;
  try{
    const data=await getArticles({page:1,pageSize:24});
    const {heading,items}=selectRelatedArticles(article,isIndexableArticle(article)?data.items.filter(isIndexableArticle):data.items,{limit:article.relatedLimit,editorialOnly:article.editorialEducation});
    if(!items.length)return null;
    return <section className="vm-related-news" aria-labelledby="vm-related-news-heading">
      <div className="vm-related-heading"><h2 id="vm-related-news-heading">{heading}</h2><Link href="/berita">Lihat semua berita</Link></div>
      <div className="vm-related-grid">{items.map(item=><Link className="vm-related-card" href={'/berita/'+item.slug} key={item.id} prefetch={false}>
        <div className="vm-related-cover" aria-hidden="true">{item.coverUrl?<img src={item.coverUrl} alt="" width={640} height={400} loading="lazy" decoding="async"/>:<ArticlePlaceholder/>}</div>
        <div className="vm-related-copy"><time dateTime={item.publishedAt||undefined}>{articleDate(item.publishedAt)}</time><h3>{item.title}</h3><p>{item.excerpt}</p></div>
      </Link>)}</div>
    </section>;
  }catch{return null;}
}
