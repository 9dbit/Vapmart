import React from 'react';
import type {ArticleBlock} from '@/lib/content-types';

/** Article copy is plain text. React escapes it; stored markup is never executed. */
export function ArticleBody({blocks,editorialEducation=false}:{blocks:ArticleBlock[];editorialEducation?:boolean}){
  // Link one natural brand mention in editorial prose, without changing stored
  // copy, headings or quotations. Older articles without a mention get a byline.
  const brandPattern=/(?<![\p{L}\p{N}_])Vapmart(?![\p{L}\p{N}_])/iu;
  const anchorBlock=editorialEducation?blocks.findIndex(block=>
    (block.type==='paragraph'||block.type==='list')&&brandPattern.test(block.text)):-1;
  const brandLink=<a href="/berita" className="vm-article-brand-anchor">Vapmart</a>;
  const inline=(text:string,enabled:boolean)=>{
    const match=enabled?brandPattern.exec(text):null;
    return match?<>{text.slice(0,match.index)}{brandLink}{text.slice(match.index+match[0].length)}</>:text;
  };
  return <div className="vm-article-body">{blocks.map((block,blockIndex)=>{
    if(block.type==='heading')return <h2 key={block.id}>{block.text}</h2>;
    if(block.type==='quote')return <blockquote key={block.id}><p>{block.text}</p></blockquote>;
    if(block.type==='list'){
      const lines=block.text.split('\n').filter(line=>line.trim());
      const anchorLine=blockIndex===anchorBlock?lines.findIndex(line=>brandPattern.test(line)):-1;
      return <ul key={block.id}>{lines.map((line,index)=><li key={index}>{inline(line,index===anchorLine)}</li>)}</ul>;
    }
    return <p key={block.id}>{inline(block.text,blockIndex===anchorBlock)}</p>;
  })}{editorialEducation&&anchorBlock<0&&<p className="vm-article-brand-note">Baca panduan lifestyle digital, teknologi, dan gadget lainnya di {brandLink} Journal.</p>}</div>;
}

export function ArticlePlaceholder(){
  return <svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M13 12h38v40H13z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/><path d="M22 22h20M22 30h20M22 38h9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>;
}

export function articleDate(value:string|null){
  return value?new Date(value).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}):'';
}
