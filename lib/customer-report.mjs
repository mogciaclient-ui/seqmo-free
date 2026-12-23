import {issueAnchorId} from './finding-anchor.mjs';
import {reportStatusIcon} from './report-status-icon.mjs';
import {scopeReport,isScopeAssessment} from './scope-report.mjs';
import {scopeSectionsHtml,scopeSharingHtml} from './scope-report-html.mjs';
import {hearingQuestions,hearingAnswer} from './assessment-schema.mjs';
import { isMailFinding, scoreBreakdown, defaultScoring } from './grading.mjs';
import { missingHeaderChecks, diagnoseDate } from './report.mjs';
import { readableFinding, readableProtection } from './report-copy.mjs';
import { industrySentence } from './industry-classification.mjs';
import { businessPriority } from './business-priority.mjs';
import { hearingRisk, assessmentScore } from './hearing-risk.mjs';

export const customerDisclaimer = 'この無料診断は、外から見える公開情報とヒアリングの回答をもとにしたもので、システム内部の安全性を保証するものではありません。';
const rank={critical:5,high:4,medium:3,low:2,info:1};
const escape=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeLink=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password ? u.href : null;}catch{return null;}};
const plainSettings={ 'Content-Security-Policy':'不正なプログラムの実行を制限する設定','フレーム表示制限':'他サイトへの画面の埋め込みを制限する設定','X-Content-Type-Options':'ファイルの種類の誤認を防ぐ設定','Referrer-Policy':'外部サイトに伝える閲覧元のURLを制限する設定',HSTS:'このサイトへの接続をHTTPSに限定する設定' };
const isOld=issue=>issue.id.startsWith('support-ended-') || issue.category==='部品の古さ' || issue.id==='php-version-disclosure';
const isOther=issue=>issue.id==='url-reputation' && issue.level==='info';
const plainTitle=issue=>issue.category==='公開ファイル'?'内部用のファイルが外部から見える可能性があります':issue.category==='公開サービス'?'サーバーの入口に外部から接続できます':({certificate:'サイトの接続先を確認する証明書に問題があります',expiry:'サイトの証明書の更新期限が近づいています',http:'暗号化しない通信でサイトを開けます','legacy-tls':'安全性の低い古い通信方式が残っています',form:'入力内容を暗号化しない送信先が指定されています','mixed-active':'ページの一部を暗号化しない通信で読み込む指定があります','mixed-media':'画像などを暗号化しない通信で読み込む指定があります','cookie-secure':'ログイン情報などを暗号化した通信だけで送る設定が不足しています','cookie-httponly':'ログイン情報などをプログラムから読ませない設定が不足しています','cookie-samesite':'別サイトからの不正な操作を抑える設定が不足しています'}[issue.id] || readableFinding(issue).title);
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
 for(const issue of (r.issues || []).filter(issue=>!isMailFinding(issue))) {
  if(isOther(issue)){other.push({id:issue.id,text:issue.id==='retired-analytics'?'使われていない古いアクセス解析タグが残っています':plainTitle(issue),});continue;}
  const id=isOld(issue)?'outdated':['headers','header-values','referrer-url'].includes(issue.id)?'defence':issue.id;
  if(!groups.has(id))groups.set(id,{id,issues:[]});groups.get(id).issues.push(issue);
 }
 const cards=[...groups.values()].map(group=>{
  const ended=group.issues.some(i=>i.id.startsWith('support-ended-') || i.category==='部品の古さ');
  const urgency=ended || group.issues.some(i=>rank[i.level]>=4) || sensitive ? 0 : 1;
  const settings=[...new Map(group.issues.flatMap(missingHeaderChecks).map(c=>[c.name,c])).values()];
  const techs=(r.techs || []).filter(t=>group.issues.some(i=>i.id===`support-ended-${t.key}` || i.id.startsWith(`${t.key}-`) || i.id==='php-version-disclosure'&&t.key==='php'));
  const title=group.id==='outdated' ? ended?'サイトで使っているソフトに、修正の提供が終了したものがあります':'サイトで使っているソフトのバージョンが外部に表示されています' : group.id==='defence' ? settings.length?`利用者を守るための設定が${settings.length}つ足りません`:'利用者を守るための設定に見直しが必要です':plainTitle(group.issues[0]);
  return {...group,title,urgency,settings:settings.map(c=>({name:c.name,label:plainSettings[c.name] || c.title})),tags:group.id==='outdated'?[...new Set([...techs.map(t=>`${t.name}${t.version?' '+t.version:''}`),...(group.issues.some(i=>i.id==='php-version-disclosure')?['バージョンが外部に表示されている']:[])])]:[],sources:techs.filter(t=>t.eol?.source).map(t=>({title:`${t.name} のサポート情報`,url:t.eol.source})),rank:Math.max(...group.issues.map(i=>rank[i.level] || 0))};
 }).sort((a,b)=>a.urgency-b.urgency || b.issues.length-a.issues.length || b.rank-a.rank);
 const domain=r.expiries?.find(row=>row.kind==='domain');
 const remaining=domain?.date ? (Date.parse(domain.date)-Date.parse(r.date))/86400000 : NaN;
 // A domain-expiry finding is represented once, using its exact expiry metadata.
 const notices=[];
 const hearing=hearingRisk(a),rows=hearing.rows,good=[...new Set([...(r.good || []).filter(text=>!/\b(?:SPF|DMARC|DKIM|TLS-RPT|MTA-STS)\b/i.test(text)).map(shortProtection),...(remaining>=90?[`ドメインの登録期限まで90日以上あります（${domain.date}）`]:[])])];

 const scored=r.scoringIssues || r.issues || [];
 const baseScore=Number.isFinite(r.technicalScore)?r.technicalScore:Number.isFinite(r.score)&&scored.some(isMailFinding)?scoreBreakdown(scored.filter(issue=>!isMailFinding(issue)),{...defaultScoring,...scan.config}).score:r.score;
 const {score,label}=assessmentScore(baseScore,a);
 const tone=label==='安心'?'good':label==='要注意'?'caution':label==='要対応'?'danger':'unknown';
 const unknown=scan.assessment?.mode==='hearing'||!r.coverage;
 const scope=isScopeAssessment(a)?scopeReport(scan):null;
 const priority=scope?.priority || (scope?null:businessPriority(scan,cards));
 const conclusion=hearing.critical?'IT担当者とシステムの管理者が決まっておらず、管理体制に課題がある状態です。':hearing.penalty>0?'ヒアリングの回答から、点検や管理体制に課題がある状態です。':cards.length?`${cards.length}つの項目で、システムの設定に見直しが必要な状態です。`:r.coverage?'今回の公開情報と回答の範囲では、大きな問題は見つかりませんでした。':'取得できた公開情報とヒアリングの回答を掲載しています。';
 const points=[...new Set([...cards.slice(0,2).map(card=>card.title),...hearing.reasons])].slice(0,3);
 const inspection=r.extendedChecks?.inspection;
 const inspectionName='設定ファイル・管理画面の公開チェック';
 const skipItem=inspection?.items?.find(item=>['address','permission'].includes(item.key));
 const knownCdn=(r.infrastructure?.items || []).some(item=>item.key==='cdn'&&item.value&&item.status!=='未確認');
 const cdnFailure=inspection?.reason==='cdn'||(!inspection?.reason&&skipItem?.key==='address'&&knownCdn);
 const reason=cdnFailure?'CDN・共有配信基盤で接続先が切り替わるため':inspection?.reason==='address_changed'||skipItem?.key==='address'?'検査受付時から接続先IPが変わったため':inspection?.reason==='permission'||skipItem?.key==='permission'?'検査の許可・有効期限を確認できないため':inspection?.status==='partial'?'一部の検査で応答を取得できなかったため':'検査結果を取得できなかったため';
 const inspectionStatus=a?.inspection?(inspection?.status==='completed'?`${inspectionName}：実施済み。`:`${inspectionName}：今回は実施できませんでした（${reason}）。`):'';
 return {scope,priority,inspectionStatus,subject:a?.company?.name || scan.host || scan.url || 'システム診断',score:scope?.score ?? score,label:scope?.label || label,tone:scope?(scope.label==='安心'?'good':scope.label==='要注意'?'caution':'danger'):tone,cards,priorityCount:scope?scope.counts.bad:cards.length,rows:scope?[...hearingQuestions(true,a.companyHearingVersion).map(q=>({answer:q.title,fact:hearingAnswer(q,a.companyHearing,a.companyHearingOther),meaning:''})),...hearingQuestions(false,a.systemHearingVersion).map(q=>({answer:q.title,fact:hearingAnswer(q,a.systemHearing,a.systemHearingOther),meaning:''}))]:rows,notices,good:scope?scope.items.filter(i=>i.area==='public'&&i.status==='good').map(i=>`${i.label}：${i.detail}`):good,conclusion:scope?.conclusion || priority?.title || conclusion,points:scope||priority?[]:points,partial:r.completion?.status==='partial',coverage:r.coveragePercent,unknown,hearing,industryText:industrySentence(scan),expert:hearing.expert};
}
const heading=(en,title,count)=>`<div class="cr-section-heading"><p class="cr-kicker">${en}</p><h2>${title}${count===undefined?'':` <small>${count}件</small>`}</h2></div>`;
const findingAttributes=(issue,print)=>print?'':` id="${escape(issueAnchorId(issue.id))}" tabindex="-1"`;
function detailsHtml(card,expert,print) {
 return `<details class="cr-details"${expert?' open':''}><summary>詳しく見る（技術情報）</summary><div class="cr-details-body">${card.settings.length?`<p>該当する保護設定：${card.settings.map(c=>escape(c.name)).join("、")}</p>`:''}${card.issues.map(issue=>`<div class="cr-evidence"${findingAttributes(issue,print)}><h3>${escape(expert?issue.title:plainTitle(issue))}</h3>${issue.evidence?`<p>検出根拠：${escape(issue.evidence)}</p>`:''}${issue.confidence?`<p>確度：${escape(issue.confidence)}</p>`:''}</div>`).join('')}${card.sources.filter(s=>safeLink(s.url)).map(s=>`<p><a href="${escape(safeLink(s.url))}">${escape(s.title)}</a></p>`).join('')}</div></details>`;
}
export function customerReportHtml(scan,{print=false,logo,pdfHref=`/api/scans/${scan.id}/pdf`}={}) {
 const v=customerReport(scan),r=scan.result || {},date=r.date?diagnoseDate(r.date):'';
 const circle=v.score===null?0:v.score;
 return `<div class="customer-report${v.scope?' cr-scope-report':''}${print?' cr-print':''}${v.expert?' cr-expert':''}">${logo?`<div class="cr-print-brand"><img src="data:image/png;base64,${logo}" alt="seQmo."></div>`:''}<header class="cr-title"><div class="cr-container"><p class="cr-kicker">SECURITY REPORT</p><h1>${escape(v.subject)}${scan.assessment?.company?.name?' 様':''}</h1><p class="cr-metadata">${safeLink(scan.url)?`<a href="${escape(safeLink(scan.url))}">${escape(scan.url)}</a> ・ `:''}${date?`診断日 ${escape(date)}`:''}</p></div></header><main class="cr-container cr-body">
 <section class="cr-conclusion"${v.score===null?' style="grid-template-columns:1fr"':''}>${v.score!==null?`<div class="cr-score"><h2>参考スコア</h2><div class="cr-donut cr-${v.tone}" role="img" aria-label="参考スコア ${v.score===null?'未判定':`${v.score}点 / 100点`}"><svg viewBox="0 0 150 150" aria-hidden="true"><circle class="cr-ring-bg" cx="75" cy="75" r="61"/><circle class="cr-ring" cx="75" cy="75" r="61" pathLength="100" stroke-dasharray="${circle} 100" transform="rotate(-90 75 75)"/></svg><div>${v.score??'—'}<small>/ 100</small></div></div><span class="cr-label cr-${v.tone}">${v.label}</span><p class="cr-score-note">安心／要注意／要対応 の3段階</p></div>`:''}<div class="cr-verdict"><h2>診断の結論</h2><p class="cr-conclusion-text">${v.conclusion.includes('公開サイトには')?`${escape(v.conclusion.split('公開サイトには')[0])}<strong>公開サイトには${escape(v.conclusion.split('公開サイトには')[1])}</strong>`:escape(v.conclusion)}</p>${v.points.length?`<ul>${v.points.map(p=>`<li>${escape(p)}</li>`).join('')}</ul>`:''}${v.score!==null?'<p class="cr-note">公開情報とヒアリングの回答をもとにした点数です。</p>':''}</div></section>

 ${v.priority?`<section class="cr-section cr-priority" aria-label="今回いちばん優先したいこと">${heading('FIRST PRIORITY','今回いちばん優先したいこと')}<article class="cr-finding"><h3>${escape(v.priority.title)}</h3><div class="cr-impact"><h4>業務にどう響くか</h4><p>${escape(v.priority.impact)}</p></div><div class="cr-impact"><h4>最初の一手</h4><p>${escape(v.priority.action)}</p></div><details class="cr-details"${print&&v.scope?' open':''}><summary>この判断の根拠</summary><ul>${v.priority.evidence.map(text=>`<li>${escape(text)}</li>`).join('')}</ul></details></article></section>`:''}
 ${!v.scope&&v.industryText?`<p class="cr-industry-sentence">${escape(v.industryText)}</p>`:''}
 ${v.rows.length?`<section class="cr-section"><details class="cr-details${v.scope?' cr-hearing-details':''}"${v.expert || print&&v.scope?' open':''}><summary>ヒアリングの回答と補足を見る</summary>${v.rows.length?`<div class="cr-hearing-table" role="table" aria-label="ヒアリングと診断の照合"><div class="cr-hearing-head" role="row"><div role="columnheader">お客様の回答</div><div role="columnheader">今の状態</div></div>${v.rows.map(row=>`<div class="cr-hearing-row" role="row"><div role="cell">${escape(row.answer)}</div><div role="cell">${row.fact?`${escape(row.fact)} `:''}<strong>${escape(row.meaning)}</strong></div></div>`).join('')}</div>`:'<p class="cr-empty">今回の回答には、この欄で追加の対応を案内する項目はありません。回答内容から安全性を保証するものではありません。</p>'}</details></section>`:''}
 ${v.inspectionStatus?`<p class="cr-inspection-status">${escape(v.inspectionStatus)}</p>`:''}
 ${!v.scope&&v.cards.length?`<section class="cr-section" id="report-findings">${heading('FINDINGS','優先して対応したいこと',v.cards.length)}${v.cards.map((card,i)=>`<article class="cr-finding" id="finding-${escape(card.id)}" data-finding-id="${escape(card.id)}"><div class="cr-finding-heading"><span class="cr-number">${i+1}</span><h3>${escape(card.title)}</h3><span class="cr-urgency ${card.urgency===0?'cr-soon':'cr-planned'}">${card.urgency===0?'早めに対応':'計画的に対応'}</span></div>${(()=>{const copy=readableFinding([...card.issues].sort((a,b)=>(rank[b.level]||0)-(rank[a.level]||0))[0]);return `<div class="cr-impact"><h4>影響と対応</h4><p>${escape(copy.impact || '')}</p><p>${escape(copy.action || '検出根拠を管理担当者に渡し、対応方法と実施日を決めてください。')}</p></div>`;})()}${detailsHtml(card,v.expert,print)}</article>`).join('') || `<p class="cr-empty">${v.unknown?'技術的な安全性は未確認です。未確認は「問題なし」を意味しません。':'今回の確認範囲では、優先して対応する指摘はありませんでした。'}</p>`}</section>`:''}

 ${v.good.length?`<section class="cr-section" id="report-protections">${heading('PROTECTIONS','できていること',v.good.length)}${v.good.length?`<ul class="cr-protections">${v.good.map(text=>`<li><span aria-hidden="true">${reportStatusIcon('good')}</span>${escape(text)}</li>`).join('')}</ul>`:'<p class="cr-empty">今回の確認範囲では、対策を確認できませんでした。</p>'}</section>`:''}
 ${v.scope?scopeSectionsHtml(v.scope)+scopeSharingHtml(v.scope,{print,pdfHref}):''}
 <div class="cr-report-end">
 ${v.scope&&r.issues?.length?`<details class="cr-details cr-technical-details"${print?' open':''}><summary>技術チェックの詳細と根拠</summary><div class="cr-details-body">${r.issues.filter(i=>!isMailFinding(i)).map(i=>`<article class="cr-evidence"${findingAttributes(i,print)}><h3>${escape(i.title)}</h3><p>${escape(i.evidence)}</p></article>`).join('')}</div></details>`:''}
 <footer class="cr-footer"><p>この結果URLを知っている方は、企業名を含む結果とPDFを閲覧できます。共有先にご注意ください。</p>${customerDisclaimer}</footer></div></main></div>`;
}
