import Image from 'next/image';
import Link from 'next/link';

export function Header({ children, homeHref = '/' }) {
  return <header className="site-header">
    <Link className="logo" href={homeHref} aria-label="seQmo. トップ">
      <Image src="/seqmo-logo.png" alt="" width={1808} height={495} unoptimized />
    </Link>
    {children}
  </header>;
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Back({ href, children = '診断結果にもどる' }) {
  return <Link className="button small" href={href}>← {children}</Link>;
}
