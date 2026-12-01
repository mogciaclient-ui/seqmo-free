export const questions = [
  { key: 'purpose', title: '何のサイト・システムですか？', options: { homepage: 'HP', booking: '予約・EC', members: '会員サイト', internal: '社内システム' } },
  { key: 'builder', title: '誰が作りましたか？', options: { own: '自社', vendor: '制作会社', individual: '個人・知り合い' } },
  { key: 'maintenance', title: '保守・更新はしていますか？', options: { regular: '定期的に', on_request: '頼んだ時だけ', none: 'していない' } },
  { key: 'data', title: '個人情報やカード情報を扱いますか？', options: { yes: '扱う', no: '扱わない' } },
  { key: 'concerns', title: '最近気になったことはありますか？', multiple: true, options: { spam: '迷惑メールが増えた', spoofing: 'なりすましメール', display: '表示がおかしい', slow: '遅い', none: '特にない' } },
].map((question) => ({ ...question, options: { ...question.options, unknown: 'わからない' } }));

export function interviewContext(answers) {
  if (!answers) return [];
  return questions.flatMap(({ key, title, options }) => {
    const value = answers[key];
    const labels = (Array.isArray(value) ? value : [value]).filter((entry) => entry && Object.hasOwn(options, entry)).map((entry) => options[entry]);
    return labels.length ? [{ title, value: labels.join('、') }] : [];
  });
}
