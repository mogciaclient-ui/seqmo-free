import Image from 'next/image';
import Link from 'next/link';
import { Header } from './ui';
import { ReportIcon } from './report-icons';

const checks = [
  { number: '01', icon: 'shield', title: '通信と証明書', description: '通信が暗号化されているか、証明書が有効かを確認します。' },
  { number: '02', icon: 'settings', title: '利用者を守る設定', description: '不正な画面や操作から利用者を守る設定を確認します。' },
  { number: '03', icon: 'globe', title: 'ドメインの期限', description: '公開情報に更新期限が掲載されている場合、期限が近づいていないかを確認します。' },
  { number: '04', icon: 'settings', title: '設定ファイル・管理画面の公開チェック（任意）', description: '管理権限と診断範囲を確認したうえで、公開の有無を確認します。' },
];

export function HomeContent({demo = false}) {
  return <>
    <Header homeHref={demo ? "/1" : "/"} />
    <main className="home landing">
      <section className="landing-intro" aria-labelledby="home-heading">
        <div className="landing-copy">
          <p className="landing-eyebrow"><span /> FREE SECURITY CHECK</p>
          <h1 id="home-heading">システムの安全性と<br /><span>維持・管理状況を確認</span></h1>
          <p className="landing-description">技術診断とヒアリングで、<br />システムの安全性と維持・管理状況を確認します。</p>
          <p className="landing-caption">所要時間の目安：入力約3分＋診断時間。専門知識がなくても読める結果をお届けします。混雑時は時間がかかる場合があります。</p>
          <Link className="landing-primary" href={demo ? "/1/freehearing" : "/freehearing"}>無料診断を開始する<ReportIcon name="arrow" size={19} /></Link>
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
      <section className="landing-checks"><h2>診断後に分かること</h2><p>公開情報とヒアリングから、優先して対応したいこと、できていること、今の管理の状態をご案内します。</p><figure className="landing-sample"><figcaption>結果のサンプル（架空の企業・診断データ）</figcaption><Image src="/result-sample.png?v=20261221-scope" alt="ヒアリングの回答を反映した参考スコアと、優先して対応したいことが分かる結果サンプル" width={1200} height={3963} unoptimized sizes="(max-width: 760px) calc(100vw - 48px), 1072px" style={{width:'100%',height:'auto',borderRadius:12}} /></figure><footer className="landing-footer"><span>運営：MOGCIA</span><Link href="/privacy">個人情報の取り扱い</Link></footer></section>
    </main>
  </>;
}

export default function Home() { return <HomeContent />; }
