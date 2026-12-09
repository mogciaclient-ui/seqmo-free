'use client';
import { useId, useState } from 'react';

export function AssessmentTabs({ companyPanel, children, active: controlledActive, onChange, initial = 'system' }) {
  const [localActive,setLocalActive]=useState(initial);
  const active=controlledActive ?? localActive;
  const setActive=next=>{setLocalActive(next);onChange?.(next);};
  const id=useId();
  const tabs=[['company','01','企業情報・対策'],['system','02','システム情報・診断']];
  return <>
    <div className="entry-steps entry-tab-list" role="tablist" aria-label="診断の入力項目">{tabs.map(([key,number,label],index)=><button type="button" role="tab" key={key} id={`${id}-${key}-tab`} aria-selected={active===key} aria-controls={`${id}-${key}-panel`} tabIndex={active===key ? 0 : -1} onClick={()=>setActive(key)} onKeyDown={event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();const next=event.key==='Home' ? 0 : event.key==='End' ? 1 : 1-index;
      setActive(tabs[next][0]);event.currentTarget.parentElement.querySelectorAll('[role=tab]')[next].focus();
    }}><span>{number}</span>{label}</button>)}</div>
    <div role="tabpanel" id={`${id}-company-panel`} aria-labelledby={`${id}-company-tab`} data-panel="company" hidden={active!=='company'}>{companyPanel}<button type="button" className="button" onClick={event=>{const invalid=event.currentTarget.parentElement.querySelector('input:invalid,select:invalid,textarea:invalid');if(invalid){invalid.reportValidity();return;}setActive('system');document.getElementById(`${id}-system-tab`)?.focus();}}>次へ：システム情報・診断</button></div>
    <div role="tabpanel" id={`${id}-system-panel`} aria-labelledby={`${id}-system-tab`} data-panel="system" hidden={active!=='system'}>{children}</div>
  </>;
}
