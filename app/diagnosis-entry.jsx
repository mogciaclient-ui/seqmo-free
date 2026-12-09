'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { demoPreset, matchesDemo } from '../lib/demo-preset.mjs';
import { AdditionalInspection } from './additional-inspection';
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
export function DiagnosisEntry({company,system,demo = false, savedDemo = false}){
  const router=useRouter(),ids=useRef({company:company?.id,system:system?.id});
  const [active,setActive]=useState(company ? 'system' : 'company'),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  const [preset,setPreset]=useState(null),[revision,setRevision]=useState(0);
  const [url,setUrl]=useState(system?.url || ''),[inspection,setInspection]=useState(null);
  return <form noValidate className="unified-diagnosis" onSubmit={async event=>{
    event.preventDefault();if(busy)return;
    const element=event.currentTarget,invalid=element.querySelector('input:invalid,select:invalid,textarea:invalid');
    if(invalid){setActive(invalid.closest('[data-panel]')?.dataset.panel || 'system');requestAnimationFrame(()=>invalid.reportValidity());return;}
    const form=new FormData(element);setBusy(true);setError('');
    try{
      if(inspection?.authorizationMethod==='dns'&&!inspection.permission)throw Error('DNSによる管理権限の確認が完了していません。');
      if(demo && !matchesDemo({state:'completed',url:form.get('url'),assessment:{mode:'external',company:answers(form,companyQuestions,['name','industry']),companyHearing:answers(form,companyQuestions,[]).hearing,systemHearing:answers(form,systemQuestions,[]).hearing}}))throw Error('入力内容を確認してください。');
      if(demo && savedDemo){router.push('/1/progress');return;}
      setStatus('企業情報とヒアリング回答を保存しています…');
      const savedCompany=await post(`companies${ids.current.company ? `/${ids.current.company}` : ''}`,answers(form,companyQuestions,['name','industry']));
      ids.current.company=savedCompany.id;
      setStatus('診断対象と回答を保存しています…');
      const savedSystem=await post(`systems${ids.current.system ? `/${ids.current.system}` : ''}`,{...answers(form,systemQuestions,['url','usageType','introduced','users','importance']),companyId:savedCompany.id});
      ids.current.system=savedSystem.id;
      setStatus('診断を受け付けています。受付後、証明書・DNSなどの確認状況を表示します…');
      const result=await post('scans',{systemId:savedSystem.id,mode:'external',authorized:form.has('authorized'),...(inspection?{inspection:{...inspection,consented:form.has('authorized')}}:{})});
      if(!result.id)throw Error('診断を開始できませんでした。もう一度お試しください。');
      if(result.cancelToken){try{sessionStorage.setItem(`seqmo-cancel:${result.id}`,result.cancelToken);}catch{}}
      router.push(demo ? `/1/scan/${result.id}` : `/scan/${result.id}`);
    }catch(reason){setError(reason instanceof TypeError ? '通信できませんでした。時間をおいて再度お試しください。' : reason.message);setBusy(false);}
  }}><fieldset disabled={busy} className="entry-all-fields">
    <AssessmentTabs active={active} onChange={setActive} companyPanel={<EntityFields key={`company-${revision}`} kind="companies" entity={preset?.company || company} />}>
      <EntityFields key={`system-${revision}`} kind="systems" entity={preset?.system || system} onUrlChange={value=>{setUrl(value);setInspection(null);}} />
      {!demo && <AdditionalInspection key={url} url={url} onChange={setInspection} />}
      <section className="diagnosis-start entry-diagnosis-start">
        <div className="diagnosis-permission"><p>結果URLを知っている方は、企業名を含む結果とPDFを閲覧できます。<a href="/privacy">個人情報の取り扱い</a></p><p>確認するサイト：{url || 'URLを入力してください'}</p><label><input key={`${url}:${inspection?.authorizationMethod || ''}:${inspection?.dedicated || false}`} type="checkbox" name="authorized" required />このサイトの管理者から、選択した範囲の診断許可を得ています。外部サービスは提供元の条件も確認済みです。</label></div>
        <div className={demo ? 'demo-start-actions' : undefined}>
          <button className="button entity-submit" disabled={busy}>{busy ? '受付中…' : '無料診断を開始する'}</button>
          {demo && <button type="button" className="demo-fill" onClick={()=>{setPreset(demoPreset);setRevision(v=>v+1);setUrl(demoPreset.system.url);setError('');}}>入力例を反映</button>}
        </div>
        {busy && <p className="entry-status" role="status"><span className="entry-spinner" aria-hidden="true" />{status}</p>}
      </section>
    </AssessmentTabs>
  </fieldset>{error && <p className="error" role="alert">{error}</p>}</form>;
}
