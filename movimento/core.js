// FisioVision Movimento — núcleo de análise (sem DOM, testável em Node).
// Entrada: quadros {t (s), p: Float32Array(99) com x,y normalizados e visibilidade dos 33 pontos do MediaPipe}.

export const IDX = {
  L: { ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29 },
  R: { ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30 },
};
const NOSE = 0;

// kind: rep (conta repetições) | tug | unip | marcha (testes cronometrados)
// sig: ângulo por 3 pontos (j) ou 'hipH' (altura do quadril, vista frontal)
// conc: índice da fase concêntrica em fases; bar: ponto usado como barra para m/s ('sh' ombros, 'wr' punhos); barMode: 'v' vertical | 'path'
// checks: [id, limiteOk, limiteAtenção]
export const PRESETS = [
  { id: 'agach', m: 'acad', nome: 'Agachamento (de lado)', view: 'lat', j: ['hip', 'knee', 'ankle'], conv: 'in', rest: 'hi', fases: ['Descida', 'Subida'], conc: 1, amp: 30, alvo: 'joelho', bar: 'sh', barMode: 'v',
    checks: [['troncoFundo', 45, 55], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado, na altura do quadril.' },
  { id: 'agachF', m: 'acad', nome: 'Agachamento (de frente)', view: 'front', sig: 'hipH', unit: '%', rest: 'hi', fases: ['Descida', 'Subida'], conc: 1, amp: 15, alvo: 'quadril (altura)', bar: 'sh', barMode: 'v',
    checks: [['valgo', 10, 15], ['assimetria', 5, 10], ['ritmo', 1.5, 1.0]], dica: 'Câmera de frente, na altura do quadril; mostra valgo dos joelhos e deslocamento lateral.' },
  { id: 'terra', m: 'acad', nome: 'Levantamento terra', view: 'lat', j: ['shoulder', 'hip', 'knee'], conv: 'in', rest: 'hi', fases: ['Descida', 'Subida'], conc: 1, amp: 30, alvo: 'quadril', bar: 'wr', barMode: 'v',
    checks: [['quadrilPrimeiro', 1.3, 1.7], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado, perpendicular à barra.' },
  { id: 'rosca', m: 'acad', nome: 'Rosca bíceps', view: 'lat', j: ['shoulder', 'elbow', 'wrist'], conv: 'in', rest: 'hi', fases: ['Subida', 'Descida'], conc: 0, amp: 40, alvo: 'cotovelo', bar: 'wr', barMode: 'path',
    checks: [['balanco', 5, 10], ['bracoFixo', 15, 25], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado, braço que trabalha voltado para ela.' },
  { id: 'desenv', m: 'acad', nome: 'Desenvolvimento', view: 'any', j: ['shoulder', 'elbow', 'wrist'], conv: 'in', rest: 'lo', fases: ['Subida', 'Descida'], conc: 0, amp: 40, alvo: 'cotovelo', bar: 'wr', barMode: 'v',
    checks: [['troncoTopo', 7, 12], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado (ou de frente), cotovelos visíveis.' },
  { id: 'remada', m: 'acad', nome: 'Remada', view: 'lat', j: ['shoulder', 'elbow', 'wrist'], conv: 'in', rest: 'hi', fases: ['Puxada', 'Retorno'], conc: 0, amp: 35, alvo: 'cotovelo', bar: 'wr', barMode: 'path',
    checks: [['balanco', 10, 20], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado, na altura do tronco.' },
  { id: 'flexb', m: 'acad', nome: 'Flexão de braço', view: 'lat', j: ['shoulder', 'elbow', 'wrist'], conv: 'in', rest: 'hi', fases: ['Descida', 'Subida'], conc: 1, amp: 35, alvo: 'cotovelo', bar: 'sh', barMode: 'v',
    checks: [['linhaCorpo', 10, 20], ['ritmo', 1.5, 1.0]], dica: 'Câmera de lado, no nível do chão, corpo inteiro no quadro.' },
  { id: 'barra', m: 'acad', nome: 'Barra fixa', view: 'any', j: ['shoulder', 'elbow', 'wrist'], conv: 'in', rest: 'hi', fases: ['Subida', 'Descida'], conc: 0, amp: 40, alvo: 'cotovelo', bar: 'sh', barMode: 'v',
    checks: [['balanco', 10, 20], ['ritmo', 1.5, 1.0]], dica: 'Câmera de costas ou de frente, parada; corpo e barra inteiros no quadro.' },

  { id: 'ombf', m: 'clin', nome: 'Flexão de ombro', view: 'lat', j: ['hip', 'shoulder', 'elbow'], conv: 'in', rest: 'lo', fases: ['Elevação', 'Retorno'], conc: 0, amp: 20, ref: 180, alvo: 'ombro',
    checks: [['balanco', 5, 10], ['encolher', 0.85, 0.7]], dica: 'Câmera de lado, perpendicular ao braço avaliado.' },
  { id: 'omba', m: 'clin', nome: 'Abdução de ombro', view: 'front', j: ['hip', 'shoulder', 'elbow'], conv: 'in', rest: 'lo', fases: ['Elevação', 'Retorno'], conc: 0, amp: 20, ref: 180, alvo: 'ombro', bilat: true,
    checks: [['balanco', 5, 10], ['encolher', 0.85, 0.7]], dica: 'Câmera de frente; com os dois braços, o app compara os lados.' },
  { id: 'cotf', m: 'clin', nome: 'Flexão de cotovelo', view: 'lat', j: ['shoulder', 'elbow', 'wrist'], conv: 'flex', rest: 'lo', fases: ['Flexão', 'Extensão'], conc: 0, amp: 20, ref: 150, alvo: 'cotovelo',
    checks: [['bracoFixo', 10, 20]], dica: 'Câmera de lado, braço junto ao tronco.' },
  { id: 'joef', m: 'clin', nome: 'Flexão de joelho', view: 'lat', j: ['hip', 'knee', 'ankle'], conv: 'flex', rest: 'lo', fases: ['Flexão', 'Extensão'], conc: 0, amp: 20, ref: 135, alvo: 'joelho',
    checks: [['coxaFixa', 10, 20]], dica: 'Câmera de lado, perna avaliada voltada para ela.' },
  { id: 'quaf', m: 'clin', nome: 'Flexão de quadril', view: 'lat', j: ['shoulder', 'hip', 'knee'], conv: 'flex', rest: 'lo', fases: ['Flexão', 'Retorno'], conc: 0, amp: 20, ref: 120, alvo: 'quadril',
    checks: [['balanco', 5, 10]], dica: 'Câmera de lado, tronco e coxa inteiros no quadro.' },
  { id: 'stsit', m: 'clin', nome: 'Sentar e levantar', view: 'lat', j: ['shoulder', 'hip', 'knee'], conv: 'in', rest: 'lo', fases: ['Levantar', 'Sentar'], conc: 0, amp: 30, sts: true, alvo: 'quadril',
    checks: [], dica: 'Câmera de lado; paciente começa sentado, cadeira inteira no quadro.' },
  { id: 'tug', m: 'clin', kind: 'tug', nome: 'Timed Up and Go (TUG)', view: 'lat', alvo: 'quadril',
    dica: 'Câmera de lado para a cadeira, mostrando o percurso de 3 m. Paciente começa sentado e encostado.' },
  { id: 'unip', m: 'clin', kind: 'unip', nome: 'Apoio unipodal', view: 'front', alvo: 'pés e quadril',
    dica: 'Câmera de frente, corpo inteiro. Grave desde antes de tirar o pé do chão até apoiá-lo de novo.' },
  { id: 'marcha', m: 'clin', kind: 'marcha', nome: 'Marcha', view: 'lat', alvo: 'tornozelos',
    dica: 'Câmera de lado e parada; paciente atravessa o quadro andando (4 a 6 passos). Informe a altura para medir em metros.' },
];
export const CHECK_NOMES = {
  troncoFundo: ['Inclinação do tronco no fundo', '°', 'le'], troncoTopo: ['Inclinação do tronco no topo', '°', 'le'],
  balanco: ['Balanço do tronco', '°', 'le'], linhaCorpo: ['Alinhamento ombro–quadril–tornozelo', '°', 'le'],
  quadrilPrimeiro: ['Quadril sobe antes do ombro (razão)', '×', 'le'], valgo: ['Valgo do joelho (FPPA)', '°', 'le'],
  assimetria: ['Deslocamento lateral do quadril', '%', 'le'], encolher: ['Elevação do ombro (orelha–ombro)', '×', 'ge'],
  coxaFixa: ['Movimento da coxa (compensação)', '°', 'le'], bracoFixo: ['Movimento do braço (compensação)', '°', 'le'],
  ritmo: ['Fase excêntrica (controle)', 's', 'ge'],
};

const xy = (f, i, W, H) => [f.p[i * 3] * W, f.p[i * 3 + 1] * H, f.p[i * 3 + 2]];
const vis = (f, i) => f.p[i * 3 + 2];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])];
export const ang3 = (a, b, c) => {
  const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1];
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (!d) return null;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180 / Math.PI;
};
// ângulo de um segmento em relação à vertical, com sinal (0 = em pé)
const segAng = (from, to) => Math.atan2(to[0] - from[0], from[1] - to[1]) * 180 / Math.PI;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const range = (a) => (a.length ? Math.max(...a) - Math.min(...a) : null);

// ponto de um lado; para 'mid', média dos lados visíveis
export function pt(f, side, k, W, H) {
  if (side !== 'mid') return xy(f, IDX[side][k], W, H);
  const a = xy(f, IDX.L[k], W, H), b = xy(f, IDX.R[k], W, H);
  if (a[2] >= 0.5 && b[2] >= 0.5) return mid(a, b);
  return a[2] >= b[2] ? a : b;
}
export function trunk(f, W, H) { // inclinação do tronco (quadril → ombro) em relação à vertical
  const s = pt(f, 'mid', 'shoulder', W, H), h = pt(f, 'mid', 'hip', W, H);
  return Math.min(s[2], h[2]) < 0.5 ? null : segAng(h, s);
}

export function detectView(frames, W, H) {
  const r = [];
  for (let i = 0; i < frames.length; i += Math.max(1, frames.length / 60 | 0)) {
    const f = frames[i], sL = xy(f, 11, W, H), sR = xy(f, 12, W, H), hL = xy(f, 23, W, H), hR = xy(f, 24, W, H);
    if (Math.min(sL[2], sR[2], hL[2], hR[2]) < 0.3) continue;
    const tor = Math.hypot(...mid(sL, sR).slice(0, 2).map((v, k) => v - mid(hL, hR)[k]));
    if (tor > 0) r.push(Math.abs(sL[0] - sR[0]) / tor);
  }
  const m = median(r);
  return m == null ? null : m > 0.45 ? 'front' : m < 0.28 ? 'lat' : 'obliqua';
}

// sinal da contagem para um quadro: {a, pts} ou null
export function signal(f, p, side, W, H, st) {
  if (p.sig === 'hipH') {
    const h = pt(f, 'mid', 'hip', W, H), a = pt(f, 'mid', 'ankle', W, H);
    if (Math.min(h[2], a[2]) < 0.5) return null;
    const leg = a[1] - h[1];
    if (leg <= 0) return null;
    st.legMax = Math.max(st.legMax || 0, leg);
    return { a: leg / st.legMax * 100, pts: [pt(f, 'mid', 'shoulder', W, H), h, a] };
  }
  const pts = p.j.map((k) => xy(f, IDX[side][k], W, H));
  if (Math.min(...pts.map((q) => q[2])) < 0.5) return null;
  const a = ang3(pts[0], pts[1], pts[2]);
  if (a == null) return null;
  return { a: p.conv === 'flex' ? 180 - a : a, pts };
}

// ---------- contador de repetições ----------
export function newCounter(p, sens = 1) {
  return { p, amp: p.amp * sens, H: Math.max(4, p.amp * sens * 0.35), dir: 0, maxv: -1e9, maxt: 0, minv: 1e9, mint: 0, pend: null, reps: [], count: 0 };
}
function closeRep(r) { r.d = r.t2 - r.t0; r.f1 = r.tw - r.t0; r.f2 = r.t2 - r.tw; r.rom = Math.abs(r.rest - r.work); return r; }
function addExt(c, type, v, t) {
  const hi = c.p.rest === 'hi', restType = hi ? 'max' : 'min', P = c.pend;
  if (type === restType) {
    if (P && P.w) {
      if (P.rep) { P.rep.t2 = t; P.rep.rest2 = v; P.rep.prov = false; closeRep(P.rep); }
      else if (Math.abs(v - P.w.v) >= c.amp * 0.75) { c.count++; c.reps.push(closeRep({ n: c.count, t0: P.r0.t, tw: P.w.t, t2: t, rest: P.r0.v, work: P.w.v, rest2: v, prov: false })); }
      else return; // oscilação no meio do movimento
    }
    c.pend = { r0: { v, t } };
  } else {
    if (!P) return;
    if (!P.w) { if (Math.abs(P.r0.v - v) >= c.amp) P.w = { v, t }; }
    else if (!P.rep && (hi ? v < P.w.v : v > P.w.v)) P.w = { v, t };
  }
}
export function feed(c, th, t) {
  if (c.dir >= 0 && th > c.maxv) { c.maxv = th; c.maxt = t; }
  if (c.dir <= 0 && th < c.minv) { c.minv = th; c.mint = t; }
  if (c.dir >= 0 && th < c.maxv - c.H) { addExt(c, 'max', c.maxv, c.maxt); c.dir = -1; c.minv = th; c.mint = t; }
  else if (c.dir <= 0 && th > c.minv + c.H) { addExt(c, 'min', c.minv, c.mint); c.dir = 1; c.maxv = th; c.maxt = t; }
  const P = c.pend;
  if (P && P.w && !P.rep) {
    const thr = P.w.v + 0.75 * (P.r0.v - P.w.v), hi = c.p.rest === 'hi';
    if (hi ? th >= thr : th <= thr) { c.count++; P.rep = closeRep({ n: c.count, t0: P.r0.t, tw: P.w.t, t2: t, rest: P.r0.v, work: P.w.v, prov: true }); c.reps.push(P.rep); }
  }
}
export function finish(c) {
  const P = c.pend;
  if (P && P.rep && P.rep.prov) { const hi = c.p.rest === 'hi'; P.rep.t2 = hi ? c.maxt : c.mint; P.rep.rest2 = hi ? c.maxv : c.minv; P.rep.prov = false; closeRep(P.rep); }
  return c.reps;
}

// ---------- utilidades de janela ----------
export function win(frames, t0, t1) {
  let lo = 0, hi = frames.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (frames[m].t < t0) lo = m + 1; else hi = m; }
  const out = [];
  for (let i = lo; i < frames.length && frames[i].t <= t1; i++) out.push(frames[i]);
  return out;
}
const nearest = (frames, t) => { const w = win(frames, t - 0.08, t + 0.08); return w.length ? w.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)) : null; };
const lvl = (v, ok, lim, dir) => (v == null ? null : dir === 'ge' ? (v >= ok ? 'ok' : v >= lim ? 'lim' : 'err') : (v <= ok ? 'ok' : v <= lim ? 'lim' : 'err'));

// ---------- checagens de técnica por repetição ----------
function checkValue(id, r, frames, p, side, W, H) {
  const F = win(frames, r.t0, r.t2), fw = nearest(frames, r.tw), fr = nearest(frames, r.t0);
  const ecc = p.conc === 0 ? (r.volta ?? r.f2) : (r.ida ?? r.f1);
  switch (id) {
    case 'ritmo': return ecc;
    case 'troncoFundo': case 'troncoTopo': { const a = fw && trunk(fw, W, H); return a == null ? null : Math.abs(a); }
    case 'balanco': return range(F.map((f) => trunk(f, W, H)).filter((v) => v != null));
    case 'linhaCorpo': {
      if (!fw) return null; const s = xy(fw, IDX[side].shoulder, W, H), h = xy(fw, IDX[side].hip, W, H), a = xy(fw, IDX[side].ankle, W, H);
      if (Math.min(s[2], h[2], a[2]) < 0.5) return null; return 180 - ang3(s, h, a);
    }
    case 'quadrilPrimeiro': {
      const t1 = r.tw + (r.t2 - r.tw) * 0.4, a = nearest(frames, r.tw), b = nearest(frames, t1);
      if (!a || !b) return null;
      const hy = (f) => pt(f, side, 'hip', W, H)[1], sy = (f) => pt(f, side, 'shoulder', W, H)[1];
      const hr = hy(a) - hy(b), sr = sy(a) - sy(b);
      if (hr <= 0) return 1; return hr / Math.max(sr, hr * 0.2);
    }
    case 'valgo': {
      if (!fw) return null; let worst = 0;
      const hipMidX = pt(fw, 'mid', 'hip', W, H)[0];
      for (const s of ['L', 'R']) {
        const h = xy(fw, IDX[s].hip, W, H), k = xy(fw, IDX[s].knee, W, H), a = xy(fw, IDX[s].ankle, W, H);
        if (Math.min(h[2], k[2], a[2]) < 0.5) continue;
        const fppa = 180 - ang3(h, k, a), lineX = h[0] + (a[0] - h[0]) * ((k[1] - h[1]) / ((a[1] - h[1]) || 1));
        if (Math.abs(k[0] - hipMidX) < Math.abs(lineX - hipMidX)) worst = Math.max(worst, fppa);
      }
      return worst;
    }
    case 'assimetria': { // deslocamento lateral do quadril em relação aos pés, % da largura dos pés
      if (!fw || !fr) return null;
      const off = (f) => { const h = pt(f, 'mid', 'hip', W, H), a = pt(f, 'mid', 'ankle', W, H), w = Math.abs(xy(f, 27, W, H)[0] - xy(f, 28, W, H)[0]); return w ? (h[0] - a[0]) / w * 100 : null; };
      const a = off(fw), b = off(fr); return a == null || b == null ? null : Math.abs(a - b);
    }
    case 'encolher': {
      if (!fw || !fr) return null;
      const d = (f) => { const e = xy(f, IDX[side].ear, W, H), s = xy(f, IDX[side].shoulder, W, H); return Math.min(e[2], s[2]) < 0.5 ? null : s[1] - e[1]; };
      const a = d(fw), b = d(fr); return a == null || !b ? null : a / b;
    }
    case 'coxaFixa': case 'bracoFixo': {
      const [k1, k2] = id === 'coxaFixa' ? ['hip', 'knee'] : ['shoulder', 'elbow'];
      return range(F.map((f) => { const a = xy(f, IDX[side][k1], W, H), b = xy(f, IDX[side][k2], W, H); return Math.min(a[2], b[2]) < 0.5 ? null : segAng(a, b); }).filter((v) => v != null));
    }
  }
  return null;
}
export function repChecks(r, frames, p, side, W, H) {
  return (p.checks || []).map(([id, ok, lim]) => {
    const [nome, un, dir] = CHECK_NOMES[id], v = checkValue(id, r, frames, p, side, W, H);
    return { id, nome, un, v, lvl: lvl(v, ok, lim, dir), alvo: (dir === 'ge' ? '≥ ' : '≤ ') + String(ok).replace('.', ',') + (un === '°' ? '°' : ' ' + un) };
  });
}
export const nota = (checks) => { const c = checks.filter((x) => x.lvl); if (!c.length) return null; return Math.max(0, 100 - c.reduce((s, x) => s + (x.lvl === 'lim' ? 15 : x.lvl === 'err' ? 35 : 0), 0)); };

// ---------- escala (m por pixel) a partir da altura da pessoa ----------
export function escala(frames, W, H, alturaCm) {
  if (!alturaCm) return null;
  const d = [];
  for (const f of frames) {
    const n = xy(f, NOSE, W, H), hl = pt(f, 'mid', 'heel', W, H), tr = trunk(f, W, H);
    if (Math.min(n[2], hl[2]) < 0.5 || tr == null || Math.abs(tr) > 15) continue;
    d.push(hl[1] - n[1]);
  }
  if (d.length < 5) return null;
  d.sort((a, b) => a - b);
  const px = d[Math.floor(d.length * 0.9)] / 0.9; // nariz ≈ 90% da estatura acima do calcanhar
  return px > 0 ? alturaCm / 100 / px : null;
}

// ---------- velocidade ----------
export function velocidade(r, series, frames, p, side, W, H, mpp) {
  const [a, b] = p.conc === 0 ? [r.t0, r.tw] : [r.tw, r.t2], dur = b - a;
  const out = { angMed: dur > 0 ? r.rom / dur : null, angPico: null, mMed: null, mPico: null };
  const S = series.filter((x) => x.t >= a && x.t <= b);
  for (let i = 2; i < S.length; i++) { const v = Math.abs(S[i].a - S[i - 2].a) / ((S[i].t - S[i - 2].t) || 1); if (out.angPico == null || v > out.angPico) out.angPico = v; }
  if (mpp && p.bar) {
    const k = p.bar === 'sh' ? 'shoulder' : 'wrist';
    const P = win(frames, a, b).map((f) => ({ t: f.t, q: pt(f, p.bar === 'wr' ? 'mid' : side, k, W, H) })).filter((x) => x.q[2] >= 0.5);
    if (P.length >= 3) {
      let path = 0, pk = 0;
      for (let i = 1; i < P.length; i++) path += Math.hypot(P[i].q[0] - P[i - 1].q[0], P[i].q[1] - P[i - 1].q[1]);
      for (let i = 2; i < P.length; i++) { const dt = P[i].t - P[i - 2].t; if (dt <= 0) continue; const v = (p.barMode === 'v' ? Math.abs(P[i].q[1] - P[i - 2].q[1]) : Math.hypot(P[i].q[0] - P[i - 2].q[0], P[i].q[1] - P[i - 2].q[1])) / dt; pk = Math.max(pk, v); }
      const disp = p.barMode === 'v' ? Math.abs(P[P.length - 1].q[1] - P[0].q[1]) : path;
      out.mMed = disp * mpp / (P[P.length - 1].t - P[0].t || 1); out.mPico = pk * mpp;
    }
  }
  return out;
}

// ---------- simetria nos dois lados do mesmo vídeo (vista frontal) ----------
export function bilateral(frames, p, W, H, reps) {
  if (!p.j || !reps.length) return null;
  const sides = { L: [], R: [] };
  let both = 0;
  for (const f of frames) {
    const a = signal(f, p, 'L', W, H, {}), b = signal(f, p, 'R', W, H, {});
    if (a) sides.L.push({ t: f.t, a: a.a }); if (b) sides.R.push({ t: f.t, a: b.a }); if (a && b) both++;
  }
  if (both < frames.length * 0.6) return null;
  const romOf = (ser, r) => { const w = ser.filter((x) => x.t >= r.t0 && x.t <= r.t2).map((x) => x.a); return w.length < 3 ? null : range(w); };
  const pk = (ser, r) => { const w = ser.filter((x) => x.t >= r.t0 && x.t <= r.t2).map((x) => x.a); return w.length ? (p.rest === 'lo' ? Math.max(...w) : Math.min(...w)) : null; };
  const L = reps.map((r) => romOf(sides.L, r)).filter((v) => v != null), R = reps.map((r) => romOf(sides.R, r)).filter((v) => v != null);
  const PL = reps.map((r) => pk(sides.L, r)).filter((v) => v != null), PR = reps.map((r) => pk(sides.R, r)).filter((v) => v != null);
  if (!L.length || !R.length) return null;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, mL = avg(L), mR = avg(R);
  return { romL: mL, romR: mR, picoL: p.rest === 'lo' ? Math.max(...PL) : Math.min(...PL), picoR: p.rest === 'lo' ? Math.max(...PR) : Math.min(...PR), lsi: Math.min(mL, mR) / Math.max(mL, mR) * 100, menor: mL < mR ? 'L' : 'R' };
}

// ---------- testes cronometrados ----------
function bestSide(frames, keys) {
  const s = { L: 0, R: 0 };
  for (const f of frames) for (const k of ['L', 'R']) s[k] += keys.reduce((x, key) => x + vis(f, IDX[k][key]), 0);
  return s.L >= s.R ? 'L' : 'R';
}
export function testeTUG(frames, W, H) {
  const side = bestSide(frames, ['shoulder', 'hip', 'knee']);
  const S = []; let e = null;
  for (const f of frames) { const pts = ['shoulder', 'hip', 'knee'].map((k) => xy(f, IDX[side][k], W, H)); if (Math.min(...pts.map((q) => q[2])) < 0.5) continue; const a = ang3(...pts); e = e == null ? a : e * 0.5 + a * 0.5; S.push({ t: f.t, a: e }); }
  if (S.length < 5) return { erro: 'Pose não encontrada no início do vídeo.' };
  const base = median(S.filter((x) => x.t <= S[0].t + 0.6).map((x) => x.a));
  if (base > 145) return { erro: 'O teste deve começar com o paciente sentado.', serie: S, side };
  const thr = base + 15, ini = S.find((x) => x.a > thr);
  if (!ini) return { erro: 'Não detectei o paciente levantando.', serie: S, side };
  const empe = S.find((x) => x.t > ini.t && x.a > 150);
  let fim = null;
  for (let i = 0; i < S.length; i++) {
    const x = S[i]; if (x.t < ini.t + 2.5 || x.a >= thr) continue;
    const resto = S.filter((y) => y.t > x.t && y.t <= x.t + 0.5);
    if (resto.every((y) => y.a < thr + 5)) { fim = x; break; }
  }
  const lastT = frames[frames.length - 1].t;
  if (!fim) return { erro: 'O vídeo terminou antes de o paciente sentar de novo.', ini: ini.t, serie: S, side, parcial: lastT - ini.t };
  return { tempo: fim.t - ini.t, levantar: empe ? empe.t - ini.t : null, ini: ini.t, fim: fim.t, serie: S, side, ref: 13.5 };
}
export function testeUnipodal(frames, W, H) {
  const S = [];
  for (const f of frames) {
    const aL = xy(f, 27, W, H), aR = xy(f, 28, W, H), hL = xy(f, 23, W, H), hR = xy(f, 24, W, H);
    if (Math.min(aL[2], aR[2], hL[2], hR[2]) < 0.4) { S.push({ t: f.t, st: null }); continue; }
    const leg = ((aL[1] - hL[1]) + (aR[1] - hR[1])) / 2; if (leg <= 0) { S.push({ t: f.t, st: null }); continue; }
    const d = (aL[1] - aR[1]) / leg; // >0: tornozelo direito mais alto
    S.push({ t: f.t, st: d > 0.08 ? 'L' : d < -0.08 ? 'R' : 'ambos', x: (hL[0] + hR[0]) / 2, leg, tr: trunk(f, W, H) });
  }
  let best = null, cur = null;
  for (const x of S) {
    if (x.st === 'L' || x.st === 'R') { if (cur && cur.st === x.st) cur.t1 = x.t; else { cur = { st: x.st, t0: x.t, t1: x.t, gap: 0 }; } }
    else if (x.st === null && cur) { /* perda breve de pose: mantém */ }
    else { if (cur && (!best || cur.t1 - cur.t0 > best.t1 - best.t0)) best = cur; cur = null; }
  }
  if (cur && (!best || cur.t1 - cur.t0 > best.t1 - best.t0)) { best = cur; best.aberto = true; }
  if (!best || best.t1 - best.t0 < 0.5) return { erro: 'Não detectei um pé fora do chão por mais de meio segundo.' };
  const W2 = S.filter((x) => x.t >= best.t0 && x.t <= best.t1 && x.st === best.st);
  const lg = median(W2.map((x) => x.leg)) || 1, xs = W2.map((x) => x.x / lg * 100), m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const serie = S.filter((x) => x.x != null).map((x) => ({ t: x.t, a: x.x / lg * 100 - m }));
  return { tempo: best.t1 - best.t0, apoio: best.st, ini: best.t0, fim: best.t1, aberto: !!best.aberto, serie,
    oscilacao: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length), amplitude: range(xs), tronco: range(W2.map((x) => x.tr).filter((v) => v != null)) };
}
export function testeMarcha(frames, W, H, mpp) {
  const S = [];
  for (const f of frames) {
    const aL = xy(f, 27, W, H), aR = xy(f, 28, W, H), hL = xy(f, 23, W, H), kL = xy(f, 25, W, H), h = pt(f, 'mid', 'hip', W, H);
    if (Math.min(aL[2], aR[2], h[2]) < 0.5) continue;
    const leg = Math.hypot(hL[0] - kL[0], hL[1] - kL[1]) * 2 || 1;
    S.push({ t: f.t, d: (aL[0] - aR[0]) / leg, dpx: aL[0] - aR[0], hx: h[0] });
  }
  if (S.length < 10) return { erro: 'Pose insuficiente: o paciente precisa atravessar o quadro de lado.' };
  const ev = []; let dir = 0, mx = -1e9, mxi = 0, mn = 1e9, mni = 0; const Hh = 0.12;
  S.forEach((x, i) => {
    if (dir >= 0 && x.d > mx) { mx = x.d; mxi = i; } if (dir <= 0 && x.d < mn) { mn = x.d; mni = i; }
    if (dir >= 0 && x.d < mx - Hh) { if (mx > 0.15) ev.push(S[mxi]); dir = -1; mn = x.d; mni = i; }
    else if (dir <= 0 && x.d > mn + Hh) { if (mn < -0.15) ev.push(S[mni]); dir = 1; mx = x.d; mxi = i; }
  });
  if (ev.length < 3) return { erro: 'Detectei menos de 3 passos; filme o paciente atravessando o quadro.' , passos: ev.length };
  const dt = ev[ev.length - 1].t - ev[0].t, cad = (ev.length - 1) / dt * 60;
  const passo = mpp ? ev.reduce((a, e) => a + Math.abs(e.dpx), 0) / ev.length * mpp : null;
  const vel = mpp ? Math.abs(S[S.length - 1].hx - S[0].hx) * mpp / (S[S.length - 1].t - S[0].t || 1) : null;
  const tempos = ev.slice(1).map((e, i) => e.t - ev[i].t), mt = tempos.reduce((a, b) => a + b, 0) / tempos.length;
  const varPasso = Math.sqrt(tempos.reduce((a, b) => a + (b - mt) ** 2, 0) / tempos.length) / mt * 100;
  return { serie: S.map((x) => ({ t: x.t, a: x.d * 100 })), passos: ev.length, cadencia: cad, passo, velocidade: vel, varPasso, eventos: ev.map((e) => e.t), ini: ev[0].t, fim: ev[ev.length - 1].t };
}

// ---------- resumo da série ----------
export function stats(reps, p, series) {
  const n = reps.length, avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const sd = (a) => { const m = avg(a); return Math.sqrt(avg(a.map((x) => (x - m) ** 2))); };
  const d = reps.map((r) => r.d), w = reps.map((r) => r.work);
  const s = { n, dur: avg(d), f1: avg(reps.map((r) => r.f1)), f2: avg(reps.map((r) => r.f2)), rom: avg(reps.map((r) => r.rom)), cv: n > 1 ? sd(d) / avg(d) * 100 : null };
  const all = series.map((x) => x.a);
  s.peak = n ? (p.rest === 'lo' ? Math.max(...w) : Math.min(...w)) : all.length ? (p.rest === 'lo' ? Math.max(...all) : Math.min(...all)) : null;
  if (n >= 3) { s.dDur = (reps[n - 1].d / reps[0].d - 1) * 100; s.dRom = (reps[n - 1].rom / reps[0].rom - 1) * 100; }
  if (p.ref && s.peak != null) s.pRef = s.peak / p.ref * 100;
  if (p.sts && n >= 5) s.t5 = reps[4].t2 - reps[0].t0;
  if (reps.some((r) => r.ida != null)) { s.ida = avg(reps.map((r) => r.ida ?? r.f1)); s.pausa = avg(reps.map((r) => r.pausa ?? 0)); s.volta = avg(reps.map((r) => r.volta ?? r.f2)); }
  const notas = reps.map((r) => r.nota).filter((v) => v != null); s.nota = avg(notas);
  const vm = reps.map((r) => r.vel && r.vel.mMed).filter((v) => v != null), va = reps.map((r) => r.vel && r.vel.angMed).filter((v) => v != null);
  if (vm.length) { s.vMed = avg(vm); s.vPerda = vm.length >= 2 ? (Math.max(...vm) - vm[vm.length - 1]) / Math.max(...vm) * 100 : null; }
  if (va.length) { s.angMed = avg(va); if (!vm.length && va.length >= 2) s.vPerda = (Math.max(...va) - va[va.length - 1]) / Math.max(...va) * 100; }
  return s;
}

// ---------- fases detalhadas: base → ida → pausa no pico → volta ----------
export function fasesDetalhadas(r, series) {
  const S = series.filter((x) => x.t >= r.t0 - 0.01 && x.t <= r.t2 + 0.01);
  if (S.length < 4) { r.ida = r.f1; r.volta = r.f2; r.pausa = 0; return r; }
  const tol = Math.max(2, r.rom * 0.05), rest2 = r.rest2 ?? r.rest;
  let leave = r.t0, arrive = r.t2, h0 = r.tw, h1 = r.tw;
  for (const x of S) if (x.t <= r.tw && Math.abs(x.a - r.rest) <= tol) leave = x.t;
  for (let i = S.length - 1; i >= 0; i--) if (S[i].t >= r.tw && Math.abs(S[i].a - rest2) <= tol) arrive = S[i].t;
  const iw = S.findIndex((x) => x.t >= r.tw);
  for (let i = iw; i >= 0 && Math.abs(S[i].a - r.work) <= tol; i--) h0 = S[i].t;
  for (let i = iw; i < S.length && i >= 0 && Math.abs(S[i].a - r.work) <= tol; i++) h1 = S[i].t;
  r.leave = leave; r.arrive = arrive; r.h0 = h0; r.h1 = h1;
  r.ida = Math.max(0, h0 - leave); r.pausa = Math.max(0, h1 - h0); r.volta = Math.max(0, arrive - h1);
  return r;
}

// ---------- deslocamento do ponto da barra (cm acima do ponto mais baixo) e velocidade (m/s, + subindo) ----------
export function deslocamento(frames, p, side, W, H, mpp, ja = -Infinity, jb = Infinity) {
  if (!mpp || !p.bar) return null;
  const k = p.bar === 'sh' ? 'shoulder' : 'wrist', raw = [];
  for (const f of frames) { const q = pt(f, p.bar === 'wr' ? 'mid' : side, k, W, H); if (q[2] >= 0.5) raw.push({ t: f.t, y: q[1], x: q[0] }); }
  if (raw.length < 5) return null;
  for (let i = 0; i < raw.length; i++) { const a = raw[Math.max(0, i - 1)], b = raw[i], c = raw[Math.min(raw.length - 1, i + 1)]; b.ys = (a.y + b.y + c.y) / 3; }
  const base = raw.filter((r) => r.t >= ja && r.t <= jb), maxY = Math.max(...(base.length ? base : raw).map((r) => r.ys));
  const out = raw.map((r) => ({ t: r.t, a: (maxY - r.ys) * mpp * 100, x: r.x, y: r.y }));
  for (let i = 0; i < out.length; i++) { const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)]; out[i].v = b.t > a.t ? (b.a - a.a) / 100 / (b.t - a.t) : 0; }
  return out;
}

// ---------- a correção mais importante da série ----------
const DICA = {
  ritmo: (v, ok) => `Desça mais devagar: ${fmt(v, 1)} s na volta, alvo ${String(ok).replace('.', ',')}–2 s`,
  troncoFundo: (v, ok) => `Tronco inclina ${fmt(v)}° no fundo; mantenha até ${ok}°`,
  troncoTopo: (v, ok) => `Tronco inclina ${fmt(v)}° para trás no topo; mantenha até ${ok}°`,
  balanco: (v, ok) => `Tronco balança ${fmt(v)}° na repetição; segure em até ${ok}°`,
  linhaCorpo: (v, ok) => `Corpo sai da linha (${fmt(v)}°); mantenha a prancha em até ${ok}°`,
  quadrilPrimeiro: (v) => `Quadril sobe ${fmt(v, 1)}× mais rápido que o ombro; suba os dois juntos`,
  valgo: (v, ok) => `Joelho cai para dentro (${fmt(v)}°); alinhe com o pé, alvo até ${ok}°`,
  assimetria: (v, ok) => `Quadril desloca ${fmt(v)}% para um lado; alvo até ${ok}%`,
  encolher: (v) => `Ombro sobe na elevação (${fmt(v * 100)}% da distância orelha–ombro); deprima a escápula`,
  coxaFixa: (v, ok) => `Coxa se move ${fmt(v)}°; estabilize o quadril (alvo até ${ok}°)`,
  bracoFixo: (v, ok) => `Braço sai da posição ${fmt(v)}°; cotovelo junto ao tronco (alvo até ${ok}°)`,
};
const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pt-BR');
export function dicaPrincipal(reps, p) {
  const R = reps.filter((r) => r.checks && r.checks.length);
  if (!R.length) return null;
  let best = null;
  R[0].checks.forEach((c0, i) => {
    const vals = R.map((r) => r.checks[i]).filter((c) => c.lvl && c.v != null);
    const peso = vals.reduce((a, c) => a + (c.lvl === 'err' ? 3 : c.lvl === 'lim' ? 1 : 0), 0);
    if (!peso) return;
    const ruins = vals.filter((c) => c.lvl !== 'ok').map((c) => c.v).sort((a, b) => a - b), med = ruins[ruins.length >> 1];
    const lim = (p.checks.find((c) => c[0] === c0.id) || [])[1];
    if (!best || peso > best.peso) best = { id: c0.id, peso, nivel: vals.some((c) => c.lvl === 'err') ? 'err' : 'lim', texto: DICA[c0.id] ? DICA[c0.id](med, lim) : c0.nome, reps: vals.filter((c) => c.lvl !== 'ok').length, total: R.length };
  });
  return best || { id: 'ok', nivel: 'ok', texto: 'Boa série: todas as checagens dentro do alvo.', reps: 0, total: R.length };
}
