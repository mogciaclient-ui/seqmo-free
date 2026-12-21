import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {reportHtml} from '../lib/pdf.mjs';
const scan=()=>({id:'fixture',url:'https://example.com',assessment:{company:{name:'検証企業'},system:{name:'HP'},companyHearing:{securityMeasures:['UTM・ファイアウォール']},systemHearing:{incidentSupport:'保守契約あり',securityMaintenance:'不明',age:'5〜10年',information:['公開情報のみ'],businessImpact:'ほとんど影響しない'}},result:{date:'2026-12-02',coverage:true,score:70,issues:[{id:'php-version-disclosure',title:'PHPの版が外部表示',level:'info',confidence:'確定',evidence:'PHP 7.4.33'},{id:'headers',title:'ヘッダー不足',level:'medium',confidence:'確定',evidence:'HTTPS応答で未検出の設定: Content-Security-Policy、フレーム表示制限、X-Content-Type-Options、Referrer-Policy、HSTS'},{id:'support-ended-php',title:'PHPサポート終了',category:'部品の古さ',level:'medium',confidence:'可能性が高い',evidence:'PHP 7.4.33'},{id:'retired-analytics',title:'UA',level:'low'}],techs:[{key:'php',name:'PHP',version:'7.4.33',eol:{status:'ended'}}],good:['HTTPS（TLSv1.3）で接続し、サーバーの証明書を検証できました。'],expiries:[]}});
test('merge common causes, keep minor notices aside and preserve raw findings and score',()=>{
 const row=scan(),before=structuredClone(row),v=customerReport(row);
 assert.deepEqual(v.cards.map(c=>c.id),['outdated','defence','retired-analytics']);assert.equal(v.cards[0].issues.length,2);assert.equal(v.cards[1].settings.length,5);assert.equal(v.label,'要対応');assert.equal(v.score,55);assert.equal(v.rows.length,3);assert.equal(v.points.length,0);assert.ok(v.priority);assert.equal(v.notices.length,0);assert.deepEqual(row,before);
});
test('Web and PDF share card numbering and keep technical information collapsed',()=>{
 const row=scan(),web=customerReportHtml(row),pdf=reportHtml(row);
 for(const [i,c] of customerReport(row).cards.entries()){assert.ok(web.includes(`data-finding-id="${c.id}"`));assert.ok(pdf.includes(`data-finding-id="${c.id}"`));assert.ok(web.includes(`cr-number">${i+1}`));}
 assert.ok(web.includes('<details class="cr-details">'));assert.ok(!web.includes('<details class="cr-details" open>'));assert.ok(!pdf.includes('<details class="cr-details" open>'));
 for(const text of ['必要な対応','ヒアリング内容を確認する','診断をやり直す'])assert.ok(!web.includes(text));
});
test('personal information raises priority and combines with unknown maintenance while retaining saved technical score',()=>{
 const row=scan();assert.equal(customerReport(row).cards.find(c=>c.id==='defence').urgency,1);row.assessment.systemHearing.information=['個人情報'];const v=customerReport(row);assert.equal(v.cards.find(c=>c.id==='defence').urgency,0);assert.equal(v.score,50);assert.equal(row.result.score,70);
});
test('missing hearing, withheld versions and unmeasured scores never invent confidence',()=>{
 const row=scan();delete row.assessment;row.result.score=null;row.result.coverage=false;const v=customerReport(row);assert.equal(v.label,'未判定');assert.equal(v.rows.length,0);assert.ok(v.cards.length>0);assert.ok(!v.conclusion.includes('未確認'));
 const html=customerReportHtml({...row,host:'<script>company</script>'});assert.ok(!html.includes('<script>company'));assert.ok(html.includes('&lt;script&gt;'));
});
test('agreed score thresholds and tie ordering are stable without score adjustments',()=>{
 const row=scan();delete row.assessment;for(const [score,label] of [[100,'安心'],[90,'安心'],[89,'要注意'],[60,'要注意'],[59,'要対応'],[0,'要対応']]){row.result.score=score;assert.equal(customerReport(row).label,label);assert.equal(customerReport(row).score,score);}
});
test('PHP advisory candidates remain explicitly unconfirmed and source URLs are escaped',()=>{
 const row=scan();row.result.analysis={status:'unavailable',sources:[{title:'CVE-2026-109618',technology:'PHP',version:'7.4.33',kind:'advisory',url:'https://www.cve.org/CVERecord?id=CVE-2026-109618'}]};
 const html=customerReportHtml(row);assert.ok(!html.includes('CVE-2026-109618'));assert.ok(!html.includes('PHP 7.4の個別記載がありません'));
 row.result.analysis.sources[0].url='javascript:alert(1)';assert.ok(!customerReportHtml(row).includes('javascript:'));
});
test('a withheld Apache version is omitted from Web and PDF while stored data stays intact',()=>{
 const row=scan();row.result.techs.push({key:'apache-http-server',name:'Apache HTTP Server',category:'Webサーバー',evidence:['公開ページのServerヘッダーに記載']});
 const before=structuredClone(row),v=customerReport(row);assert.ok(!v.notices.some(n=>n.id==='technology-unchecked-apache-http-server-unknown'));assert.equal(v.score,55);assert.equal(v.cards.length,3);
 for(const html of [customerReportHtml(row),reportHtml(row)])assert.ok(!html.includes('Webサーバーのバージョンは公開情報から確認できませんでした'));assert.deepEqual(row,before);
});

test('provider references improve explanation while keeping actual version and patch application unconfirmed',()=>{
 const row=scan();row.result.techs.push({key:'apache-http-server',name:'Apache HTTP Server',category:'Webサーバー',providerContext:{providerKey:'heteml',providerName:'ヘテムル',serverHost:'users289.vip.heteml.jp',serverFamily:'users',versionSeries:'2.4',seriesSupport:'supported',evidence:'事業者仕様からの推定',sources:[{title:'公式仕様',url:'https://support.heteml.jp/hc/ja/articles/360042135594'}]}});
 row.result.analysis={providers:[{key:'heteml',roles:[{role:'web'}]}],sources:[{kind:'provider_announcement',providerKey:'heteml',url:'https://www.heteml.jp/info/detail/id/2954/',title:'修正対応',mitigation:{technologyKey:'php',status:'provider_reports_patch'}}]};
 const before=structuredClone(row),v=customerReport(row),html=customerReportHtml(row);assert.equal(v.score,55);assert.ok(!v.notices.some(n=>n.id.startsWith('technology-unchecked')));assert.ok(!html.includes('未修正と断定できません'));assert.ok(!html.includes('360042135594'));assert.ok(!html.includes('/2954/'));assert.deepEqual(row,before);
 row.result.analysis.sources[0].url='https://evil.example/info/detail/id/2954/';assert.ok(!customerReportHtml(row).includes('未修正と断定できません'));
});
