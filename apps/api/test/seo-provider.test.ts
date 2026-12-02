import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {providerMasterKey,sealProviderKey,openProviderKey,parseProviderUpdate} from '../src/seo-provider';

test('provider encryption accepts a dedicated 256-bit master key only',()=>{
 for(const invalid of ['','a'.repeat(63),'z'.repeat(64),'a'.repeat(65)])assert.equal(providerMasterKey(invalid),null);
 assert.equal(providerMasterKey('a1'.repeat(32))?.length,32);
});
test('provider credentials have randomized authenticated ciphertext and fail closed on tampering',()=>{
 const master=randomBytes(32),key='disposable-test-key-1234567890';
 const a=sealProviderKey(key,master),b=sealProviderKey(key,master);
 assert.notEqual(a,b);assert.ok(!a.includes(key));assert.equal(openProviderKey(a,master),key);
 const parts=a.split('.');const body=Buffer.from(parts[3],'base64url');body[0]^=1;parts[3]=body.toString('base64url');
 assert.throws(()=>openProviderKey(parts.join('.'),master));
 assert.throws(()=>openProviderKey(a,randomBytes(32)));
 assert.throws(()=>openProviderKey('invalid',master));
});
test('provider settings have explicit keep, replace and clear operations with strict model validation',()=>{
 const base={model:'gpt-test-model',expectedVersion:1};
 const secret='disposable-test-key-1234567890';
 assert.deepEqual(parseProviderUpdate({...base,keyAction:'keep'}),{...base,keyAction:'keep',apiKey:undefined});
 assert.equal(parseProviderUpdate({...base,keyAction:'replace',apiKey:secret}).apiKey,secret);
 assert.equal(parseProviderUpdate({...base,keyAction:'clear'}).apiKey,undefined);
 for(const raw of [{...base,keyAction:'replace'},{...base,keyAction:'keep',apiKey:secret},{...base,keyAction:'replace',apiKey:'bad'},{...base,keyAction:'replace',apiKey:secret+'\n'},{...base,model:'https://evil.invalid',keyAction:'keep'},{...base,keyAction:'keep',baseUrl:'https://evil.invalid'}])assert.throws(()=>parseProviderUpdate(raw));
});
