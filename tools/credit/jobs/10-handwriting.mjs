// Job 10: an answer written by hand, marked (大學選系's 像真的考試, apply-ai.js answerImages): six made-up answers on
// the real answer boxes (handwriting/: handwriting fonts, no one's own writing), each read and marked as live, twice.
// What to look at: `read` against what is on the picture, the score against `want`, and a scribble earning nothing.
//   node jobs/10-handwriting.mjs go  → out/10-handwriting.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, ledger } from '../lib.mjs';
import { APPLY_FEATURES } from '../../../apply-ai.js';
import { MODELS, effortFor, jsonOf, twChars, PRICES } from '../../../ai.js';
import { requestOf } from '../../../ai-other.js';

const KEY = process.env.ANTHROPIC_CREDIT_KEY;
if (!KEY) throw new Error('No ANTHROPIC_CREDIT_KEY: nothing was asked.');
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'handwriting');
const f = APPLY_FEATURES['apply-grade'], mk = f.models[0], model = MODELS[mk];
const jobs = JSON.parse(fs.readFileSync(path.join(DIR, 'cases.json'), 'utf8')).flatMap(c => [c, c]);
let spent = 0;
const rows = await Promise.all(jobs.map(async c => {
  const answerImages = c.files.map(n => ({ mime_type: 'image/jpeg', data: fs.readFileSync(path.join(DIR, n)).toString('base64') }));
  const input = f.input({ ...c.input, answerImages });
  const req = requestOf(model, f.parts(input), f.schema, { ANTHROPIC_API_KEY: KEY }, effortFor({ ...f, ...f.how?.(input) }, mk), 0);
  const t0 = Date.now();
  const res = await fetch(req.url, { ...req.init, signal: AbortSignal.timeout(180_000) });
  const j = await res.json();
  if (!res.ok) return { name: c.name, error: `${res.status} ${j?.error?.message || ''}`.slice(0, 200) };
  const u = j.usage, p = PRICES[model];
  const usd = ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out) / 1e6;
  spent += usd;
  const raw = twChars(jsonOf(j.content.filter(b => b.type === 'text').map(b => b.text).join('')));
  return { name: c.name, want: c.want, ms: Date.now() - t0, usd, out: f.clean(raw, input) };
}));
fs.writeFileSync(path.join(ROOT, 'out', '10-handwriting.json'), JSON.stringify(rows, null, 1));
const job = (ledger().jobs['10-handwriting'] ||= {});
job.cost = +((job.cost || 0) + spent).toFixed(3);
job.runs = (job.runs || 0) + 1;
fs.writeFileSync(path.join(ROOT, 'ledger', '10-handwriting.json'), JSON.stringify(job, null, 1));
for (const r of rows) console.log(JSON.stringify(r));
