'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { companyQuestions, systemQuestions, hearingVersion, otherSelected } from '../lib/assessment-schema.mjs';
async function send(path,body) {
  try { return await (await fetch(`/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json(); }
  catch { return {error:'通信できませんでした。時間をおいて再度お試しください。'}; }
}
function QuestionField({ question, answer, other, compact = false }) {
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
    <legend>{compact ? '① システム用途' : q.title}</legend>
    {!q.multiple ? <select aria-label={compact ? '① システム用途' : q.title} name={`hearing:${q.key}`} value={value} onChange={event=>change(event.target.value)}><option value="">選択してください</option>{q.options.map(option=><option key={option}>{option}</option>)}</select> : <div className="answer-options">{q.options.map(option => <label className="answer-option" key={option}><input type={q.multiple ? 'checkbox' : 'radio'} name={`hearing:${q.key}`} value={option} checked={q.multiple ? value.includes(option) : value === option} onChange={event => q.multiple ? toggle(option,event.target.checked) : change(option)} /><span>{option}</span></label>)}</div>}
    {q.other && otherSelected(value) && <label>{q.title}の「その他」の内容（任意）<textarea name={`hearingOther:${q.key}`} value={otherText} onChange={event => setOtherText(event.target.value)} rows={2} maxLength={500} placeholder="具体的な内容を入力してください" /><span className="small-text">500文字以内</span></label>}
  </fieldset>;
}
function Questions({ questions, answers, other }) {
  return <div className="hearing-questions">{questions.map(q => <QuestionField key={q.key} question={q} answer={answers?.[q.key]} other={other?.[q.key]} />)}</div>;
}
export function EntityFields({ kind, entity, onUrlChange }) {
  const company=kind==='companies',questions=company ? companyQuestions : systemQuestions;
  const input=(name,label,required=false)=><label key={name}>{label}{required && '（必須）'}<input name={name} defaultValue={entity?.[name] || ''} required={required} maxLength={name==='url' ? 2048 : 200} onChange={name==='url' ? event=>onUrlChange?.(event.target.value) : undefined} /></label>;
  return <section className="card form-body entity-form" data-entry={company ? 'company' : 'system'}>
    <div className="entity-section-title"><span>基本情報</span><h2>{company ? '企業について' : '診断するシステムについて'}</h2></div>
    <div className={`field-grid ${company ? '' : 'system-basics'}`}>
      {company ? <><div className="company-identity">{input('name','企業名',true)}<label>業種（任意）<input name="industry" defaultValue={entity?.industry || ''} maxLength={200} placeholder="例：建設業、食品製造、訪問介護" /><span className="small-text">業界に応じた経営リスクのAI分析に使用します。</span></label></div>{input('contactPerson','担当者名')}<label>連絡先（メールアドレス・任意）<input name="contact" type="email" defaultValue={entity?.contact || ''} maxLength={200} autoComplete="email" placeholder="例：name@example.com" /></label></> : <>
        {input('url','公開サイトのURL',true)}<QuestionField compact question={systemQuestions.find(q=>q.key==='systemType')} answer={entity?.hearing?.systemType} other={entity?.hearingOther?.systemType} />
        {['usageType','introduced','users','importance'].map(name => entity?.[name] ? <input type="hidden" key={name} name={name} value={entity[name]} /> : null)}
      </>}
    </div>
    <div className="entity-section-title hearing-title"><span>ヒアリング</span><h2>{company ? '企業全体のセキュリティ対策' : 'システムの利用・管理状況'}</h2><p>{company ? '3つの質問にお答えください。' : '用途に続いて、利用・管理状況について6つの質問にお答えください。'}</p></div>
    <Questions questions={company ? questions : questions.filter(q=>q.key!=='systemType')} answers={entity?.hearing} other={entity?.hearingOther} />
  </section>;
}
export function StaffNote({ id }) {
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  return <form className="card form-body" onSubmit={async event => {event.preventDefault();setBusy(true);const result=await send(`scans/${id}/note`,{note:new FormData(event.currentTarget).get('note')});setMessage(result.ok ? '補足所見を保存しました。' : result.error);setBusy(false);if(result.ok)router.refresh();}}><label>担当者の補足所見（自動診断の原本と別に保存）<textarea name="note" required maxLength={2000} /></label><button className="button" disabled={busy}>所見を記録する</button>{message && <p role="status">{message}</p>}</form>;
}
