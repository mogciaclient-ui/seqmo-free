'use client';
import { useEffect, useRef, useState } from 'react';
async function request(path,body){
 const response=await fetch(`/api/inspection-permissions${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result=await response.json();if(!response.ok)throw Error(result.error || '権限を確認できませんでした。');return result;
}
export function AdditionalInspection({url,onChange}){
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const [enabled,setEnabled]=useState(false),[useDns,setUseDns]=useState(false),[challenge,setChallenge]=useState(null),[verified,setVerified]=useState(false),[dedicated,setDedicated]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const value=(changes={})=>{if(!alive.current)return;const next={enabled,useDns,challenge,verified,dedicated,...changes};onChange(next.enabled?{authorizationMethod:next.useDns?'dns':'declaration',...(next.useDns?{permission:next.verified?{id:next.challenge.id,secret:next.challenge.secret}:null}:{}),dedicated:next.dedicated}:null);};
 return <div className="additional-inspection"><label className="check"><input type="checkbox" disabled={busy} checked={enabled} onChange={e=>{setEnabled(e.target.checked);value({enabled:e.target.checked});}} />設定ファイル・管理画面の公開チェックを行う（任意）</label>{enabled&&<div className="inspection-options">
  <p>対象サイトの設定ファイルやバックアップ、管理画面の公開状況を追加で確認します。本文の取得、ログイン、不正なデータの送信は行いません。管理者から検査の許可を得ていれば、DNS設定なしで進められます。</p>
  <p>CDN・共有基盤ではポート検査は対象外です。また、受付後に接続先IPが切り替わった場合は、設定ファイル・管理画面の公開チェックを見送ることがあります。</p><p>対象：{url || 'URLを入力してください'}</p>
  <label className="check"><input type="checkbox" disabled={busy} checked={dedicated} onChange={e=>{setDedicated(e.target.checked);value({dedicated:e.target.checked});}} />接続先は自社または検査の許可を得た専用サーバーです。TCPポートの接続確認も行います（共有サーバーは対象外）。</label>
  <details><summary>DNSで管理権限を確認する場合（任意）</summary><div className="inspection-options">
   <label className="check"><input type="checkbox" disabled={busy} checked={useDns} onChange={e=>{setUseDns(e.target.checked);value({useDns:e.target.checked});setError('');}} />DNSによる管理権限の確認を使う</label>
   {useDns&&<><button type="button" className="button small" disabled={busy||!url} onClick={async()=>{
    setBusy(true);setError('');setVerified(false);setChallenge(null);value({verified:false,challenge:null});
    try{const result=await request('',{url});setChallenge(result);value({challenge:result,verified:false});}catch(e){setError(e.message);}finally{setBusy(false);}
   }}>{busy?'確認中…':'管理権限の確認を始める'}</button>
   {challenge&&<><p>DNS管理画面で次のTXTレコードを追加し、確認してください。有効期限は30分です。</p><dl><dt>レコード名</dt><dd><code>{challenge.recordName}</code></dd><dt>値</dt><dd><code>{challenge.recordValue}</code></dd></dl>
    <button type="button" className="button small" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await request(`/${challenge.id}/verify`,{url,secret:challenge.secret});setVerified(true);value({verified:true});}catch(e){setVerified(false);value({verified:false});setError(e.message);}finally{setBusy(false);}}}>DNS設定を確認する</button>{verified&&<p role="status">DNSによる管理権限を確認しました。</p>}</>}
   {error&&<p className="error" role="alert">{error}</p>}</>}
  </div></details>
 </div>}</div>;
}
