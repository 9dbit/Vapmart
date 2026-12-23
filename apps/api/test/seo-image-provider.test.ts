import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {parseImageProviderUpdate,generateSeoCover} from '../src/seo-image-provider';

test('image model selection accepts supported GPT Image identifiers and rejects text models or custom endpoints',()=>{
 for(const model of ['gpt-image-1','gpt-image-1-mini','gpt-image-1.5','gpt-image-2']){
  assert.equal(parseImageProviderUpdate({model,keyAction:'keep',expectedVersion:1}).model,model);
 }
 for(const model of ['deepseek-chat','gpt-4o','https://example.invalid/image']){
  assert.throws(()=>parseImageProviderUpdate({model,keyAction:'keep',expectedVersion:1}));
 }
 assert.throws(()=>parseImageProviderUpdate({model:'gpt-image-1',keyAction:'keep',apiKey:'disposable-test-secret',expectedVersion:1}));
});

test('cover generator uses only the configured image credential and validates returned WebP bytes',async()=>{
 const nativeFetch=globalThis.fetch,fixture=await sharp({create:{width:120,height:80,channels:3,background:'#8310e8'}}).webp().toBuffer();
 const provider={model:'gpt-image-1',apiKey:'fixture-image-secret-12345',version:1};
 try{
  globalThis.fetch=async(input,init)=>{
   assert.equal(String(input),'https://api.openai.com/v1/images/generations');
   assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer '+provider.apiKey);
   assert.equal(init?.redirect,'error');
   const request=JSON.parse(String(init?.body));
   assert.equal(request.model,'gpt-image-1');assert.equal(request.n,1);assert.equal(request.output_format,'webp');
   return new Response(JSON.stringify({data:[{b64_json:fixture.toString('base64')}]}));
  };
  const result=await generateSeoCover('privasi akun digital',provider,'fixture');
  assert.equal(result.displayMime,'image/webp');// 120x80 fixture is below the 1200px enhancement threshold, so it is upscaled 15x.
  assert.equal(result.width,1800);assert.equal(result.height,1200);
  globalThis.fetch=async()=>new Response(JSON.stringify({data:[{url:'https://example.invalid/image.png'}]}));
  await assert.rejects(generateSeoCover('privasi akun digital',provider,'fixture'),/IMAGE_INVALID_BASE64/);
  globalThis.fetch=async()=>new Response(JSON.stringify({data:[{b64_json:Buffer.from('not an image').toString('base64')}]}));
  await assert.rejects(generateSeoCover('privasi akun digital',provider,'fixture'));
 }finally{globalThis.fetch=nativeFetch;}
});
