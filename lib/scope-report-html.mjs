import {reportStatusIcon} from './report-status-icon.mjs';
const escape=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const status={good:'問題なし',bad:'課題あり',unknown:'未確認'};
const title=(en,label)=>`<div class="cr-section-heading"><p class="cr-kicker">${en}</p><h2>${label}</h2></div>`;
function area(label,items,total){
 const badges=Object.entries(status).map(([key,text])=>`<span class="cr-area-badge">${reportStatusIcon(key)}${text} ${total[key]}件</span>`).join('');
 return `<section class="cr-scope-area cr-area-${total.bad?'bad':'good'}"><h3>${label}</h3><div class="cr-area-counts" aria-label="エリアの判定件数">${badges}</div><ul>${items.map(i=>`<li class="cr-state-${i.status}"><span class="cr-state-symbol">${reportStatusIcon(i.status)}</span><div><h4>${escape(i.label)}</h4><p><strong>${status[i.status]}</strong>・${escape(i.detail)}</p></div></li>`).join('')}</ul></section>`;
}
export function scopeSectionsHtml(v){
 const legend=Object.entries(status).map(([key,text])=>`<span>${reportStatusIcon(key)}${text}：${({good:'今回の確認範囲で対策あり',bad:'見直しが必要',unknown:'追加確認が必要'})[key]}</span>`).join('');
 return `<section class="cr-section cr-analogy">${title('ANALOGY','今の状態を例えると')}<div class="cr-analogy-box"><p class="cr-analogy-text">${escape(v.analogy)}</p><p class="cr-analogy-meaning">${escape(v.analogyMeaning)}</p>${v.industryText?`<p class="cr-industry-context">${escape(v.industryText)}</p>`:''}</div></section>
 <section class="cr-section cr-scope-section" id="report-scope">${title('CHECKED SCOPE','今回の診断で見た範囲')}<div class="cr-legend">${legend}</div><div class="cr-scope-map"><div class="cr-internet"><span aria-hidden="true">◎</span><strong>インターネット</strong><small>外から見える範囲を確認</small></div><div class="cr-scope-arrow" aria-hidden="true">→</div>${area('公開サイト（外から見える部分）',v.publicItems,v.publicCounts)}<div class="cr-scope-arrow cr-entry-arrow"><span aria-hidden="true">→</span><small>ここから入られる</small></div>${area('社内（外からは見えない部分）',v.internalItems,v.internalCounts)}</div></section>
 <section class="cr-section cr-context">${title('WHY IT MATTERS','なぜ社内まで関係するのか')}<p>ホームページ（Webサーバー）の弱点を足がかりに、社内まで侵入されるケースがあります。公開サイトと社内の両方について、管理・更新とネットワークの分離を確認することが大切です。</p></section>
 <section class="cr-section">${title('SUMMARY','件数のまとめ')}<div class="cr-counts">${Object.entries(status).map(([key,label])=>`<div class="cr-state-${key}"><span class="cr-count-label">${reportStatusIcon(key)}${label}</span><strong>${v.counts[key]}<small>件</small></strong></div>`).join('')}</div><p class="cr-score-breakdown">公開サイト ${v.publicScore}/40点・社内 ${v.internalScore}/60点</p></section>
 <section class="cr-section">${title('NEXT ACTIONS','結局、何をすればいいか')}<ol class="cr-action-list">${v.actions.map(action=>`<li><h3>${escape(action.title)}</h3><p>${escape(action.text)}</p></li>`).join('')}</ol></section>`;
}
export function scopeSharingHtml(v,{print,pdfHref}){
 const hasContact=v.vendorContact==='つく';
 const label=hasContact?'PDFで保存して送る':'PDFで保存';
 const heading=hasContact?'この結果を、ホームページの制作会社に送ってください':'この結果をPDFで保存してください';
 const text=hasContact?'診断結果と対応の根拠を共有し、対応する項目と時期を相談してください。':'管理の引き継ぎや対応を相談するときに、このPDFをお使いください。';
 return `<section class="cr-section cr-sharing">${title(hasContact?'SHARE WITH YOUR PARTNER':'SAVE YOUR REPORT',heading)}<p>${text}</p>${print?(hasContact?'<p>このPDFを制作会社にお渡しください。</p>':''):`<div class="cr-share-actions"><a class="cr-share-button" href="${escape(pdfHref)}" download>${label}</a></div>`}</section>`;
}
