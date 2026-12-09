// Publicly observable limits and collection failures have different meanings.
// Do not mark private configuration as a failed network request or a protection.
export function diagnosticNotes(result) {
 const labels={dns:'名前解決',transport:'接続・証明書・転送',settings:'公開ページの保護設定',technology:'利用技術',domain:'ドメイン期限',infrastructure:'公開ネットワーク情報',reputation:'危険サイト登録の照合',analysis:'説明の補足',mail:'メール設定',assets:'公開サブドメイン',wordpress:'WordPress部品',inspection:'設定ファイル・管理画面の公開チェック'};
 const errors=[];
 for(const task of result.tasks || [])if(task.key!=='inspection'&&['error','timeout','interrupted'].includes(task.state))errors.push(`${labels[task.key] || task.key}：${task.state==='timeout'?'取得時間の上限に達しました':task.state==='interrupted'?'確認が中断されました':'取得を完了できませんでした'}。未確認を「問題なし」と判定していません。`);
 for(const item of result.infrastructure?.items || [])if(item.status==='未確認' && result.infrastructure.tasks?.some(t=>t.key===item.key&&['error','timeout'].includes(t.state)))errors.push(`${item.label}：${item.evidence}`);
 const rep=result.reputation;
 if(rep?.status==='not_configured')errors.push('危険サイト登録の照合：照合サービス未設定のため未実施です。');
 else if(rep?.status==='unchecked')errors.push(`危険サイト登録の照合：${rep.reason==='access_denied'?'サービスの認証・利用権限を確認できませんでした':rep.reason==='timeout'?'応答時間の上限に達しました':'照合結果を取得できませんでした'}。`);
 for(const lookup of result.analysis?.lookups || [])if(['unavailable','partial'].includes(lookup.status))errors.push(`${lookup.technology} ${lookup.version || ''}：既知の脆弱性情報との照合を${lookup.status==='partial'?'一部完了できませんでした':'実施できませんでした'}。該当する弱点がないという意味ではありません。`);
 for(const lookup of result.analysis?.releaseLookups || [])if(lookup.status==='unavailable')errors.push(`${lookup.technology}：公開更新情報を取得できませんでした。`);
 for(const provider of result.analysis?.providers || [])if(['unavailable','partial'].includes(provider.lookupStatus))errors.push(`${provider.name}：公式発表の確認を${provider.lookupStatus==='partial'?'一部完了できませんでした':'完了できませんでした'}。`);
 if(result.analysis?.status==='unavailable')errors.push('文章による補足は作成できなかったため、取得できた事実に基づく定型の説明を表示しています。');
 const accounted=new Set((result.techs || []).map(t=>t.supportCheck?.message).filter(Boolean));
 for(const limitation of result.limitations || [])if(!accounted.has(limitation)&&/^(?:TLS |HTTPS|HTTP|HTML|公開ページ|転送|リダイレクト|対象の名前|ページ内|取得した|読み込み|アクセス制限)/.test(limitation))errors.push(limitation);
 const hiddenDetails={webServer:'公開応答から背後のWebサーバーの種類・詳細版を確定できません。配信サービス名からは推測していません。',runtime:'公開応答に実行環境の種類・版が明示されていません。Webフレームワーク名から実際の稼働環境を確定していません。'};
 // Contract information is not a security finding or a technical unknown.
 const unavailable=(result.infrastructure?.items || []).filter(item=>item.status==='未確認'&&['origin','os','shared','cdn','webServer','runtime'].includes(item.key)).map(item=>`${item.label}：${hiddenDetails[item.key] || item.evidence}`);
 const items=result.infrastructure?.items || [];
 const vercel=items.some(i=>i.key==='cdn'&&i.value==='Vercel')&&items.some(i=>i.key==='ipOwner'&&i.status==='確認済み'&&/^VERCEL-/i.test(i.value || ''));
 const next=(result.techs || []).find(t=>t.key==='nextjs'&&t.version);
 const managed=vercel?[{id:'managed-delivery',text:'配信設備の保守は、利用しているサービス側の管理範囲です。サイト側の部品の更新とは分けて確認します。',technical:{message:'公開応答とIP登録情報はVercelによる配信を示しています。公式の責任範囲では、Vercelは自社の配信設備を管理し、利用者はアプリや設定を管理します。背後の別サーバーまでVercel管理と断定したものではありません。',evidence:['公開応答にVercelの配信識別情報があり、対象IPの公開登録名もVERCELに一致しています。',...(next?[`サイトの部品：Next.js ${next.version}。${(next.evidence || []).join('、')}`]:[]),'Vercelは複数の実行環境に対応しているため、配信サービス名やNext.jsの版だけでは、実機のOSやNode.jsの版は確定できません。'],sources:[{title:'Vercelの設備・アプリの管理責任',url:'https://vercel.com/docs/security/shared-responsibility'},{title:'Vercelで選べる実行環境',url:'https://vercel.com/docs/functions/runtimes'}]}}]:[];
 if(result.upkeep==='未確認')unavailable.push('ページの更新日：公開応答に有効な最終更新日がありません。更新していないことを意味するものではありません。');
 return [
  ...managed,
  ...(errors.length?[{id:'collection-unconfirmed',text:'取得や照合が完了していない項目があります。未確認を「問題なし」と判定していません。診断担当者に、下記の未完了項目の再確認を依頼してください。',technical:{message:'取得エラーや未実施の内容',evidence:[...new Set(errors)],sources:[]}}]:[]),
  ...(unavailable.length?[{id:'public-information-limits',text:'サーバー内部の構成やソフトの詳しいバージョンなど、外部からは確認できない情報があります。保守会社に、使っているソフトのバージョンと更新状況を確認してください。',technical:{message:'公開情報による確認の限界です。情報の取得エラーとは区別しています。',evidence:unavailable,sources:[]}}]:[]),
 ];
}
