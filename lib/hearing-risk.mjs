// Fixed, versioned rules. Missing answers never mean "no protection".
export function hearingRisk(assessment) {
 const s=assessment?.systemHearing || {},c=assessment?.companyHearing || {},deductions=[],rows=[];
 const add=(key,points)=>{if(points)deductions.push({key,points});};
 const rules=[['securityMeasures',c.securityMeasures,{'特になし':10,'不明':5}],['itStaff',c.itStaff,{'いない':5}],['securityReview',c.securityReview,{'問題発生時のみ':5,'確認していない':10,'不明':10}],['age',s.age,{'5〜10年':5,'10年以上':10}],['manager',s.manager,{'管理者不在':10,'不明':10}],['securityMaintenance',s.securityMaintenance,{'実施していない':10,'不明':10}],['incidentSupport',s.incidentSupport,{'対応先なし':5,'不明':5}]];
 for(const [key,value,map] of rules)add(key,Array.isArray(value)?Math.max(0,...value.map(v=>map[v] || 0)):map[value] || 0);
 const personal=(s.information || assessment?.system?.information || []).some(v=>['個人情報','顧客情報','決済情報'].includes(v));
 const reviewGap=['問題発生時のみ','確認していない','不明'].includes(c.securityReview),maintenanceGap=['実施していない','不明'].includes(s.securityMaintenance);
 if(personal&&reviewGap)add('personal-review',5);
 if(personal&&maintenanceGap)add('personal-maintenance',5);
 if(s.businessImpact==='大きく影響する'&&['対応先なし','不明'].includes(s.incidentSupport))add('impact-support',5);
 const rawPenalty=deductions.reduce((sum,row)=>sum+row.points,0),penalty=Math.min(40,rawPenalty);
 const critical=c.itStaff==='いない'&&['管理者不在','不明'].includes(s.manager);
 const row=(answer,meaning)=>rows.push({answer,fact:'',meaning});
 const measures=Array.isArray(c.securityMeasures)?c.securityMeasures:[];
 if(measures.includes('ウイルス対策ソフト'))row('対策：ウイルス対策ソフト','ウイルス対策ソフトはパソコンを守るもので、サイトの対策とは別です。');
 if(measures.includes('UTM・ファイアウォール'))row('対策：UTM・ファイアウォール','UTMは事務所を守る機器で、外部サーバーのサイトは保護の対象外です。');
 if(measures.includes('特になし'))row('対策：特になし','社内のパソコンやネットワークの対策が決まっていない状態です。');
 if(measures.includes('不明'))row('対策：不明','社内でどんな対策をしているか、把握できていない状態です。');
 if(c.itStaff==='いない')row('IT担当者：いない','システムの状態を把握する社内の担当者がいない状態です。');
 const states=[['安全性の定期確認',c.securityReview,{'定期的に確認':'安全性を定期的に確認している状態です。','問題発生時のみ':'問題が起きたときだけ安全性を確認している状態です。','確認していない':'安全性を定期的に確認する運用がない状態です。','不明':'安全性の確認状況が分からない状態です。'}],['利用年数',s.age,{'5〜10年':'長く使っているシステムです。','10年以上':'10年以上使い続けているシステムです。'}],['管理者',s.manager,{'自社':'自社で管理している状態です。','制作・開発会社':'制作・開発会社が管理している状態です。','その他の外部業者':'外部の業者が管理している状態です。','管理者不在':'システムの管理者が決まっていない状態です。','不明':'誰が管理しているか分からない状態です。'}],['点検・更新',s.securityMaintenance,{'定期的に実施':'定期的に点検・更新している状態です。','必要に応じて実施':'必要になったときに点検・更新している状態です。','実施していない':'点検・更新を実施していない状態です。','不明':'点検・更新の状況が分からない状態です。'}],['問題発生時の対応先',s.incidentSupport,{'保守契約あり':'問題発生時に対応する保守契約がある状態です。','都度依頼可能':'問題発生時に個別に対応を依頼できる体制です。','相談先のみあり':'窓口はありますが、修正や復旧の対応範囲は決まっていない状態です。','対応先なし':'問題発生時に対応する相手が決まっていない状態です。','不明':'問題発生時の対応先が分からない状態です。'}]];
 const deductionKeys=new Set(deductions.map(item=>item.key));
 const stateKeys={'安全性の定期確認':'securityReview','利用年数':'age','管理者':'manager','点検・更新':'securityMaintenance','問題発生時の対応先':'incidentSupport'};
 for(const [label,value,map] of states)if(deductionKeys.has(stateKeys[label])&&value&&map[value])row(`${label}：${value==='相談先のみあり'?'窓口のみあり':value}`,map[value]);
 const reviewMeaning=({'問題発生時のみ':'個人情報などを扱う一方で、安全性の確認は問題が起きたときに限られています。','確認していない':'個人情報などを扱う一方で、定期的な安全性の確認は行われていません。','不明':'個人情報などを扱う一方で、安全性を定期的に確認しているか分からない状態です。'})[c.securityReview];
 const maintenanceMeaning=({'実施していない':'個人情報などを扱う一方で、点検・更新は行われていません。','不明':'個人情報などを扱う一方で、点検・更新の状況が分からない状態です。'})[s.securityMaintenance];
 const supportMeaning=s.incidentSupport==='不明'?'停止時の業務への影響が大きい一方で、復旧の対応先が把握できていません。':'停止時の業務への影響が大きい一方で、復旧を担う相手が決まっていません。';
 if(personal&&reviewGap)row('取り扱う情報と定期確認',reviewMeaning);
 if(personal&&maintenanceGap)row('取り扱う情報と点検・更新',maintenanceMeaning);
 if(s.businessImpact==='大きく影響する'&&['対応先なし','不明'].includes(s.incidentSupport))row('停止時の影響と対応先',supportMeaning);
 const descriptions={securityMeasures:measures.includes('特になし')?'社内のパソコンやネットワークの対策が決まっていません。':'社内の対策が把握できていません。',itStaff:'社内にIT担当者がいません。',securityReview:({'問題発生時のみ':'安全性の確認は問題発生時だけです。','確認していない':'定期的な安全性の確認は行われていません。','不明':'安全性の確認状況が分からない状態です。'})[c.securityReview],age:`利用年数は${s.age || ''}です。`,manager:'システムの管理者が決まっていないか、分からない状態です。',securityMaintenance:'点検・更新が行われていないか、状況が分からない状態です。',incidentSupport:'問題発生時の対応先が決まっていないか、分からない状態です。','personal-review':reviewMeaning,'personal-maintenance':maintenanceMeaning,'impact-support':supportMeaning};
 const reasons=deductions.map(d=>descriptions[d.key]);
 return {reasons,caution:penalty>0,combined:personal&&reviewGap,critical,penalty,rawPenalty,deductions,rows,expert:c.itStaff==='専任担当者'};
}
export function assessmentScore(technicalScore,assessment){
 const hearing=hearingRisk(assessment),score=Number.isFinite(technicalScore)?Math.max(0,Math.min(100,technicalScore-hearing.penalty)):null;
 const label=hearing.critical?'要対応':score===null?'未判定':score>=90?'安心':score>=60?'要注意':'要対応';
 return {score,label,hearing};
}
