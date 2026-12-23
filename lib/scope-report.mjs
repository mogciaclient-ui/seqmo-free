import {reportRules,reportDisplayRules,reportIndustryCategory} from './report-rules.mjs';
import {missingHeaderChecks} from './report.mjs';
export const isScopeAssessment=a=>a?.systemHearingVersion>=4 || a?.companyHearingVersion>=4;
const count=items=>({good:items.filter(i=>i.status==='good').length,bad:items.filter(i=>i.status==='bad').length,unknown:items.filter(i=>i.status==='unknown').length});
const answer=(value,rule)=>rule.good.includes(value)?'good':rule.bad.includes(value)?'bad':'unknown';
export function scopeReport(scan,{rules=scan.assessment?.reportRulesSnapshot || reportRules(scan.assessment?.reportPartner)}={}){
 rules=reportDisplayRules(rules);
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
  transport:!external?'unknown':has('certificate','legacy-tls')?'bad':verified?'good':has('http')?'bad':'unknown',
  browser:!external?'unknown':has('headers','header-values','referrer-url')?'bad':connected?'good':'unknown',
  domain:external&&Number.isFinite(days)?days>=rules.domainWarningDays?'good':'bad':'unknown',
  inspection:exposed?'bad':external&&inspection?.status==='completed'?'good':'unknown',cms:'unknown',
  network:!c.securityMeasures?.length?'unknown':c.securityMeasures.includes(rules.networkMeasure)?'good':'bad',
  ...Object.fromEntries(Object.entries(rules.answerRules).map(([key,rule])=>[key,answer(s[rule.field],rule)])),
 };
 const values={transport:states.transport==='bad'?(has('certificate')?'証明書の検証に問題あり':has('legacy-tls')?'古い暗号方式でも接続できる':'暗号化しない通信のみ確認'):verified?'HTTPS・証明書有効':'',browser:states.browser!=='unknown'?(missing.length===5?'5項目すべて未設定':missing.length?`5項目中${5-missing.length}項目のみ設定`:states.browser==='good'?'5項目すべて設定済み':'保護設定に不備あり'):'',domain:Number.isFinite(days)?`登録期限：${domain.date}`:'期限を取得できませんでした',inspection:exposed?'公開あり':inspection?.status==='completed'?'公開なし（チェック実施済み）':'未実施・確認できず',cms:'無料診断の対象外',vendor:s.vendorContact || '未回答',network:states.network==='bad'?'UTMなし':c.securityMeasures?.length?'UTMあり':'未回答',manager:[s.manager,['5〜10年','10年以上'].includes(s.age)?'長期利用':''].filter(Boolean).join('・'),maintenance:s.securityMaintenance,support:[s.incidentSupport,c.itStaff==='いない'?'IT担当者なし':''].filter(Boolean).join('・'),location:s.serverLocation==='社内のサーバー'?'社内と同じ場所':s.serverLocation==='レンタルサーバー'?'レンタルサーバー':s.serverLocation};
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
 const conclusion=rules.conclusions[`${publicBad?'NG':'OK'}:${internalState}`];
 const first=bad[0];
 const category=reportIndustryCategory(a.company?.industry,r.analysis,rules);
 const information=s.information || a.system?.information || [];
 const informationNames=[];
 if(information.some(value=>['個人情報','顧客情報'].includes(value)))informationNames.push(`${rules.industryPeople[category] || rules.industryPeople.その他}の情報`);
 if(information.includes('決済情報'))informationNames.push('決済情報');
 if(information.includes('社内情報'))informationNames.push('社内の業務情報');
 const impactInformation=informationNames.join('・') || '業務に使う情報';
 const evidence=first?(rules.priorityAnswerFields[first.key] || []).map(([source,key,label])=>{
  const value=(source==='company'?c:s)[key];
  if(!value || Array.isArray(value)&&!value.length)return null;
  const text=Array.isArray(value)?value.join('・'):value;
  return `${label}：${text}${key==='securityMeasures'&&!value.includes(rules.networkMeasure)?'（UTMなし）':''}`;
 }).filter(Boolean):[];
 if(first&&information.length)evidence.push(`取り扱う情報：${information.join('・')}`);
 if(first&&s.businessImpact)evidence.push(`停止時の影響：${s.businessImpact}`);
 const priority=first?{key:first.key,title:first.title,impact:rules.priorityImpacts[first.key].replaceAll('{information}',impactInformation),action:first.firstStep,evidence}:null;
 const industry=a.company?.industry?.trim();
 const industryText=internalCounts.bad&&industry&&category!=='その他'&&rules.industries[category]?`${category}の場合：${rules.industries[category]}`:'';
 return {version:rules.version,items,publicItems,internalItems,counts,publicCounts,internalCounts,score,publicScore,internalScore:score-publicScore,label,forced,conclusion,priority,actions,analogy:first?.analogy || rules.copy.analogyGood,analogyMeaning:first?.meaning || rules.copy.analogyGoodMeaning,industryText,vendorContact:s.vendorContact || ''};
}
