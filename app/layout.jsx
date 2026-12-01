import '@fontsource-variable/noto-sans-jp';
import './globals.css';

export const metadata = {
  title: 'seQmo.-free | システム無料診断',
  description: '技術診断とヒアリングで、システムの安全性と維持・管理状況を確認するMOGCIAの無料診断。',
  robots: { index: false, follow: false },
};

export default function Layout({ children }) {
  return <html lang="ja"><body>{children}</body></html>;
}
