import test from 'node:test';
import assert from 'node:assert/strict';
import {readableFinding,readableProtection} from '../lib/report-copy.mjs';
import {domainExpirySummary,missingHeaderChecks} from '../lib/report.mjs';
import {reportDocumentHtml} from '../lib/pdf.mjs';

test('certificate and script explanations describe concrete user consequences without claiming a breach',()=>{
 const expiry=readableFinding({id:'expiry'});
 assert.match(expiry.impact,/期限切れ.*警告.*問い合わせフォーム/);
 const [script]=missingHeaderChecks({id:'headers',evidence:'HTTPS応答で未検出の設定: Content-Security-Policy'});
 assert.match(script.risk,/改ざんされた場合.*偽の入力画面.*入力情報/);
 assert.ok(!script.risk.includes('防御が一つ減'));
 assert.match(readableProtection('HTTPS（TLSv1.3）で接続し、サーバーの証明書を検証できました。'),/暗号化.*盗み見/);
});
test('PDF keeps measurements and findings untouched while showing explanations and sources once',()=>{
 const issue={id:'expiry',title:'OLD_TITLE',fix:'OLD_FIX',impact:'OLD_IMPACT',evidence:'残り15日',level:'medium',confidence:'確定'};
 const scan={url:'https://example.test',result:{score:66,date:'2026-12-01',issues:[issue],good:[],techs:[],expiries:[],analysis:{status:'ready',evidence:[],sources:[],findingNotes:[{issueId:'expiry',text:'証明書が期限切れになると警告が出て、フォームを使えなくなることがあります。',action:'自動更新と次回の更新日を担当者に確認してください。',sourceIds:[],evidenceIds:['expiry']}]}}};
 const before=structuredClone(scan),html=reportDocumentHtml(scan);
 assert.ok(html.includes('最初の一手'));assert.ok(html.includes(readableFinding(issue).impact));
 assert.equal(html.split('自動更新と次回の更新日を担当者に確認してください。').length-1,0);
 assert.equal(html.split('残り15日').length-1,1);
 assert.ok(!html.includes('AI総合分析'));assert.ok(!html.includes('OLD_FIX'));
 assert.deepEqual(scan,before);
});

test('domain registration expiry appears only when a date is known in the customer PDF',()=>{
 const scan={url:'https://example.test',result:{date:'2026-12-01',issues:[],good:[],expiries:[]}};
 assert.match(domainExpirySummary(scan),/確認できませんでした/);
 assert.doesNotMatch(reportDocumentHtml(scan),/ドメインの登録期限は公開情報から確認できませんでした/);
 scan.result.expiries=[{kind:'domain',date:'2027-05-01'}];
 assert.match(domainExpirySummary(scan),/2027-05-01/);
 scan.result.expiries=[{kind:'domain',notApplicable:true}];
 assert.match(domainExpirySummary(scan),/対象外/);
 scan.assessment={mode:'hearing'};
 assert.equal(domainExpirySummary(scan),'');
});
