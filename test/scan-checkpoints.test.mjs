import test from 'node:test';
import assert from 'node:assert/strict';
import { scanSite } from '../lib/scan.mjs';
import { completeReport } from '../lib/scan-outcome.mjs';
const config={critical:35,high:24,medium:11,low:4,info:0,highScoreCap:59,dangerLevel:4,cautionLevel:3};
const row={url:'https://example.com/',config};
const deps=()=>({mail:async()=>({status:'completed',items:[]}),assets:async()=>({status:'completed',items:[]}),wordpress:async()=>({status:'not_applicable',items:[]}),resolve:async()=>({address:'8.8.8.8',family:4}),inspect:async()=>({items:[{key:'ip',value:'8.8.8.8',status:'確認済み'}],tasks:[{key:'dns',state:'completed'}]}),reputation:async()=>({status:'no_match'}),visit:async()=>({status:200,headers:{'content-type':'text/html'},body:'<html><head></head><body>Public page</body></html>',url:new URL(row.url),protocol:'TLSv1.3',certificate:{valid_to:new Date(Date.now()+86400000*200).toUTCString()}}),get:async()=>({status:301,headers:{location:row.url}}),assess:async()=>[],legacyTls:async()=>true,registration:async()=>({kind:'domain',date:'2028-01-01',daysLeft:500}),resolveCaa:async()=>[]});
test('real scan stages checkpoint structured results before optional tasks, never raw HTML or cookies',async()=>{
 const snapshots=[];
 const result=await scanSite(row,config,async(step,issues,good,partial)=>snapshots.push(structuredClone(partial)),{dependencies:deps()});
 assert.ok(snapshots.length>=6);assert.equal(snapshots[0].coverage,false);
 assert.ok(snapshots.some(partial=>partial.good.length && partial.tasks.find(task=>task.key==='settings').state==='queued'));
 assert.equal(result.coverage,true);assert.ok(result.tasks.some(task=>task.key==='domain' && task.state==='completed'));
 assert.ok(!JSON.stringify(snapshots).includes('Public page'));assert.ok(!JSON.stringify(snapshots).includes('valid_to'));
});
test('technology lookup failure does not discard HTTP findings or stop independent domain and infrastructure tasks',async()=>{
 const dependencies=deps();dependencies.assess=async()=>{throw new Error('private failure details');};
 const result=await scanSite(row,config,async()=>{}, {dependencies});
 assert.equal(result.tasks.find(task=>task.key==='technology').state,'error');assert.equal(result.tasks.find(task=>task.key==='domain').state,'completed');assert.ok(result.infrastructure.items.length);
 const report=completeReport(row,result);assert.equal(report.completion.status,'partial');assert.ok(report.good.length);assert.ok(!JSON.stringify(report).includes('private failure'));
});
test('HTTP timeout preserves independent DNS, registration and infrastructure observations',async()=>{
 const dependencies=deps();dependencies.visit=async()=>{throw Object.assign(Error('timeout'),{code:'ETIMEDOUT'});};
 const result=await scanSite(row,config,async()=>{}, {dependencies});
 assert.equal(result.coverage,false);assert.equal(result.tasks.find(task=>task.key==='transport').state,'timeout');assert.ok(result.expiries.some(row=>row.kind==='domain' && row.date));assert.equal(completeReport(row,result).completion.reason,'timeout');
});
test('an already-aborted scan performs no target or metadata requests',async()=>{
 const controller=new AbortController();controller.abort();let called=false;const dependencies=deps();dependencies.resolve=async()=>{called=true;};
 await assert.rejects(scanSite(row,config,async()=>{}, {dependencies,signal:controller.signal}));assert.equal(called,false);
});
test('a referenced public Next.js bootstrap version enables support grading without assuming hidden versions',async()=>{
 const {assessTechnology}=await import('../lib/technology.mjs');
 const dependencies=deps(),get=dependencies.get;
 dependencies.visit=async()=>({status:200,headers:{'content-type':'text/html'},body:'<script src="/_next/static/bootstrap.js"></script>',url:new URL(row.url),protocol:'TLSv1.3',certificate:{valid_to:new Date(Date.now()+86400000*200).toUTCString()}});
 // This fixture uses HTTPS, like the production asset reader.
 dependencies.get=async(url,end)=>url.pathname.endsWith('bootstrap.js') ? {status:200,headers:{'content-type':'text/javascript'},body:'window.next={version:"16.4.6",appDir:!0}'} : get(url,end);
 dependencies.assess=(declarations,sink)=>assessTechnology(declarations,sink,async()=>[{name:'16',isEol:false}]);
 const result=await scanSite(row,config,async()=>{},{dependencies});
 assert.equal(result.techs.find(t=>t.key==='nextjs').version,'16.4.6');
 assert.equal(result.categoryGrades.find(g=>g.key==='vulnerability').grade,'good');
 assert.equal(result.coveragePercent,100);
 dependencies.get=async(url,end)=>url.pathname.endsWith('bootstrap.js') ? {status:200,headers:{'content-type':'text/javascript'},body:'/* version withheld */'} : get(url,end);
 const unknown=await scanSite(row,config,async()=>{},{dependencies});
 assert.equal(unknown.categoryGrades.find(g=>g.key==='vulnerability').grade,'unchecked');
 assert.equal(unknown.techs.find(t=>t.key==='nextjs').version,undefined);
});

test('hosting context replaces the generic missing-version limitation without turning an inferred series into a detected version',async()=>{
 const {assessTechnology}=await import('../lib/technology.mjs');const dependencies=deps(),visit=dependencies.visit;
 dependencies.visit=async()=>({...await visit(),headers:{'content-type':'text/html',server:'Apache'}});
 dependencies.assess=(declarations,sink)=>assessTechnology(declarations,sink,async()=>[]);
 dependencies.hostingContext=async techs=>techs.map(t=>t.key==='apache-http-server'?{...t,providerContext:{providerKey:'heteml',providerName:'ヘテムル',serverFamily:'users',versionSeries:'2.4',seriesSupport:'supported'}}:t);
 const result=await scanSite(row,config,async()=>{},{dependencies});const apache=result.techs.find(t=>t.key==='apache-http-server');assert.equal(apache.version,undefined);assert.equal(apache.eol,undefined);assert.equal(apache.supportCheck.status,'partial');assert.ok(result.limitations.some(s=>s.includes('2.4')));assert.ok(!result.limitations.some(s=>s.includes('バージョンの明示がないため')));
});

test('unconfigured or failed reputation is unchecked and explicit, never excluded from coverage',async()=>{
 for(const reputation of [{status:'not_configured'},{status:'unchecked',reason:'access_denied'},{status:'unchecked',reason:'timeout'}]){
 const dependencies=deps();dependencies.reputation=async()=>reputation;const result=await scanSite(row,config,async()=>{},{dependencies});assert.equal(result.categoryGrades.find(g=>g.key==='trust').grade,'unchecked');assert.ok(result.limitations.some(s=>s.includes('危険サイト登録')));assert.equal(result.tasks.find(t=>t.key==='reputation').state,reputation.status==='not_configured'?'skipped':reputation.reason==='timeout'?'timeout':'error');assert.equal(completeReport(row,result).reputation.status,reputation.status);
 }
});
test('CAA absence and lookup error are different, and domain lookup failure cannot be silently skipped',async()=>{
 const dependencies=deps();dependencies.resolveCaa=async()=>{throw Object.assign(Error('absent'),{code:'ENODATA'});};const absent=await scanSite(row,config,async()=>{},{dependencies});assert.equal(absent.infrastructure.items.find(i=>i.key==='caa').value,'CAAレコードなし');assert.equal(absent.tasks.find(t=>t.key==='infrastructure').state,'completed');
 dependencies.resolveCaa=async()=>{throw Object.assign(Error('timeout'),{code:'ETIMEDOUT'});};dependencies.registration=async()=>({kind:'domain',lookupStatus:'unavailable'});const failed=await scanSite(row,config,async()=>{},{dependencies});assert.equal(failed.infrastructure.items.find(i=>i.key==='caa').status,'未確認');assert.equal(failed.tasks.find(t=>t.key==='infrastructure').state,'timeout');assert.equal(failed.tasks.find(t=>t.key==='domain').state,'error');assert.equal(completeReport(row,failed).completion.status,'partial');
});
test('script body supersedes a misleading jQuery filename but keeps independently declared versions',async()=>{
 const {assessTechnology}=await import('../lib/technology.mjs');const dependencies=deps(),visit=dependencies.visit;
 dependencies.visit=async()=>({...await visit(),body:'<script src="/jquery-1.10.2.js"></script><script src="https://external.example/jquery-2.0.0.js"></script>'});dependencies.get=async url=>url.pathname==='/jquery-1.10.2.js'?{status:200,headers:{'content-type':'application/javascript'},body:'/*! jQuery v3.7.1 | jquery.org/license */'}:{status:301,headers:{location:row.url}};
 dependencies.assess=(declarations,sink)=>assessTechnology(declarations,sink,async()=>[{name:'3',isEol:false},{name:'2',isEol:true}]);const result=await scanSite(row,config,async()=>{},{dependencies});assert.deepEqual(result.techs.filter(t=>t.key==='jquery').map(t=>t.version).sort(),['2.0.0','3.7.1']);assert.ok(result.techs.find(t=>t.version==='3.7.1').evidence[0].includes('本文'));assert.ok(!JSON.stringify(result).includes('referenceVersion'));
});

test('mail checks are never run while explicitly selected system inspection remains available',async()=>{
 const dependencies=deps();let calls=0;
 dependencies.mail=async()=>{calls++;throw Error('mail checks must not run');};dependencies.inspection=async()=>({status:'skipped',items:[]});
 const result=await scanSite({...row,assessment:{inspection:{consented:true}}},config,async()=>{},{dependencies});
 assert.equal(calls,0);assert.equal(result.extendedChecks.mail,undefined);assert.equal(result.extendedChecks.inspection.status,'skipped');assert.ok(!result.tasks.some(task=>task.key==='mail'));
});

test('v4 excludes CMS lookups and plugin scanning, and runs optional inspection once after infrastructure',async()=>{
 const dependencies=deps();let inspections=0,plugins=0,assessed=[];
 dependencies.visit=async()=>({status:200,headers:{'content-type':'text/html'},body:'<html><head><meta name="generator" content="WordPress 6.2"></head></html>',url:new URL(row.url),certificate:{valid_to:new Date(Date.now()+86400000*200).toUTCString()}});
 dependencies.inspect=async()=>({items:[{key:'cdn',value:'Test CDN',status:'確認済み'}],tasks:[]});
 dependencies.assess=async declarations=>{assessed=declarations;return [];};
 dependencies.wordpress=async()=>{plugins++;return {status:'completed',items:[]};};
 dependencies.inspection=async(target,options)=>{inspections++;assert.equal(options.proxy,true);return {status:'skipped',items:[]};};
 const result=await scanSite({...row,assessment:{systemHearingVersion:4,inspection:{consented:true}}},config,async()=>{},{dependencies});
 assert.equal(inspections,1);assert.equal(plugins,0);assert.ok(!assessed.some(d=>d.key==='wordpress'));assert.equal(result.tasks.find(t=>t.key==='wordpress').state,'not_applicable');
});
