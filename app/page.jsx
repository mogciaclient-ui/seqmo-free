import Image from 'next/image';
import Link from 'next/link';
import { Header } from './ui';
import { ReportIcon } from './report-icons';

const checks = [
  { number: '01', icon: 'shield', title: '通信と証明書', description: '通信が暗号化されているか、証明書が有効かを確認します。' },
  { number: '02', icon: 'settings', title: '利用者を守る設定', description: '不正な画面や操作から利用者を守る設定を確認します。' },
  { number: '03', icon: 'globe', title: 'ドメインの期限', description: '公開情報に更新期限が掲載されている場合、期限が近づいていないかを確認します。' },
];

export default function Home() {
  return <>
    <Header />
    <main className="home landing">
      <section className="landing-intro" aria-labelledby="home-heading">
        <div className="landing-copy">
          <p className="landing-eyebrow"><span /> FREE SECURITY CHECK</p>
          <h1 id="home-heading">システムの安全性と<br /><span>維持・管理状況を確認</span></h1>
          <p className="landing-description">技術診断とヒアリングで、<br />システムの安全性と維持・管理状況を確認します。</p>
          <p className="landing-caption">結果は、専門知識がなくても読める言葉でお届けします。</p>
          <Link className="landing-primary" href="/admin/companies">無料診断を開始する<ReportIcon name="arrow" size={19} /></Link>
        </div>
        <div className="landing-visual"><Image src="/security-hero.png" alt="システムの安全性を確認するイメージ" width={1628} height={966} priority /></div>
      </section>
      <section className="landing-checks" aria-labelledby="checks-heading">
        <div className="landing-section-heading"><span>CHECK POINTS</span><h2 id="checks-heading">公開サイトから確認できること</h2></div>
        <div className="landing-check-grid">{checks.map(check=><article key={check.number}>
          <div className="landing-check-top"><ReportIcon name={check.icon} size={24} /><span>{check.number}</span></div>
          <h3>{check.title}</h3><p>{check.description}</p>
        </article>)}</div>
      </section>
    </main>
  </>;
}
