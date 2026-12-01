'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { companyQuestions, systemQuestions, hearingVersion, otherSelected } from '../lib/assessment-schema.mjs';
async function send(path,body) {
  try { return await (await fetch(`/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json(); }
  catch { return {error:'通信できませんでした。時間をおいて再度お試しください。'}; }
}
function QuestionField({ question, answer, other }) {
  const q = question;
  const initial = q.multiple ? (Array.isArray(answer) ? answer.filter(v => q.options.includes(v)) : []) : q.options.includes(answer) ? answer : '';
  const [value,setValue] = useState(initial), [otherText,setOtherText] = useState(other || '');
  const change = next => {
    setValue(next);
    if (!otherSelected(next)) setOtherText('');
  };
  const toggle = (option,checked) => {
    if (!checked) return change(value.filter(v => v !== option));
    if (q.exclusive?.includes(option)) return change([option]);
    change([...value.filter(v => !q.exclusive?.includes(v)),option]);
  };
  return <fieldset>
    <legend>{q.title}</legend>
    {q.multiple ? <div className="actions">{q.options.map(option => <label className="check" key={option}><input type="checkbox" name={`hearing:${q.key}`} value={option} checked={value.includes(option)} onChange={event => toggle(option,event.target.checked)} />{option}</label>)}</div>
      : <select aria-label={q.title} name={`hearing:${q.key}`} value={value} onChange={event => change(event.target.value)}><option value="">未回答</option>{q.options.map(option => <option key={option}>{option}</option>)}</select>}
    {q.other && otherSelected(value) && <label>{q.title}の「その他」の内容（任意）<textarea name={`hearingOther:${q.key}`} value={otherText} onChange={event => setOtherText(event.target.value)} rows={2} maxLength={500} placeholder="具体的な内容を入力してください" /><span className="small-text">500文字以内</span></label>}
  </fieldset>;
}
function Questions({ questions, answers, other }) {
  return <div className="field-grid">{questions.map(q => <QuestionField key={q.key} question={q} answer={answers?.[q.key]} other={other?.[q.key]} />)}</div>;
}
export function EntityForm({ kind, entity, companyId }) {
  const router = useRouter(), company = kind === 'companies';
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const questions = company ? companyQuestions : systemQuestions;
  const input = (name,label,required=false) => <label key={name}>{label}{required && '（必須）'}<input name={name} defaultValue={entity?.[name] || ''} required={required} maxLength={name === 'url' ? 2048 : 200} /></label>;
  return <form className="card form-body" onSubmit={async event => {
    event.preventDefault(); if (busy) return;
    setBusy(true);setError('');
    const form = new FormData(event.currentTarget), body = Object.fromEntries(form);
    body.hearing = Object.fromEntries(questions.map(q => [q.key,q.multiple ? form.getAll(`hearing:${q.key}`) : form.get(`hearing:${q.key}`) || '']));
    body.hearingVersion = hearingVersion;
    body.hearingOther = Object.fromEntries(questions.filter(q => q.other).map(q => [q.key,form.get(`hearingOther:${q.key}`) || '']));
    if (!company) body.companyId = companyId;
    const result = await send(`${kind}${entity ? `/${entity.id}` : ''}`,body);
    if (result.ok) { if (company) router.push(`/admin/companies/${result.id}`); else router.refresh(); }
    else setError(result.error);
    setBusy(false);
  }}>
    <h2>{company ? '企業情報・企業全体のヒアリング' : 'システム情報・ヒアリング'}</h2>
    <div className="field-grid">
      {input('name',company ? '企業名' : 'システム名',true)}
      {company ? <>{input('industry','業種')}{input('contactPerson','担当者名')}{input('contact','連絡先')}{input('referral','紹介元・代理店名')}</> : <>
        {input('url','URL（任意・社内限定URLはヒアリングのみ）')}
        {['usageType','introduced','users','importance'].map(name => entity?.[name] ? <input type="hidden" key={name} name={name} value={entity[name]} /> : null)}
      </>}
    </div>
    <label>備考<textarea name="note" rows="2" maxLength={2000} defaultValue={entity?.note || ''} /></label>
    <p>認証情報・パスワード・顧客データなどの機密情報は入力しないでください。回答は申告情報として記録します。</p>
    <label>回答者名（必須）<input name="respondent" required maxLength={100} defaultValue={entity?.respondent || ''} /></label>
    <Questions questions={questions} answers={entity?.hearing} other={entity?.hearingOther} />
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button pink" disabled={busy}>{busy ? '保存中…' : entity ? '変更を保存する' : '登録する'}</button>
    <p className="small-text">回答日時・担当者と変更履歴を保存します。既存の診断結果は変更せず、変更後の回答は次回の診断に反映します。</p>
  </form>;
}
export function AssessmentStart({ system }) {
  const router = useRouter();
  const externalEligible = Boolean(system.url) && system.externalEligible !== false;
  const [mode,setMode] = useState(externalEligible ? 'external' : 'hearing'), [busy,setBusy] = useState(false), [error,setError] = useState('');
  return <form className="card form-body" onSubmit={async event => {
    event.preventDefault();if (busy) return;setBusy(true);setError('');
    const form = new FormData(event.currentTarget);
    const result = await send('scans',{systemId:system.id,mode,authorized:form.has('authorized')});
    if (result.id) {if(result.cancelToken) {try{sessionStorage.setItem(`seqmo-cancel:${result.id}`,result.cancelToken);}catch{}}router.push(`/scan/${result.id}`);}
    else {setError(result.error);setBusy(false);}
  }}><h3>診断を開始</h3>
    <label>診断方法<select value={mode} onChange={e => setMode(e.target.value)}>{externalEligible && <option value="external">外部診断＋ヒアリング</option>}<option value="hearing">ヒアリングのみ（URLなし・社内限定・診断許可なし等）</option></select></label>
    {mode === 'external' && <><p>許可範囲：{system.url} の同一ホスト、標準HTTP(S)ポート。公開ページのGETとTLS確認を行います。</p><label className="check"><input type="checkbox" name="authorized" required />管理権限と、この対象・範囲の診断許可を確認しました。SaaSや第三者管理の資産は提供元の許可も確認済みです。</label></>}
    {mode === 'hearing' && <p>技術診断は対象外とし、安全性の点数は生成しません。</p>}
    {error && <p className="error" role="alert">{error}</p>}<button className="button pink" disabled={busy}>{busy ? '受付中…' : '保存済みの情報で診断する'}</button>
  </form>;
}
export function StaffNote({ id }) {
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  return <form className="card form-body" onSubmit={async event => {event.preventDefault();setBusy(true);const result=await send(`scans/${id}/note`,{note:new FormData(event.currentTarget).get('note')});setMessage(result.ok ? '補足所見を保存しました。' : result.error);setBusy(false);if(result.ok)router.refresh();}}><label>担当者の補足所見（自動診断の原本と別に保存）<textarea name="note" required maxLength={2000} /></label><button className="button" disabled={busy}>所見を記録する</button>{message && <p role="status">{message}</p>}</form>;
}
