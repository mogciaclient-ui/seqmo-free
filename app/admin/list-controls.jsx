import Link from 'next/link';
export function ListFilters({tab,q='',state='',options=[]}) {
  return <form className="form-body" method="get">{tab && <input name="tab" type="hidden" value={tab} />}<div className="field-grid"><label>キーワード<input name="q" defaultValue={q} maxLength={100} type="search" /></label><label>状態<select name="state" defaultValue={state}><option value="">すべて</option>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div><button className="button small">検索・絞り込み</button></form>;
}
export function ListPages({result,base,params}) {
  const url=page=>`${base}?${new URLSearchParams({...params,page:String(page)})}`;
  return <nav className="actions" aria-label="一覧のページ"><span>{result.total}件 ／ {result.page} / {result.pages}ページ</span>{result.page>1 && <Link href={url(result.page-1)}>前へ</Link>}{result.page<result.pages && <Link href={url(result.page+1)}>次へ</Link>}</nav>;
}
