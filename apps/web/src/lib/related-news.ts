import type {Article} from './content-types';

const stopWords=new Set(['dan','atau','yang','untuk','dari','dengan','pada','dalam','agar','bisa','akan','anda','kami','kamu','ini','itu','oleh','cara','lebih','juga','ada','sudah','tidak','sebuah','para','saat','tentang','vapmart']);
function tokens(text:string):Set<string>{
  return new Set(text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(word=>word.length>=3&&!stopWords.has(word)));
}
const overlap=(left:Set<string>,right:Set<string>)=>[...left].filter(token=>right.has(token)).length;
export function selectRelatedArticles(current:Pick<Article,'id'|'slug'|'title'|'excerpt'>,candidates:Article[],options:{limit?:number;editorialOnly?:boolean}={}):{heading:'Bacaan terkait'|'Berita lainnya';items:Article[]}{
  const title=tokens(current.title),all=tokens(current.title+' '+current.excerpt);
  const seen=new Set<string>(),seenIds=new Set<string>();
  const ranked=candidates.flatMap((article,index)=>{
    if((options.editorialOnly&&article.editorialEducation!==true)||article.status!=='published'||article.id===current.id||article.slug===current.slug||seen.has(article.slug)||seenIds.has(article.id)||!article.publishedAt||!Number.isFinite(Date.parse(article.publishedAt))||article.slug.length>120||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug))return [];
    seen.add(article.slug);seenIds.add(article.id);
    const score=3*overlap(title,tokens(article.title))+overlap(all,tokens(article.title+' '+article.excerpt));
    return [{article,index,score}];
  });
  const relevant=ranked.filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.index-b.index);
  const limit=Math.min(5,Math.max(0,options.limit??3));
  return {heading:relevant.length?'Bacaan terkait':'Berita lainnya',items:(relevant.length||options.editorialOnly?relevant:ranked).slice(0,limit).map(row=>row.article)};
}
