import { missingHeaderChecks, domainExpirySummary, diagnoseDate } from './report.mjs';
import { readableFinding, readableProtection } from './report-copy.mjs';
import { technologySupportCheck } from './technology.mjs';
import { providerPatchSources } from './provider-research.mjs';
import { findingContext } from './finding-context.mjs';
import { diagnosticNotes } from './diagnostic-notes.mjs';
import { industryReport } from './industry-risk.mjs';

export const customerDisclaimer = 'この無料診断は、外から見える公開情報とヒアリングの回答をもとにしたもので、システム内部の安全性を保証するものではありません。';
const rank={critical:5,high:4,medium:3,low:2,info:1};
const escape=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeLink=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password ? u.href : null;}catch{return null;}};
const plainSettings={ 'Content-Security-Policy':'不正なプログラムの実行を制限する設定','フレーム表示制限':'他サイトへの画面の埋め込みを制限する設定','X-Content-Type-Options':'ファイルの種類の誤認を防ぐ設定','Referrer-Policy':'外部サイトに伝える閲覧元のURLを制限する設定',HSTS:'このサイトへの接続をHTTPSに限定する設定' };
const isOld=issue=>issue.id.startsWith('support-ended-') || issue.category==='部品の古さ' || issue.id==='php-version-disclosure';
const isOther=issue=>['retired-analytics','domain-expiry'].includes(issue.id) || issue.category==='メール' || issue.id==='url-reputation' && issue.level==='info';
const plainTitle=issue=>({certificate:'サイトの接続先を確認する証明書に問題があります',expiry:'サイトの証明書の更新期限が近づいています',http:'暗号化しない通信でサイトを開けます','legacy-tls':'安全性の低い古い通信方式が残っています',form:'入力内容を暗号化しない送信先が指定されています','mixed-active':'ページの一部を暗号化しない通信で読み込む指定があります','mixed-media':'画像などを暗号化しない通信で読み込む指定があります','cookie-secure':'ログイン情報などを暗号化した通信だけで送る設定が不足しています','cookie-httponly':'ログイン情報などをプログラムから読ませない設定が不足しています','cookie-samesite':'別サイトからの不正な操作を抑える設定が不足しています'}[issue.id] || readableFinding(issue).title);
function sourcesFor(result,issues) {
 const techs=(result.techs || []).filter(t=>issues.some(i=>i.id===`support-ended-${t.key}` || i.id.startsWith(`${t.key}-`) || i.id==='php-version-disclosure'&&t.key==='php'));
 const patchSources=issues.some(i=>i.id==='support-ended-php')?providerPatchSources(result,'php'):[];
 const sources=[...patchSources,...issues.flatMap(i=>findingContext(result,i).sources),...(result.analysis?.sources || []).filter(s=>techs.some(t=>s.technology===t.name && s.version===t.version)),...techs.filter(t=>t.eol?.source).map(t=>({title:`${t.name} のサポート情報`,url:t.eol.source,kind:'support'}))];
 return [...new Map(sources.filter(s=>safeLink(s.url)).map(s=>[s.url,{
  ...s,
  applicability: /CVE-2026-10961[89]/.test(s.title || '') && techs.some(t=>t.key==='php' && /^7\.4(?:\.|$)/.test(t.version || ''))
    ? '公式CVEレコードの対象範囲にはPHP 7.4の個別記載がありません。古い系列への影響が指摘されているため、関連候補として掲載し、対象サイトへの該当は未確認としています。' : '',
 }])).values()];
}
function hearingRows(scan,cards) {
 const a=scan.assessment;if(!a)return [];
 const s=a.systemHearing || {},c=a.companyHearing || {},info=s.information || a.system?.information || [];
 const personal=info.some(v=>/個人|顧客|決済|機密/.test(v)),impact=s.businessImpact || s.impact;
 const rows=[],old=cards.find(c=>c.id==='outdated'),defence=cards.find(c=>c.id==='defence');
 const maintenance=s.securityMaintenance || s.securityUpdates,contract=s.incidentSupport==='保守契約あり' || s.maintenance==='あり';
 if(old && (contract || maintenance)) rows.push({answer:`${contract ? '保守契約あり ／ ' : ''}点検・更新：${maintenance || '未回答'}`,fact:'公開ページで確認したソフトについて、更新状況の確認が必要です。',meaning:contract ? '保守契約にソフトの更新が含まれているか、実際に更新されているかを担当者に確認してください。' : maintenance==='不明' ? 'ソフトが更新されているか、管理担当者に確認してください。' : '回答された点検・更新の対象に、今回指摘されたソフトが含まれているか確認してください。'});
 const measures=Array.isArray(c.securityMeasures)?c.securityMeasures:c.firewall==='はい'?['UTM・ファイアウォール']:[];
 if(measures.includes('UTM・ファイアウォール') && defence)rows.push({answer:`対策：${measures.join('、')}`,fact:'今回の診断では、Webサイトがブラウザに伝える保護設定に不足や見直しが必要な点が見つかりました。',meaning:'UTM・ファイアウォールの導入状況に加え、「優先して対応したいこと」に記載したWebサイトの設定を担当者に確認してください。'});
 if(personal && cards.length)rows.push({answer:`扱う情報：${info.join('、')}`,fact:'',meaning:'情報が漏れた場合の影響を考慮し、早めの対応を案内しています。診断対象のシステムでもこれらの情報を扱うか、確認してください。'});
 else if(info.includes('公開情報のみ'))rows.push({answer:`扱う情報：公開情報のみ${impact ? ` ／ 停止の影響：${impact}` : ''}`,fact:'',meaning:cards.length?'公開情報のみを扱う場合でも、Webサイトの内容が書き換えられると、会社の信用を損なうおそれがあります。':'引き続きソフトの更新や設定の点検を行い、Webサイトの内容が不正に書き換えられないよう管理してください。'});
 if(['大きく影響する','大きな影響'].includes(impact) && cards.length)rows.push({answer:`停止した場合：${impact}`,fact:'',meaning:'業務への影響を考慮し、早めの対応を案内しています。障害時の連絡先や、バックアップから復旧する手順も確認してください。'});
 if(old && ['5〜10年','10年以上'].includes(s.age))rows.push({answer:`利用年数：${s.age}`,fact:'公開ページから、使用しているソフトの情報が確認できました。',meaning:'長く利用していても、ソフトが更新されていれば状況は異なります。最後に更新した時期と、現在も修正が提供されているかを確認してください。'});
 return rows.slice(0,5);
}
function shortProtection(value) {
 if(value.includes('サーバーの証明書を検証'))return '通信が暗号化され、接続先の証明書も確認できる';
 if(value.startsWith('HTTPから同じホストのHTTPSに転送'))return '暗号化しないアドレスでも、安全な通信に自動で切り替わる';
 if(value.includes('埋め込みのWeb参照')&&value.endsWith('はHTTPSでした。'))return 'ページ内の素材の読み込み先は、すべてHTTPSで指定されている';
 if(value.includes('プライバシーポリシー'))return '個人情報の取り扱いを案内するページへのリンクがある';
 return readableProtection(value);
}
export function customerReport(scan) {
 const r=scan.result || {},a=scan.assessment,s=a?.systemHearing || {},info=s.information || a?.system?.information || [];
 const sensitive=info.some(v=>/個人|顧客|決済|機密/.test(v)) || ['大きく影響する','大きな影響'].includes(s.businessImpact || s.impact);
 const groups=new Map(),other=[];
 for(const issue of r.issues || []) {
  if(isOther(issue)){other.push({id:issue.id,text:issue.id==='retired-analytics'?'使われていない古いアクセス解析タグが残っています':plainTitle(issue)});continue;}
  const id=isOld(issue)?'outdated':['headers','header-values','referrer-url'].includes(issue.id)?'defence':issue.id;
  if(!groups.has(id))groups.set(id,{id,issues:[]});groups.get(id).issues.push(issue);
 }
 const cards=[...groups.values()].map(group=>{
  const ended=group.issues.some(i=>i.id.startsWith('support-ended-') || i.category==='部品の古さ');
  const urgency=ended || group.issues.some(i=>rank[i.level]>=4) || sensitive ? 0 : 1;
  const settings=[...new Map(group.issues.flatMap(missingHeaderChecks).map(c=>[c.name,c])).values()];
  const techs=(r.techs || []).filter(t=>group.issues.some(i=>i.id===`support-ended-${t.key}` || i.id.startsWith(`${t.key}-`) || i.id==='php-version-disclosure'&&t.key==='php'));
  const patchSources=group.issues.some(i=>i.id==='support-ended-php')?providerPatchSources(r,'php'):[];
  const title=group.id==='outdated' ? ended?'サイトで使っているソフトに、修正の提供が終了したものがあります':'サイトで使っているソフトのバージョンが外部に表示されています' : group.id==='defence' ? settings.length?`利用者を守るための設定が${settings.length}つ足りません`:'利用者を守るための設定に見直しが必要です':plainTitle(group.issues[0]);
  const impact=group.id==='outdated' ? patchSources.length ? '通常の修正提供が終わった部品が表示されており、今後見つかる弱点への対応が遅れるおそれがあります。サービス側で一部の修正対応が公表されているため、版番号だけでは未修正と断定できません。' : `${ended?'新しい弱点が見つかっても、通常の修正が提供されない版が表示されています。':'部品のバージョンが外部に表示されていると、弱点を調べる手がかりになります。'}${ended&&group.issues.some(i=>i.id==='php-version-disclosure')?'版も外から見えるため、弱点を調べる手がかりになります。':'実際の更新状況や独自の修正の有無は、公開情報だけでは確定できません。'}` : group.id==='defence'?'万一サイトが改ざんされたとき、偽の入力画面などで利用者がだまされる被害を抑えにくくなります。':readableFinding(group.issues[0]).impact || group.issues[0].impact || 'サイトの利用や情報の取り扱いに影響するおそれがあります。';
  return {...group,title,impact,urgency,patchSources,settings:settings.map(c=>({name:c.name,label:plainSettings[c.name] || c.title})),tags:group.id==='outdated'?[...new Set([...techs.map(t=>`${t.name}${t.version?' '+t.version:''}`),...(group.issues.some(i=>i.id==='php-version-disclosure')?['バージョンが外部に表示されている']:[])])]:[],sources:sourcesFor(r,group.issues),rank:Math.max(...group.issues.map(i=>rank[i.level] || 0))};
 }).sort((a,b)=>a.urgency-b.urgency || b.issues.length-a.issues.length || b.rank-a.rank);
 for(const tech of r.techs || []) {
  const check=technologySupportCheck(tech);
  if(!['unchecked','partial'].includes(check.status))continue;
  const role=({'Webサーバー':'Webサーバー','実行環境':'サイトを動かすソフト','JSライブラリ':'ページの動きを支える部品','CMS':'ページを管理する仕組み','Webフレームワーク':'サイトの土台となる仕組み'})[tech.category] || 'サイトで使う技術';
  const context=tech.providerContext;
  const text=context?.seriesSupport==='supported' ? '利用サービスと推定される事業者の仕様では、更新が続く版のWebサーバーを提供しています。対象サーバーの詳細版・修正適用は未確認です。' : context ? '利用サービスと推定される事業者の公式仕様から、Webサーバーの版の手がかりを確認できました。対象サーバーの詳細版・修正適用は未確認です。' : check.reason==='version_not_declared' ? `${role}の版は公開情報から確認できませんでした。修正提供の状況も未確認です。` : `${role}の修正提供の状況は、公開情報から確認できませんでした。`;
  other.push({id:`technology-unchecked-${tech.key}-${tech.version || 'unknown'}`,text,technical:{message:check.message,evidence:[...(tech.evidence || []),...(context?[`${context.serverHost}：逆引きと正引きが対象IPに一致。${context.evidence}`]:[])],sources:context?.sources || []}});
 }
 const expiry=domainExpirySummary(scan);if(expiry)other.push({id:'domain-registration',text:expiry});
 if(scan.assessment?.mode!=='hearing')other.push(...diagnosticNotes(r));
 // A domain-expiry finding is represented once, using its exact expiry metadata.
 const notices=other.filter(i=>i.id!=='domain-expiry'||!expiry);
 const rows=hearingRows(scan,cards),good=[...new Set((r.good || []).map(shortProtection))];
 const score=Number.isFinite(r.score)?Math.max(0,Math.min(100,r.score)):null;
 const label=score===null?'未判定':score>=85?'安心':score>=60?'要注意':'要対応';
 const tone=score===null?'unknown':score>=85?'good':score>=60?'caution':'danger';
 const unknown=scan.assessment?.mode==='hearing'||!r.coverage;
 const old=cards.find(c=>c.id==='outdated'),contract=s.incidentSupport==='保守契約あり'||s.maintenance==='あり';
 const conclusion=unknown?'技術的な安全性は未確認です。回答から見える管理状況を確認してください。':cards.length ? old&&contract?'保守契約がある一方で、公開サイトには更新状況を確認したい部品が残っています。':`${cards.length}つの項目で、サイトや利用者を守るための見直しが必要です。`:'今回の公開情報の確認では、優先して対応する問題は検出されていません。';
 const points=[cards[0]?.title || (unknown?'技術診断は未実施、または公開ページの確認が未完了です。':'確認した公開ページでは、問題は見つかりませんでした。'),cards[1]?.title || rows[0]?.meaning || (r.completion?.status==='partial'?'一部の診断を完了できていないため、追加確認が必要です。':'内部の設定やログイン後の画面は、今回の確認範囲に含みません。'),good[0] || 'できていることとして記載できる対策は、今回の範囲では確認できませんでした。'];
 return {subject:a?.company?.name || scan.host || scan.url || 'システム診断',score,label,tone,cards,rows,notices,good,conclusion,points,partial:r.completion?.status==='partial',coverage:r.coveragePercent,unknown};
}
const heading=(en,title,count)=>`<div class="cr-section-heading"><p class="cr-kicker">${en}</p><h2>${title}${count===undefined?'':` <small>${count}件</small>`}</h2></div>`;
function industryHtml(scan) {
 const view=industryReport(scan);if(!view)return '';
 return `<section class="cr-section cr-industry">${heading('BUSINESS RISK','業種から見た経営リスク')}<p class="cr-industry-intro">業種：${escape(view.industry)}。業種の回答と今回の診断をもとにしたAIの参考分析です。業種や回答からの確認観点と、今回の指摘に関係する内容を分けています。</p>${view.status==='ready'?`<div class="cr-industry-grid">${view.risks.map(risk=>`<article class="cr-industry-card"><span class="cr-industry-basis">${risk.issueIds.length?'今回の診断結果と関連':'業種・回答からの確認観点'}</span><h3>${escape(risk.title)}</h3><p>${escape(risk.text)}</p><div class="cr-industry-check"><h4>確認したいこと</h4><p>${escape(risk.check)}</p></div></article>`).join('')}</div>`:'<p class="cr-empty">今回の結果では、業種に応じたAI分析を確認できませんでした。診断で確認できた結果は、下に表示しています。</p>'}</section>`;
}
function detailsHtml(card,result,print) {
 return `<details class="cr-details"${print?' open':''}><summary>詳しく見る（技術情報）<span aria-hidden="true"> ▼</span></summary><div class="cr-details-body">${card.issues.map(issue=>{
 const context=findingContext(result,issue);
 return `<div class="cr-evidence" id="issue-${escape(issue.id)}"><h3>${escape(issue.title)}</h3><dl><dt>検出根拠</dt><dd>${escape((issue.evidence || '確認できませんでした。').replace('終了日は公表データで確認できず','終了日は確認できませんでした'))}</dd><dt>確度</dt><dd>${escape(issue.confidence || '未確認')}</dd></dl>${context.note?`<p>${escape(context.note)}</p>`:''}</div>`;
 }).join('')}${card.settings.length?`<p>未検出の設定：${card.settings.map(c=>escape(c.name)).join('、')}</p>`:''}${card.sources.length?`<h3>関連する公開情報</h3><ul>${card.sources.map(source=>`<li><a href="${escape(safeLink(source.url))}">${escape(source.title)}</a>${source.published ? ` ${escape(source.published)}` : ''}${source.kind==='advisory'?'（関連候補・対象サイトへの該当と修正適用は未確認）':source.kind==='provider_announcement'?'（事業者の公表・このサイトへの修正適用は未確認）':''}${source.applicability?`<p>${escape(source.applicability)}</p>`:''}</li>`).join('')}</ul>`:''}</div></details>`;
}
export function customerReportHtml(scan,{print=false,logo}={}) {
 const v=customerReport(scan),r=scan.result || {},date=r.date?diagnoseDate(r.date):'未記録';
 const circle=v.score===null?0:v.score;
 return `<div class="customer-report${print?' cr-print':''}">${logo?`<div class="cr-print-brand"><img src="data:image/png;base64,${logo}" alt="seQmo."></div>`:''}<header class="cr-title"><div class="cr-container"><p class="cr-kicker">SECURITY REPORT</p><h1>${escape(v.subject)}${scan.assessment?.company?.name?' 様':''}</h1><p class="cr-metadata">${safeLink(scan.url)?`<a href="${escape(safeLink(scan.url))}">${escape(scan.url)}</a> ・ `:''}診断日 ${escape(date)}</p></div></header><main class="cr-container cr-body">
 <section class="cr-conclusion"><div class="cr-score"><h2>参考スコア</h2><div class="cr-donut" role="img" aria-label="参考スコア ${v.score===null?'未判定':`${v.score}点 / 100点`}"><svg viewBox="0 0 150 150" aria-hidden="true"><circle class="cr-ring-bg" cx="75" cy="75" r="61"/><circle class="cr-ring" cx="75" cy="75" r="61" pathLength="100" stroke-dasharray="${circle} 100" transform="rotate(-90 75 75)"/></svg><div>${v.score??'—'}<small>/ 100</small></div></div><span class="cr-label cr-${v.tone}">${v.label}</span><p class="cr-score-note">安心／要注意／要対応 の3段階</p></div><div class="cr-verdict"><h2>診断の結論</h2><p class="cr-conclusion-text">${v.conclusion.includes('公開サイトには')?`${escape(v.conclusion.split('公開サイトには')[0])}<strong>公開サイトには${escape(v.conclusion.split('公開サイトには')[1])}</strong>`:escape(v.conclusion)}</p><ul>${v.points.map(p=>`<li>${escape(p)}</li>`).join('')}</ul>${v.partial?'<p class="cr-note">一部の確認が未完了です。未確認の項目は「問題なし」と判定していません。</p>':''}${v.score!==null?'<p class="cr-note">参考スコアは公開設定の確認結果が基準です。回答内容は説明と優先度に反映しています。</p>':''}</div></section>
 <section class="cr-section" id="report-protections">${heading('PROTECTIONS','できていること',v.good.length)}${v.good.length?`<ul class="cr-protections">${v.good.map(text=>`<li><span aria-hidden="true">✓</span>${escape(text)}</li>`).join('')}</ul>`:'<p class="cr-empty">今回の確認範囲では、対策を確認できませんでした。</p>'}</section>
 <section class="cr-section">${heading('HEARING','ヒアリングから見えたこと')}${v.rows.length?`<div class="cr-hearing-table" role="table" aria-label="ヒアリングと診断の照合"><div class="cr-hearing-head" role="row"><div role="columnheader">お客様の回答</div><div role="columnheader">診断結果と確認していただきたいこと</div></div>${v.rows.map(row=>`<div class="cr-hearing-row" role="row"><div role="cell">${escape(row.answer)}</div><div role="cell">${row.fact?`${escape(row.fact)} `:''}<strong>${escape(row.meaning)}</strong></div></div>`).join('')}</div>`:'<p class="cr-empty">今回の回答と診断結果を照合できる項目はありません。未回答は「対策なし」を意味しません。</p>'}</section>
 ${industryHtml(scan)}
 <section class="cr-section" id="report-findings">${heading('FINDINGS','優先して対応したいこと',v.cards.length)}${v.cards.map((card,i)=>`<article class="cr-finding" id="finding-${escape(card.id)}" data-finding-id="${escape(card.id)}"><div class="cr-finding-heading"><span class="cr-number">${i+1}</span><h3>${escape(card.title)}</h3><span class="cr-urgency ${card.urgency===0?'cr-soon':'cr-planned'}">${card.urgency===0?'早めに対応':'計画的に対応'}</span></div>${card.tags.length?`<ul class="cr-tags">${card.tags.map(t=>`<li>${escape(t)}</li>`).join('')}</ul>`:''}${card.settings.length?`<ul class="cr-settings">${card.settings.map(c=>`<li>${escape(c.label)}</li>`).join('')}</ul>`:''}<div class="cr-impact"><h4>想定される影響</h4><p>${escape(card.impact)}</p></div>${detailsHtml(card,r,print)}</article>`).join('') || `<p class="cr-empty">${v.unknown?'技術的な安全性は未確認です。未確認は「問題なし」を意味しません。':'今回の確認範囲では、優先して対応する指摘はありませんでした。'}</p>`}</section>
 <section class="cr-section">${heading('CHECKS','確認事項')}${v.notices.length?`<ul class="cr-notices">${v.notices.map(n=>`<li><div>${escape(n.text)}${n.technical?`<details class="cr-notice-details"${print?' open':''}><summary>詳しく見る（技術情報）</summary><p>${escape(n.technical.message)}</p>${n.technical.evidence.map(e=>`<p>検出根拠：${escape(e)}</p>`).join('')}${n.technical.sources?.length?`<ul>${n.technical.sources.filter(s=>safeLink(s.url)).map(s=>`<li><a href="${escape(safeLink(s.url))}">${escape(s.title)}</a></li>`).join('')}</ul>`:''}</details>`:''}</div><small>要確認</small></li>`).join('')}</ul>`:'<p class="cr-empty">今回の診断で、追加の確認事項はありませんでした。</p>'}</section>
 <footer class="cr-footer">${customerDisclaimer}</footer></main></div>`;
}
