import test from 'node:test';import assert from 'node:assert/strict';import {diagnosticNotes} from '../lib/diagnostic-notes.mjs';import {customerReportHtml} from '../lib/customer-report.mjs';import {reportHtml} from '../lib/pdf.mjs';
test('collection failures, skipped reputation, partial research and public limits remain visible with different meanings',()=>{
 const result={score:70,coverage:true,tasks:[{key:'domain',state:'error'}],reputation:{status:'not_configured'},analysis:{status:'ready',lookups:[{technology:'PHP',version:'7.4.33',status:'unavailable'}],releaseLookups:[{technology:'jQuery',status:'unavailable'}],providers:[{name:'ヘテムル',lookupStatus:'partial'}]},limitations:['TLS 1.0は試行結果だけでは対応の有無を判断できませんでした。'],upkeep:'未確認',infrastructure:{items:[{key:'os',label:'OS',status:'未確認',evidence:'公開応答に明示なし'}]}};
 const before=structuredClone(result),notes=diagnosticNotes(result);assert.equal(notes.length,2);assert.ok(notes[0].technical.evidence.some(v=>v.includes('未設定')));assert.ok(notes[0].technical.evidence.some(v=>v.includes('PHP')));assert.ok(notes[0].technical.evidence.some(v=>v.includes('TLS 1.0')));assert.ok(notes[1].technical.evidence.some(v=>v.includes('OS')));assert.deepEqual(result,before);
 const scan={url:'https://example.com',result};assert.ok(customerReportHtml(scan).includes('<details class="cr-notice-details">'));assert.ok(reportHtml(scan).includes('<details class="cr-notice-details" open>'));assert.ok(reportHtml(scan).includes('未設定'));
});
test('completed no-match and no-recent-announcement are never rendered as errors; contract data is omitted',()=>{
 const notes=diagnosticNotes({reputation:{status:'no_match'},tasks:[{key:'reputation',state:'completed'}],analysis:{status:'ready',lookups:[{status:'checked'}],providers:[{lookupStatus:'no_recent_match'}]},infrastructure:{items:[{key:'hosting',label:'契約先',status:'未確認',evidence:'契約書は未確認'}]}});assert.deepEqual(notes,[]);
});

test('a supported Next.js version and Vercel delivery do not establish the hidden runtime or web server',()=>{
 const result={techs:[{key:'nextjs',version:'16.4.6',eol:{status:'supported'}}],infrastructure:{items:[{key:'cdn',label:'配信サービス',status:'推定',value:'Vercel'},{key:'webServer',label:'Webサーバー',status:'未確認'},{key:'runtime',label:'実行環境',status:'未確認'}]}};
 const notes=diagnosticNotes(result);assert.deepEqual(notes.map(n=>n.id),['public-information-limits']);assert.equal(notes[0].technical.evidence.length,2);assert.ok(notes[0].technical.evidence.some(e=>e.startsWith('実行環境：')&&e.includes('確定していません')));assert.ok(notes[0].technical.evidence.some(e=>e.startsWith('Webサーバー：')&&e.includes('推測していません')));assert.equal(result.infrastructure.items[2].value,undefined);
});

test('verified managed delivery explains known architecture and responsibility without inventing a runtime or listing contracts',()=>{
 const result={score:100,techs:[{key:'nextjs',version:'16.4.6',evidence:['参照スクリプトに明示']}],infrastructure:{items:[{key:'cdn',value:'Vercel',status:'推定'},{key:'ipOwner',value:'VERCEL-09',status:'確認済み'},{key:'hosting',label:'契約先',status:'未確認',evidence:'非公開'},{key:'runtime',label:'実行環境',status:'未確認'},{key:'os',label:'OS',status:'未確認',evidence:'未公開'}]}};
 const before=structuredClone(result),notes=diagnosticNotes(result);assert.deepEqual(notes.map(n=>n.id),['managed-delivery','public-information-limits']);assert.ok(notes[0].technical.evidence.some(v=>v.includes('Next.js 16.4.6')));assert.ok(notes[0].technical.message.includes('別サーバー'));assert.equal(notes[0].technical.sources.length,2);assert.ok(!JSON.stringify(notes).includes('契約'));assert.deepEqual(result,before);
 result.infrastructure.items[1].value='OTHER';assert.ok(!diagnosticNotes(result).some(n=>n.id==='managed-delivery'));
});
