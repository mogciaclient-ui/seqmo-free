import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {reportHtml} from '../lib/pdf.mjs';
const fixture=(hearing={},issues=[])=>({assessment:{company:{name:'顧客企業'},systemHearing:hearing},result:{coverage:true,score:80,issues,good:[]}});
const ended={id:'support-ended-php',category:'部品の古さ',level:'medium',title:'PHPサポート終了',evidence:'PHP 7.4'};
test('combines an observed old component with explicitly absent maintenance, without altering saved facts',()=>{
 const scan=fixture({systemType:'EC',securityMaintenance:'実施していない',manager:'制作・開発会社'},[ended]);
 const before=structuredClone(scan),p=customerReport(scan).priority;
 assert.match(p.title,/点検・更新も止まって/);assert.match(p.action,/修正提供の有無/);assert.ok(p.evidence.some(x=>x.includes('技術検査')));assert.ok(p.evidence.some(x=>x.includes('実施していない')));assert.deepEqual(scan,before);
 for(const html of [customerReportHtml(scan),reportHtml(scan)]){assert.ok(html.includes(p.title));assert.ok(html.includes('最初の一手'));assert.ok(html.includes(p.action));}
});
test('major business interruption with no responder outranks ordinary settings',()=>{
 const scan=fixture({systemType:'EC',businessImpact:'大きく影響する',incidentSupport:'対応先なし'},[{id:'headers',level:'medium',title:'設定不足'}]);
 const p=customerReport(scan).priority;assert.match(p.title,/復旧を任せる/);assert.match(p.impact,/注文や決済/);assert.match(p.action,/連絡先と対応時間/);
});
test('urgent observed findings outrank a general management gap',()=>{
 const scan=fixture({businessImpact:'大きく影響する',incidentSupport:'対応先なし'},[{id:'form',level:'high',title:'フォーム送信の暗号化なし'}]);
 const p=customerReport(scan).priority;assert.ok(p.evidence.some(x=>x.startsWith('技術検査：')));assert.match(p.action,/修正/);
});
test('unknown answers do not invent absent maintenance or a list of defects',()=>{
 const scan=fixture({manager:'不明',securityMaintenance:'不明',incidentSupport:'不明'});
 assert.equal(customerReport(scan).priority,null);
 scan.result.issues=[ended];assert.ok(!customerReport(scan).priority.title.includes('止まって'));
 scan.result.issues=[];scan.assessment.systemHearing.businessImpact='大きく影響する';
 const p=customerReport(scan).priority;assert.match(p.action,/契約書/);assert.match(p.impact,/保守がないとは判断していません/);
});
test('company-held personal data never becomes an invented website data leak',()=>{
 const scan=fixture({systemType:'HP',information:['個人情報'],incidentSupport:'保守契約あり'},[ended]);
 assert.ok(!customerReport(scan).priority.impact.includes('漏えい'));
 scan.assessment.company.name='<script>x</script>';scan.assessment.systemHearing.systemType='<script>x</script>';
 assert.ok(!customerReportHtml(scan).includes('<script>x'));
});
test('prioritizes an actual data-governance gap without assigning internal data to the website',()=>{
 const scan=fixture({information:['顧客情報']});scan.assessment.companyHearing={securityReview:'確認していない'};
 const p=customerReport(scan).priority;assert.match(p.title,/点検がありません/);assert.match(p.action,/不要なアクセス権/);assert.match(p.impact,/公開サイトで.*判断したものではありません/);
});
test('legacy restoration answers lead to a safe restoration test rather than another unknown list',()=>{
 const p=customerReport(fixture({backup:'はい',restore:'いいえ',businessImpact:'大きく影響する'})).priority;
 assert.match(p.action,/本番を上書きしない/);assert.match(p.action,/何時間/);
});
