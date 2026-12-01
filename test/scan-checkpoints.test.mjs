import test from 'node:test';
import assert from 'node:assert/strict';
import { scanSite } from '../lib/scan.mjs';
import { completeReport } from '../lib/scan-outcome.mjs';
const config={critical:35,high:24,medium:11,low:4,info:0,highScoreCap:59,dangerLevel:4,cautionLevel:3};
const row={url:'https://example.com/',config};
const deps=()=>({resolve:async()=>({address:'8.8.8.8',family:4}),inspect:async()=>({items:[{key:'ip',value:'8.8.8.8',status:'確認済み'}],tasks:[{key:'dns',state:'completed'}]}),reputation:async()=>({status:'no_match'}),visit:async()=>({status:200,headers:{'content-type':'text/html'},body:'<html><head></head><body>Public page</body></html>',url:new URL(row.url),protocol:'TLSv1.3',certificate:{valid_to:new Date(Date.now()+86400000*200).toUTCString()}}),get:async()=>({status:301,headers:{location:row.url}}),assess:async()=>[],legacyTls:async()=>true,registration:async()=>({kind:'domain',date:'2028-01-01',daysLeft:500}),resolveCaa:async()=>[]});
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
