'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AssessmentTabs } from './assessment-tabs';
import { EntityFields } from './assessment-forms';
import { companyQuestions, systemQuestions, hearingVersion } from '../lib/assessment-schema.mjs';

function answers(form,questions,fields){
  return {...Object.fromEntries(fields.map(key=>[key,form.get(key) || ''])),hearingVersion,
    hearing:Object.fromEntries(questions.map(q=>[q.key,q.multiple ? form.getAll(`hearing:${q.key}`) : form.get(`hearing:${q.key}`) || ''])),
    hearingOther:Object.fromEntries(questions.filter(q=>q.other).map(q=>[q.key,form.get(`hearingOther:${q.key}`) || '']))};
}
async function post(path,body){
  const response=await fetch(`/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok || result.error)throw Error(result.error || '診断を開始できませんでした。もう一度お試しください。');
  return result;
}
export function DiagnosisEntry({company,system}){
  const router=useRouter(),ids=useRef({company:company?.id,system:system?.id});
  const [active,setActive]=useState(company ? 'system' : 'company'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [url,setUrl]=useState(system?.url || '');
  return <form noValidate className="unified-diagnosis" onSubmit={async event=>{
    event.preventDefault();if(busy)return;
    const element=event.currentTarget,invalid=element.querySelector('input:invalid,select:invalid,textarea:invalid');
    if(invalid){setActive(invalid.closest('[data-panel]')?.dataset.panel || 'system');requestAnimationFrame(()=>invalid.reportValidity());return;}
    const form=new FormData(element);setBusy(true);setError('');
    try{
      const savedCompany=await post(`companies${ids.current.company ? `/${ids.current.company}` : ''}`,answers(form,companyQuestions,['name','industry','contactPerson','contact']));
      ids.current.company=savedCompany.id;
      const savedSystem=await post(`systems${ids.current.system ? `/${ids.current.system}` : ''}`,{...answers(form,systemQuestions,['url','usageType','introduced','users','importance']),companyId:savedCompany.id});
      ids.current.system=savedSystem.id;
      const result=await post('scans',{systemId:savedSystem.id,mode:'external',authorized:form.has('authorized')});
      if(!result.id)throw Error('診断を開始できませんでした。もう一度お試しください。');
      if(result.cancelToken){try{sessionStorage.setItem(`seqmo-cancel:${result.id}`,result.cancelToken);}catch{}}
      router.push(`/scan/${result.id}`);
    }catch(reason){setError(reason instanceof TypeError ? '通信できませんでした。時間をおいて再度お試しください。' : reason.message);setBusy(false);}
  }}><fieldset disabled={busy} className="entry-all-fields">
    <AssessmentTabs active={active} onChange={setActive} companyPanel={<EntityFields kind="companies" entity={company} />}>
      <EntityFields kind="systems" entity={system} onUrlChange={setUrl} />
      <section className="diagnosis-start entry-diagnosis-start">
        <div className="diagnosis-permission"><p>確認するサイト：{url || 'URLを入力してください'}</p><label><input type="checkbox" name="authorized" required />このサイトの管理権限と診断の許可を確認しました。外部サービスの場合は提供元の許可も確認済みです。</label></div>
        <button className="button entity-submit" disabled={busy}>{busy ? '診断を開始しています…' : '無料診断を開始する'}</button>
      </section>
    </AssessmentTabs>
  </fieldset>{error && <p className="error" role="alert">{error}</p>}</form>;
}
