// Explicit, compare-and-swap replacement after a verified fresh live diagnosis.
// Auth tokens and diagnostic bodies are never printed.
import {execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {matchesDemo} from '../lib/demo-preset.mjs';
const {values}=parseArgs({options:{project:{type:'string'},scan:{type:'string'},expected:{type:'string'},apply:{type:'boolean',default:false}}});
if(values.project!=='seqmo-1ea1a'||![values.scan,values.expected].every(v=>/^[a-f0-9-]{36}$/i.test(v || '')))throw Error('Specify the existing project, new scan ID and expected saved scan ID.');
let token;try{token=execFileSync('gcloud',['auth','print-access-token','--project',values.project],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();}catch{throw Error('Google Cloud authentication failed.');}
const base=`https://firestore.googleapis.com/v1/projects/${values.project}/databases/(default)/documents/`;
const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
function network(url,options={}){
 const config=[`url = ${JSON.stringify(url)}`,`request = ${JSON.stringify(options.method || 'GET')}`,'silent','show-error','connect-timeout = 15','max-time = 35',`write-out = "\\n%{http_code}"`];
 for(const [key,value] of Object.entries(options.headers || {}))config.push(`header = ${JSON.stringify(`${key}: ${value}`)}`);
 if(options.body)config.push(`data-binary = ${JSON.stringify(options.body)}`);
 let output;try{output=execFileSync('curl',['--config','-'],{input:config.join('\n'),encoding:'utf8',maxBuffer:4*1024*1024,stdio:['pipe','pipe','pipe']});}catch(error){const detail=String(error.stderr || '').replaceAll(token,'[redacted]').slice(0,500);throw Error(`Connection failed (${error.status}): ${detail}`);}
 const split=output.lastIndexOf('\n');return new Response(output.slice(0,split),{status:Number(output.slice(split+1))});
}

function decode(v){
 if(v.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k,x])=>[k,decode(x)]));
 if(v.arrayValue)return (v.arrayValue.values || []).map(decode);
 if(v.integerValue!==undefined)return Number(v.integerValue);
 if(v.doubleValue!==undefined)return v.doubleValue;
 if(v.nullValue!==undefined)return null;
 return v.stringValue ?? v.booleanValue ?? v.timestampValue;
}
function encode(v){
 if(v===null)return {nullValue:null};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 if(typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,encode(x)]))}};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='boolean')return {booleanValue:v};
 if(typeof v==='number'&&Number.isFinite(v))return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
 throw Error('Unsupported report field; no update made.');
}
async function read(path){const response=await network(base+path,{headers,signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error(`Read failed: ${response.status}`);const raw=await response.json();return {data:decode({mapValue:{fields:raw.fields}}),updateTime:raw.updateTime};}
const current=await read('seqmo_demo/seqmo-v1');
if(current.data.scan?.id===values.scan){console.log(JSON.stringify({updated:false,alreadySaved:true,id:values.scan}));process.exit(0);}
if(current.data.scan?.id!==values.expected)throw Error('Saved result changed; no update made.');
const {data:scan}=await read(`seqmo_scans/${values.scan}`);
if(!matchesDemo(scan)||scan.started<=current.data.savedAt||scan.result?.completion?.status!=='complete'||scan.result?.extendedChecks?.assets?.status!=='completed'||!scan.result.tasks.some(t=>t.key==='assets'&&t.state==='completed'))throw Error('Fresh matching diagnosis is not fully complete; no update made.');
const {company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther}=scan.assessment;
const snapshot={id:scan.id,url:scan.url,state:'completed',result:scan.result,assessment:{company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther}};
if(values.apply){
 const data={savedAt:Date.now(),scan:snapshot,replacedScanId:values.expected};
 const response=await network(base+'seqmo_demo/seqmo-v1?currentDocument.updateTime='+encodeURIComponent(current.updateTime),{method:'PATCH',headers,body:JSON.stringify({fields:encode(data).mapValue.fields}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error(`Replacement failed: ${response.status}`);
 const saved=await read('seqmo_demo/seqmo-v1');if(saved.data.scan?.id!==values.scan)throw Error('Replacement verification failed.');
}
console.log(JSON.stringify({updated:values.apply,id:scan.id,previousId:values.expected,completion:scan.result.completion.status,assets:scan.result.extendedChecks.assets.status,certificateSource:scan.result.extendedChecks.assets.source}));
