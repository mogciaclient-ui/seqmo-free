// Run the same assessment engine as the worker without a web login or database writes.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { normalize } from '../lib/target.mjs';
import { defaults } from '../lib/db.mjs';
import { assessmentContext } from '../lib/assessment.mjs';
import { executeAssessment } from '../lib/assessment-runner.mjs';
import { reportDocumentHtml } from '../lib/pdf.mjs';
import { operatorIdentity } from '../lib/operator.mjs';

const [target, ...options] = process.argv.slice(2);
if (!target || options.some(option => option !== '--authorized')) {
  console.error('使い方: node --env-file-if-exists=.env.local scripts/diagnose.mjs https://example.com/ --authorized');
  process.exit(1);
}
if (!options.includes('--authorized')) {
  console.error('対象と公開範囲の診断許可を確認し、--authorized を指定してください。');
  process.exit(1);
}
const url = normalize(target);
const company = { id: randomUUID(), name: url.hostname, hearing: {} };
const system = { id: randomUUID(), companyId: company.id, name: '公開Webサイト', url: url.href, hearing: {} };
const row = { id: randomUUID(), url: url.href, host: url.hostname, config: { ...defaults }, assessment: assessmentContext(company, system, { mode: 'external', authorized: true }, operatorIdentity('cli')) };
const directory = resolve('.data/diagnoses', `${url.hostname}-${row.id}`);
await mkdir(directory, { recursive: true });
row.result = await executeAssessment(row, { update: async change => {
  if (change.phase) console.log(`診断: ${change.phase} / step ${change.step}`);
  if (change.checkpoint) await writeFile(join(directory, 'checkpoint.json'), JSON.stringify(change.checkpoint, null, 2));
  return true;
} });
row.state = 'completed';
await writeFile(join(directory, 'result.json'), JSON.stringify(row, null, 2));
await writeFile(join(directory, 'report.html'), reportDocumentHtml(row));
console.log(JSON.stringify({ directory, score: row.result.score, signal: row.result.signal, completion: row.result.completion, issues: row.result.issues, good: row.result.good, limitations: row.result.limitations, analysis: row.result.analysis?.status }, null, 2));
if (!row.result.coverage) process.exitCode = 2;
