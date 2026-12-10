import test from 'node:test';import assert from 'node:assert/strict';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {hearingRisk,assessmentScore} from '../lib/hearing-risk.mjs';
import {classifyIndustryReport,industrySentence} from '../lib/industry-classification.mjs';
import {pdfFilename,pdfDisposition} from '../lib/pdf-filename.mjs';
import {parseCompany} from '../lib/assessment.mjs';
import {caseA} from '../test-support/instruction-cases.mjs';
test('specified cases A B C D have exact scores, verdicts, fixed context and technical disclosure',()=>{
 const a=caseA(),b=caseA(),c=caseA(),d=caseA();
 b.assessment.company.industry='税理士事務所';b.assessment.companyHearing={securityMeasures:['UTM・ファイアウォール'],itStaff:'専任担当者',securityReview:'定期的に確認'};Object.assign(b.assessment.systemHearing,{systemType:'HP',age:'1〜3年',manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり'});b.result.analysis={format:'industry-classification-v1',industry:'税理士事務所',industryGroup:'士業・金融・保険'};
 c.assessment.company.industry='';c.assessment.companyHearing={securityMeasures:['特になし'],itStaff:'いない',securityReview:'確認していない'};Object.assign(c.assessment.systemHearing,{age:'10年以上',information:['個人情報'],manager:'管理者不在',securityMaintenance:'実施していない',incidentSupport:'対応先なし'});c.result.analysis={};
 d.assessment.company.industry='いろいろ';d.result.analysis={format:'industry-classification-v1',industry:'いろいろ',industryGroup:'その他'};
 for(const [scan,score,label,person] of [[a,85,'要注意','利用者さん'],[b,100,'安心','顧問先やお客様'],[c,60,'要対応','お客様'],[d,85,'要注意','お客様']]){
  const view=customerReport(scan);assert.equal(view.score,score);assert.equal(view.label,label);assert.ok(view.industryText.includes(person));
  for(const print of [false,true]){const html=customerReportHtml(scan,{print});assert.doesNotMatch(html,/SPF|DMARC|TLS-RPT|MTA-STS|確認してください|見せてください|依頼してください|相談|何が起きる|cr-impact/);assert.equal(html.includes('<details class="cr-details" open>'),scan===b);assert.ok(html.includes('公開情報とヒアリングの回答をもとにした点数です'));}
 }
 assert.ok(!customerReportHtml(a).includes('バックアップを外付けHDDに取っている'));assert.ok(customerReportHtml(a).includes('ウイルス対策ソフトはパソコン'));assert.ok(customerReportHtml(b).includes('UTMは事務所'));assert.ok(industrySentence(a).includes('健康や生活'));assert.ok(!industrySentence(d).includes('健康や生活'));assert.equal(hearingRisk(c.assessment).rawPenalty,75);
});
test('all specified individual hearing deductions and unanswered defaults',()=>{
 for(const [side,key,value,penalty] of [['companyHearing','securityMeasures',['特になし'],10],['companyHearing','securityMeasures',['不明'],5],['companyHearing','itStaff','いない',5],['companyHearing','securityReview','問題発生時のみ',5],['companyHearing','securityReview','確認していない',10],['companyHearing','securityReview','不明',10],['systemHearing','age','5〜10年',5],['systemHearing','age','10年以上',10],['systemHearing','manager','管理者不在',10],['systemHearing','manager','不明',10],['systemHearing','securityMaintenance','実施していない',10],['systemHearing','securityMaintenance','不明',10],['systemHearing','incidentSupport','対応先なし',5],['systemHearing','incidentSupport','不明',5]])assert.equal(hearingRisk({[side]:{[key]:value}}).penalty,penalty,`${key} ${value}`);
 assert.equal(hearingRisk({}).penalty,0);for(const [score,label] of [[100,'安心'],[90,'安心'],[89,'要注意'],[60,'要注意'],[59,'要対応'],[0,'要対応']])assert.equal(assessmentScore(score,{}).label,label);
});
test('industry classifier sends only industry and falls back silently on unavailable, invalid or failing AI',async()=>{
 const scan=caseA();const config={url:new URL('https://api.openai.com/v1/chat/completions'),model:'test',token:'test',limit:10};
 const result=await classifyIndustryReport({}, {assessment:scan.assessment,config,reserve:async()=>true,request:async(url,options)=>{const body=JSON.parse(options.body);assert.deepEqual(JSON.parse(body.messages[1].content),{industry:'訪問介護'});assert.ok(!options.body.includes('テスト株式会社'));return Response.json({choices:[{finish_reason:'stop',message:{content:'{"group":"医療・介護・福祉"}'}}]});}});assert.equal(result.industryGroup,'医療・介護・福祉');
 for(const request of [async()=>{throw Error('offline')},async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"group":"invented"}'}}]})])assert.equal((await classifyIndustryReport({}, {assessment:scan.assessment,config,reserve:async()=>true,request})).industryGroup,'その他');
 assert.equal((await classifyIndustryReport({}, {assessment:scan.assessment,config:null})).industryGroup,'その他');scan.assessment.systemHearing.systemType='その他';assert.equal(industrySentence(scan),'');
});
test('PDF name sanitizes company, preserves Japanese and uses Japan date; contacts are not accepted for saving',()=>{
 const scan=caseA();scan.assessment.company.name='テスト/株式会社:*?';assert.equal(pdfFilename(scan),'seQmo診断_テスト株式会社_20261210.pdf');assert.ok(pdfDisposition(scan).includes("filename*=UTF-8''"));
 const company=parseCompany({name:'テスト',contactPerson:'HIDDEN_NAME',contact:'HIDDEN_CONTACT'});assert.equal(company.contact,undefined);assert.equal(company.contactPerson,undefined);
});
test('public inspection skipped state has one fixed line and no diagnostic log or advice',()=>{
 const scan=caseA();scan.assessment.inspection={consented:true};scan.result.extendedChecks={inspection:{status:'skipped',items:[{detail:'HIDDEN_SKIP_REASON'}]}};
 for(const print of [false,true]){const html=customerReportHtml(scan,{print});assert.equal(html.split('設定ファイル・管理画面の公開チェック：今回は実施できませんでした（').length-1,1);assert.ok(!html.includes('HIDDEN_SKIP_REASON'));}
});

test('hearing deductions are persisted once and re-rendering or checkpoint recovery cannot apply them twice',async()=>{
 const {completeReport}=await import('../lib/scan-outcome.mjs');const {defaultScoring}=await import('../lib/grading.mjs');
 const scan=caseA();scan.config=defaultScoring;scan.assessment.mode='external';scan.result.issues=[];
 const first=completeReport(scan,scan.result);assert.equal(first.technicalScore,100);assert.equal(first.score,85);assert.equal(first.customerVerdict,'要注意');
 assert.equal(customerReport({...scan,result:first}).score,85);const second=completeReport(scan,first);assert.equal(second.score,85);assert.equal(second.technicalScore,100);
});
test('new company records and their audit snapshots do not save removed contact fields',async()=>{
 const {saveEntity}=await import('../lib/companies.mjs');const {memoryFirestore}=await import('../test-support/memory-firestore.mjs');
 const db=memoryFirestore();const saved=await saveEntity('companies',null,{name:'テスト企業',hearingVersion:3,hearing:{},contactPerson:'PRIVATE_NAME',contact:'PRIVATE_CONTACT'},{uid:'fixture'},undefined,db);
 assert.equal(saved.contact,undefined);assert.equal(saved.contactPerson,undefined);assert.doesNotMatch(JSON.stringify([...db.rows.values()]),/PRIVATE_NAME|PRIVATE_CONTACT/);
});

test('system purpose takes precedence over the industry and medical extra sentence is limited to management systems',()=>{
 const scan=caseA();scan.assessment.systemHearing.systemType='HP';assert.doesNotMatch(industrySentence(scan),/健康や生活|注文|予約/);
 scan.assessment.company.industry='営業会社';scan.result.analysis={format:'industry-classification-v1',industry:'営業会社',industryGroup:'飲食・宿泊・サービス'};assert.match(industrySentence(scan),/会社の顔として、お客様/);assert.doesNotMatch(industrySentence(scan),/注文|予約/);
 scan.assessment.systemHearing.systemType='';assert.equal(industrySentence(scan),'');
});

test('hearing table keeps protection scope explanations alongside penalized answers',()=>{
 const scan=caseA(),view=customerReport(scan);
 assert.equal(view.score,85);assert.equal(view.rows.length,4);
 assert.deepEqual(view.rows.map(row=>row.answer),['対策：ウイルス対策ソフト','安全性の定期確認：問題発生時のみ','利用年数：5〜10年','取り扱う情報と定期確認']);
 assert.ok(view.rows[3].meaning.includes('問題が起きたときに限られています'));
 for(const value of ['確認していない','不明']){scan.assessment.companyHearing.securityReview=value;const meaning=customerReport(scan).rows.find(row=>row.answer==='取り扱う情報と定期確認').meaning;assert.ok(value==='不明'?meaning.includes('分からない'):meaning.includes('行われていません'));assert.ok(!meaning.includes('限られています'));}
 const html=customerReportHtml(caseA());assert.ok(html.includes('今の状態'));assert.ok(!html.includes('診断と照らし合わせると'));
});
test('inspection skip explanations identify the check and use only supported reasons on Web and PDF',()=>{
 const scan=caseA();scan.assessment.inspection={consented:true};
 for(const [inspection,reason] of [[{status:'skipped',reason:'cdn'},'CDN・共有配信基盤'],[{status:'skipped',reason:'address_changed'},'接続先IPが変わった'],[{status:'skipped',reason:'permission'},'許可・有効期限'],[{status:'partial'},'一部の検査で応答']]){
  scan.result.extendedChecks={inspection};for(const print of [false,true]){const html=customerReportHtml(scan,{print});assert.ok(html.includes('設定ファイル・管理画面の公開チェック：今回は実施できませんでした'));assert.ok(html.includes(reason));}
 }
 scan.result.extendedChecks={inspection:{status:'skipped',items:[{key:'address',detail:'権限確認後に接続先が変わったため実施しませんでした。'}]}};assert.ok(!customerReportHtml(scan).includes('CDN・共有配信基盤で'));
});
