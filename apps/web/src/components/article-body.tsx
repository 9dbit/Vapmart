import type {ArticleBlock} from '@/lib/content-types';

/** Article copy is plain text. React escapes it; stored markup is never executed. */
export function ArticleBody({blocks}:{blocks:ArticleBlock[]}){
  return <div className="vm-article-body">{blocks.map(block=>{
    if(block.type==='heading')return <h2 key={block.id}>{block.text}</h2>;
    if(block.type==='quote')return <blockquote key={block.id}><p>{block.text}</p></blockquote>;
    if(block.type==='list')return <ul key={block.id}>{block.text.split('\n').filter(line=>line.trim()).map((line,index)=><li key={index}>{line}</li>)}</ul>;
    return <p key={block.id}>{block.text}</p>;
  })}</div>;
}

export function ArticlePlaceholder(){
  return <svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M13 12h38v40H13z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/><path d="M22 22h20M22 30h20M22 38h9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>;
}

export function articleDate(value:string|null){
  return value?new Date(value).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}):'';
}
