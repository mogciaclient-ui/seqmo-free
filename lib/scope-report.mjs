import {reportRules} from './report-rules.mjs';
import {missingHeaderChecks} from './report.mjs';
export const isScopeAssessment=a=>a?.systemHearingVersion>=4 || a?.companyHearingVersion>=4;
const count=items=>({good:items.filter(i=>i.status==='good').length,bad:items.filter(i=>i.status==='bad').length,unknown:items.filter(i=>i.status==='unknown').length});
const answer=(value,rule)=>rule.good.includes(value)?'good':rule.bad.includes(value)?'bad':'unknown';
export function scopeReport(scan,{rules=scan.assessment?.reportRulesSnapshot || reportRules(scan.assessment?.reportPartner)}={}){
 const r=scan.result || {},a=scan.assessment || {},c=a.companyHearing || {},s=a.systemHearing || {},issues=r.issues || [];
 const has=(...ids)=>issues.some(i=>ids.includes(i.id));
 const external=a.mode!=='hearing',connected=external&&r.coverage===true;
 const verified=external&&(r.good || []).some(v=>v.includes('サーバーの証明書を検証できました'));
 const inspection=r.extendedChecks?.inspection;
 const exposed=external&&issues.some(i=>i.category==='公開ファイル'||i.category==='公開サービス');
 const domain=r.expiries?.find(e=>e.kind==='domain');
 const days=domain?.date?(Date.parse(domain.date)-Date.parse(r.date))/86400000:NaN;
 const missing=[...new Set(issues.flatMap(missingHeaderChecks).map(i=>i.name))];
 const states={
  transport:!external?'unknown':has('certificate')?'bad':verified?'good':has('http')?'bad':'unknown',
  browser:!external?'unknown':has('headers','header-values','referrer-url')?'bad':connected?'good':'unknown',
  domain:external&&Number.isFinite(days)?days>=rules.domainWarningDays?'good':'bad':'unknown',
  inspection:exposed?'bad':external&&inspection?.status==='completed'?'good':'unknown',cms:'unknown',
  network:!c.securityMeasures?.length?'unknown':c.securityMeasures.includes(rules.networkMeasure)?'good':'bad',
  ...Object.fromEntries(Object.entries(rules.answerRules).map(([key,rule])=>[key,answer(s[rule.field],rule)])),
 };
 const values={transport:states.transport==='bad'?(has('certificate')?'証明書の検証に問題あり':'暗号化しない通信のみ確認'):verified?'HTTPS・証明書有効':'',browser:states.browser!=='unknown'?(missing.length?`5項目中${5-missing.length}項目を確認`:states.browser==='good'?'5項目中5項目を確認':'保護設定に不備あり'):'',domain:Number.isFinite(days)?`登録期限：${domain.date}`:'期限を取得できませんでした',inspection:exposed?'公開あり':inspection?.status==='completed'?'公開なし（チェック実施済み）':'未実施・確認できず',cms:'無料診断の対象外',vendor:s.vendorContact || '未回答',network:states.network==='bad'?'UTMなし（回答）':c.securityMeasures?.length?'UTMあり（回答）':'未回答',manager:[s.manager,['5〜10年','10年以上'].includes(s.age)?'長期利用':''].filter(Boolean).join('・'),maintenance:s.securityMaintenance,support:[s.incidentSupport,c.itStaff==='いない'?'IT担当者なし':''].filter(Boolean).join('・'),location:s.serverLocation==='社内のサーバー'?'社内と同じ場所（回答）':s.serverLocation==='レンタルサーバー'?'レンタルサーバー（社内との分離は未確認）':s.serverLocation};
 const items=rules.items.map(item=>({...item,status:states[item.key],detail:values[item.key] || '未回答・未確認',source:item.key==='cms'?'対象外':item.area==='public'?'技術チェック':'ヒアリング'}));
 const publicItems=['transport','browser','domain','cms','inspection','vendor'].map(key=>items.find(i=>i.key===key));
 const internalItems=['network','manager','maintenance','support','location'].map(key=>items.find(i=>i.key===key));
 const counts=count(items),publicCounts=count(publicItems),internalCounts=count(internalItems);
 const earned=i=>i.points*(i.status==='good'?1:i.status==='unknown'?.5:0);
 const score=items.reduce((sum,i)=>sum+earned(i),0),publicScore=items.filter(i=>i.area==='public').reduce((sum,i)=>sum+earned(i),0);
 const forced=external&&(has('certificate')||exposed);
 const label=forced?'要対応':score>=rules.thresholds.safe?'安心':score>=rules.thresholds.caution?'要注意':'要対応';
 const sensitive=(s.information || []).some(v=>rules.sensitiveInformation.includes(v))||s.businessImpact==='大きく影響する';
 const bad=items.filter(i=>i.status==='bad').sort((x,y)=>{
  const priority=i=>(rules.actionPriorities?.[i.key] || 0)+(sensitive&&i.area==='internal'?rules.sensitiveBoost:0)-rules.actionOrder.indexOf(i.key);
  return priority(y)-priority(x);
 });
 const actions=bad.slice(0,3).map(i=>({key:i.key,title:i.title,text:i.action}));
 const fallback=items.find(i=>i.key==='cms');
 if(actions.length<3)actions.push({key:'cms',title:fallback.title,text:fallback.action});
 const publicBad=publicItems.some(i=>i.key!=='vendor'&&i.status==='bad');
 const internalState=internalCounts.bad===0?'OK':internalCounts.bad<=2?'一部':'NG';
 let conclusion=rules.conclusions[`${publicBad?'NG':'OK'}:${internalState}`];
 if(!publicBad&&publicItems.some(i=>i.key!=='cms'&&i.key!=='vendor'&&i.status==='unknown'))conclusion=internalCounts.bad?rules.copy.publicUnknownWithGaps:rules.copy.publicUnknown;
 else if(internalState==='OK'&&internalCounts.unknown)conclusion=publicBad?rules.copy.internalUnknownWithGaps:rules.copy.internalUnknown;
 const first=bad[0];
 const priority=first?{key:first.key,title:first.title,impact:s.businessImpact==='大きく影響する'?rules.copy.impactLarge:rules.copy.impact,action:first.action,evidence:[`${first.label}：${first.detail}`,`根拠：${first.source}`,...(sensitive?['取り扱う情報・停止時の影響を優先順位に反映しています。']:[])]}:null;
 const analysis=r.analysis;
 const category=analysis?.format==='industry-classification-v2'&&analysis.industry===a.company?.industry?.trim()?analysis.industryGroup:'その他';
 const industryText=internalCounts.bad?`${a.company?.industry?.trim() || '業種未入力'}の場合：${rules.industries[category] || rules.industries.その他}`:'';
 return {version:rules.version,items,publicItems,internalItems,counts,publicCounts,internalCounts,score,publicScore,internalScore:score-publicScore,label,forced,conclusion,priority,actions,analogy:first?.analogy || (counts.unknown?rules.copy.analogyUnknown:rules.copy.analogyGood),analogyNote:rules.copy.analogyNote,industryText,consultationUrl:rules.consultationUrl};
}
