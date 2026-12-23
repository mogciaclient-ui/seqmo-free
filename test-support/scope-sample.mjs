import {defaultScoring} from '../lib/grading.mjs';
export const scopeFixture=()=>({config:{...defaultScoring},id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',url:'https://example.com/',assessment:{mode:'external',company:{name:'サンプル株式会社',industry:'製造業'},companyHearingVersion:4,systemHearingVersion:4,companyHearing:{securityMeasures:['ウイルス対策ソフト'],itStaff:'いない'},systemHearing:{systemType:'ホームページ',age:'10年以上',information:['個人情報'],businessImpact:'大きく影響する',manager:'管理者不在',securityMaintenance:'実施していない',incidentSupport:'対応先なし'}},result:{date:'2026-12-21',coverage:true,good:['HTTPSで接続し、サーバーの証明書を検証できました。'],issues:[],expiries:[{kind:'domain',date:'2027-12-21'}]}});

// Synthetic reproduction of the review document's 25/40 + 33/60 example.
// This is not a diagnosis of the hospital URL referenced by that document.
export function hospitalReviewFixture(){
 const scan=scopeFixture();scan.url='https://hospital.example/';
 scan.assessment.company={name:'PDF検証用病院（架空）',industry:'病院'};
 scan.assessment.companyHearing={securityMeasures:['特になし'],itStaff:'兼任担当者'};
 scan.assessment.systemHearing={systemType:'ホームページ',age:'5〜10年',information:['個人情報','決済情報'],businessImpact:'大きく影響する',manager:'制作・開発会社',securityMaintenance:'必要に応じて実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'分からない'};
 scan.assessment.reportPartner='support-center';
 scan.result.issues=[
  {id:'legacy-tls',category:'通信',level:'high',title:'旧式のTLSでも接続できます（TLS 1.0・1.1）',evidence:'架空の検証データ：TLS 1.0・1.1で接続できた場合を再現しています。実在サイトへの通信は行っていません。'},
  {id:'headers',category:'ブラウザ側の守り',level:'medium',title:'ブラウザ向けの保護設定が不足しています',evidence:'HTTPS応答で未検出の設定: Content-Security-Policy、フレーム表示制限、X-Content-Type-Options、Referrer-Policy、HSTS'},
 ];
 scan.result.date='2026-12-23';scan.result.completion={status:'partial'};
 scan.result.analysis={format:'industry-classification-v2',industry:'病院',industryGroup:'その他'};
 return scan;
}
