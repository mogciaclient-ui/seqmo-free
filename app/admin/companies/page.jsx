import { pageRows } from '../../../lib/admin-management.mjs';
import { ListFilters,ListPages } from '../list-controls';
import Link from 'next/link';
import { listCompanies } from '../../../lib/companies.mjs';
import { Header } from '../../ui';
import { EntityForm } from '../../assessment-forms';
export const dynamic='force-dynamic';
export default async function Companies({searchParams}) {
  const params=await searchParams;
  const all = await listCompanies().catch(() => null);
  const result=pageRows(all || [],params);const companies=all ? result.rows : null;
  return <><Header /><main className="wrap"><div className="actions"><Link href="/admin">管理ホーム</Link></div><h1>企業一覧・診断受付</h1><p>企業情報、利用システム、ヒアリングを登録して診断します。</p>
    <section className="card form-body"><h2>登録済みの企業</h2><ListFilters {...params} options={[['active','利用中'],['archived','アーカイブ済み']]} />{companies ? companies.length ? <ul>{companies.map(c => <li key={c.id}><Link href={`/admin/companies/${c.id}`}>{c.name}</Link> ／ 紹介元：{c.referral || '未登録'}{c.archivedAt ? ' ／ アーカイブ済み' : ''}{c.deleteAfter ? ' ／ 削除予約あり' : ''}</li>)}</ul> : <p>企業はまだ登録されていません。</p> : <p role="alert">Firestoreに接続できません。接続設定を確認してください。</p>}<ListPages result={result} base="/admin/companies" params={{q:params.q || '',state:params.state || ''}} /></section>
    <EntityForm kind="companies" />
  </main></>;
}
