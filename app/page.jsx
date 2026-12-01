import Link from 'next/link';
import { Header, Badge } from './ui';

export default async function Home() {
  return <>
    <Header />
    <main className="home wrap">
      <section className="hero">
        <p className="hero-eyebrow">FREE SECURITY CHECK</p>
        <h1>システムの安全性と<br />維持・管理状況を確認</h1>
        <p>技術診断とヒアリングで、現在のシステムの状態と今後の課題を確認します。<br className="desktop" /> 結果は、専門知識がなくても読める言葉でお届けします。</p>
        <div className="actions"><Link className="button pink" href="/admin/companies">企業・システムを登録して診断する</Link><Link className="button" href="/admin">管理画面</Link></div>
      </section>
      <section className="checks" aria-labelledby="checks-heading">
      <h2 id="checks-heading">確認する項目</h2>
      <div className="intro-grid">
        <article className="card"><Badge tone="pink">01</Badge><h2>通信と証明書</h2><p>暗号化された通信か、証明書は有効か。</p></article>
        <article className="card"><Badge tone="yellow">02</Badge><h2>ブラウザ側の守り</h2><p>ブラウザやCookieの保護が設定されているか。</p></article>
        <article className="card"><Badge tone="mint">03</Badge><h2>ドメイン登録</h2><p>ドメイン登録の期限が近づいていないか。</p></article>
      </div>
      </section>
    </main>
  </>;
}
