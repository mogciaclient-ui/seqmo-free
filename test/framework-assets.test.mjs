import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAssetVersion } from '../lib/framework-assets.mjs';
const page=new URL('https://example.com/'),deadline=()=>Date.now()+6000;
const response=body=>({status:200,headers:{'content-type':'application/javascript; charset=utf-8'},body});
test('read an explicit Next.js bootstrap version, never a React version or filename hash',async()=>{
 const calls=[];
 const row=await nextAssetVersion('<script src="/_next/static/react.js"></script><script src="/_next/static/bootstrap.js"></script>',page,async url=>{calls.push(url.pathname);return response(calls.length===1 ? 'r.version="19.3.0"' : 'window.next={version:"16.4.6",appDir:!0}');},deadline());
 assert.equal(row.version,'16.4.6');assert.equal(calls.length,2);assert.doesNotMatch(JSON.stringify(row),/bootstrap.js|19.3/);
});
test('skip external, query-bearing, non-script and unreferenced paths, with at most three requests',async()=>{
 const html=['<script src="https://external.example/_next/static/a.js"></script>','<script src="/_next/static/a.js?token=secret"></script>','<script type="application/ld+json" src="/_next/static/json.js"></script>','<script src="/_next/static/a.js"></script>','<script src="/_next/static/a.js"></script>','<script src="/_next/static/b.js"></script>','<script src="/_next/static/c.js"></script>','<script src="/_next/static/d.js"></script>'].join('');
 const calls=[];assert.equal(await nextAssetVersion(html,page,async url=>{calls.push(url.href);return response('version:"16.4.6"');},deadline()),null);
 assert.equal(calls.length,3);assert.ok(calls.every(url=>url.startsWith(page.origin) && !url.includes('?')));
});
test('redirects, HTML responses, prerelease versions and missing markers do not invent a version',async()=>{
 for(const value of [{...response('window.next={version:"16.4.6"}'),status:302},{...response('window.next={version:"16.4.6"}'),headers:{'content-type':'text/html'}},response('window.next={version:"16.4.6-rc.1"}'),response('/* v16.4.6 */')])assert.equal(await nextAssetVersion('<script src="/_next/static/16.4.6.js"></script>',page,async()=>value,deadline()),null);
});
test('optional lookup failures, deadline and abort preserve bounded scanning',async()=>{
 let calls=0;const html='<script src="/_next/static/a.js"></script>';
 assert.equal(await nextAssetVersion(html,page,async()=>{throw Error('timeout');},deadline()),null);
 assert.equal(await nextAssetVersion(html,page,async()=>{calls++;},Date.now()-1),null);assert.equal(calls,0);
 const c=new AbortController();c.abort();await assert.rejects(nextAssetVersion(html,page,async()=>{calls++;},deadline(),c.signal));assert.equal(calls,0);
});

test('confirm referenced jQuery banner, distinguish filename mismatch, and skip unsafe references',async()=>{
 const {jqueryAssetDeclarations}=await import('../lib/framework-assets.mjs');const calls=[];
 const html='<script src="https://external.example/jquery-1.0.0.js"></script><script src="/jquery-1.10.2.js?secret=x"></script><script src="/jquery-1.10.2.js"></script><script src="/jquery.min.js"></script>';
 const rows=await jqueryAssetDeclarations(html,page,async url=>{calls.push(url);return response('/*! jQuery v3.7.1 | jquery.org/license */\nvar publicCode;');},deadline());assert.equal(calls.length,2);assert.equal(rows[0].version,'3.7.1');assert.equal(rows[0].referenceVersion,'1.10.2');assert.equal(rows[1].referenceVersion,undefined);assert.ok(!JSON.stringify(rows).includes('publicCode'));
 for(const value of [{...response('/*! jQuery v1.10.2 */'),status:302},{...response('/*! jQuery v1.10.2 */'),headers:{'content-type':'text/html'}},response('var anotherVersion="1.10.2";'),response('/*! jQuery v1.10.2-rc.1 */')])assert.deepEqual(await jqueryAssetDeclarations('<script src="/jquery.js"></script>',page,async()=>value,deadline()),[]);
 assert.deepEqual(await jqueryAssetDeclarations('<base href="https://external.example/"><script src="jquery.js"></script>',page,()=>assert.fail(),deadline()),[]);
});

test('Google Hosted Libraries is allowed only for an explicitly linked exact jQuery release path',async()=>{
 const {jqueryAssetDeclarations}=await import('../lib/framework-assets.mjs');let calls=0;const get=async url=>{calls++;assert.equal(url.origin,'https://ajax.googleapis.com');return response('/*! jQuery v1.10.2 | jquery.org/license */');};const html='<script src="https://ajax.googleapis.com/ajax/libs/jquery/1.10.2/jquery.min.js"></script><script src="https://ajax.googleapis.com/other/jquery.js"></script><script src="https://ajax.googleapis.com.evil.example/ajax/libs/jquery/1.10.2/jquery.min.js"></script>';
 const result=await jqueryAssetDeclarations(html,page,get,deadline());assert.equal(calls,1);assert.equal(result[0].version,'1.10.2');assert.ok(result[0].evidence[0].includes('Google公式配信'));
});
