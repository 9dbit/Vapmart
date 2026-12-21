import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ArticleBody} from '../src/components/article-body';
import type {ArticleBlock} from '../src/lib/content-types';

const render=(blocks:ArticleBlock[],editorialEducation=true)=>renderToStaticMarkup(createElement(ArticleBody,{blocks,editorialEducation}));
const block=(text:string,type:ArticleBlock['type']='paragraph',id='one'):ArticleBlock=>({id,type,text});
const count=(html:string)=>(html.match(/class="vm-article-brand-anchor"/g)||[]).length;

test('links one whole brand keyword to the editorial hub in server HTML',()=>{
  const html=render([block('Dari Vapmart Journal. Vapmart berbagi panduan.')]);
  assert.equal(count(html),1);
  assert.match(html,/<a href="\/berita" class="vm-article-brand-anchor">Vapmart<\/a> Journal/);
  assert.doesNotMatch(html,/vm-article-brand-note/);
});
test('covers old articles without a brand mention without mutating saved content',()=>{
  const blocks=[block('Rapikan folder kerja setiap minggu.')];
  const before=JSON.stringify(blocks);
  const html=render(blocks);
  assert.equal(count(html),1);
  assert.match(html,/Rapikan folder kerja setiap minggu\./);
  assert.match(html,/vm-article-brand-note/);
  assert.equal(JSON.stringify(blocks),before);
});
test('normalizes anchor case and excludes partial words',()=>{
  const html=render([block('MyVapmart dan VapmartPro. Panduan VAPMART Journal.')]);
  assert.equal(count(html),1);
  assert.match(html,/MyVapmart dan VapmartPro\. Panduan <a/);
  assert.match(html,/>Vapmart<\/a> Journal/);
});
test('does not alter headings or quotations; only first matching list line is linked',()=>{
  const html=render([block('Vapmart','heading'),block('Vapmart','quote','two'),block('Langkah pertama\nVapmart Journal\nVapmart lainnya','list','three')]);
  assert.equal(count(html),1);
  assert.match(html,/<h2>Vapmart<\/h2>/);
  assert.match(html,/<blockquote><p>Vapmart<\/p><\/blockquote>/);
  assert.match(html,/<li>Vapmart lainnya<\/li>/);
});
test('keeps stored markup escaped and limits automatic anchors to education posts',()=>{
  const input=[block('<script>alert(1)</script> Vapmart & panduan.')];
  const html=render(input);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<script>/);
  assert.equal(count(html),1);
  assert.equal(count(render(input,false)),0);
  assert.equal(count(render([],false)),0);
});
