'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { defaultServices } from '../lib/assessment-schema.mjs';
import { stages } from '../lib/report.mjs';

async function send(path, body) {
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { error: '通信に失敗しました。時間をおいてお試しください。' };
  }
}

export function AnalysisRefresh({ checkedAt }) {
  const router = useRouter();
  useEffect(() => {
    const remaining = 30000 - (Date.now() - Date.parse(checkedAt));
    if (!(remaining > 0)) return;
    const timer = setInterval(() => router.refresh(), 2500);
    const timeout = setTimeout(() => {
      clearInterval(timer);
      router.refresh();
    }, remaining);
    return () => {
      clearTimeout(timeout);
      clearInterval(timer);
    };
  }, [checkedAt, router]);
  return null;
}

const progressMessages = [
  'サイトに接続できるか確認しています。',
  '通信が暗号化されているか確認しています。',
  'ブラウザが使う保護設定を調べています。',
  'DNS・メール設定とドメインの登録期限を確認しています。',
  '確認できた項目をまとめ、結果の説明を作成しています。',
];

export function Progress({ id, url, initialState, initialStep, external = false, canRetry = false, replay = false, resultHref, backHref = '/freehearing' }) {
  const router = useRouter();
  const [cancelToken, setCancelToken] = useState(null);
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    if(replay)return;
    setLongWait(false);
    const timer = setTimeout(() => setLongWait(true), 45000);
    return () => clearTimeout(timer);
  }, [id, replay]);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  useEffect(() => {
    if(replay)return;
    try { setCancelToken(sessionStorage.getItem(`seqmo-cancel:${id}`)); } catch {}
  }, [id, replay]);
  const [progress, setProgress] = useState({ state: initialState, step: initialStep });
  useEffect(() => {
    if(replay){
      let step=0;
      const timer=setInterval(()=>{
        step++;
        if(step>=stages.length){clearInterval(timer);router.replace(resultHref || '/1/result');}
        else setProgress({state:'running',step});
      },1200);
      return ()=>clearInterval(timer);
    }
    const controller = new AbortController();
    let timer;
    async function check() {
      try {
        const response = await fetch('/api/scans/' + id, { cache: 'no-store', signal: controller.signal });
        const info = await response.json();
        if (controller.signal.aborted) return;
        if (info.state === 'completed') { router.replace(resultHref || `/scan/${id}/result`); return; }
        setProgress(response.ok ? info : { state: 'failed', error: info.error });
        if (!response.ok || ['failed', 'cancelled','timed_out'].includes(info.state)) return;
      } catch {
        if (controller.signal.aborted) return;
      }
      timer = setTimeout(check, 1500);
    }
    check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, router, replay, resultHref]);
  const step = Math.min(progress.step ?? 0, stages.length - 1);
  const percent = progress.state === 'completed' ? 100 : progress.state === 'queued' ? 0 : [10, 28, 53, 76, 92][step];
  return <div className="progress-grid">
    <section className="card progress-panel">
      <span className="eyebrow">確認しているサイト</span>
      <h2 className="progress-target">{url}</h2>
      {['failed', 'cancelled','timed_out'].includes(progress.state) ? <div className="failure" role="alert">
        <p>{progress.state === 'cancelled' ? '診断を中止しました。' : progress.error || (progress.state === 'timed_out' ? '診断の実行時間を超えました。' : '診断を完了できませんでした。')}</p>
        {canRetry && progress.state !== 'cancelled' ? <RetryScan id={id} external={external} /> : <a className="button pink" href={backHref}>診断の入力画面へ戻る</a>}
      </div> : <>
        <div className="split"><strong>進捗の目安 <span className="progress-percent">{percent}<small>%</small></span></strong><span>{progress.state === 'queued' ? '順番待ち' : progress.state === 'completed' ? '診断完了' : '確認中'}</span></div>
        <progress value={percent} max="100" aria-label="診断の進み具合" />
        <p className="live-line" role="status">{progress.state === 'queued' ? '診断の開始を準備しています。' : progressMessages[step]}</p>
        <p className="small-text">診断には1分以上かかる場合があります。完了すると自動で結果画面に切り替わります。</p>
        {longWait && <p className="live-line" role="status">{progress.state === 'queued' ? '開始まで時間がかかっています。順番待ちの状況を確認しています。' : '通常より時間がかかっています。引き続き診断状況を確認しています。'}再度診断を開始せず、この画面でお待ちください。</p>}
        {cancelToken && ['queued', 'running'].includes(progress.state) && <button type="button" className="button small" disabled={cancelling} onClick={async () => {
          setCancelling(true);
          const data = await send(`scans/${id}/cancel`, { token: cancelToken });
          if (data.ok) setProgress({ state: 'cancelled' });
          else setCancelError(data.error);
          setCancelling(false);
        }}>診断を中止</button>}
        {cancelError && <p className="error" role="alert">{cancelError}</p>}
        <ol className="stages">
          {stages.map((stage, index) => {
            const state = progress.state === 'completed' ? '完了' : progress.state === 'queued' ? 'まだ' : index < step ? '完了' : index === step ? '調べ中' : 'まだ';
            return <li key={stage} className={state === '調べ中' ? 'active' : ''}>
              <span className={`stage-icon ${state === '完了' ? 'mint' : state === '調べ中' ? 'pink' : ''}`} aria-hidden="true">{state === '完了' ? '✓' : state === '調べ中' ? '…' : ''}</span>
              <strong>{stage}</strong><span>{state}</span>
            </li>;
          })}
        </ol>
      </>}
    </section>
    <aside className="progress-aside">
      <section className="card"><h2>ここまでの確認結果</h2>
        <div className="split"><span>確認できた対策</span><strong>{progress.good ?? '—'}</strong></div>
        <div className="split"><span>改善が必要な項目</span><strong>{progress.issues ?? '—'}</strong></div>
      </section>
      <p className="card no-shadow">外から見える公開設定を確認しています。フォームの送信やログインの操作は行いません。</p>
    </aside>
  </div>;
}

const settingLabels = {
  archivedRetentionDays: '今後アーカイブする企業の保持日数（0＝自動削除しない、最大3650日）', retentionDays: '結果の保存期間（日）', sourceLimit: '接続元ごとの受付上限（1時間）', domainLimit: '対象ごとの受付上限（1時間）',
  highScoreCap: '危険度「高」以上の点数上限', critical: '緊急の減点',
  high: '高の減点', medium: '中の減点', low: '低の減点', info: '情報の減点',
  dangerLevel: '危険のしきい値（1〜5）', cautionLevel: '注意のしきい値（1〜5）',
};
export function AdminSettings({ config }) {
  const [message, setMessage] = useState('');
  return <form className="form-body" onSubmit={async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const data = await send('admin/settings', { ...Object.fromEntries(values), serverServices: String(values.get('serverServices')).split('\n').map(v => v.trim()).filter(Boolean) });
    setMessage(data.ok ? '設定を保存しました。' : data.error);
  }}>
    <p>企業の保持日数は今後のアーカイブ時に適用します。既存の企業やアーカイブ済み企業の削除日は変更しません。診断結果は下記の期間保存します。企業削除時は関連するヒアリング・操作履歴も削除します。</p><div className="field-grid">{Object.entries(settingLabels).map(([name, label]) =>
      <label key={name}>{label}<input name={name} type="number" min="0" defaultValue={config[name]} required /></label>)}</div>
    <label>サーバーサービスの選択肢（1行1件）<textarea name="serverServices" rows={10} defaultValue={(config.serverServices || defaultServices).join("\n")} /></label>
    <button className="button pink">保存する</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function TrafficImport({ id, source }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <div className="actions">
    <button className="button small" type="button" disabled={busy} onClick={async () => {
      setError('');
      setBusy(true);
      const result = await send(`scans/${id}/traffic`, { source });
      if (result.ok) router.refresh();
      else setError(result.error);
      setBusy(false);
    }}>{busy ? 'アクセス集計を取得中…' : 'アクセス集計を取得'}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

export function RetryScan({ id, external }) {
  const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[key,setKey]=useState(null);
  return <form className="retry-form" onSubmit={async event=>{
    event.preventDefault();if (busy) return;setBusy(true);setError('');
    const requestKey=key || crypto.randomUUID();setKey(requestKey);
    const response=await send(`scans/${id}/retry`,{key:requestKey,authorized:new FormData(event.currentTarget).has('authorized')});
    if (response.id) {
      if (response.cancelToken) {try {sessionStorage.setItem(`seqmo-cancel:${response.id}`,response.cancelToken);} catch {}}
      router.push(`/scan/${response.id}`);return;
    }
    setError(response.error || '再診断を開始できませんでした。');setBusy(false);
  }}>
    {external && <label className="check"><input type="checkbox" name="authorized" required />同じ対象・範囲の診断許可を再確認しました</label>}
    <button className="button small" disabled={busy}>{busy ? '受付中…' : '同じ対象・回答で再診断する'}</button>
    <p className="small-text">元の診断結果を残して、新しい診断を作成します。</p>{error && <p className="error" role="alert">{error}</p>}
  </form>;
}

export function ManagementAction({kind,id,archivedAt,deleteAfter,deleting,name,retentionDays=0}) {
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const submit=async (action,confirmName)=>{
    setBusy(true);const data=await send(`${kind}/${id}/manage`,{action,confirmName});
    setMessage(data.ok ? '操作を保存しました。' : data.error);setBusy(false);
    if(data.ok)window.location.reload();
  };
  if(deleting)return <p role="status">削除処理中です。</p>;
  return <div className="form-body">{kind==='companies' && !archivedAt && <p>{retentionDays>0 ? `アーカイブすると${retentionDays}日後の削除を予約します。関連するヒアリング・診断・履歴も削除します。` : 'アーカイブ後もデータを保持します。削除は別途予約できます。'}</p>}<p>{archivedAt ? 'アーカイブ済み' : '利用中'}{deleteAfter ? ` ／ 削除予定：${new Date(deleteAfter).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}` : ''}</p>
    <button type="button" className="button small" disabled={busy} onClick={()=>submit(archivedAt?'restore':'archive')}>{archivedAt?'アーカイブ解除・削除予約取消':'アーカイブする'}</button>
    {kind==='companies' && !!archivedAt && !deleteAfter && <details><summary>企業と関連データを削除する</summary><p>企業・システム・ヒアリング・診断・操作履歴を削除します。24時間後から処理し、処理開始前はアーカイブ解除で取り消せます。</p><form onSubmit={event=>{event.preventDefault();submit('delete',new FormData(event.currentTarget).get('confirmName'));}}><label>企業名「{name}」を入力<input name="confirmName" required autoComplete="off" /></label><button className="button" disabled={busy}>24時間後の削除を予約</button></form></details>}
    {message && <p role="status">{message}</p>}
  </div>;
}
