import test from 'node:test';
import assert from 'node:assert/strict';
import {inferProviders,officialAnnouncementUrl,parseAnnouncementIndex,parseAnnouncementArticle,researchProviders} from '../lib/provider-research.mjs';
import {analyzeReport} from '../lib/report-analysis.mjs';
import {reportDocumentHtml} from '../lib/pdf.mjs';
const infra=(key,value,status='確認済み')=>({key,value,status});
const result={issues:[],good:[],limitations:[],techs:[{key:'php',name:'PHP',version:'7.4.33'}],infrastructure:{items:[infra('mx','mx01.lolipop.jp'),infra('ns','dns01.muumuu-domain.com、dns02.muumuu-domain.com'),infra('asn','AS7506')]}};
const now=Date.parse('2026-12-01T03:00:00Z');
const html=body=>new Response(body,{headers:{'content-type':'text/html'}});
test('service inferences distinguish mail, DNS and possible hosting without trusting lookalike names or ASN alone',()=>{
 const providers=inferProviders(result);
 assert.deepEqual(providers.map(p=>p.key),['lolipop','muumuu']);
 assert.equal(providers[0].roles.find(r=>r.role==='web').confidence,'可能性あり');
 assert.deepEqual(providers[1].roles.map(r=>r.role),['dns']);
 for(const value of ['mx01.lolipop.jp.attacker.test','fakelolipop.jp'])assert.equal(inferProviders({infrastructure:{items:[infra('mx',value)]}}).length,0);
 assert.equal(inferProviders({infrastructure:{items:[infra('asn','AS7506')]}}).length,0);
 assert.equal(inferProviders({infrastructure:{items:[infra('mx','mx01.lolipop.jp','未確認')]}}).length,0);
});
test('only fixed official announcement URLs are allowed',()=>{
 for(const value of ['https://lolipop.jp.attacker.test/info/news/1/','https://evil.test/info/news/1/','http://lolipop.jp/info/news/1/','https://user@lolipop.jp/info/news/1/','/info/news/1/?secret=x','/info/news/1/#x','/login'])assert.equal(officialAnnouncementUrl('lolipop',value),null,value);
 assert.ok(officialAnnouncementUrl('lolipop','/info/news/1/'));
});
test('dated index entries exclude old or future posts and off-site or query links',()=>{
 const page='<ul>'+[['2026/11/30','/info/news/1/'],['2026/12/02','/info/news/2/'],['2020/01/01','/info/news/3/'],['2026/11/30','https://evil.test/info/news/4/']].map(([date,url])=>`<li><time>${date}</time><a href="${url}">サービスの重要なお知らせ</a></li>`).join('')+'</ul>';
 assert.deepEqual(parseAnnouncementIndex('lolipop',page,now).map(row=>row.url),['https://lolipop.jp/info/news/1/']);
});
test('article extraction keeps recovery updates after malformed paragraph boundaries',()=>{
 const detail=parseAnnouncementArticle('<div itemtype="http://schema.org/Article"><p itemprop="articleBody">メール障害が発生しています。<hr>11月30日更新：復旧いたしました。</div>');
 assert.ok(detail.excerpt.includes('復旧いたしました'));assert.equal(detail.status,'対応・復旧の記載あり');
});
test('official research rejects an external redirect and keeps provider inference without fabricating news',async()=>{
 const calls=[];const research=await researchProviders(result,{now,request:async url=>{calls.push(url.href);return new Response('',{status:302,headers:{location:'https://evil.test/article'}});}});
 assert.equal(research.announcements.length,0);assert.ok(research.providers.every(p=>p.lookupStatus==='unavailable'));
 assert.ok(calls.every(url=>url.startsWith('https://lolipop.jp/')||url.startsWith('https://muumuu-domain.com/')));
});
test('relevant official announcements are interpreted inside their finding without a service summary',async()=>{
 const provider={key:'lolipop',name:'ロリポップ！',roles:[{role:'web',label:'Web',confidence:'可能性あり'}]};
 const announcement={providerKey:'lolipop',providerName:'ロリポップ！',title:'PHPへの独自パッチ適用のお知らせ',url:'https://lolipop.jp/info/news/1/',published:'2026-11-20',excerpt:'サポート終了版にも独自パッチを適用しました。'};
 const issue={id:'support-ended-php',title:'PHPのサポート終了版が使われている可能性があります',level:'medium',confidence:'可能性が高い',fix:'更新してください。',evidence:'公開ヘッダーのPHP 7.4.33',impact:'更新停止の可能性'};
 const target={...result,issues:[issue]};let input;
 const analysis=await analyzeReport(target,{config:{url:new URL('https://api.openai.com/v1/chat/completions'),limit:5,model:'fixture',token:'fixture'},reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),providers:async()=>({providers:[provider],announcements:[announcement]}),request:async(url,options)=>{
  input=JSON.parse(options.body);const data=JSON.parse(input.messages[1].content);const source=data.sources.find(s=>s.kind==='provider_announcement');
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({findings:[{issueId:issue.id,text:'独自パッチがあるため、版番号だけでは未修正と判断できません。対象契約への適用は未確認です。',action:'利用サービスとパッチの適用状況を先に確認してください。',evidenceIds:[issue.id,'technology-1','provider-lolipop'],sourceIds:[source.id]}]})}}]});
 }});
 assert.equal(analysis.status,'ready');assert.deepEqual(input.response_format.json_schema.schema.required,['findings']);
 const scan={id:'a',url:'https://example.com/',result:{...target,analysis,expiries:[],date:new Date(now).toISOString(),score:null}};
 const before=structuredClone(scan),output=reportDocumentHtml(scan);
 assert.ok(!output.includes('利用サービスに関する見解'));assert.ok(!output.includes('診断の解説'));
 assert.ok(output.includes(announcement.title));assert.ok(output.includes('2026-11-20'));assert.ok(output.includes(announcement.url));
 assert.ok(output.includes('利用サービスとパッチの対応状況を先に確認してください。'));assert.equal(output.split('バージョンだけでは未修正').length-1,1);
 assert.deepEqual(scan,before);
});
