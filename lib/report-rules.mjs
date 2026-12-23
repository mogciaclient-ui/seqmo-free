// Report text, weights and action order live here. Add partner profiles here;
// never infer a partner from untrusted form input.
const technicalAnalogy='玄関の鍵が壊れたまま、誰でも出入りできる家です。';
const technicalMeaning='つまり、ホームページの外側に、すぐ直すべき設定の不備があります。';
const item=(key,label,area,points,title,action,analogy,meaning,firstStep)=>({key,label,area,points,title,action,analogy,meaning,firstStep});
const items=[
 item('inspection','設定ファイル・管理画面','public',10,'公開されているファイルを止める','外から見えている設定ファイルや管理画面を、すぐに非公開にしてもらいます。',technicalAnalogy,technicalMeaning,'まずは、公開されているファイルを止めることから始めましょう。詳しくは下の対策をご覧ください。'),
 item('transport','通信の暗号化・証明書','public',15,'通信と証明書を直す','制作会社かサーバー会社に、HTTPSへの切り替えと証明書の更新・自動更新の設定を依頼します。',technicalAnalogy,technicalMeaning,'まずは、通信と証明書の見直しから始めましょう。詳しくは下の対策をご覧ください。'),
 item('support','止まった時の連絡先','internal',12,'止まったときの連絡先を決める','保守契約を結び、障害時の連絡先と対応時間を社内で共有します。','鍵が壊れても、呼べる鍵屋さんが決まっていない家です。','つまり、システムが止まったときに、直しを頼める相手が決まっていません。','まずは、止まったときの連絡先を決めることから始めましょう。詳しくは下の対策をご覧ください。'),
 item('network','社員PC・社内ネットワーク','internal',12,'社内の入口を守る','UTM（社内ネットワークの出入口を見張る機器）などで、社内側の守りを用意します。','玄関の鍵はかかっているのに、勝手口が開けっぱなしの家です。','つまり、ホームページは守れていても、社内のPCやネットワークを守る仕組みがありません。','まずは、社内の入口を守ることから始めましょう。詳しくは下の対策をご覧ください。'),
 item('maintenance','点検・更新','internal',12,'定期的なアップデートを決める','CMS・プラグインの更新とパッチの適用を、誰がいつ行うかを決めます。','何年も点検していない古い鍵を、そのまま使い続けている家です。','つまり、ホームページやシステムの更新が定期的に行われていません。','まずは、定期的なアップデートを決めることから始めましょう。詳しくは下の対策をご覧ください。'),
 item('vendor','制作会社との連絡','internal',6,'管理を引き継げる会社を探す','更新や修理を任せられる会社に、ホームページの管理の引き継ぎを相談します。','家を建てた工務店に、もう連絡がつかない家です。','つまり、ホームページを直してほしいときに、頼める相手がいません。','まずは、管理を引き継げる会社探しから始めましょう。詳しくは下の対策をご覧ください。'),
 item('manager','業務システムの管理','internal',12,'管理する人を決める','社内の窓口と、実際に作業する会社を決めて、連絡先を共有します。','家の鍵を誰が持っているのか、家族の誰も知らない家です。','つまり、システムを管理する人が決まっていません。','まずは、管理する人を決めることから始めましょう。詳しくは下の対策をご覧ください。'),
 item('location','サーバーの場所','internal',6,'ホームページを社内から切り離す','レンタルサーバーへの移転か、社内ネットワークとの分離を検討します。','玄関と金庫が、同じ部屋にある家です。','つまり、ホームページと社内のデータが同じ場所にあり、片方から入られるともう片方にも届きます。','まずは、ホームページを社内から切り離すことから始めましょう。詳しくは下の対策をご覧ください。'),
 item('browser','ブラウザ側の守り','public',10,'足りない設定を追加する','不足している設定を制作会社に伝え、追加してもらいます。',technicalAnalogy,technicalMeaning,'まずは、足りない設定の確認から始めましょう。詳しくは下の対策をご覧ください。'),
 item('domain','ドメインの登録期限','public',5,'ドメインを更新する','サイトとメールが止まらないよう、登録期限と自動更新の設定を確認します。',technicalAnalogy,technicalMeaning,'まずは、ドメインの更新確認から始めましょう。詳しくは下の対策をご覧ください。'),
 item('cms','CMS・プラグイン','public',0,'ホームページの更新状況を確認する','CMS・プラグインが最新か、弱点を直す更新（パッチ）が当たっているかを制作会社に確認します。','','',''),
];
// Distinct steps from the supplementary update check fill the list to three.
// They are follow-up checks, not additional diagnosed problems.
const fallbackActions=[
 {key:'cms',title:items.find(item=>item.key==='cms').title,text:items.find(item=>item.key==='cms').action},
 {key:'update-owner',title:'更新状況を確認する担当者と日を決める',text:'更新状況を記録し、次に確認する担当者と日付を決めます。'},
 {key:'update-verification',title:'更新後に普段使う機能を確認する',text:'更新を行った場合は、表示や入力フォームなど普段使う機能が動くかを確認し、その結果を記録します。'},
];
const answerRules={
 manager:{field:'manager',good:['自社','制作・開発会社','その他の外部業者'],bad:['管理者不在','不明']},
 maintenance:{field:'securityMaintenance',good:['定期的に実施'],bad:['必要に応じて実施','実施していない','不明']},
 support:{field:'incidentSupport',good:['保守契約あり','都度依頼可能'],bad:['相談先のみあり','対応先なし','不明']},
 vendor:{field:'vendorContact',good:['つく'],bad:['つかない']},
 location:{field:'serverLocation',good:[],bad:['社内のサーバー']},
};
const priorityImpacts={
 inspection:'内部用のファイルや管理画面が外から使えると、設定の不正利用や、保存された情報への不正なアクセスにつながるおそれがあります。',
 transport:'古い暗号方式や証明書の不備が残っていると、通信の保護が弱まり、利用者が安全に閲覧・入力できなくなるおそれがあります。',
 support:'システムが止まってから修理を頼む相手を探すことになり、復旧までの時間が延びて業務を再開できないおそれがあります。',
 network:'社内のPCが乗っ取られると、{information}が外に漏れたり、業務が止まったりするおそれがあります。',
 maintenance:'見つかった弱点や不具合を直す更新が遅れ、システムの停止や{information}の漏えいにつながるおそれがあります。',
 vendor:'制作会社と連絡がつかないと、ホームページの修理や更新を頼めず、不具合や公開停止が長引くおそれがあります。',
 manager:'管理する人が決まっていないと、異常への気付きや対応の判断が遅れ、業務への影響が広がるおそれがあります。',
 location:'公開サイトと社内環境の分離が不十分な場合、サイト側の問題が社内に広がり、{information}や日々の業務に影響するおそれがあります。',
 browser:'ブラウザの保護設定が足りないと、不正な画面表示や意図しない操作を抑えにくくなり、利用者に被害が及ぶおそれがあります。',
 domain:'ドメインの登録期限が切れると、ホームページやメールを利用できなくなり、お客様への対応や日々の連絡が止まるおそれがあります。',
};
const priorityAnswerFields={
 inspection:[['system','systemType','システム用途'],['system','securityMaintenance','点検・更新']],
 transport:[['system','systemType','システム用途']],
 support:[['system','incidentSupport','問題発生時の対応先'],['company','itStaff','IT担当者']],
 network:[['company','securityMeasures','社内の対策']],
 maintenance:[['system','securityMaintenance','点検・更新'],['system','age','利用年数']],
 vendor:[['system','vendorContact','制作会社との連絡']],
 manager:[['system','manager','システムの管理者']],
 location:[['system','serverLocation','サーバーの場所']],
 browser:[['system','systemType','システム用途']],
 domain:[['system','systemType','システム用途']],
};
const industryAliases=Object.fromEntries(['病院','クリニック','歯科','歯科医院','歯科クリニック','医院','医療','医療機関'].map(value=>[value,'医療']));
const industryPeople={'医療':'患者さんや取引先','介護・福祉':'利用者さんや取引先','製造':'取引先','建設・不動産':'お客様や取引先','小売・EC':'お客様','飲食・宿泊':'お客様','士業・専門サービス':'顧問先や取引先','その他':'お客様や取引先'};
const copy={
 analogyGood:'戸締まりはできている家です。',
 analogyGoodMeaning:'つまり、基本的な守りはできています。あとは定期的な見直しを続けましょう。',
};
const base={version:'scope-v4',answerRules,copy,fallbackActions,priorityImpacts,priorityAnswerFields,industryAliases,industryPeople,domainWarningDays:90,networkMeasure:'UTM・ファイアウォール',sensitiveInformation:['個人情報','顧客情報','決済情報'],sensitiveBoost:100,items,thresholds:{safe:80,caution:50},actionOrder:items.map(i=>i.key),actionPriorities:{inspection:1000,transport:1000},
 conclusions:{'OK:OK':'外側も社内も、基本的な守りができています。','OK:一部':'外側は守れています。社内に、いくつか気になる点があります。','OK:NG':'外側は守れています。中（社内）は、ほぼ無防備です。','NG:OK':'社内の体制はありますが、ホームページの外側に直すべき点があります。','NG:一部':'ホームページの外側と社内の両方に、直すべき点があります。','NG:NG':'ホームページも社内も、早めの対策が必要な状態です。'},
 industries:{'介護・福祉':'利用者さんの連絡先やケア記録が入った引き出しに、鍵をかけずに事務所を空けているような状態です。','医療':'患者さんのカルテ棚に鍵をかけずに、診察室を空けているような状態です。','建設・不動産':'図面やお客様の契約書を、誰でも入れる現場事務所に置きっぱなしにしているような状態です。','製造':'取引先の図面や見積もりが入った棚を、工場の出入口に置いているような状態です。','小売・EC':'お客様の住所や注文の記録が入った台帳を、レジの横に出しっぱなしにしているような状態です。','飲食・宿泊':'予約のお客様の名簿を、店の入口に置いたままにしているような状態です。','士業・専門サービス':'顧問先の書類が入ったキャビネットに、鍵をかけずに置いているような状態です。','その他':''}};
export const reportProfiles={default:base,'support-center':{...base,version:'scope-v4-support-center',actionPriorities:{...base.actionPriorities,network:2000}}};
export function reportRules(partner='default'){return Object.hasOwn(reportProfiles,partner)?reportProfiles[partner]:reportProfiles.default;}

// Apply the requested corrections to earlier releases' saved rule snapshots.
// Keep their points, answer rules, thresholds, action order and partner priorities.
export function reportDisplayRules(rules){
 if(!['scope-v1','scope-v1-support-center','scope-v2','scope-v2-support-center','scope-v3','scope-v3-support-center'].includes(rules.version))return rules;
 const updated=reportRules(rules.version.endsWith('-support-center')?'support-center':'default');
 return {...rules,fallbackActions:rules.fallbackActions || updated.fallbackActions,priorityImpacts:updated.priorityImpacts,priorityAnswerFields:updated.priorityAnswerFields,industryAliases:updated.industryAliases,industryPeople:updated.industryPeople,copy:{...rules.copy,...updated.copy},conclusions:updated.conclusions,industries:updated.industries,items:rules.items.map(item=>{
  const current=updated.items.find(row=>row.key===item.key);
  return current?{...item,analogy:current.analogy,meaning:current.meaning,firstStep:current.firstStep}:item;
 })};
}

export const normalizeIndustry=value=>String(value || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ja-JP');
export function knownIndustryCategory(industry,rules=reportRules()){
 const key=normalizeIndustry(industry);
 return rules.industryAliases&&Object.hasOwn(rules.industryAliases,key)?rules.industryAliases[key]:null;
}
export function reportIndustryCategory(industry,analysis,rules=reportRules()){
 if(!normalizeIndustry(industry))return 'その他';
 const known=knownIndustryCategory(industry,rules);if(known)return known;
 if(analysis?.format==='industry-classification-v2'&&normalizeIndustry(analysis.industry)===normalizeIndustry(industry)&&Object.hasOwn(rules.industries,analysis.industryGroup)&&rules.industries[analysis.industryGroup])return analysis.industryGroup;
 return 'その他';
}
