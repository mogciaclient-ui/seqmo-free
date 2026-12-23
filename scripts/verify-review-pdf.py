"""Verify generated, synthetic review PDFs with pdfplumber; no network requests."""
from pathlib import Path
import sys
import pdfplumber

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('.data/scope-validation')
names = ['standard', 'partial', 'hearing', 'exposed', 'recognized-industry', 'vendor-available', 'hospital-review', 'inspection-unconfirmed', 'port-only', 'file-candidate', 'company-overview']
for name in names:
    with pdfplumber.open(root / f'{name}.pdf') as document:
        texts = [page.extract_text() or '' for page in document.pages]
        text = '\n'.join(texts)
        assert '今の状態を例えると' in text, name
        assert '今回の診断で見た範囲' in text, name
        assert '結局、何をすればいいか' in text, name
        assert 'システム内部の安全性を保証するものではありません' in texts[-1], name
        for removed in ['一部の確認が未完了です', '業種未入力の場合', 'に例えられます', '準備中', '問題なしは満点', '配点は社内に含めています']:
            assert removed not in text, (name, removed)
        # A final page must contain substantive content as well as the footer.
        assert len(texts[-1]) > 180, (name, 'orphaned footer')
        if name == 'company-overview':
            assert '企業全体の診断概要' in texts[0]
            assert '優先項目 6件' in texts[0] and '優先項目 0件' in texts[0]
        if name == 'file-candidate':
            assert '公開候補あり' in text and '\n安心\n' in texts[0] and '\n要対応\n' not in texts[0]
        if name == 'inspection-unconfirmed':
            assert '公開候補あり' in text and '確認した範囲で公開なし' not in text
        if name == 'port-only':
            assert '確認した範囲で公開なし' in text and 'TCP 22への接続' in text and '\n安心\n' in texts[0] and '\n要対応\n' not in texts[0]
        if name == 'hospital-review':
            assert len(document.pages) == 4, ('hospital page count', len(document.pages))
            assert '参考スコア' in texts[0] and '43' in texts[0] and '要対応' in texts[0]
            assert '医療の場合' in text and '患者さんのカルテ棚' in text
            assert '古い暗号方式でも接続できる' in text
            assert '5項目すべて未設定' in text
            assert '技術チェックの詳細と根拠' in texts[-1]
            assert '旧式のTLSでも接続できます' in texts[-1]
            assert '公開サイト 10/40点' in text and '社内 33/60点' in text
        print(f'PASS {name}: {len(document.pages)} pages, footer retained with content')
