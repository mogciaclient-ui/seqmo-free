export const purposes = ['顧客管理','営業管理','販売管理','在庫管理','受発注管理','勤怠・給与管理','予約管理','請求・会計管理','配送管理','社内業務管理','Webサイト','ECサイト','その他'];
export const usageTypes = ['オーダーメイドの業務システム','自社開発システム','クラウド型サービス（SaaS）','市販のパッケージソフト','社内サーバー上のシステム','PCにインストールするシステム','Excel・Accessなどによる業務管理','Webサイト・CMS','不明','その他'];
export const informationTypes = ['顧客情報','従業員情報','売上情報','取引情報','契約情報','請求情報','決済関連情報','営業情報','社内機密情報','その他','特にない','分からない'];
export const defaultServices = ['さくらインターネット','エックスサーバー','ロリポップ！','ヘテムル','ConoHa','AWS','Google Cloud','Firebase','Microsoft Azure','Vercel','Supabase','Cloudflare','その他','分からない'];
const yesNo = ['はい','いいえ','不明'];
const q = (key, title, options = yesNo, extra = {}) => ({ key, title, options, ...extra });
export const legacyCompanyQuestions = [q('firewall','UTM・ファイアウォールを導入していますか？'),q('antivirus','ウイルス対策ソフトを導入していますか？'),q('administrator','システム管理担当者はいますか？',['専任','兼任','いない','不明']),q('regularReview','安全性を定期的に確認していますか？'),q('incidentContact','問題発生時の相談先はありますか？'),q('securityRecords','対策の記録を残していますか？')];
export const legacySystemQuestions = [
  q('age','導入から何年経過していますか？',['1年未満','1〜3年','3〜5年','5〜10年','10年以上','不明']),q('impact','停止した場合、業務に影響しますか？',['大きな影響','一部影響','ほとんどない','不明']),q('futureUse','今後も利用し続ける予定ですか？',['はい','見直しを検討中','不明']),
  q('environment','どこで動いていますか？',['レンタルサーバー','VPS・専用サーバー','クラウドサービス','社内に設置しているサーバー','社内のパソコン','SaaS提供元が管理する環境','分からない','その他']),
  q('services','利用しているサーバーサービス',defaultServices,{ multiple: true }),
  q('contractor','サーバーの契約者',['自社','外部の会社','SaaS提供元','分からない','該当しない']),q('serverManager','サーバーの管理者',['自社','外部の会社','サーバー・クラウド事業者','SaaS提供元','分からない','該当しない']),q('consoleAccess','自社で管理画面にアクセスできますか？',['できる','できない','分からない','該当しない']),
  q('mailDependency','Web・システムとメールは同じ環境ですか？',['同じサーバー','別々のサーバー・サービス','一部共通している','分からない','該当しない']),q('runtimeUpdates','サーバー・実行環境の更新',['定期的に行われている','必要に応じて行われている','行われていない','管理事業者に任せている','分からない']),
  q('maintenance','保守契約がありますか？',['あり','なし','不明']),q('canFix','問題が発生した場合に修正を依頼できますか？',['できる','できない','不明']),q('lastUpdate','最後に更新した時期',['半年以内','1年以内','1年以上前','不明']),q('securityUpdates','安全性に関する更新は行われていますか？'),q('canUpgrade','バージョンアップは可能ですか？'),q('supportAwareness','使用技術のサポート状況を把握していますか？'),q('pastAssessment','過去にセキュリティ診断を実施しましたか？'),
  q('backup','バックアップを取得していますか？'),q('restore','バックアップから復元できることを確認していますか？'),q('export','必要なデータを取り出せますか？'),q('incidentContact','障害発生時の連絡先は決まっていますか？'),q('activityLogs','不審なログインや操作を確認できますか？'),q('records','点検・修正・障害対応の記録はありますか？'),
  q('concerns','現在のシステムに関する課題',['動作が遅い','操作が分かりにくい','スマートフォンで利用できない','機能追加や変更が難しい','Excelや紙で業務を補っている','維持費・改修費が高い','問題発生時の対応が遅い','今後の利用に不安がある','特に不満はない','その他'],{ multiple:true }),
];

export const hearingVersion = 4;
export const version3CompanyQuestions = [
  q('securityMeasures','現在、どのようなセキュリティ対策をしていますか？',['UTM・ファイアウォール','ウイルス対策ソフト','その他','特になし','不明'],{multiple:true,other:true,exclusive:['特になし','不明']}),
  q('itStaff','社内にシステムやITに詳しい担当者はいますか？',['専任担当者','兼任担当者','外部委託','いない']),
  q('securityReview','Webサイトや業務システムの安全性を定期的に確認していますか？',['定期的に確認','問題発生時のみ','確認していない','不明']),
];
export const version3SystemQuestions = [
  q('systemType','① どのようなシステムですか？',['HP','EC','顧客管理','業務管理','その他'],{other:true}),
  q('age','② 何年ほど利用していますか？',['1年未満','1〜3年','3〜5年','5〜10年','10年以上','不明']),
  q('information','③ 社内でどのような情報を取り扱っていますか？',['個人情報','顧客情報','社内情報','決済情報','公開情報のみ','その他'],{multiple:true,other:true,exclusive:['公開情報のみ']}),
  q('businessImpact','④ システムが停止した場合、業務に影響しますか？',['大きく影響する','一部影響する','ほとんど影響しない']),
  q('manager','⑤ 現在、誰がシステムを管理していますか？',['自社','制作・開発会社','その他の外部業者','管理者不在','不明']),
  q('securityMaintenance','⑥ セキュリティに関する点検や更新は行われていますか？',['定期的に実施','必要に応じて実施','実施していない','不明']),
  q('incidentSupport','⑦ 問題が発生した場合、対応を依頼できる相手はいますか？',['保守契約あり','都度依頼可能','相談先のみあり','対応先なし','不明']),
];
export const companyQuestions = [
  q('securityMeasures','現在、どのようなセキュリティ対策をしていますか？',['UTM・ファイアウォール','ウイルス対策ソフト','バックアップ','特になし','不明'],{multiple:true,required:true,exclusive:['特になし','不明']}),
  version3CompanyQuestions[1],
];
export const systemQuestions = [
  {...version3SystemQuestions[0],options:['ホームページ','EC','顧客管理','業務管理','その他']},
  version3SystemQuestions[1],
  {...version3SystemQuestions[2],title:'③ このシステムでどのような情報を取り扱っていますか？',options:['個人情報','顧客情報','社内情報','決済情報','公開情報のみ'],other:false},
  version3SystemQuestions[3],
  ...version3SystemQuestions.slice(4).map(question=>({...question,required:true})),
  q('vendorContact','⑧ 制作会社に今も連絡がつきますか？',['つく','つかない','分からない'],{required:true}),
  q('serverLocation','⑨ ホームページはどこで動いていますか？',['レンタルサーバー','社内のサーバー','分からない'],{required:true}),
];
export function hearingQuestions(company, version) {
  if (version === 3) return company ? version3CompanyQuestions : version3SystemQuestions;
  return version === hearingVersion ? (company ? companyQuestions : systemQuestions) : (company ? legacyCompanyQuestions : legacySystemQuestions);
}
export function otherSelected(value) {
  return Array.isArray(value) ? value.includes('その他') : value === 'その他';
}
export function hearingAnswer(question, answers, other = {}) {
  const value = answers?.[question.key];
  const label = value => value === 'その他' && other[question.key] ? `その他（${other[question.key]}）` : value;
  return Array.isArray(value) ? value.map(label).join('、') || '未確認' : value ? label(value) : '未確認';
}
