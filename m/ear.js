/* 기기 안에서 도는 영어 받아쓰기(Moonshine tiny, MIT). 목소리는 이 워커 밖, 이 기기 밖으로 나가지 않는다.
   받은 소리를 적고, 정답을 알 때는 어긋난 낱말만 정답으로 바꿔 넣어 모델에게 다시 물어 억양 때문에 잘못 적힌 것을 걸러 낸다. */
import * as ort from './ort.wasm.min.mjs';
/* 말한 것과 정답을 낱말 단위로 맞춰 본다. 화면과 인식기(worker)가 함께 쓰는 순수 함수만 둔다. */
const M_NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], M_TEN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const mNum = n => n < 20 ? [M_NUM[n]] : n < 100 ? [M_TEN[n / 10 | 0], ...(n % 10 ? [M_NUM[n % 10]] : [])] : n < 1000 ? [M_NUM[n / 100 | 0], 'hundred', ...(n % 100 ? mNum(n % 100) : [])] : n < 1e6 ? [...mNum(n / 1000 | 0), 'thousand', ...(n % 1000 ? mNum(n % 1000) : [])] : [String(n)];
const M_WHOLE = { "won't": [['wo', 'will'], ["n't", 'not']], "can't": [['can', 'can'], ["'t", 'not']], cannot: [['can', 'can'], ['not', 'not']], "let's": [['let', 'let'], ["'s", 'us']], lets: [['lets', 'let'], ['', 'us']], gonna: [['gon', 'going'], ['na', 'to']], wanna: [['wan', 'want'], ['na', 'to']], gotta: [['got', 'got'], ['ta', 'to']], kinda: [['kind', 'kind'], ['a', 'of']], ok: [['ok', 'okay']], alright: [['al', 'all'], ['right', 'right']] };
const M_TAIL = [[/n['’]t$/, "n't", 'not'], [/['’]ll$/, "'ll", 'will'], [/['’]re$/, "'re", 'are'], [/['’]ve$/, "'ve", 'have'], [/['’]m$/, "'m", 'am'], [/['’]d$/, "'d", 'would'], [/['’]s$/, "'s", 'is']];
/* 소리가 같거나 뜻이 같아 말한 사람 탓이 아닌 것 */
const M_SAME = {}; ['is has', 'would had', 'to too two', 'their there', 'no know', 'right write', 'hear here', 'for four', 'by buy bye', 'week weak', 'see sea', 'yes yeah yep', 'hi hello hey', 'one won', 'our are', 'wait weight await', 'new knew', 'meet meat', 'sure shore', 'okay kay', 'because cause', 'mom mum', 'piece peace', 'break brake', 'dr doctor', 'mr mister', 'whole hole', 'than then', 'color colour', 'an a', 'comp comped', 'checkin checking'].forEach((g, k) => g.split(' ').forEach(w => (M_SAME[w] = M_SAME[w] || []).push(k)));
const mEq = (a, b) => a === b || !!(M_SAME[a] && M_SAME[b] && M_SAME[a].some(k => M_SAME[b].includes(k))) || a.length > 4 && b === a + 's' && false;
/* 한 낱말 → [화면에 보일 조각, 비교할 낱말] 목록 */
function mSplit(raw) {
  const t = raw.normalize('NFC').replace(/^[^A-Za-z0-9$À-ÿ]+|[^A-Za-z0-9%À-ÿ]+$/g, ''), low = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'"); if (!low) return [];
  if (M_WHOLE[low]) return M_WHOLE[low].map(([d, w], i) => [i === 0 ? t.slice(0, d.length) || d : d, w]);
  for (const [re, tail, w] of M_TAIL) if (re.test(low)) { const cut = low.length - tail.length; return [...mSplit(t.slice(0, cut)), [t.slice(cut), w]]; }
  const m = low.match(/^\$?(\d{1,6})(?::(\d\d))?(%|am|pm|d|k|s|st|nd|rd|th)?$/);
  if (m) { const o = [...mNum(+m[1]), ...(m[2] && +m[2] ? mNum(+m[2]) : []), ...(m[3] === '%' ? ['percent'] : m[3] && !/^(s|st|nd|rd|th)$/.test(m[3]) ? [m[3]] : [])]; return o.map((w, i) => [i ? '' : t, w]); }
  if (/^\d{1,3},\d{3}$/.test(low)) return mNum(+low.replace(',', '')).map((w, i) => [i ? '' : t, w]);
  if (/[-/.]/.test(low.slice(1, -1))) { const p = t.split(/([-/.])/), o = []; let hold = ''; for (const x of p) { if (/^[-/.]?$/.test(x)) { if (o.length) o[o.length - 1][0] += x; else hold += x; continue; } const q = mSplit(x); if (q.length) { q[0][0] = hold + q[0][0]; hold = ''; } o.push(...q); } return o; }
  return [[t, low.replace(/[^a-z0-9]/g, '')]];
}
/* 문장 → 조각 목록. {} 안은 핵심 표현 */
function mParts(text) {
  const out = []; let key = false, wi = 0;
  for (const raw of text.replace(/([{}])/g, ' $1 ').replace(/(\S) \} ([’',.!?;:]\S*)/g, '$1$2 } ').split(/\s+/)) {
    if (!raw) continue; if (raw === '{') { key = true; continue; } if (raw === '}') { key = false; continue; }
    const q = mSplit(raw); if (!q.length) continue; q.forEach(([d, w]) => out.push({ d, w, k: key, i: wi })); wi++;
  }
  return out;
}
const mWords = text => text.replace(/[{}]/g, '').split(/\s+/).filter(x => mSplit(x).length);
/* 두 낱말 줄을 가장 적은 고침으로 맞춘다. 돌려주는 값: [정답 번호|null, 들린 번호|null, 같은가] */
function mAlign(r, h) {
  const n = r.length, m = h.length, D = Array.from({ length: n + 1 }, (_, i) => { const a = new Int16Array(m + 1); a[0] = i; return a; }); for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (mEq(r[i - 1], h[j - 1]) ? 0 : 1));
  const o = []; let i = n, j = m;
  while (i || j) {
    if (i && j) { const e = mEq(r[i - 1], h[j - 1]); if (D[i][j] === D[i - 1][j - 1] + (e ? 0 : 1)) { i--; j--; o.push([i, j, e]); continue; } }
    if (i && D[i][j] === D[i - 1][j] + 1) { i--; o.push([i, null, false]); } else { j--; o.push([null, j, false]); }
  }
  return o.reverse();
}
/* 또박또박 말해도 안 들리는 조각. 뒤에 같은 소리가 이어지면 하나로 합쳐진다: He's strict, I'd do, I've finished, I'll leave */
const M_MELT = { "'s": /^(?:s|z|c[eiy])/, "'d": /^[dt]/, "'ve": /^[fv]/, "'ll": /^l/ };
/* 뜻이 없는 소리(Hmm, Oh). 인식기가 다른 말로 적거나 버리므로 따지지 않는다 */
const M_SIGH = /^(?:h*m{2,}|hm|u[hm]+|er+|a+h+|o+h+|ha|wow)$/;
/* 정답 하나와 견준 결과. ok: 조각별 말했는가 */
function mCompare(target, heard) {
  if (/\bi['’]ll wait\b/i.test(target)) heard = heard.replace(/\bawait\b/gi, "I'll wait");   // 이어 말하면 한 낱말로 들린다
  const T = mParts(target), H = mParts(heard), A = mAlign(T.map(x => x.w), H.map(x => x.w)), ok = T.map(() => false); for (const [a, , e] of A) if (a !== null && e) ok[a] = true;
  if (ok.some(Boolean)) {
    const raw = ok.slice(), d = i => T[i].d.toLowerCase().replace('’', "'"); T.forEach((x, i) => { if (!raw[i] && (M_SIGH.test(x.w) || raw[i - 1] && raw[i + 1] && M_MELT[d(i)] && M_MELT[d(i)].test(T[i + 1].w))) ok[i] = true; });
    for (const [a, h, e] of A) if (!e && a !== null && h !== null && d(a) === "n't" && raw[a - 1] && /^(?:an|and|in)$/.test(H[h].w)) ok[a] = true;   // haven't eaten → have an eaten
  }
  return { T, H, A, ok };
}
/* 어긋난 구간들을 화면 낱말 단위로. [정답 시작, 끝), [들린 시작, 끝) */
function mGaps(c) {
  const out = []; let cur = null, pt = 0, ph = 0; const tw = i => i < c.T.length ? c.T[i].i : (c.T.length ? c.T[c.T.length - 1].i + 1 : 0), hw = i => i < c.H.length ? c.H[i].i : (c.H.length ? c.H[c.H.length - 1].i + 1 : 0);
  const push = () => { if (!cur) return; const [a, b, x, y] = cur; if (b > a) out.push([tw(a), b > a ? c.T[b - 1].i + 1 : tw(a), hw(x), y > x ? c.H[y - 1].i + 1 : hw(x), a, b]); cur = null; };
  for (const [a, h, e] of c.A) { if (e) { push(); pt = a + 1; ph = h + 1; } else { if (!cur) cur = [pt, pt, ph, ph]; if (a !== null) { cur[1] = a + 1; pt = a + 1; } if (h !== null) { cur[3] = h + 1; ph = h + 1; } } }
  push(); return out;
}
function mScore(c) { const n = c.ok.length, k = c.T.map((x, i) => x.k ? i : -1).filter(i => i >= 0); return { r: n ? c.ok.filter(Boolean).length / n : 0, key: k.length ? k.filter(i => c.ok[i]).length / k.length : null }; }
/* 소리마디 세기: 규칙 + 발음 사전과 어긋나는 낱말(SYL은 syl.mjs가 사전과 대조해 만든다) */
const SYL = {"absolutely":4,"actually":4,"age":1,"ageing":2,"anyone":3,"applying":3,"appreciate":4,"are":1,"area":3,"areas":3,"ate":1,"babying":3,"bloodier":3,"bloodiest":3,"bloodying":3,"bodying":3,"brighten":1,"business":2,"businesses":3,"button":1,"buying":2,"cafe":2,"careful":2,"centre":2,"centred":2,"centres":2,"certain":1,"certainly":2,"client":2,"completely":3,"coupled":2,"create":2,"creates":2,"creating":3,"definitely":4,"didn":2,"differencing":3,"doesn":2,"dogged":2,"drawing":1,"dying":2,"earlier":3,"earliest":3,"easier":3,"easiest":3,"eaten":1,"eightieth":3,"eightieths":3,"enjoying":3,"evening":2,"evenings":2,"everybody":4,"experience":4,"experienced":4,"experiencing":6,"fiftieth":3,"fiftieths":3,"fire":2,"fired":2,"fires":2,"firing":3,"firings":3,"fluent":2,"forgotten":2,"fortieth":3,"fortieths":3,"freer":2,"freest":2,"funnier":3,"funniest":3,"goin":2,"gotten":1,"guying":2,"happier":3,"happiest":3,"holidaying":4,"hour":2,"hours":2,"hundred":2,"iceland":2,"idea":3,"ideas":3,"imagines":4,"individual":5,"interest":2,"interested":3,"interesting":3,"january":4,"junior":2,"lately":2,"latte":2,"layers":2,"lemme":2,"littlest":3,"lovely":2,"lying":2,"maybe":2,"middled":2,"middling":3,"million":2,"millions":2,"millionth":2,"nineteen":2,"nineteenth":2,"nineties":2,"ninety":2,"ok":2,"okaying":3,"one":1,"opinion":3,"our":2,"ours":2,"partying":3,"paying":2,"peopled":2,"placement":2,"playing":2,"prettier":3,"prettiest":3,"prettying":3,"quiet":2,"readier":3,"readiest":3,"readying":3,"real":2,"realise":3,"realising":4,"realistic":4,"realize":3,"realizing":4,"really":3,"require":3,"required":3,"requiring":4,"saying":2,"sayings":2,"science":2,"seventieth":4,"simpler":3,"singled":2,"singling":3,"situation":4,"sixtieth":3,"sixtieths":3,"somebody":3,"something":2,"sometime":2,"sometimes":2,"somewhere":2,"sorrier":3,"sorriest":3,"statement":2,"statements":2,"staying":2,"studying":3,"tabled":2,"therefore":2,"thirtieth":3,"thirtieths":3,"tired":2,"toward":1,"troubled":2,"troubling":3,"truer":2,"truest":2,"trying":2,"twentieth":3,"twentieths":3,"use":1,"usually":4,"video":3,"visual":3,"worrying":3,"written":1,"yeah":2};
function sylRule(w) {
  const base = w; if (w.length > 3) { if (/[^aeiouy]ed$/.test(w) && !/[td]ed$/.test(w)) w = w.slice(0, -2) + 'd'; else if (/[^aeiouy]es$/.test(w) && !/(?:[sxzcg]|ch|sh)es$/.test(w) && !/[^aeiouyrlwn]les$/.test(w)) w = w.slice(0, -2) + 's'; else if (/[^aeiouy]e$/.test(w) && !/[^aeiouyrlwn]le$/.test(w)) w = w.slice(0, -1); }
  let n = (w.replace(/^y/, '').match(/[aeiouy]+/g) || []).length; if (/(?:sm|thm)s?$/.test(base)) n++; if (/[^tscgx]i(?:a|o|um)/.test(base)) n++; if (/[aeiou]ing/.test(base)) n++;
  return Math.max(1, n);
}
const syl = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); return !w ? 0 : SYL[w] || sylRule(w); };
/* 줄임말의 꼬리('ll, 's …)는 소리마디로 세지 않는다. didn't처럼 한 마디 느는 것만 센다 */
const sylText = t => { let n = 0, prev = ''; for (const x of mParts(t)) { if (/^n?['’]t$/.test(x.d)) n += /^(?:did|does|is|was|could|would|should|has|have|had)$/.test(prev) ? 1 : 0; else if (!/^['’](?:ll|re|ve|m|d|s)$/.test(x.d) && !(x.d === '' && x.w === 'us')) n += syl(x.w); prev = x.w; } return n; };

const FILES = { ort: ['r1', 3.8], enc: ['e1', 5.6], dec: ['d1', 15.1], voc: ['w1', .1] }, BOX = 'ear1';
const LAYERS = 6, HEADS = 8, DK = 36, ALLOW = -4;
let enc, dec, voc, rank, loading = null, got = {};
const post = m => self.postMessage(m);

/* 파일 이름에 확장자를 붙이지 않는다. .gz로 두면 다운로드 관리 프로그램(IDM)이 가로채 빈 응답이 온다 */
async function file(k) {
  const [name] = FILES[k], box = self.caches ? await caches.open(BOX).catch(() => null) : null; let r = box && await box.match(name);
  if (!r) {
    r = await fetch(name); if (!r.ok) throw Error(name + ' ' + r.status);
    const all = [], rd = r.body.getReader(); for (; ;) { const { done, value } = await rd.read(); if (done) break; all.push(value); got[k] = (got[k] || 0) + value.length; post({ t: 'load', mb: Object.values(got).reduce((a, b) => a + b, 0) / 1e6, of: Object.values(FILES).reduce((a, f) => a + f[1], 0) }); }
    r = new Response(new Blob(all)); if (box) await box.put(name, r.clone()).catch(() => { });
  }
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function load() {
  const [w, e, d, v] = await Promise.all(['ort', 'enc', 'dec', 'voc'].map(file));
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = w.buffer; ort.env.wasm.wasmPaths = new URL('./', self.location.href).href; ort.env.logLevel = 'error';
  voc = new TextDecoder().decode(v).split('\n'); rank = new Map(); for (let i = voc.length - 1; i > 2; i--) rank.set(voc[i], i);
  const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }; enc = await ort.InferenceSession.create(e, o); dec = await ort.InferenceSession.create(d, o);
  await listen(new Float32Array(16000), 1);
}

/* 글 ↔ 토큰. 이 사전은 번호가 작을수록 먼저 합치는 짝이다 */
function encode(text) {
  let a = [...('▁' + text.replace(/ /g, '▁'))]; 
  for (; ;) { let bi = -1, br = 1e9; for (let i = 0; i + 1 < a.length; i++) { const r = rank.get(a[i] + a[i + 1]); if (r !== undefined && r < br) { br = r; bi = i; } } if (bi < 0) break; a.splice(bi, 2, a[bi] + a[bi + 1]); }
  return a.map(x => rank.get(x) ?? 0);
}
function decode(ids) {
  let out = '', by = []; const flush = () => { if (by.length) { out += new TextDecoder().decode(new Uint8Array(by)); by = []; } };
  for (const i of ids) { const s = voc[i] || '', m = s.match(/^<0x([0-9A-F]{2})>$/); if (m) by.push(parseInt(m[1], 16)); else { flush(); if (i < 32000) out += s; } }
  flush(); return out.replace(/▁/g, ' ').trim();
}
const i64 = a => new ort.Tensor('int64', BigInt64Array.from(a, BigInt), [1, a.length]), yes = b => new ort.Tensor('bool', [b], [1]);
function empty() { const p = {}; for (let l = 0; l < LAYERS; l++) for (const m of ['decoder', 'encoder']) for (const k of ['key', 'value']) p[`past_key_values.${l}.${m}.${k}`] = new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, DK]); return p; }
/* 한 줄(낱말 32768개)의 로그합 */
function lse(z, o, n) { let m = -1e9; for (let i = o; i < o + n; i++) if (z[i] > m) m = z[i]; let s = 0; for (let i = o; i < o + n; i++) { const d = z[i] - m; if (d > -30) s += Math.exp(d); } return m + Math.log(s); }
async function listen(pcm, max) {
  const h = (await enc.run({ input_values: new ort.Tensor('float32', pcm, [1, pcm.length]) })).last_hidden_state; let past = empty(), last = 1, lp = 0; const ids = [], n = max || Math.max(8, Math.ceil(pcm.length / 16000 * 7));
  for (let i = 0; i < n; i++) {
    const r = await dec.run({ input_ids: i64([last]), encoder_hidden_states: h, use_cache_branch: yes(i > 0), ...past }), z = r.logits.data; let b = 0; for (let j = 1; j < z.length; j++) if (z[j] > z[b]) b = j;
    lp += z[b] - lse(z, 0, z.length); if (b === 2) break; ids.push(b); last = b;
    for (const k in r) if (k !== 'logits' && (i === 0 || k.includes('decoder'))) past[k.replace('present', 'past_key_values')] = r[k];
  }
  return { h, ids, lp, text: decode(ids) };
}
/* 말이 있는 데만 남긴다. pad: 앞뒤로 남길 칸(20ms) */
function tight(pcm, pad) {
  const n = 320, e = []; for (let i = 0; i + n <= pcm.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += pcm[j] * pcm[j]; e.push(Math.sqrt(s / n)); }
  const th = Math.max(...e) * .08, a = e.findIndex(x => x > th); let b = e.length - 1; while (b > a && e[b] <= th) b--;
  return a < 0 || (b - a) * .02 < .2 ? null : pcm.slice(Math.max(0, a - pad) * n, Math.min(e.length, b + 1 + pad) * n);
}
/* 모델이 가끔 빈 글을 낸다. 앞뒤 여백 길이에 따라 달라지므로(0.5초 여백에서 100번에 3번쯤) 여백을 바꿔 다시 듣는다 */
async function heed(pcm) { let g = await listen(pcm, 0); for (const pad of [5, 0, 9]) { const p = !mWords(g.text).length && tight(pcm, pad); if (!p) break; g = await listen(p, 0); } return g; }
async function score(h, text) {
  const y = [...encode(text), 2], r = await dec.run({ input_ids: i64([1, ...y.slice(0, -1)]), encoder_hidden_states: h, use_cache_branch: yes(false), ...empty() }), z = r.logits.data, V = z.length / y.length; let s = 0;
  y.forEach((t, i) => { s += z[i * V + t] - lse(z, i * V, V); }); return s;
}
/* 어긋난 구간을 정답 낱말로 바꿔 넣어도 모델이 별로 놀라지 않으면 말한 것으로 본다 */
async function judge(g, target) {
  const c = mCompare(target, g.text); if (!g.text || !c.T.length) return c; const T = mWords(target), H = mWords(g.text);
  const base = c.ok.filter(Boolean).length; if (base === c.T.length || base < c.T.length * .3) return c;
  for (const [a, b, x, y, pa, pb] of mGaps(c).slice(0, 5)) {
    const left = H.slice(0, x), mid = T.slice(a, b), right = H.slice(y); if (!right.length && mid.length) mid[mid.length - 1] = mid[mid.length - 1].replace(/[.,!?]*$/, (H[H.length - 1] || '').match(/[.,!?]*$/)[0] || '.'); else if (mid.length) mid[mid.length - 1] = mid[mid.length - 1].replace(/[.,!?]+$/, '');
    if (!left.length && mid[0]) mid[0] = mid[0][0].toUpperCase() + mid[0].slice(1); else if (mid[0] && a === 0 && !/^I\b/.test(mid[0])) mid[0] = mid[0][0].toLowerCase() + mid[0].slice(1);
    if (!left.length && right[0] && x < y) right[0] = right[0];
    const d = await score(g.h, [...left, ...mid, ...right].join(' ')) - g.lp; if (d > ALLOW) for (let i = pa; i < pb; i++) c.ok[i] = true; c.d = [...(c.d || []), +d.toFixed(1)];
  }
  return c;
}
self.onmessage = async ({ data: m }) => {
  try {
    if (!loading) loading = load(); await loading; if (m.t === 'load') return post({ t: 'ready' });
    const t0 = performance.now(), T = m.targets || [], g = await heed(m.pcm), all = [], hits = c => c.ok.filter(Boolean).length; let text = g.text; for (const t of T) all.push(await judge(g, t));
    // 여백만 바꿔도 다르게 들린다. 덜 맞았으면 바싹 잘라 한 번 더 듣고 나은 쪽을 쓴다 (한국인이 읽은 90문장에서 놓친 낱말 5.1% → 3.6%, 안 한 말을 했다고 하는 일은 그대로). 느린 기기에서는 건너뛴다
    const p = T.length && !all[0].ok.every(Boolean) && performance.now() - t0 < 1500 && tight(m.pcm, 2), h = p && await listen(p, 0);
    if (h && mWords(h.text).length) for (const [i, t] of T.entries()) { const c = await judge(h, t); if (hits(c) > hits(all[i])) { all[i] = c; if (!i) text = h.text; } }
    post({ t: 'heard', id: m.id, text, res: all.map(c => ({ ok: c.ok, ...mScore(c), d: c.d })), ms: Math.round(performance.now() - t0) });
  } catch (e) { loading = enc && dec ? loading : null; post({ t: 'fail', id: m.id, why: String(e && e.message || e) }); }
};
