// Report text, weights and action order live here. Add partner profiles here;
// never infer a partner from untrusted form input.
const item=(key,label,area,points,title,action,analogy)=>({key,label,area,points,title,action,analogy});
const items=[
 item('inspection','設定ファイル・管理画面','public',10,'公開されているファイルを止める','外から見えている設定ファイルや管理画面を、すぐに非公開にしてもらいます。','玄関の鍵に不備が見つかっている家に例えられます。'),
 item('transport','通信の暗号化・証明書','public',15,'通信と証明書を直す','制作会社かサーバー会社に、HTTPSへの切り替えと証明書の更新・自動更新の設定を依頼します。','玄関の鍵に不備が見つかっている家に例えられます。'),
 item('support','止まった時の連絡先','internal',12,'止まったときの連絡先を決める','保守契約を結び、障害時の連絡先と対応時間を社内で共有します。','鍵が壊れても、呼べる鍵屋さんが決まっていない家に例えられます。'),
 item('network','社員PC・社内ネットワーク','internal',12,'社内の入口を守る','UTM（社内ネットワークの出入口を見張る機器）などで、社内側の守りを用意します。','勝手口の守りが用意されていない家に例えられます。'),
 item('maintenance','点検・更新','internal',12,'定期的なアップデートを決める','CMS・プラグインの更新とパッチの適用を、誰がいつ行うかを決めます。','定期的に点検しないまま、鍵を使い続けている家に例えられます。'),
 item('vendor','制作会社との連絡','internal',6,'管理を引き継げる会社を探す','更新や修理を任せられる会社に、ホームページの管理の引き継ぎを相談します。','家を建てた工務店に、もう連絡がつかない家に例えられます。'),
 item('manager','業務システムの管理','internal',12,'管理する人を決める','社内の窓口と、実際に作業する会社を決めて、連絡先を共有します。','家の鍵を誰が管理するのか、決まっていない家に例えられます。'),
 item('location','サーバーの場所','internal',6,'ホームページを社内から切り離す','レンタルサーバーへの移転か、社内ネットワークとの分離を検討します。','玄関と金庫が、同じ部屋にある家に例えられます。'),
 item('browser','ブラウザ側の守り','public',10,'足りない設定を追加する','不足している設定を制作会社に伝え、追加してもらいます。','玄関の鍵に不備が見つかっている家に例えられます。'),
 item('domain','ドメインの登録期限','public',5,'ドメインを更新する','サイトとメールが止まらないよう、登録期限と自動更新の設定を確認します。','玄関の鍵の契約期限が近づいている家に例えられます。'),
 item('cms','CMS・プラグイン','public',0,'ホームページの更新状況を確認する','CMS・プラグインが最新か、弱点を直す更新（パッチ）が当たっているかを制作会社に確認します。',''),
];
const answerRules={
 manager:{field:'manager',good:['自社','制作・開発会社','その他の外部業者'],bad:['管理者不在','不明']},
 maintenance:{field:'securityMaintenance',good:['定期的に実施'],bad:['必要に応じて実施','実施していない','不明']},
 support:{field:'incidentSupport',good:['保守契約あり','都度依頼可能'],bad:['相談先のみあり','対応先なし','不明']},
 vendor:{field:'vendorContact',good:['つく'],bad:['つかない']},
 location:{field:'serverLocation',good:[],bad:['社内のサーバー']},
};
const copy={
 publicUnknownWithGaps:'公開サイトには未確認の項目があり、社内には見直すべき点があります。',
 publicUnknown:'確認できた範囲に課題はありませんが、未確認の項目が残っています。',
 internalUnknownWithGaps:'ホームページの外側に直すべき点があり、社内にも未確認の項目が残っています。',
 internalUnknown:'確認できた範囲では基本的な守りがあります。未確認の項目は追加確認が必要です。',
 impactLarge:'停止時の業務への影響が大きいとの回答です。復旧の遅れを防ぐため、対応を先に進めてください。',
 impact:'システムを使い続けるために、確認できた課題から順に対応してください。',
 analogyUnknown:'確認できた戸締まりはできていますが、まだ見回れていない場所がある家に例えられます。',
 analogyGood:'戸締まりはできています。あとは定期的な見回りを続けましょう。',
 analogyNote:'回答と公開情報を理解するための例えです。実際の侵入や情報漏えいを確認したものではありません。',
};
const base={version:'scope-v1',answerRules,copy,domainWarningDays:90,networkMeasure:'UTM・ファイアウォール',sensitiveInformation:['個人情報','顧客情報','決済情報'],sensitiveBoost:100,items,thresholds:{safe:80,caution:50},actionOrder:items.map(i=>i.key),actionPriorities:{inspection:1000,transport:1000},consultationUrl:'',
 conclusions:{'OK:OK':'外側も社内も、基本的な守りができています。','OK:一部':'外側は守れています。社内に、いくつか気になる点があります。','OK:NG':'外側は守れています。社内の守りに、複数の課題があります。','NG:OK':'社内の体制はありますが、ホームページの外側に直すべき点があります。','NG:一部':'ホームページの外側と社内の両方に、直すべき点があります。','NG:NG':'ホームページも社内も、早めの対策が必要な状態です。'},
 industries:{'介護・福祉':'利用者さんの連絡先やケア記録が入った引き出しの、鍵を確かめたい状態です。','医療':'患者さんのカルテ棚の鍵を、確かめたい状態です。','建設・不動産':'図面やお客様の契約書を置く事務所の、戸締まりを確かめたい状態です。','製造':'取引先の図面や見積もりが入った棚の、鍵を確かめたい状態です。','小売・EC':'お客様の住所や注文の記録が入った台帳の、保管方法を確かめたい状態です。','飲食・宿泊':'予約のお客様の名簿の、保管方法を確かめたい状態です。','士業・専門サービス':'顧問先の書類が入ったキャビネットの、鍵を確かめたい状態です。','その他':'お客様や社内の大事な書類を置く棚の、鍵を確かめたい状態です。'}};
export const reportProfiles={default:base,'support-center':{...base,version:'scope-v1-support-center',actionPriorities:{...base.actionPriorities,network:2000}}};
export function reportRules(partner='default'){return reportProfiles[partner] || reportProfiles.default;}
