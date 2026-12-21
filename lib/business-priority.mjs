import { readableFinding } from './report-copy.mjs';

// Derive a decision from recorded facts; never treat an unanswered item as a defect.
export function businessPriority(scan, cards) {
 const a=scan.assessment || {},s=a.systemHearing || {},c=a.companyHearing || {};
 const candidates=[];
 const add=(priority,title,impact,action,evidence)=>candidates.push({priority,title,impact,action,evidence});
 const type=s.systemType;
 const disruption=({EC:'注文や決済の受付が止まり、売上に響くおそれがあります。',HP:'会社の案内を見られなくなり、お客様が連絡先やサービスを調べにくくなります。',顧客管理:'顧客の連絡先や対応履歴を参照できず、お客様への対応が滞るおそれがあります。',業務管理:'日々の処理を進められず、現場の仕事が滞るおそれがあります。'})[type] || 'システムを使う業務が止まり、再開までの対応が必要になります。';
 const knownManager=['自社','制作・開発会社','その他の外部業者'].includes(s.manager);
 const owner=knownManager?(s.manager==='自社'?'社内の管理担当者':'現在の管理会社'):'システムの契約先・制作会社';
 const support=s.incidentSupport;
 const noSupport=['対応先なし','相談先のみあり'].includes(support);
 const noMaintenance=s.securityMaintenance==='実施していない';
 const evidence=[];
 if(type)evidence.push(`システム用途：${type}（回答）`);
 if(s.businessImpact)evidence.push(`停止時の影響：${s.businessImpact}（回答）`);
 for(const card of cards) {
  const issue=[...card.issues].sort((a,b)=>({critical:5,high:4,medium:3,low:2,info:1}[b.level]||0)-({critical:5,high:4,medium:3,low:2,info:1}[a.level]||0))[0];
  const copy=readableFinding(issue),ended=card.id==='outdated'&&card.issues.some(i=>i.id.startsWith('support-ended-')||i.category==='部品の古さ');
  const facts=[...evidence,`技術検査：${card.title}`];
  if(knownManager)facts.push(`管理者：${s.manager}（回答）`);
  if(['保守契約あり','都度依頼可能'].includes(support))facts.push(`問題発生時の対応先：${support}（回答）`);
  let title=card.title,impact=copy.impact || '検出した問題の影響と修正方法を管理担当者と整理する必要があります。',action=copy.action || '検出根拠を管理担当者に渡し、対応方法と実施日を決めてください。';
  let priority=card.rank*10;
  if(ended&&noMaintenance){priority+=18;title='古いソフトが見つかり、点検・更新も止まっています';impact='公開情報では修正提供が終了したソフトが見つかり、回答では点検・更新も実施していません。古い部分を残したまま使い続けることが、今回優先して解消したい弱点です。';action=`${owner}に検出したソフトと版を渡し、事業者による修正提供の有無を照合してください。更新が必要なら、動作確認と切替の日程を決めてください。`;facts.push('点検・更新：実施していない（回答）');}
  if(noSupport&&card.rank>=3){priority+=12;title='見つかった問題を直す依頼先が定まっていません';impact=`${card.title}。${support==='相談先のみあり'?'相談窓口はありますが、修正を引き受ける範囲が決まっていません。':'回答では、問題発生時の対応先がありません。'}問題が見つかっても修正に着手できないことが弱点です。`;action=`${owner}に今回の指摘を送り、修正を引き受けられるか、いつ着手できるかの回答をもらってください。対応できない場合は、別の保守会社への依頼を進めてください。`;facts.push(`問題発生時の対応先：${support}（回答）`);}
  if(type&&['certificate','expiry'].includes(issue.id))impact+=` ${disruption}`;
  if(!(ended&&noMaintenance)&&!noSupport&&['保守契約あり','都度依頼可能'].includes(support))action=`${owner}に今回の検出根拠を送り、対応する項目と実施日を決めてください。${action}`;
  // Immediate technical risks stay ahead of general management gaps.
  if(card.rank>=4)priority+=70;
  add(priority,title,impact,action,facts);
 }
 if(noSupport) add(s.businessImpact==='大きく影響する'?85:35,'止まったときに、復旧を任せる相手が決まっていません',`${disruption}${support==='相談先のみあり'?'相談窓口はありますが、実際の修正・復旧を引き受ける範囲が決まっていません。':'回答では、問題発生時の対応先がありません。復旧を依頼する相手探しから始める状態です。'}`,`${owner}に障害時の修正・復旧を依頼できるか相談し、連絡先と対応時間を決めて社内で共有してください。引き受け先がなければ、保守会社の選定を先に進めてください。`,[...evidence,`問題発生時の対応先：${support}（回答）`]);
 if(noMaintenance)add(32,'点検・更新を行わないまま使い続けています','回答では点検・更新を実施していません。今後見つかる不具合や弱点を修正する機会がないことが課題です。',`${owner}と、更新を担当する人と次回の点検日を決めてください。まず利用中のソフトの修正提供期限を一覧にし、期限切れのものから対応してください。`,[...evidence,'点検・更新：実施していない（回答）']);
 if(c.itStaff==='いない'&&s.manager==='管理者不在')add(45,'システムの維持を引き受ける人がいません','社内のIT担当者もシステムの管理者もいないとの回答です。不具合の連絡を受け、修正を依頼する役割が空いています。','まず社内で連絡窓口を1人決め、契約書や請求書から管理を依頼できる会社を探してください。窓口と管理会社で、点検・更新・障害対応の分担を決めてください。',['IT担当者：いない（回答）','管理者：管理者不在（回答）']);
 const information=s.information || a.system?.information || [];
 const personal=information.some(value=>['個人情報','顧客情報','決済情報','決済関連情報'].includes(value));
 if(personal&&['問題発生時のみ','確認していない'].includes(c.securityReview))add(38,'重要な情報を扱う業務で、問題が起きる前の点検がありません','回答では個人情報・顧客情報などを扱う一方、安全性の確認は定期的に行っていません。情報の扱いに問題があっても、発覚するまで見直す機会がないことが弱点です。公開サイトでそれらの情報を扱っていると判断したものではありません。',`${owner}と、重要な情報を保存するシステムの利用者一覧と退職者のアカウントを照合し、不要なアクセス権を外してください。その点検を続ける担当者と次回の日付を決めてください。`,['取り扱う情報：'+information.join('・')+'（回答）',`安全性の定期確認：${c.securityReview}（回答）`]);
 if(s.backup==='はい'&&s.restore==='いいえ')add(s.businessImpact==='大きく影響する'?70:36,'バックアップはあっても、業務を再開できるか試していません',`${disruption}バックアップは取得しているとの回答ですが、復元テストは未実施です。保存できることと、使える状態へ戻せることは別です。`,`${owner}に、本番を上書きしない別の環境での復元テストを依頼してください。何日前のデータまで戻せるか、利用再開まで何時間かかったかを記録し、業務上待てる時間と比べてください。`,[...evidence,'バックアップ：はい（回答）','復元確認：いいえ（回答）']);
 if(!candidates.length){
  const decisionGap=s.businessImpact==='大きく影響する'&&support==='不明';
  if(decisionGap)return {title:'業務を止めないために、復旧の依頼先を先に確かめてください',impact:`停止の影響は大きいとの回答です。${disruption}対応先が不明という回答だけで、保守がないとは判断していません。`,action:'契約書または直近の請求書から保守窓口を1つ特定し、障害時の復旧が契約に含まれるかを尋ねてください。含まれなければ対応先を確保してください。',evidence:[...evidence,'問題発生時の対応先：不明（回答）']};
  return null;
 }
 return candidates.sort((a,b)=>b.priority-a.priority)[0];
}
