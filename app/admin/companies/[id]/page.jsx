import { ManagementAction } from '../../../forms';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { companyDetails } from '../../../../lib/companies.mjs';
import { settings } from '../../../../lib/db.mjs';
import { defaultServices, idPattern } from '../../../../lib/assessment.mjs';
import { Header } from '../../../ui';
import { EntityForm, AssessmentStart } from '../../../assessment-forms';
export const dynamic='force-dynamic';
const date = at => new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(at);
export default async function Company({ params }) {
  const {id}=await params;
  if (!idPattern.test(id)) notFound();
  const data=await companyDetails(id); if(!data)notFound();
  const config=await settings(),services=config.serverServices || defaultServices;
  return <><Header /><main className="wrap"><Link href="/admin/companies">← 企業一覧</Link><h1>{data.company.name}</h1>
    <div className="actions"><a className="button" href={`/api/companies/${id}/pdf`}>企業全体のPDFを出力</a></div><p className="small-text">企業PDFには各システムの最新の完了済み診断を収録します。未診断・実行中の状況は一覧に表示します。</p>
    <details className="card form-body"><summary>企業情報・ヒアリングを確認・編集</summary><EntityForm kind="companies" entity={data.company} /></details>
    <section className="card form-body"><h2>企業データの管理</h2><ManagementAction kind="companies" {...data.company} retentionDays={config.archivedRetentionDays || 0} /></section>
    <h2>利用システム（{data.systems.length}件）</h2>
    {data.systems.map(s => <section key={s.id} className="card result-section"><h2>{s.name}</h2><p>{[s.purpose,s.usageType,s.url || 'URLなし'].filter(Boolean).join(' ／ ')}</p>
      <details><summary>システム情報・ヒアリングの確認と編集</summary><EntityForm kind="systems" entity={s} companyId={id} services={services} /></details>
      <ManagementAction kind="systems" {...s} />
      {!data.company.archivedAt && !s.archivedAt && <AssessmentStart key={`${s.id}:${s.updatedAt}`} system={s} />}
      <h3>診断履歴</h3><ul>{data.scans.filter(scan=>scan.systemId===s.id).map(scan=><li key={scan.id}>{date(scan.started)} ／ {scan.result?.completion?.status === 'partial' ? '一部未完了' : ({queued:'待機中',running:'実行中',completed:'完了',failed:'エラー',timed_out:'タイムアウト',cancelled:'中止'})[scan.state] || scan.state} ／ {scan.result?.evaluation?.policy || '評価待ち'} ／ <Link href={`/scan/${scan.id}`}>結果・進捗</Link></li>)}</ul>
    </section>)}
    <details className="card form-body"><summary>利用システムを追加する</summary><EntityForm kind="systems" companyId={id} services={services} /></details>
    <section className="card form-body"><h2>変更・操作履歴（最新100件）</h2>{data.logs.map(log=><details key={log.id}><summary>{date(log.at)} ／ {log.action} ／ {log.actor?.email}</summary>{log.note && <p>{log.note}</p>}{log.before && <pre>{JSON.stringify({情報:log.before.name,回答者:log.before.respondent,回答:log.before.hearing,その他:log.before.hearingOther},null,2)}</pre>}{log.after && <pre>{JSON.stringify({情報:log.after.name,回答者:log.after.respondent,回答:log.after.hearing,その他:log.after.hearingOther},null,2)}</pre>}</details>)}</section>
  </main></>;
}
