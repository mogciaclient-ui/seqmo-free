// Self-reported management concerns are separate from measured technical findings.
export function hearingRisk(assessment) {
  const s=assessment?.systemHearing || {}, c=assessment?.companyHearing || {};
  const rows=[];
  const add=(answer,meaning)=>rows.push({answer,fact:'ヒアリングによる申告です。技術的な不具合を確認したものではありません。',meaning});
  if(['問題発生時のみ','確認していない'].includes(c.securityReview))add(`安全性の確認：${c.securityReview}`,'管理担当者・保守会社に、定期点検の頻度と直近の更新記録を確認してください。');
  if(s.securityMaintenance==='実施していない')add('点検・更新：実施していない','管理担当者に、更新の担当者と実施予定を確認してください。');
  if(s.manager==='管理者不在'||s.incidentSupport==='対応先なし')add([s.manager&&!['不明','未確認','分からない'].includes(s.manager)?`管理者：${s.manager}`:'',s.incidentSupport&&!['不明','未確認','分からない'].includes(s.incidentSupport)?`対応先：${s.incidentSupport}`:''].filter(Boolean).join(' ／ '),'社内責任者を決め、障害時に連絡できる保守会社・相談先を確保してください。');
  const personal=(s.information || assessment?.system?.information || []).some(v=>/個人|顧客|決済|機密/.test(v));
  const combined=['5〜10年','10年以上'].includes(s.age)&&personal&&['問題発生時のみ','確認していない'].includes(c.securityReview);
  if(combined)add(`利用年数：${s.age} ／ 個人情報等の取り扱いあり`,'長期利用と定期点検の不足が重なっています。保守会社に、使っているソフトのバージョン・更新状況と情報の保管先を確認してください。');
  return {caution:rows.length>0,combined,rows};
}
