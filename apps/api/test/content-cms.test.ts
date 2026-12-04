import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defaultWebsiteConfig,parseArticle,parseArticleQuery,parseArticleState,parseSocialUrl,parseWebsiteConfig,parseWebsiteSave,requirePublishable} from '../src/content-validation';
import {defaultWebsiteConfig as frontendDefaults} from '../../web/src/lib/content-types';

const draft=()=>({idempotencyKey:randomUUID(),title:'Panduan pesanan',slug:'panduan-pesanan',excerpt:'',coverUrl:'',coverAlt:'',blocks:[]});
test('website defaults match the storefront and migration, without fake social profiles or article seeds',()=>{
 assert.deepEqual(defaultWebsiteConfig,frontendDefaults);
 assert.deepEqual(parseWebsiteConfig(defaultWebsiteConfig),defaultWebsiteConfig);
 const migration=readFileSync(new URL('../sql/038_content_cms.sql',import.meta.url),'utf8');
 const seededConfig=JSON.parse(/VALUES\(true,'([\s\S]+?)'::jsonb\)/.exec(migration)![1]);
 assert.deepEqual(seededConfig,defaultWebsiteConfig);
 assert.ok(!/INSERT INTO content\.articles/i.test(migration));
 assert.deepEqual(Object.values(defaultWebsiteConfig.socials),['','','','']);
});
test('website edits reject duplicated/missing blocks, hiding products, stale-version omissions and arbitrary fields',()=>{
 const config=structuredClone(defaultWebsiteConfig);
 assert.equal(parseWebsiteSave({config,expectedVersion:1}).expectedVersion,1);
 assert.throws(()=>parseWebsiteSave({config}));
 assert.throws(()=>parseWebsiteSave({config,expectedVersion:'1'}));
 assert.throws(()=>parseWebsiteSave({config,expectedVersion:1,script:'alert(1)'}));
 assert.throws(()=>parseWebsiteConfig({...config,sections:config.sections.slice(1)}));
 assert.throws(()=>parseWebsiteConfig({...config,sections:config.sections.map(s=>({...s,id:'products'}))}));
 assert.throws(()=>parseWebsiteConfig({...config,sections:config.sections.map(s=>({...s,visible:s.id!=='products'}))}));
 const hiddenCategories=parseWebsiteConfig({...config,sections:config.sections.map(s=>({...s,visible:s.id==='categories'?false:s.visible}))});
 assert.equal(hiddenCategories.sections.find(s=>s.id==='categories')?.visible,true,'category navigation is a fixed visible home section');
 assert.throws(()=>parseWebsiteConfig({...config,sections:config.sections.map(s=>({...s,html:'<script>'}))}));
 assert.throws(()=>parseWebsiteConfig({...config,productsPerCategory:1}));
 assert.throws(()=>parseWebsiteConfig({...config,productsPerCategory:13}));
 assert.throws(()=>parseWebsiteConfig({...config,categoryIds:['not-an-id']}));
 const id=randomUUID();assert.throws(()=>parseWebsiteConfig({...config,categoryIds:[id,id.toUpperCase()]}));
 assert.deepEqual(parseWebsiteConfig({...config,sections:[...config.sections].reverse(),categoryIds:[id],productsPerCategory:12}).categoryIds,[id]);
 assert.throws(()=>parseWebsiteConfig({...config,socials:{...config.socials,arbitrary:'https://example.invalid'}}));
});
test('social URLs point only to HTTPS platform profiles and cannot become arbitrary executable links',()=>{
 for(const [platform,url] of [
  ['facebook','https://www.facebook.com/example.page'],['facebook','https://facebook.com/profile.php?id=123456789'],
  ['instagram','https://www.instagram.com/example.store/'],['youtube','https://youtube.com/@example'],
  ['youtube','https://www.youtube.com/channel/UC0123456789'],['tiktok','https://www.tiktok.com/@example.store'],
 ] as const)assert.equal(parseSocialUrl(url,platform),url);
 for(const url of ['javascript:alert(1)','data:text/html,alert(1)','http://instagram.com/example','https://instagram.com.evil.invalid/example',
  'https://evil.invalid/?instagram.com','https://user:pass@instagram.com/example','https://instagram.com:8443/example',
  'https://instagram.com/','https://instagram.com/example#hidden','https://instagram.com/example?redirect=https://evil.invalid',
  'https://instagram.com/p/123','https://instagram.com/example/reels'])assert.throws(()=>parseSocialUrl(url,'instagram'),url);
 assert.throws(()=>parseSocialUrl('https://www.youtube.com/watch?v=example','youtube'));
 assert.throws(()=>parseSocialUrl('https://www.tiktok.com/example','tiktok'));
 assert.equal(parseSocialUrl('','instagram'),'');
});
test('article drafts have strict payload, slug, block and media validation',()=>{
 const input=draft();assert.equal(parseArticle(input).title,input.title);
 assert.throws(()=>parseArticle({...input,status:'published'}));
 assert.throws(()=>parseArticle({...input,slug:'../private'}));
 assert.throws(()=>parseArticle({...input,title:'Hello\nworld'}));
 assert.throws(()=>parseArticle({...input,title:'aa'}));
 assert.throws(()=>parseArticle({...input,excerpt:'x'.repeat(321)}));
 assert.throws(()=>parseArticle({...input,idempotencyKey:undefined}));
 assert.throws(()=>parseArticle({...input,coverUrl:'https://evil.invalid/image.png',coverAlt:'Image'}));
 assert.throws(()=>parseArticle({...input,coverUrl:'/api/media/'+randomUUID()}));
 assert.throws(()=>parseArticle({...input,coverUrl:'/api/media/'+randomUUID()+'?script=1',coverAlt:'Image'}));
 const cover='/api/media/'+randomUUID();assert.equal(parseArticle({...input,coverUrl:cover,coverAlt:'Photo'}).coverUrl,cover);
 const block={id:randomUUID(),type:'paragraph',text:'Text <script>alert(1)</script> remains literal text.'};
 assert.equal(parseArticle({...input,blocks:[block]}).blocks[0].text,block.text);
 assert.throws(()=>parseArticle({...input,blocks:[{...block,type:'html'}]}));
 assert.throws(()=>parseArticle({...input,blocks:[{...block,text:''}]}));
 assert.throws(()=>parseArticle({...input,blocks:[{...block,style:'background:url(...)'}]}));
 assert.throws(()=>parseArticle({...input,blocks:[block,block]}));
 assert.throws(()=>parseArticle({...input,blocks:Array.from({length:101},()=>({...block,id:randomUUID()}))}));
 assert.throws(()=>parseArticle({...input,blocks:Array.from({length:11},()=>({...block,id:randomUUID(),text:'x'.repeat(10000)}))}));
 const {idempotencyKey,...fields}=input;
 assert.equal(parseArticle({...fields,expectedVersion:2},true).expectedVersion,2);
 assert.throws(()=>parseArticle(fields,true));
 assert.throws(()=>parseArticle({...fields,expectedVersion:2,idempotencyKey},true));
});
test('publication requires content, and public filters cannot request unpublished data',()=>{
 const input=parseArticle(draft());assert.throws(()=>requirePublishable(input));
 assert.throws(()=>requirePublishable({...input,excerpt:'Article summary',blocks:[{id:randomUUID(),type:'heading',text:'Heading is not a complete article body'}]}));
 assert.doesNotThrow(()=>requirePublishable({...input,excerpt:'Article summary',blocks:[{id:randomUUID(),type:'paragraph',text:'The article content is at least twenty characters.'}]}));
 assert.equal(parseArticleState({status:'archived',expectedVersion:1}).status,'archived');
 assert.throws(()=>parseArticleState({status:'published',expectedVersion:1,publishedAt:'2000-01-01'}));
 assert.throws(()=>parseArticleState({status:'deleted',expectedVersion:1}));
 assert.equal(parseArticleQuery({},true).pageSize,12);
 assert.equal(parseArticleQuery({status:'draft',q:'hello'}).status,'draft');
 assert.throws(()=>parseArticleQuery({status:'draft'},true));
 assert.throws(()=>parseArticleQuery({q:'test'},true));
 assert.throws(()=>parseArticleQuery({page:['1','2']}));
 assert.throws(()=>parseArticleQuery({pageSize:'51'}));
 assert.throws(()=>parseArticleQuery({status:'unknown'}));
});

test('article SEO overrides are optional, bounded and cannot accept canonical or script settings',()=>{
 const input=draft(),seo={title:'Judul pencarian',description:'Ringkasan khusus pencarian.',noindex:true};
 assert.equal(parseArticle(input).seo,undefined);
 assert.deepEqual(parseArticle({...input,seo}).seo,seo);
 assert.deepEqual(parseArticle({...input,seo:{title:'',description:'',noindex:false}}).seo,{title:'',description:'',noindex:false});
 for(const invalid of [null,{}, {...seo,noindex:'false'},{...seo,title:'x'.repeat(71)},{...seo,description:'x'.repeat(171)},{...seo,title:'A\nB'},{...seo,canonical:'https://elsewhere.invalid/'}])assert.throws(()=>parseArticle({...input,seo:invalid}));
});
