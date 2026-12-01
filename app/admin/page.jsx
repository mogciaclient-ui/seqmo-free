import { pageRows } from '../../lib/admin-management.mjs';
import { ListFilters,ListPages } from './list-controls';
import Link from 'next/link';
import { dashboard } from '../../lib/db.mjs';
import { Header } from '../ui';
import { AdminSettings } from '../forms';

const tabs = { home: 'ホーム', scans: '診断一覧', settings: '設定' };
const states = { queued: '受付済み', running: '実行中', completed: '成功', failed: '失敗', cancelled: '中止', timed_out:'タイムアウト' };
const date = (time) => new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tokyo' }).format(time);

export default async function Admin({ searchParams }) {
  const params=await searchParams;
  const { tab: requested } = params;
  const tab = Object.hasOwn(tabs, requested) ? requested : 'home';
  const raw = await dashboard(tab).catch(() => null);
  const listed=tab==='scans';
  const result=listed ? pageRows(raw || [],params,['url','host','systemId','assessment.system.name']) : null;
  const data=listed && raw ? result.rows : raw;
  return <><Header /><main className="wrap admin">
    <nav className="card admin-nav" aria-label="管理画面"><Link href="/admin/companies">企業・システム</Link>{Object.entries(tabs).map(([key, title]) =>
      <Link key={key} href={`/admin?tab=${key}`} aria-current={key === tab ? 'page' : undefined}>{title}</Link>)}</nav>
    <section className="card admin-content"><h1>{tabs[tab]}</h1>
      {!data && <p role="status">Firestoreに接続できません。Firebase Consoleでデータベースの設定を確認してください。</p>}
      {data && listed && <p className="small-text">一覧表は横にスクロールできます。</p>}
      {data && listed && <ListFilters tab={tab} {...params} options={Object.entries(states)} />}
      {data && tab === 'home' && <div className="admin-counts">
        <p>診断数 <strong>{data.scans}</strong></p>
      </div>}
      {data && tab === 'scans' && <div className="table-scroll" tabIndex={0} aria-label="一覧表（横にスクロールできます）"><table><thead><tr><th>実行日時</th><th>対象URL</th><th>点数</th><th>状態</th><th>結果</th></tr></thead>
        <tbody>{data.map((row) =>
          <tr key={row.id}><td>{date(row.started)}</td><td>{row.assessment?.system.name || row.url}</td><td>{row.result?.score ?? '—'}</td>
          <td>{row.result?.completion?.status === 'partial' ? '一部未完了' : states[row.state]}</td><td>{row.state === 'completed' && <><Link href={`/scan/${row.id}/result`}>結果を見る</Link>{' ／ '}<Link href={`/admin/traffic/${row.id}`}>アクセス集計</Link></>}</td></tr>)}</tbody>
      </table></div>}
      {data && listed && <ListPages result={result} base="/admin" params={{tab,q:params.q || '',state:params.state || ''}} />}
      {data && tab === 'settings' && <AdminSettings config={data} />}
    </section>
  </main></>;
}
