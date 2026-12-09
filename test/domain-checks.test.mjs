import test from 'node:test';import assert from 'node:assert/strict';
import {inspectDomainAssets,certificateNames,domainFor} from '../lib/domain-checks.mjs';
import {inspectWordpressAssets,wordpressAssets,olderVersion} from '../lib/wordpress-checks.mjs';
const absent=()=>{throw Object.assign(Error('missing'),{code:'ENODATA'});};
function resolver(txt={}){return {resolveTxt:async name=>{if(txt[name] instanceof Error)throw txt[name];return txt[name] || [];},resolveMx:async()=>[{exchange:'mail.example.com',priority:10}]};}
test('domain scope handles private hosting and IP addresses',()=>{assert.equal(domainFor('tenant.github.io'),'tenant.github.io');assert.equal(domainFor('127.0.0.1'),null);});
test('certificate candidates exclude wildcards, unrelated domains and invalid labels and are bounded',()=>{
 assert.deepEqual(certificateNames([{name_value:'*.example.com\nwww.example.com\na.example.com\nevilexample.com\nx.other.com\n<script>.example.com\nwww.example.com'}],'example.com'),['a.example.com','www.example.com']);
});
test('asset inventory uses DNS only, distinguishes dangling aliases from timeouts and discloses failed CT lookup',async()=>{
 const result=await inspectDomainAssets('example.com',{certificates:async()=>[{name_value:'old.example.com'}],resolver:{resolveCname:async n=>n==='old.example.com'?['removed.vendor.net']:[],resolve4:async n=>n==='example.com'?['8.8.8.8']:[],resolve6:async()=>[]}});
 assert.equal(result.items.find(v=>v.key==='old.example.com').status,'要確認');assert.match(result.items.find(v=>v.key==='old.example.com').detail,/取得できるとは判定していません/);
 const partial=await inspectDomainAssets('example.com',{certificates:async()=>{throw Error('CT offline');},resolver:{resolveCname:absent,resolve4:async()=>['8.8.8.8'],resolve6:absent}});assert.equal(partial.status,'partial');assert.equal(partial.items[0].status,'未確認');
});
test('WordPress checks compare only same-host asset hints against matching official slugs',async()=>{
 const html='<script src="/wp-content/plugins/sample/js/app.js?ver=1.0.0"></script><link href="https://other.example/wp-content/themes/other/a.css?ver=1.0"><script src="/wp-content/plugins/hash/a.js?ver=abcdef"></script>';
 assert.equal(wordpressAssets(html,new URL('https://example.com')).length,1);
 const result=await inspectWordpressAssets(html,new URL('https://example.com'),{lookup:async()=>({slug:'sample',version:'2.0'})});assert.equal(result.items[0].status,'要確認');assert.match(result.items[0].detail,/キャッシュ/);
 const unknown=await inspectWordpressAssets(html,new URL('https://example.com'),{lookup:async()=>({slug:'unrelated',version:'2.0'})});assert.equal(unknown.items[0].status,'未確認');assert.equal(olderVersion('2.10','2.9'),false);assert.equal(olderVersion('1.2-beta','1.3'),null);
});
