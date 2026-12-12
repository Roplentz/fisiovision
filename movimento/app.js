import { PRESETS, IDX, signal, newCounter, feed, finish, repChecks, nota, escala, velocidade, bilateral, detectView, testeTUG, testeUnipodal, testeMarcha, stats, fasesDetalhadas, deslocamento, dicaPrincipal, trunk, pt } from './core.js';
import { desenharPainel, rodape } from './painel.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ok = (x) => x != null && isFinite(x);
const f1 = (x, s = '') => (ok(x) ? (Math.round(x * 10) / 10).toLocaleString('pt-BR') + s : '–');
const f2 = (x, s = '') => (ok(x) ? (Math.round(x * 100) / 100).toLocaleString('pt-BR') + s : '–');
const f0 = (x, s = '') => (ok(x) ? Math.round(x) + s : '–');
const num = (id) => { const v = parseFloat($(id).value); return ok(v) ? v : null; };
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3';
const MODELS = { lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task' };
const CON = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32], [29, 31], [30, 32]];
const LADO = { L: 'esquerdo', R: 'direito' };
const vid = $('vid'), cv = $('cv'), ctx = cv.getContext('2d');
let modo = 'acad', vision = null, lm = null, lmKey = '', lastTs = 0, S = null, stream = null, camLoop = 0, renderT = 0, testT = 0;

const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const sessoes = () => ls.get('fvmov-sessoes-v1', []);
const perfis = () => ls.get('fvmov-perfis', {});
const preset = () => PRESETS.find((p) => p.id === $('ex').value) || PRESETS[0];
const isRep = (p) => !p.kind;
const status = (t) => { $('status').textContent = t || ''; };
const msg = (t) => { $('msg').textContent = t || ''; if (t) setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, 4500); };
const nomeAtual = () => $('nome').value.trim();

// ---------- configuração ----------
function fillEx() {
  const keep = $('ex').value, L = PRESETS.filter((p) => p.m === modo);
  const opt = (p) => `<option value="${p.id}">${esc(p.nome)}</option>`;
  $('ex').innerHTML = modo === 'clin'
    ? `<optgroup label="Amplitude e exercícios">${L.filter(isRep).map(opt).join('')}</optgroup><optgroup label="Testes funcionais">${L.filter((p) => !isRep(p)).map(opt).join('')}</optgroup>`
    : L.map(opt).join('');
  if (L.some((p) => p.id === keep)) $('ex').value = keep;
  showDica();
}
function showDica() {
  const p = preset();
  const que = p.kind ? 'teste cronometrado' : p.sig === 'hipH' ? 'altura do quadril e alinhamento dos joelhos' : `ângulo do ${p.alvo}`;
  $('dica').innerHTML = `<b>${esc(p.nome)}</b> · ${esc(que)}${p.ref ? ` · referência ${p.ref}°` : ''}. ${esc(p.dica)}`;
  $('side').disabled = !!p.kind || p.sig === 'hipH';
}
function setModo(m) {
  modo = m; document.body.dataset.modo = m;
  $('mAcad').setAttribute('aria-selected', m === 'acad'); $('mClin').setAttribute('aria-selected', m === 'clin');
  ls.set('fvmov-modo', m); fillEx(); recompute();
}
$('mAcad').onclick = () => setModo('acad'); $('mClin').onclick = () => setModo('clin');
$('ex').onchange = () => { showDica(); recompute(); };
['side', 'oSens'].forEach((id) => { $(id).onchange = () => recompute(); });
$('dAlt').onchange = () => { const n = nomeAtual(); if (n) { const P = perfis(); P[n] = { ...(P[n] || {}), altura: num('dAlt') }; ls.set('fvmov-perfis', P); } recompute(); };
$('dMeta').onchange = () => { if (S && S.done) render(true); };
$('nome').onchange = () => { ls.set('fvmov-nome', nomeAtual()); const pr = perfis()[nomeAtual()]; if (pr && pr.altura) $('dAlt').value = pr.altura; rxBanner(); evoFill(); };
$('nome').value = ls.get('fvmov-nome', '') || '';
{ const pr = perfis()[nomeAtual()]; if (pr && pr.altura) $('dAlt').value = pr.altura; }

// ---------- modelo ----------
async function getLM() {
  const key = $('oModel').value; if (lm && lmKey === key) return lm;
  status('Carregando o modelo de pose… (primeira vez demora alguns segundos)');
  const { FilesetResolver, PoseLandmarker } = await import(MP + '/vision_bundle.mjs');
  vision ??= await FilesetResolver.forVisionTasks(MP + '/wasm');
  if (lm) lm.close();
  const mk = (d) => PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: MODELS[key], delegate: d }, runningMode: 'VIDEO', numPoses: 1 });
  try { lm = await mk('GPU'); } catch { lm = await mk('CPU'); }
  lmKey = key; status(''); return lm;
}

// ---------- sessão ----------
function newSession(src) {
  const W = vid.videoWidth, H = vid.videoHeight; cv.width = W; cv.height = H;
  $('stage').style.aspectRatio = `${W}/${H}`; $('empty').hidden = true; $('hud').hidden = false;
  S = { src, W, H, frames: [], n: 0, good: 0, vis: { L: 0, R: 0 }, base: lastTs + 50, lastMs: -1, done: false, sel: null };
  build(); ['bSave', 'bPdf', 'bCsv', 'bCopy', 'bVid'].forEach((b) => { $(b).disabled = true; }); $('bReplay').hidden = true;
  $('tec').innerHTML = '<p class="none">As checagens aparecem ao fim da análise.</p>'; $('sim').innerHTML = ''; $('cueR').hidden = true; $('repc').innerHTML = ''; $('repd').innerHTML = '';
}
function pickSide() { const s = $('side').value; if (s !== 'auto') return s; return S.vis.L >= S.vis.R ? 'L' : 'R'; }
function build() { S.p = preset(); S.c = isRep(S.p) ? newCounter(S.p, +$('oSens').value) : null; S.series = []; S.ema = null; S.sigSt = {}; S.sideUsed = pickSide(); S.test = null; S.ref0 = null; S.barMaxY = null; S.desl = null; S.dica = null; S.mppLive = null; }
function step(f) {
  if (!isRep(S.p)) return null;
  if (S.n <= 12 && $('side').value === 'auto') S.sideUsed = pickSide();
  const e = signal(f, S.p, S.sideUsed, S.W, S.H, S.sigSt); if (!e) return null;
  S.ema = S.ema == null ? e.a : S.ema * 0.5 + e.a * 0.5; S.series.push({ t: f.t, a: S.ema }); feed(S.c, S.ema, f.t); return e;
}
function analisar() { // cálculos completos depois do fim (ou ao trocar exercício)
  const p = S.p, alt = num('dAlt');
  S.view = detectView(S.frames, S.W, S.H);
  S.mpp = escala(S.frames, S.W, S.H, alt);
  if (isRep(p)) {
    finish(S.c);
    { // descarta movimentos incompletos (início/fim do vídeo) ou fora do padrão da série
      const all = S.c.reps, roms = all.map((r) => r.rom).sort((a, b) => a - b), med = roms[roms.length >> 1] || 0;
      const val = all.filter((r) => r.d >= 0.6 && (all.length < 3 || (r.rom >= 0.6 * med && r.rom <= 1.35 * med)));
      S.descartadas = all.length - val.length; val.forEach((r, i) => { r.n = i + 1; }); S.c.reps = val; S.c.count = val.length;
    }
    for (const r of S.c.reps) {
      fasesDetalhadas(r, S.series);
      r.checks = repChecks(r, S.frames, p, S.sideUsed, S.W, S.H); r.nota = nota(r.checks);
      r.vel = velocidade(r, S.series, S.frames, p, S.sideUsed, S.W, S.H, p.m === 'acad' ? S.mpp : null);
    }
    const R = S.c.reps, pk = (r) => (r.vel ? (ok(r.vel.mPico) ? r.vel.mPico : r.vel.angPico) : null), p1 = R.length ? pk(R[0]) : null;
    for (const r of R) r.vsRep1 = ok(pk(r)) && p1 ? (pk(r) / p1 - 1) * 100 : null;
    S.desl = p.m === 'acad' ? deslocamento(S.frames, p, S.sideUsed, S.W, S.H, S.mpp, R.length ? R[0].t0 - 0.3 : -Infinity, R.length ? R[R.length - 1].t2 + 0.3 : Infinity) : null;
    if (S.desl && R.length) { const a = R[0].t0 - 1, b = R[R.length - 1].t2 + 1; S.desl = S.desl.filter((x) => x.t >= a && x.t <= b); if (S.desl.length < 3) S.desl = null; }
    if (S.desl) for (const r of R) { const w = S.desl.filter((x) => x.t >= r.t0 && x.t <= r.t2).map((x) => x.a); r.curso = w.length ? Math.max(...w) - Math.min(...w) : null; }
    S.dica = dicaPrincipal(R, p);
    S.bil = (p.bilat || S.view === 'front') && p.j ? bilateral(S.frames, p, S.W, S.H, R) : null;
    if (S.sel == null || S.sel >= R.length) S.sel = R.length - 1;
  } else {
    S.test = p.kind === 'tug' ? testeTUG(S.frames, S.W, S.H) : p.kind === 'unip' ? testeUnipodal(S.frames, S.W, S.H) : testeMarcha(S.frames, S.W, S.H, S.mpp);
    S.series = (S.test && S.test.serie) || [];
  }
}
function recompute() {
  if (!S || !S.done || !S.frames.length) return;
  build(); for (const f of S.frames) { const e = step(f); if (!S.ref0 && e) S.ref0 = refDe(f); } analisar();
  render(true); hud(); drawFrame(S.frames[S.frames.length - 1]); statusFinal(); msg('Recalculado.');
}
function process(ms) {
  const r = lm.detectForVideo(vid, S.base + ms); lastTs = S.base + ms; S.n++;
  const L = r.landmarks && r.landmarks[0];
  if (!L) { drawFrame(null); return; }
  const p = new Float32Array(99); L.forEach((q, i) => { p[i * 3] = q.x; p[i * 3 + 1] = q.y; p[i * 3 + 2] = q.visibility ?? 1; });
  const keys = S.p.j || ['shoulder', 'hip', 'knee'];
  for (const s of ['L', 'R']) S.vis[s] += keys.reduce((x, k) => x + p[IDX[s][k] * 3 + 2], 0);
  const f = { t: ms / 1000, p }; S.frames.push(f); S.good++;
  const e = step(f);
  if (!S.ref0 && e) S.ref0 = refDe(f);
  if (S.frames.length % 30 === 5 && num('dAlt')) S.mppLive = escala(S.frames, S.W, S.H, num('dAlt'));
  S.cursorT = f.t;
  drawFrame(f, e, S.frames.length - 1);
  const now = performance.now();
  if (!isRep(S.p) && now - testT > 600) { testT = now; liveTest(); }
  hud(f);
  if (now - renderT > 350) { renderT = now; render(false); }
}
function refDe(f) { return { tr: trunk(f, S.W, S.H), hip: pt(f, 'mid', 'hip', S.W, S.H), ank: pt(f, 'mid', 'ankle', S.W, S.H) }; }
const barKey = (p) => (p.bar === 'sh' ? 'shoulder' : 'wrist');
const barPt = (f, p) => pt(f, p.bar === 'wr' ? 'mid' : S.sideUsed, barKey(p), S.W, S.H);
// fase atual a partir dos tempos das repetições (revisão) ou do estado do contador (ao vivo)
function faseEm(t) {
  const p = S.p; if (!isRep(p)) return null;
  const r = S.c.reps.find((x) => x.leave != null && t >= x.t0 && t <= x.t2);
  if (r) return t < r.leave ? 'Início' : t < r.h0 ? p.fases[0] : t < r.h1 ? 'Pausa' : t < r.arrive ? p.fases[1] : 'Início';
  const P = S.c.pend; if (!P || S.ema == null) return 'Início';
  const D = S.series, n = D.length, v = n > 3 ? (D[n - 1].a - D[n - 4].a) / ((D[n - 1].t - D[n - 4].t) || 1) : 0;
  const longe = Math.abs(S.ema - P.r0.v) > S.c.H;
  if (longe && Math.abs(v) < 15) return 'Pausa';
  if (P.w && !P.rep) return p.fases[1];
  return longe ? p.fases[0] : 'Início';
}
function velAgora(f, idx) { // m/s da barra (+ subindo) ou °/s
  const p = S.p, mpp = S.mpp || S.mppLive, fr = S.frames, i = idx ?? fr.length - 1, j = Math.max(0, i - 3);
  if (mpp && p.bar && fr[j] && fr[i] && fr[i].t > fr[j].t) { const a = barPt(fr[j], p), b = barPt(fr[i], p); if (a[2] >= 0.5 && b[2] >= 0.5) return { v: (a[1] - b[1]) * mpp / (fr[i].t - fr[j].t), un: 'm/s' }; }
  const D = S.series.filter((x) => x.t <= f.t), n = D.length;
  if (n > 3) { const hi = p.rest === 'lo'; const v = (D[n - 1].a - D[n - 4].a) / ((D[n - 1].t - D[n - 4].t) || 1); return { v: hi ? v : -v, un: '°/s' }; }
  return { v: null, un: '°/s' };
}
function liveItens(f, idx) {
  const p = S.p; if (!isRep(p) || !f) return [];
  const u = p.unit || '°', mpp = S.mpp || S.mppLive, R0 = S.ref0, out = [];
  const D = S.series.filter((x) => x.t <= f.t), a = D.length ? D[D.length - 1].a : null;
  out.push({ n: 1, nome: p.sig === 'hipH' ? 'Altura do quadril' : `Ângulo do ${p.alvo}`, val: ok(a) ? Math.round(a) + u : '–', cor: '#27c0c9' });
  const tr = trunk(f, S.W, S.H);
  out.push({ n: 2, nome: 'Tronco vs início', val: ok(tr) && R0 && ok(R0.tr) ? (tr - R0.tr > 0 ? '+' : '') + Math.round(tr - R0.tr) + '°' : '–', cor: '#f0a500' });
  const h = pt(f, 'mid', 'hip', S.W, S.H);
  out.push({ n: 3, nome: 'Quadril deslocou', val: R0 && mpp && h[2] >= 0.5 ? f1(Math.hypot(h[0] - R0.hip[0], h[1] - R0.hip[1]) * mpp * 100, ' cm') : '–', cor: '#27c0c9' });
  if (p.bar) {
    let val = '–';
    if (S.desl) { const d = S.desl.filter((x) => x.t <= f.t).pop(); if (d) val = f1(d.a, ' cm'); }
    else if (mpp) { const q = barPt(f, p); if (q[2] >= 0.5) { S.barMaxY = Math.max(S.barMaxY ?? q[1], q[1]); val = f1((S.barMaxY - q[1]) * mpp * 100, ' cm'); } }
    out.push({ n: 4, nome: p.bar === 'sh' ? 'Ombros acima do ponto mais baixo' : 'Barra acima do ponto mais baixo', val, cor: '#b3a6ff' });
  }
  return out;
}
function liveTest() {
  const p = S.p; let t = null;
  try { t = p.kind === 'tug' ? testeTUG(S.frames, S.W, S.H) : p.kind === 'unip' ? testeUnipodal(S.frames, S.W, S.H) : testeMarcha(S.frames, S.W, S.H, null); } catch { t = null; }
  S.live = t;
}
function hud(f, idx) {
  const p = S.p;
  if (!isRep(p)) {
    $('phases').hidden = true; $('live').hidden = true;
    const t = S.done ? S.test : S.live, last = S.frames.length ? S.frames[S.frames.length - 1].t : 0;
    if (p.kind === 'marcha') { $('hRep').textContent = t && t.passos != null ? t.passos : 0; $('hRepL').textContent = 'passos'; $('hAng').textContent = t && ok(t.cadencia) ? f0(t.cadencia) : '–'; $('hFase').textContent = 'passos/min'; }
    else {
      const v = t && ok(t.tempo) ? t.tempo : t && ok(t.ini) ? last - t.ini : null;
      $('hRep').textContent = v == null ? '0,0' : f1(v); $('hRepL').textContent = 'segundos';
      $('hAng').textContent = p.kind === 'unip' ? (t && t.apoio ? LADO[t.apoio] : '–') : '–';
      $('hFase').textContent = p.kind === 'unip' ? 'perna de apoio' : t && ok(t.tempo) ? 'concluído' : t && ok(t.ini) ? 'em andamento' : 'aguardando levantar';
    }
    return;
  }
  f ??= S.frames[S.frames.length - 1];
  const c = S.c, u = p.unit || '°', t = f ? f.t : 0, fase = faseEm(t);
  $('hRepL').textContent = 'repetições'; $('hRep').textContent = S.replay ? c.reps.filter((r) => r.t2 <= t).length : c.count;
  $('hAng').textContent = S.ema == null ? '–' : Math.round(S.ema) + u; $('hFase').textContent = fase || '';
  $('phases').hidden = false; $('live').hidden = false;
  const fs = ['Início', p.fases[0], 'Pausa', p.fases[1]];
  $('phases').innerHTML = fs.map((x) => `<span class="${x === fase ? 'on' : ''}">${esc(x)}</span>`).join('');
  const it = liveItens(f, idx), va = f ? velAgora(f, idx) : { v: null, un: '' };
  $('live').innerHTML = `<div class="vnow"><b>${ok(va.v) ? (va.un === 'm/s' ? f2(Math.abs(va.v)) : f0(Math.abs(va.v))) : '–'}</b><span>${esc(va.un)}<br>${ok(va.v) && Math.abs(va.v) > (va.un === 'm/s' ? 0.03 : 5) ? (va.un === 'm/s' ? (va.v > 0 ? '▲ subindo' : '▼ descendo') : (va.v > 0 ? '→ ' + p.fases[0].toLowerCase() : '← ' + p.fases[1].toLowerCase())) : 'parado'}</span></div>` +
    it.map((x) => `<div class="li"><i style="background:${x.cor}">${x.n}</i><span>${esc(x.nome)}</span><b>${esc(x.val)}</b></div>`).join('');
  playhead(t);
}
// ---------- desenho ----------
function drawFrame(f, e, idx) {
  ctx.clearRect(0, 0, cv.width, cv.height); if (!f) return;
  const W = S.W, H = S.H, u = Math.max(W, H) / 500, P = (i) => [f.p[i * 3] * W, f.p[i * 3 + 1] * H], p = S.p;
  // linha de referência fixa (posição inicial)
  if (isRep(p) && S.ref0) {
    ctx.save(); ctx.setLineDash([3 * u, 5 * u]); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.6 * u; ctx.font = `600 ${Math.round(11 * u)}px Inter,sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.9)';
    if (['remada', 'flexb', 'terra'].includes(p.id)) { const y = S.ref0.hip[1]; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.fillText('linha do quadril', 6 * u, y - 5 * u); }
    else if (S.ref0.ank[2] >= 0.5 || S.ref0.hip[2] >= 0.5) { const x = S.ref0.ank[2] >= 0.5 ? S.ref0.ank[0] : S.ref0.hip[0]; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); ctx.fillText('linha central', x + 5 * u, H - 8 * u); }
    ctx.restore();
  }
  ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.2 * u;
  for (const [a, b] of CON) { if (f.p[a * 3 + 2] < 0.3 || f.p[b * 3 + 2] < 0.3) continue; ctx.beginPath(); ctx.moveTo(...P(a)); ctx.lineTo(...P(b)); ctx.stroke(); }
  ctx.fillStyle = '#fff'; for (let i = 11; i < 33; i++) { if (f.p[i * 3 + 2] < 0.3) continue; const [x, y] = P(i); ctx.beginPath(); ctx.arc(x, y, 2.6 * u, 0, 7); ctx.fill(); }
  if (!isRep(p)) return;
  // trajetória da barra no último 1,5 s, cor pela direção
  if (p.bar) {
    const fr = S.frames, i1 = idx ?? fr.length - 1; let prev = null;
    for (let i = Math.max(0, i1 - 45); i <= i1 && i < fr.length; i++) {
      const q = barPt(fr[i], p); if (q[2] < 0.5) { prev = null; continue; }
      if (prev) { ctx.strokeStyle = q[1] < prev[1] ? 'rgba(39,192,201,.95)' : 'rgba(179,166,255,.95)'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
      prev = q;
    }
  }
  e ??= signal(f, p, S.sideUsed, S.W, S.H, { legMax: S.sigSt.legMax }); if (!e) return;
  const [a, b, c] = e.pts;
  ctx.strokeStyle = '#27c0c9'; ctx.lineWidth = 6 * u; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
  if (p.sig !== 'hipH') {
    const a1 = Math.atan2(a[1] - b[1], a[0] - b[0]), a2 = Math.atan2(c[1] - b[1], c[0] - b[0]); let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    ctx.strokeStyle = '#f0a500'; ctx.lineWidth = 3.5 * u; ctx.beginPath(); ctx.arc(b[0], b[1], 22 * u, a1, a1 + d, d < 0); ctx.stroke();
  } else {
    ctx.lineWidth = 4 * u; ctx.strokeStyle = '#f0a500';
    for (const s of ['L', 'R']) { const h = P(IDX[s].hip), k = P(IDX[s].knee), an = P(IDX[s].ankle); ctx.beginPath(); ctx.moveTo(...h); ctx.lineTo(...k); ctx.lineTo(...an); ctx.stroke(); }
  }
  // marcadores numerados (mesma numeração da lista "Ao vivo")
  const mk = (q, n, cor) => { if (!q || q[2] < 0.5) return; const r = 10 * u; ctx.fillStyle = cor; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#0c1416'; ctx.stroke(); ctx.fillStyle = '#0c1416'; ctx.font = `800 ${Math.round(12 * u)}px Inter,sans-serif`; ctx.textAlign = 'center'; ctx.fillText(String(n), q[0], q[1] + 4.2 * u); ctx.textAlign = 'left'; };
  const sh = pt(f, 'mid', 'shoulder', W, H), hp = pt(f, 'mid', 'hip', W, H), off = (q, dx, dy) => [q[0] + dx * u, q[1] + dy * u, q[2]];
  mk(off(b, -26, -26), 1, '#27c0c9');
  if (sh[2] >= 0.5 && hp[2] >= 0.5) mk([(sh[0] + hp[0]) / 2, (sh[1] + hp[1]) / 2, 1], 2, '#f0a500');
  mk(off(hp, 18, 18), 3, '#27c0c9');
  if (p.bar) mk(off(barPt(f, p), 18, 0), 4, '#b3a6ff');
  const txt = Math.round(S.ema ?? e.a) + (p.unit || '°'); ctx.font = `700 ${Math.round(17 * u)}px Inter,sans-serif`; const tw = ctx.measureText(txt).width;
  let bx = b[0] + 18 * u, by = b[1] - 16 * u; if (bx + tw + 16 * u > W) bx = b[0] - tw - 34 * u; bx = Math.max(4, bx); by = Math.max(4, Math.min(H - 30 * u, by));
  ctx.fillStyle = '#009DA6'; ctx.beginPath(); ctx.roundRect(bx, by, tw + 16 * u, 28 * u, 8 * u); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(txt, bx + 8 * u, by + 20 * u);
}
// ---------- fontes de vídeo ----------
function rvfc(cb) { if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback((n, m) => cb(m.mediaTime * 1000)); else requestAnimationFrame(() => cb(vid.currentTime * 1000)); }
function seek(t) {
  return new Promise((res) => {
    let done = false; const fim = () => { if (done) return; done = true; vid.removeEventListener('seeked', fim); requestAnimationFrame(() => res()); };
    vid.addEventListener('seeked', fim); setTimeout(fim, 2000); vid.currentTime = t;
  });
}
async function analyze(file) {
  if (!file) return; stopCam(); if (S && S.run) S.run.stop = true;
  try {
    vid.srcObject = null; vid.src = URL.createObjectURL(file); vid.muted = true; vid.pause();
    await new Promise((res, rej) => { vid.onloadeddata = res; vid.onerror = () => rej(new Error('formato de vídeo não suportado')); });
    await getLM(); newSession('video');
    const fps = +$('oFps').value, dur = vid.duration;
    if (!isFinite(dur) || dur <= 0) throw new Error('duração do vídeo desconhecida');
    const run = (S.run = { stop: false }), tot = Math.floor(dur * fps); $('bStop').hidden = false;
    for (let i = 0; i <= tot; i++) {
      const t = Math.min(i / fps, dur - 0.02); if (run.stop) break;
      await seek(t); if (run.stop || S.run !== run) break;
      if (t * 1000 > S.lastMs) { S.lastMs = t * 1000; process(t * 1000); }
      if (i % 6 === 0) status(`Analisando quadro ${i + 1} de ${tot + 1}…`);
    }
    if (S.run === run) end();
  } catch (err) { status('Não consegui analisar este vídeo: ' + err.message); }
}
async function startCam() {
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: $('oCam').value, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
  catch (err) { status(`A câmera não abriu aqui (${err.name}). Use "Gravar vídeo": o celular grava e o app analisa em seguida.`); return; }
  try {
    vid.src = ''; vid.srcObject = stream; await vid.play(); await getLM(); newSession('cam'); S.t0 = performance.now(); $('bStop').hidden = false; $('bCam').hidden = true;
    const tick = () => { if (!S || S.done) return; const ms = performance.now() - S.t0; if (vid.readyState >= 2 && ms > S.lastMs) { S.lastMs = ms; process(ms); } camLoop = requestAnimationFrame(tick); }; tick();
  } catch (err) { status('Falha ao iniciar a análise ao vivo: ' + err.message); stopCam(); }
}
function stopCam() { cancelAnimationFrame(camLoop); if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } $('bCam').hidden = false; }
function end() {
  if (!S || S.done) return; S.done = true; vid.pause(); stopCam(); $('bStop').hidden = true;
  analisar();
  if (S.src === 'video') $('bReplay').hidden = false;
  render(true); hud(); ['bSave', 'bPdf', 'bCsv', 'bCopy'].forEach((b) => { $(b).disabled = !S.frames.length; });
  $('bVid').disabled = !(S.src === 'video' && S.frames.length && window.MediaRecorder && isRep(S.p));
  if (S.src === 'video' && isRep(S.p) && S.c.reps.length) { const r = S.c.reps[S.sel ?? S.c.reps.length - 1]; seek(r.tw).then(() => { if (!S.replay) mostrarEm(r.tw); }); }
  statusFinal();
}
function statusFinal() {
  const tr = S.n ? S.good / S.n * 100 : 0, p = S.p, avisos = [];
  if (tr < 90) avisos.push(`pose encontrada em ${Math.round(tr)}% dos quadros — melhore luz e enquadramento`);
  if (p.view !== 'any' && S.view && S.view !== p.view) avisos.push(`a câmera parece estar ${S.view === 'front' ? 'de frente' : S.view === 'lat' ? 'de lado' : 'na diagonal'}; este item pede vista ${p.view === 'front' ? 'de frente' : 'de lado'}`);
  const r = isRep(p) ? `${S.c.count} ${S.c.count === 1 ? 'repetição' : 'repetições'}${S.descartadas ? ` (${S.descartadas} movimento${S.descartadas > 1 ? 's' : ''} incompleto${S.descartadas > 1 ? 's' : ''} descartado${S.descartadas > 1 ? 's' : ''})` : ''}.` : S.test && S.test.erro ? S.test.erro : 'teste analisado.';
  status('Concluído: ' + r + (avisos.length ? ' Atenção: ' + avisos.join('; ') + '.' : ''));
}
$('bStop').onclick = () => { if (S && S.run && !S.done) S.run.stop = true; else end(); }; $('bCam').onclick = startCam;
$('fRec').onchange = (e) => analyze(e.target.files[0]); $('fPick').onchange = (e) => analyze(e.target.files[0]);
function findIdx(t) { const fr = S.frames; let lo = 0, hi = fr.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fr[m].t <= t) lo = m; else hi = m - 1; } return lo; }
function mostrarEm(t) { // desenha o quadro analisado mais próximo de t e atualiza o painel
  const i = findIdx(t), f = S.frames[i], pt2 = S.series.filter((x) => x.t <= t).pop();
  if (isRep(S.p)) S.ema = pt2 ? pt2.a : null; S.cursorT = t;
  drawFrame(f, null, i); hud(f, i);
}
$('bReplay').onclick = () => {
  if (!S || !S.frames.length) return; S.replay = true; vid.currentTime = 0; vid.playbackRate = 1; status('');
  const loop = (ms) => { if (!S.replay) return; mostrarEm(ms / 1000); if (!vid.ended) rvfc(loop); };
  vid.onended = () => { S.replay = false; }; rvfc(loop); vid.play();
};

// ---------- resultados ----------
const K = (v, l, c = '') => `<div class="kpi ${c}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
function kpis() {
  const p = S.p, s = S.st, meta = num('dMeta'), out = [];
  if (!isRep(p)) {
    const t = S.test || S.live || {};
    if (p.kind === 'tug') { out.push(K(f1(t.tempo, ' s'), 'tempo do TUG', ok(t.tempo) ? (t.tempo >= 13.5 ? 'warn' : 'hi') : ''), K(f1(t.levantar, ' s'), 'para levantar'), K(ok(t.tempo) ? (t.tempo >= 13.5 ? 'acima' : 'abaixo') : '–', 'de 13,5 s (risco de queda)')); }
    else if (p.kind === 'unip') { out.push(K(f1(t.tempo, ' s'), 'em apoio unipodal', 'hi'), K(t.apoio ? LADO[t.apoio] : '–', 'perna de apoio'), K(f1(t.oscilacao, '%'), 'oscilação do quadril (DP, % da perna)'), K(f0(t.tronco, '°'), 'variação do tronco')); }
    else { out.push(K(f0(t.passos), 'passos detectados', 'hi'), K(f0(t.cadencia), 'cadência (passos/min)'), K(f2(t.passo, ' m'), 'comprimento do passo'), K(f2(t.velocidade, ' m/s'), 'velocidade da marcha'), K(f0(t.varPasso, '%'), 'variação do tempo de passo')); }
    $('kpis').innerHTML = out.join(''); return;
  }
  const u = p.unit || '°', lab = p.rest === 'lo' ? 'maior' : 'menor';
  out.push(K(f0(s.n), s.n === 1 ? 'repetição' : 'repetições', 'hi'));
  if (p.sts) out.push(K(f1(s.t5, ' s'), 'tempo para 5 repetições', 'hi'));
  out.push(K(f1(s.dur, ' s'), 'duração média'), ok(s.ida) ? K(`${f1(s.ida)} · ${f1(s.pausa)} · ${f1(s.volta)}`, `${p.fases[0].toLowerCase()} · pausa · ${p.fases[1].toLowerCase()} (s)`) : K(`${f1(s.f1)} / ${f1(s.f2)} s`, `${p.fases[0].toLowerCase()} / ${p.fases[1].toLowerCase()}`));
  out.push(K(f0(s.rom, u), 'amplitude média'), K(f0(s.peak, u), p.ref ? `pico de ADM (ref. ${p.ref}°)` : `${lab} valor`));
  if (p.ref) out.push(K(f0(s.pRef, '%'), 'da referência AAOS', ok(s.pRef) && s.pRef < 80 ? 'warn' : 'hi'));
  if (meta && ok(s.peak)) { const falta = p.rest === 'lo' ? meta - s.peak : s.peak - meta; out.push(K(falta <= 0 ? 'atingida' : f0(falta, u), falta <= 0 ? `meta de ${meta}${u}` : `faltam para a meta de ${meta}${u}`, falta <= 0 ? 'hi' : 'lim')); }
  if (ok(s.nota)) out.push(K(f0(s.nota), 'nota técnica média (indicativa)', s.nota >= 85 ? 'hi' : s.nota >= 65 ? 'lim' : 'warn'));
  if (ok(s.vMed)) out.push(K(f2(s.vMed, ' m/s'), 'velocidade média concêntrica'));
  else if (ok(s.angMed)) out.push(K(f0(s.angMed, u + '/s'), 'velocidade angular concêntrica'));
  if (ok(s.vPerda)) out.push(K(f0(s.vPerda, '%'), 'perda de velocidade na série', s.vPerda > 30 ? 'warn' : s.vPerda > 20 ? 'lim' : ''));
  const carga = num('dCarga'); if (p.m === 'acad' && carga && s.n) out.push(K(f0(carga * s.n, ' kg'), 'volume (carga × reps)'));
  if (!p.ref && !p.sts && ok(s.dDur)) out.push(K((s.dDur > 0 ? '+' : '') + f0(s.dDur, '%'), 'duração última vs 1ª rep', s.dDur > 20 ? 'warn' : ''));
  $('kpis').innerHTML = out.join('');
}
function simetria() {
  const p = S.p, b = S.bil, el = $('sim');
  const bar = (l, v, ref) => `<div class="lsi"><span>${l}</span><span class="b"><i style="width:${Math.max(2, Math.min(100, v / ref * 100))}%"></i></span><b>${f0(v, p.unit || '°')}</b></div>`;
  if (b) { const ref = Math.max(b.romL, b.romR) || 1; el.innerHTML = `<b>Simetria no mesmo vídeo: índice ${f0(b.lsi, '%')}</b>${bar('Esquerdo', b.romL, ref)}${bar('Direito', b.romR, ref)}<span class="track" style="margin:0">Amplitude média por lado. Índice abaixo de 90% merece atenção; lado menor: ${LADO[b.menor]}.</span>`; return; }
  if (!isRep(p) || !S.st || !ok(S.st.peak) || !nomeAtual()) { el.innerHTML = ''; return; }
  const outro = S.sideUsed === 'L' ? 'R' : 'L', prev = sessoes().filter((r) => r.nome === nomeAtual() && r.ex === p.id && r.lado === outro).pop();
  if (!prev || !ok(prev.rom) || !S.st.rom) { el.innerHTML = ''; return; }
  const a = S.st.rom, c = prev.rom, ref = Math.max(a, c), lsi = Math.min(a, c) / ref * 100;
  el.innerHTML = `<b>Simetria com o lado ${LADO[outro]} (sessão de ${esc(new Date(prev.quando).toLocaleDateString('pt-BR'))}): índice ${f0(lsi, '%')}</b>${bar(LADO[S.sideUsed][0].toUpperCase() + LADO[S.sideUsed].slice(1), a, ref)}${bar(LADO[outro][0].toUpperCase() + LADO[outro].slice(1), c, ref)}`;
}
function tecnica() {
  const p = S.p, el = $('tec');
  $('tecW').hidden = !isRep(p) || !(p.checks || []).length;
  if ($('tecW').hidden) return;
  const R = S.c.reps.filter((r) => r.checks);
  if (!R.length) { el.innerHTML = `<p class="none">${S.done ? 'Sem repetições completas para checar.' : 'As checagens aparecem ao fim da análise.'}</p>`; return; }
  const FMT = { '°': (v) => f0(v, '°'), 's': (v) => f1(v, ' s'), '%': (v) => f0(v, '%'), '×': (v) => f2(v, '×') };
  const DIC = { troncoFundo: 'Tronco muito à frente no fundo: reforce quadril para trás e peito aberto.', troncoTopo: 'Inclinação para trás no topo: contraia abdome e glúteos.', balanco: 'O tronco balança para ajudar o movimento: reduza a carga ou apoie as costas.', linhaCorpo: 'Quadril cede ou sobe: mantenha prancha firme.', quadrilPrimeiro: 'Quadril sobe antes do ombro: empurre o chão mantendo o ângulo do tronco.', valgo: 'Joelho cai para dentro: alinhe joelho com o 2º dedo do pé.', assimetria: 'Quadril desloca para um lado: verifique dor ou força assimétrica.', encolher: 'Ombro sobe durante a elevação: deprima a escápula.', coxaFixa: 'A coxa se move junto: estabilize o quadril.', bracoFixo: 'O braço sai da posição: mantenha o cotovelo junto ao tronco.', ritmo: 'Descida rápida: controle a fase excêntrica em 1,5–2 s.' };
  el.innerHTML = R[0].checks.map((c0, i) => {
    const vals = R.map((r) => r.checks[i]), cnt = { ok: 0, lim: 0, err: 0 }; vals.forEach((c) => { if (c.lvl) cnt[c.lvl]++; });
    const pior = cnt.err ? 'err' : cnt.lim ? 'lim' : 'ok';
    return `<div class="tc"><h3><b class="${pior}">${esc(c0.nome)}</b><span>alvo ${esc(c0.alvo)}</span></h3><div class="chips">${vals.map((c, k) => `<span class="chip ${c.lvl || ''}">${R[k].n}: ${c.v == null ? '–' : FMT[c.un](c.v)}</span>`).join('')}</div>${pior !== 'ok' ? `<p>${esc(DIC[c0.id] || '')}</p>` : ''}</div>`;
  }).join('');
}
function table() {
  const p = S.p; $('tabWrap').hidden = !isRep(p); if (!isRep(p)) return;
  const R = S.c.reps, u = p.unit || '°'; if (!R.length) { $('tabw').innerHTML = '<p class="none">Nenhuma repetição completa detectada ainda.</p>'; return; }
  const temM = R.some((r) => r.vel && ok(r.vel.mMed)), temV = R.some((r) => r.vel), temN = R.some((r) => ok(r.nota)), temP = R.some((r) => ok(r.pausa));
  $('tabw').innerHTML = `<table class="stack"><thead><tr><th>Rep</th><th>Duração</th><th>${esc(p.fases[0])}</th>${temP ? '<th>Pausa</th>' : ''}<th>${esc(p.fases[1])}</th><th>Amplitude</th><th>${p.rest === 'lo' ? 'Pico' : 'Mínimo'}</th>${p.ref ? '<th>% ref.</th>' : ''}${temV ? `<th>${temM ? 'Veloc. (m/s)' : `Veloc. (${u}/s)`}</th>` : ''}${temN ? '<th>Nota</th>' : ''}</tr></thead><tbody>` +
    R.map((r) => `<tr><td>${r.n}${r.prov ? ' …' : ''}</td><td>${f1(r.d, ' s')}</td><td>${f1(r.ida ?? r.f1, ' s')}</td>${temP ? `<td>${f1(r.pausa, ' s')}</td>` : ''}<td>${f1(r.volta ?? r.f2, ' s')}</td><td>${f0(r.rom, u)}</td><td>${f0(r.work, u)}</td>${p.ref ? `<td>${f0(r.work / p.ref * 100, '%')}</td>` : ''}${temV ? `<td>${r.vel ? (temM ? f2(r.vel.mMed) : f0(r.vel.angMed)) : '–'}</td>` : ''}${temN ? `<td>${f0(r.nota)}</td>` : ''}</tr>`).join('') + '</tbody></table>';
}
const NIV = { ok: 'dentro do alvo', lim: 'atenção', err: 'corrigir' };
function dicaBox() {
  const el = $('cueR'), d = isRep(S.p) ? S.dica : null;
  if (!d) { el.hidden = true; return; }
  el.hidden = false; el.className = 'cue ' + d.nivel;
  el.innerHTML = `<b>${d.nivel === 'ok' ? '✓' : '!'} ${esc(d.texto)}</b>${d.nivel !== 'ok' ? `<span>Aparece em ${d.reps} de ${d.total} repetições. É a correção que mais pesa na nota.</span>` : ''}`;
}
function repCards() {
  const p = S.p, el = $('repc'); $('repW').hidden = !isRep(p); if (!isRep(p)) return;
  const R = S.c.reps; if (!R.length) { el.innerHTML = ''; $('repd').innerHTML = ''; return; }
  const sel = S.sel ?? R.length - 1;
  el.innerHTML = R.map((r, i) => `<button class="rc${i === sel ? ' on' : ''}" data-i="${i}" aria-pressed="${i === sel}"><span>rep ${r.n}</span><b>${ok(r.nota) ? f0(r.nota) : f0(r.rom, p.unit || '°')}</b><i>${(r.checks || []).map((c) => `<em class="${c.lvl || 'na'}" title="${esc(c.nome)}: ${esc(NIV[c.lvl] || 'sem medida')}"></em>`).join('')}</i></button>`).join('');
  repDet();
}
$('repc').onclick = (e) => { const b = e.target.closest('.rc'); if (!b || !S) return; S.sel = +b.dataset.i; repCards(); const r = S.c.reps[S.sel]; if (r && S.done && S.src === 'video' && !S.replay) { vid.currentTime = r.t0; mostrarEm(r.t0); } };
function repDet() {
  const p = S.p, R = S.c.reps, r = R[S.sel ?? R.length - 1]; if (!r) { $('repd').innerHTML = ''; return; }
  const u = p.unit || '°', m = r.vel && ok(r.vel.mMed), N = (v, l) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`;
  const nums = [N(f1(r.ida ?? r.f1, ' s'), p.fases[0]), N(f1(r.pausa, ' s'), 'Pausa no pico'), N(f1(r.volta ?? r.f2, ' s'), p.fases[1]), N(f0(r.rom, u), 'Amplitude'), N(f0(r.work, u), p.rest === 'lo' ? 'Pico' : 'Menor valor'),
    N(m ? f2(r.vel.mMed, ' m/s') : f0(r.vel && r.vel.angMed, u + '/s'), 'Velocidade média'), N(m ? f2(r.vel.mPico, ' m/s') : f0(r.vel && r.vel.angPico, u + '/s'), 'Velocidade de pico'), N(ok(r.vsRep1) ? (r.vsRep1 > 0 ? '+' : '') + f0(r.vsRep1, '%') : '–', 'Pico vs rep 1')];
  if (ok(r.curso)) nums.push(N(f1(r.curso, ' cm'), p.bar === 'sh' ? 'Curso do corpo' : 'Curso da barra'));
  const FMT = { '°': (v) => f0(v, '°'), 's': (v) => f1(v, ' s'), '%': (v) => f0(v, '%'), '×': (v) => f2(v, '×') };
  const ck = (r.checks || []).map((c) => `<li class="${c.lvl || 'na'}"><i></i><span>${esc(c.nome)}<small>alvo ${esc(c.alvo)}</small></span><b>${c.v == null ? '–' : FMT[c.un](c.v)}</b><em>${esc(NIV[c.lvl] || 'sem medida')}</em></li>`).join('');
  $('repd').innerHTML = `<h3>Repetição ${r.n}${ok(r.nota) ? ` · nota ${f0(r.nota)}` : ''}</h3><div class="nums">${nums.join('')}</div>${ck ? `<ul class="cks">${ck}</ul>` : ''}`;
}
function chart() {
  const s = $('chart'), W = s.clientWidth, H = s.clientHeight; if (!W || !S) return;
  const p = S.p, useD = isRep(p) && S.desl && S.desl.length > 2, D = useD ? S.desl : S.series; if (D.length < 2) { s.innerHTML = ''; return; }
  $('chartT').textContent = p.kind === 'tug' ? 'Ângulo do quadril (sentado → em pé → sentado)' : p.kind === 'unip' ? 'Deslocamento lateral do quadril (% da perna)' : p.kind === 'marcha' ? 'Separação entre os tornozelos (passos)' : useD ? (p.bar === 'sh' ? 'Altura dos ombros acima do ponto mais baixo (cm)' : 'Altura da barra acima do ponto mais baixo (cm)') : p.sig === 'hipH' ? 'Altura do quadril ao longo do tempo' : 'Ângulo ao longo do tempo';
  const vb = isRep(p) ? 46 : 0, pl = W < 520 ? 34 : 42, pr = 10, pt0 = 14, pb = 24 + vb, t0 = D[0].t, t1 = D[D.length - 1].t || 1, meta = useD ? null : num('dMeta');
  let lo = Math.min(...D.map((d) => d.a)), hi = Math.max(...D.map((d) => d.a));
  if (p.ref && !useD) hi = Math.max(hi, p.ref); if (meta && isRep(p)) { hi = Math.max(hi, meta); lo = Math.min(lo, meta); }
  const padv = Math.max(useD ? 2 : 5, (hi - lo) * 0.08); lo = Math.floor((lo - padv) / 5) * 5; hi = Math.ceil((hi + padv) / 5) * 5;
  const X = (t) => pl + (t - t0) / (t1 - t0 || 1) * (W - pl - pr), Y = (a) => pt0 + (1 - (a - lo) / (hi - lo || 1)) * (H - pt0 - pb);
  S.chartX = { X, t0, t1, pl, pr, W };
  const k = Math.max(1, Math.floor(D.length / 700)); let path = ''; for (let i = 0; i < D.length; i += k) path += (i ? 'L' : 'M') + X(D[i].t).toFixed(1) + ' ' + Y(D[i].a).toFixed(1);
  const stp = [5, 10, 15, 30, 45, 60].find((v) => (hi - lo) / v <= 5) || 90, u = p.kind ? '' : useD ? '' : p.unit || '°';
  let g = ''; for (let a = Math.ceil(lo / stp) * stp; a <= hi; a += stp) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(a)}" y2="${Y(a)}" stroke="var(--line)"/><text x="${pl - 6}" y="${Y(a) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${a}${u}</text>`;
  const span = t1 - t0, st = [1, 2, 5, 10, 15, 30, 60].find((v) => span / v <= (W < 520 ? 4 : 8)) || 60;
  for (let t = 0; t <= span; t += st) g += `<text x="${X(t0 + t)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mut)">${t}s</text>`;
  if (isRep(p)) g += S.c.reps.map((r, i) => `<rect x="${X(r.t0)}" y="${pt0}" width="${Math.max(1, X(r.t2) - X(r.t0))}" height="${H - pt0 - pb}" fill="var(--teal)" opacity="${i === S.sel ? 0.2 : i % 2 ? 0.06 : 0.11}"/>` + (r.h0 != null && r.h1 - r.h0 > 0.05 ? `<rect x="${X(r.h0)}" y="${pt0}" width="${Math.max(1, X(r.h1) - X(r.h0))}" height="${H - pt0 - pb}" fill="var(--amb)" opacity=".14"/>` : '') + (X(r.t2) - X(r.t0) > 14 ? `<text x="${(X(r.t0) + X(r.t2)) / 2}" y="${pt0 + 12}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--teal)">${r.n}</text>` : '')).join('');
  const T = S.test || S.live;
  if (T && ok(T.ini)) { const x2 = ok(T.fim) ? X(T.fim) : X(t1); g += `<rect x="${X(T.ini)}" y="${pt0}" width="${Math.max(1, x2 - X(T.ini))}" height="${H - pt0 - pb}" fill="var(--teal)" opacity=".12"/>`; }
  if (T && T.eventos) g += T.eventos.map((t) => `<line x1="${X(t)}" x2="${X(t)}" y1="${pt0}" y2="${H - pb}" stroke="var(--teal)" stroke-dasharray="3 3"/>`).join('');
  const hl = (v, c, txt) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-dasharray="5 4"/><text x="${W - pr - 4}" y="${Y(v) - 5}" text-anchor="end" font-size="11" fill="${c}">${txt}</text>`;
  if (p.ref && !useD) g += hl(p.ref, 'var(--mag)', `ref. ${p.ref}°`);
  if (meta && isRep(p)) g += hl(meta, 'var(--amb)', `meta ${meta}${p.unit || '°'}`);
  // faixa de velocidade: subindo (teal) / descendo (lilás)
  if (vb) {
    const V = useD ? D.map((d) => ({ t: d.t, v: d.v })) : D.map((d, i) => { const a = D[Math.max(0, i - 2)], b = D[Math.min(D.length - 1, i + 2)]; return { t: d.t, v: (b.a - a.a) / ((b.t - a.t) || 1) * (p.rest === 'lo' ? 1 : -1) }; });
    const vm = Math.max(1e-6, ...V.map((x) => Math.abs(x.v))), base = H - 24, kk = Math.max(1, Math.floor(V.length / Math.max(40, (W - pl) / 4)));
    g += `<text x="${pl - 6}" y="${base - 2}" text-anchor="end" font-size="10" fill="var(--mut)">${useD ? 'm/s' : '°/s'}</text>`;
    for (let i = 0; i < V.length; i += kk) { const h = Math.abs(V[i].v) / vm * (vb - 10); g += `<rect x="${X(V[i].t) - 1.5}" y="${base - h}" width="3" height="${h}" fill="${V[i].v >= 0 ? 'var(--teal)' : 'var(--lil)'}"/>`; }
  }
  s.innerHTML = g + `<path d="${path}" fill="none" stroke="var(--teal)" stroke-width="2.2" stroke-linejoin="round"/><line id="ph" x1="0" x2="0" y1="${pt0}" y2="${H - 24}" stroke="var(--ink)" stroke-width="1.5" opacity="0"/>`;
  playhead(S.cursorT);
}
function playhead(t) { const l = document.getElementById('ph'); if (!l || !S || !S.chartX || !ok(t)) return; const x = S.chartX.X(t); l.setAttribute('x1', x); l.setAttribute('x2', x); l.setAttribute('opacity', '.7'); }
$('chart').onclick = (e) => {
  if (!S || !S.done || !S.chartX || S.src !== 'video') return; const r = $('chart').getBoundingClientRect(), C = S.chartX;
  const t = C.t0 + (e.clientX - r.left - C.pl) / (C.W - C.pl - C.pr) * (C.t1 - C.t0); if (!ok(t)) return;
  const tt = Math.max(C.t0, Math.min(C.t1, t)); vid.pause(); S.replay = false; vid.currentTime = tt; mostrarEm(tt);
  if (isRep(S.p)) { const i = S.c.reps.findIndex((x) => tt >= x.t0 && tt <= x.t2); if (i >= 0) { S.sel = i; repCards(); } }
};
new ResizeObserver(() => chart()).observe($('chart'));
function render(full) {
  if (!S) return;
  if (isRep(S.p)) S.st = stats(S.c.reps, S.p, S.series); else S.st = null;
  kpis(); chart();
  const tr = S.n ? S.good / S.n * 100 : null;
  $('track').textContent = tr == null ? '' : `Pose em ${Math.round(tr)}% dos quadros${S.view ? ` · vista ${S.view === 'front' ? 'frontal' : S.view === 'lat' ? 'lateral' : 'diagonal'}` : ''}${isRep(S.p) && S.p.sig !== 'hipH' ? ` · lado ${LADO[S.sideUsed]}` : ''}${S.mpp ? ` · calibrado pela altura: 1 px = ${f2(S.mpp * 100)} cm` : num('dAlt') ? ' · não deu para calibrar (corpo inteiro e em pé precisa aparecer)' : ''}.${S.test && S.test.erro ? ' ' + S.test.erro : ''}`;
  if (full || (isRep(S.p) && S.c.reps.length !== S.lastRepN)) { S.lastRepN = isRep(S.p) ? S.c.reps.length : 0; table(); }
  if (full || (isRep(S.p) && S.c.reps.length !== S.lastCards)) { S.lastCards = isRep(S.p) ? S.c.reps.length : 0; repCards(); }
  if (full) { tecnica(); simetria(); dicaBox(); }
}

// ---------- saídas ----------
function dados() { return { carga: num('dCarga'), serie: num('dSerie'), pse: num('dPse'), eva0: num('dEva0'), eva1: num('dEva1'), meta: num('dMeta'), altura: num('dAlt') }; }
function resumo() {
  const p = S.p, s = S.st, d = dados(), nm = nomeAtual() || 'Sem nome', L = [`${p.nome} — ${nm} — ${new Date().toLocaleString('pt-BR')}`];
  if (!isRep(p)) {
    const t = S.test || {};
    if (t.erro) L.push('Resultado: ' + t.erro);
    else if (p.kind === 'tug') L.push(`TUG ${f1(t.tempo, ' s')} (levantar ${f1(t.levantar, ' s')}); referência de risco ≥ 13,5 s`);
    else if (p.kind === 'unip') L.push(`Apoio unipodal ${f1(t.tempo, ' s')} sobre a perna ${LADO[t.apoio]}; oscilação do quadril ${f1(t.oscilacao, '%')}`);
    else L.push(`Marcha: ${t.passos} passos, cadência ${f0(t.cadencia)} passos/min, passo ${f2(t.passo, ' m')}, velocidade ${f2(t.velocidade, ' m/s')}`);
  } else {
    const u = p.unit || '°';
    L.push(`${p.sig === 'hipH' ? 'Vista frontal' : 'Lado ' + LADO[S.sideUsed]} · ${s.n} repetições · duração média ${f1(s.dur, ' s')} (${p.fases[0].toLowerCase()} ${f1(s.f1, ' s')} / ${p.fases[1].toLowerCase()} ${f1(s.f2, ' s')})`);
    L.push(`Amplitude média ${f0(s.rom, u)} · ${p.ref ? `pico de ADM ${f0(s.peak, u)} (${f0(s.pRef, '%')} da ref. ${p.ref}°)` : `${p.rest === 'lo' ? 'maior' : 'menor'} valor ${f0(s.peak, u)}`}` + (s.t5 ? ` · 5 reps em ${f1(s.t5, ' s')}` : ''));
    if (ok(s.nota)) L.push(`Nota técnica média ${f0(s.nota)}/100` + (ok(s.vMed) ? ` · velocidade média ${f2(s.vMed, ' m/s')}` : ok(s.angMed) ? ` · velocidade angular ${f0(s.angMed, '°/s')}` : '') + (ok(s.vPerda) ? ` · perda de velocidade ${f0(s.vPerda, '%')}` : ''));
    if (S.dica) L.push((S.dica.nivel === 'ok' ? 'Técnica: ' : 'Correção principal: ') + S.dica.texto + (S.dica.nivel !== 'ok' ? ` (${S.dica.reps} de ${S.dica.total} reps)` : ''));
    const R = S.c.reps.filter((r) => r.checks); if (R.length) { const prob = R[0].checks.map((c, i) => [c.nome, R.filter((r) => r.checks[i].lvl && r.checks[i].lvl !== 'ok').length]).filter((x) => x[1]); if (prob.length) L.push('Atenção: ' + prob.map(([n, k]) => `${n.toLowerCase()} (${k} de ${R.length} reps)`).join('; ')); }
    if (S.bil) L.push(`Simetria: esquerdo ${f0(S.bil.romL, u)} × direito ${f0(S.bil.romR, u)} (índice ${f0(S.bil.lsi, '%')})`);
  }
  const ex = [d.carga ? `carga ${d.carga} kg` : '', d.serie ? `série ${d.serie}` : '', ok(d.pse) ? `PSE ${d.pse}` : '', ok(d.eva0) ? `dor antes ${d.eva0}/10` : '', ok(d.eva1) ? `dor depois ${d.eva1}/10` : '', d.meta ? `meta ${d.meta}°` : ''].filter(Boolean);
  if (ex.length) L.push('Sessão: ' + ex.join(' · '));
  L.push('Protótipo experimental, sem validação clínica.'); return L.join('\n');
}
function baixar(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }
const slug = () => ((nomeAtual() || 'sessao') + '-' + S.p.nome).normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '-' + new Date().toLocaleDateString('sv');
async function compartilhar(texto, ok1) { try { if (navigator.share) { await navigator.share({ text: texto }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(texto); msg(ok1); } catch { msg('Não foi possível copiar aqui.'); } }
$('bCopy').onclick = () => compartilhar(resumo(), 'Resumo copiado.');
$('bCsv').onclick = () => {
  const p = S.p; let rows;
  if (!isRep(p)) { const t = S.test || {}; rows = [['medida', 'valor'], ...Object.entries(t).filter(([k, v]) => typeof v === 'number' || typeof v === 'string').map(([k, v]) => [k, typeof v === 'number' ? v.toFixed(3) : v])]; }
  else {
    const R = S.c.reps, ck = R[0] && R[0].checks ? R[0].checks.map((c) => c.nome) : [];
    rows = [['rep', 'duracao_s', p.fases[0] + '_s', p.fases[1] + '_s', 'amplitude', 'pico', 'vel_ms', 'vel_graus_s', 'nota', ...ck],
      ...R.map((r) => [r.n, r.d.toFixed(2), r.f1.toFixed(2), r.f2.toFixed(2), r.rom.toFixed(1), r.work.toFixed(1), r.vel && ok(r.vel.mMed) ? r.vel.mMed.toFixed(3) : '', r.vel && ok(r.vel.angMed) ? r.vel.angMed.toFixed(1) : '', ok(r.nota) ? r.nota : '', ...(r.checks || []).map((c) => (ok(c.v) ? c.v.toFixed(2) : ''))])];
  }
  baixar(slug() + '.csv', new Blob(['﻿' + rows.map((r) => r.join(';')).join('\n')], { type: 'text/csv' }));
};
function loadPdfLib() { return window.jspdf ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload = res; s.onerror = () => rej(new Error('biblioteca de PDF não carregou')); document.head.append(s); }); }
function chartImg() {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 520; const g = c.getContext('2d'), D = S.series, p = S.p;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1600, 520); if (D.length < 2) return c.toDataURL('image/jpeg', 0.9);
  let lo = Math.min(...D.map((d) => d.a)), hi = Math.max(...D.map((d) => d.a), p.ref || -1e9); const pad = Math.max(5, (hi - lo) * 0.08); lo -= pad; hi += pad;
  const t0 = D[0].t, t1 = D[D.length - 1].t, X = (t) => 80 + (t - t0) / (t1 - t0 || 1) * 1500, Y = (a) => 20 + (1 - (a - lo) / (hi - lo)) * 460;
  g.font = '22px sans-serif'; g.fillStyle = '#566b6e'; const stp = [5, 10, 15, 30, 45, 60].find((v) => (hi - lo) / v <= 5) || 90;
  for (let a = Math.ceil(lo / stp) * stp; a <= hi; a += stp) { g.strokeStyle = '#d6e5e6'; g.beginPath(); g.moveTo(80, Y(a)); g.lineTo(1580, Y(a)); g.stroke(); g.fillText(String(Math.round(a)), 8, Y(a) + 7); }
  if (isRep(p)) S.c.reps.forEach((r, i) => { g.fillStyle = i % 2 ? 'rgba(0,157,166,.07)' : 'rgba(0,157,166,.14)'; g.fillRect(X(r.t0), 20, X(r.t2) - X(r.t0), 460); g.fillStyle = '#009DA6'; g.fillText(String(r.n), (X(r.t0) + X(r.t2)) / 2 - 6, 46); });
  if (p.ref) { g.strokeStyle = '#c22d63'; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(80, Y(p.ref)); g.lineTo(1580, Y(p.ref)); g.stroke(); g.setLineDash([]); }
  g.strokeStyle = '#009DA6'; g.lineWidth = 4; g.beginPath(); D.forEach((d, i) => (i ? g.lineTo(X(d.t), Y(d.a)) : g.moveTo(X(d.t), Y(d.a)))); g.stroke();
  g.fillStyle = '#566b6e'; g.fillText('0 s', 80, 510); g.fillText((t1 - t0).toFixed(1) + ' s', 1500, 510); return c.toDataURL('image/jpeg', 0.9);
}
$('bPdf').onclick = async () => {
  try { await loadPdfLib(); } catch (e) { msg('Não consegui gerar o PDF: ' + e.message); return; }
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4' }), p = S.p; let y = 18;
  const linha = (t, sz = 10.5, cor = [15, 31, 34], bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(sz); doc.setTextColor(...cor); const ls2 = doc.splitTextToSize(t, 182); if (y + ls2.length * sz * 0.45 > 285) { doc.addPage(); y = 18; } doc.text(ls2, 14, y); y += ls2.length * sz * 0.45 + 2; };
  doc.setFillColor(0, 157, 166); doc.rect(0, 0, 210, 6, 'F');
  linha('Relatório de análise de movimento', 17, [15, 31, 34], true);
  linha(`${nomeAtual() || 'Sem nome'} · ${p.nome} · ${new Date().toLocaleString('pt-BR')}`, 10.5, [86, 107, 110]); y += 2;
  for (const l of resumo().split('\n').slice(1, -1)) linha(l, 10.5);
  y += 2; if (y > 210) { doc.addPage(); y = 18; } doc.addImage(chartImg(), 'JPEG', 14, y, 182, 59); y += 65;
  if (isRep(p) && S.c.reps.length) {
    const temM = S.c.reps.some((r) => r.vel && ok(r.vel.mMed));
    const cols = ['Rep', 'Duração', p.fases[0], 'Pausa', p.fases[1], 'Amplitude', p.rest === 'lo' ? 'Pico' : 'Mínimo', temM ? 'm/s' : '°/s', 'Nota'], cx = [14, 28, 48, 70, 88, 110, 132, 154, 176];
    doc.setFontSize(9.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 31, 34); cols.forEach((c, i) => doc.text(c, cx[i], y)); doc.setFont('helvetica', 'normal'); y += 5;
    for (const r of S.c.reps) { if (y > 280) { doc.addPage(); y = 18; } [String(r.n), f1(r.d, ' s'), f1(r.ida ?? r.f1, ' s'), f1(r.pausa, ' s'), f1(r.volta ?? r.f2, ' s'), f0(r.rom), f0(r.work), r.vel ? (temM ? f2(r.vel.mMed) : f0(r.vel.angMed)) : '–', f0(r.nota)].forEach((v, i) => doc.text(v, cx[i], y)); y += 5.2; }
    const R = S.c.reps.filter((r) => r.checks && r.checks.length);
    if (R.length) { y += 3; linha('Técnica (por repetição)', 11, [15, 31, 34], true); R[0].checks.forEach((c, i) => linha(`${c.nome} — alvo ${c.alvo}: ` + R.map((r) => `${r.n}: ${ok(r.checks[i].v) ? (Math.round(r.checks[i].v * 100) / 100).toLocaleString('pt-BR') : '–'}${r.checks[i].lvl === 'err' ? ' (corrigir)' : r.checks[i].lvl === 'lim' ? ' (atenção)' : ''}`).join(' · '), 9.5)); }
  }
  y += 4; linha('Protótipo experimental, sem validação clínica. Medidas em 2D a partir de uma câmera (MediaPipe Pose); dependem do posicionamento. Velocidades em m/s estimadas por punho/ombro e calibradas pela altura informada. Não substitui avaliação profissional. Referências: ADM média AAOS; TUG ≥ 13,5 s associado a maior risco de queda (Shumway-Cook et al., 2000).', 8.5, [86, 107, 110]);
  baixar(slug() + '.pdf', doc.output('blob')); msg('PDF gerado.');
};
$('bSave').onclick = () => {
  const p = S.p, s = S.st || {}, d = dados(), t = S.test || {}, all = sessoes();
  const rec = { id: Date.now(), quando: new Date().toISOString(), nome: nomeAtual() || 'Sem nome', ex: p.id, exNome: p.nome, kind: p.kind || 'rep', lado: S.sideUsed, ...d,
    n: s.n ?? null, dur: s.dur ?? null, rom: s.rom ?? null, peak: s.peak ?? null, pRef: s.pRef ?? null, t5: s.t5 ?? null, nota: s.nota ?? null, vMed: s.vMed ?? null, angMed: s.angMed ?? null, vPerda: s.vPerda ?? null,
    lsi: S.bil ? S.bil.lsi : null, volume: d.carga && s.n ? d.carga * s.n : null,
    teste: p.kind ? { tempo: t.tempo ?? null, levantar: t.levantar ?? null, apoio: t.apoio ?? null, oscilacao: t.oscilacao ?? null, passos: t.passos ?? null, cadencia: t.cadencia ?? null, passo: t.passo ?? null, velocidade: t.velocidade ?? null, erro: t.erro || null } : null,
    reps: isRep(p) ? S.c.reps.map((r) => ({ n: r.n, d: +r.d.toFixed(2), rom: +r.rom.toFixed(1), w: +r.work.toFixed(1), nota: r.nota })) : [] };
  all.push(rec);
  if (nomeAtual() && d.altura) { const P = perfis(); P[nomeAtual()] = { ...(P[nomeAtual()] || {}), altura: d.altura }; ls.set('fvmov-perfis', P); }
  msg(ls.set('fvmov-sessoes-v1', all.slice(-500)) ? 'Sessão salva neste aparelho.' : 'Este navegador não permite salvar; use PDF ou CSV.');
  $('eP').value = rec.nome; evoFill(rec.ex); rxBanner();
};

// ---------- vídeo com marcações (9:16) ----------
function estadoPainel(t) {
  const p = S.p, R = S.c.reps, i = findIdx(t), f = S.frames[i];
  const cur = R.find((r) => t >= r.t0 && t <= r.t2) || R.filter((r) => r.t2 <= t).pop();
  const k = cur ? cur.n : 0, ini = Math.max(0, Math.min(R.length - 6, (k || 1) - 4)), vis = R.slice(ini, ini + 6);
  const useD = S.desl && S.desl.length > 2;
  const serie = useD ? S.desl : S.series.map((d, j, D) => { const a = D[Math.max(0, j - 2)], b = D[Math.min(D.length - 1, j + 2)]; return { t: d.t, a: d.a, v: (b.a - a.a) / ((b.t - a.t) || 1) * (p.rest === 'lo' ? 1 : -1) }; });
  const va = f ? velAgora(f, i) : { v: null, un: '' }, notas = R.filter((r) => r.t2 <= t && ok(r.nota)).map((r) => r.nota);
  return {
    titulo: p.nome, sub: `${S.view === 'front' ? 'vista frontal' : S.view === 'lat' ? 'vista lateral' : 'vista diagonal'} · rep ${k || '–'} de ${R.length}`,
    nota: cur && cur.t2 <= t && ok(cur.nota) ? cur.nota : notas.length ? notas[notas.length - 1] : null,
    fases: ['Início', p.fases[0], 'Pausa', p.fases[1]], faseAtual: faseEm(t),
    reps: vis.map((r) => (r.t2 <= t ? { n: r.n, nota: r.nota, rom: r.rom, segs: (r.checks || []).map((c) => c.lvl) } : null)), repAtual: k,
    serie, unidade: useD ? 'cm' : p.unit || '°', tituloGrafico: useD ? (p.bar === 'sh' ? 'Ombros acima do ponto mais baixo' : 'Barra acima do ponto mais baixo') : `Ângulo do ${p.alvo}`,
    t, t0: serie[0].t, t1: serie[serie.length - 1].t, bandas: R.map((r) => ({ t0: r.t0, t2: r.t2, n: r.n })),
    velAgora: va.v, velUn: va.un, subindo: (va.v || 0) >= 0, dirTxt: va.un === 'm/s' ? null : (va.v || 0) >= 0 ? p.fases[0].toLowerCase() : p.fases[1].toLowerCase(), live: liveItens(f, i), dica: S.dica,
  };
}
async function exportarVideo() {
  if (!S || !S.done || S.src !== 'video' || !isRep(S.p) || !S.frames.length) { msg('Disponível para exercícios com repetições analisados a partir de um vídeo.'); return; }
  const mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) { msg('Este navegador não consegue gravar vídeo.'); return; }
  const OW = 1080, OH = 1920, C = document.createElement('canvas'); C.width = OW; C.height = OH; const g = C.getContext('2d');
  const rec = new MediaRecorder(C.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8e6 }), chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const parou = new Promise((res) => { rec.onstop = res; });
  const comp = (t) => {
    mostrarEm(t); const st = estadoPainel(t); const y0 = desenharPainel(g, OW, OH, st) + 6, ah = OH - y0 - 60;
    const sc = Math.min(OW / S.W, ah / S.H), w = S.W * sc, h = S.H * sc, x = (OW - w) / 2, y = y0 + (ah - h) / 2;
    g.fillStyle = '#000'; g.fillRect(0, y0, OW, ah); g.drawImage(vid, x, y, w, h); g.drawImage(cv, x, y, w, h);
    rodape(g, OW, OH, 'FisioVision Movimento · protótipo, sem validação clínica');
  };
  $('bVid').disabled = true; S.replay = true; vid.pause(); await seek(0); vid.playbackRate = 1;
  status('Gravando o vídeo com marcações… deixe esta tela aberta até o fim.');
  comp(0); rec.start(250);
  await new Promise((res) => {
    vid.onended = () => res();
    const loop = (ms) => { if (!S.replay) return res(); comp(ms / 1000); if (vid.ended) return res(); rvfc(loop); };
    rvfc(loop); vid.play().catch(res);
  });
  comp(vid.duration || S.frames[S.frames.length - 1].t); await new Promise((r) => setTimeout(r, 400)); rec.stop(); await parou; S.replay = false;
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  baixar(slug() + (mime.includes('mp4') ? '.mp4' : '.webm'), blob); $('bVid').disabled = false;
  status(`Vídeo com marcações gerado (${(blob.size / 1e6).toFixed(1).replace('.', ',')} MB).`);
}
$('bVid').onclick = () => exportarVideo().catch((e) => { status('Não consegui gerar o vídeo: ' + e.message); $('bVid').disabled = false; S.replay = false; });

// ---------- evolução ----------
const METRICAS = (kind, p) => kind === 'tug' ? [['teste.tempo', 'Tempo do TUG (s)']] : kind === 'unip' ? [['teste.tempo', 'Tempo em apoio (s)'], ['teste.oscilacao', 'Oscilação do quadril (%)']] : kind === 'marcha' ? [['teste.velocidade', 'Velocidade (m/s)'], ['teste.cadencia', 'Cadência (passos/min)'], ['teste.passo', 'Passo (m)']] :
  [['peak', p && p.ref ? 'Pico de ADM (°)' : 'Maior/menor valor'], ['rom', 'Amplitude média'], ['n', 'Repetições'], ['nota', 'Nota técnica'], ['vMed', 'Velocidade (m/s)'], ['carga', 'Carga (kg)'], ['volume', 'Volume (kg)'], ['pse', 'PSE'], ['eva0', 'Dor antes (EVA)'], ['eva1', 'Dor depois (EVA)'], ['t5', '5 repetições (s)'], ['lsi', 'Simetria (%)']];
const getv = (r, k) => k.split('.').reduce((o, x) => (o == null ? null : o[x]), r);
function evoFill(exPref) {
  const all = sessoes(), nomes = [...new Set(all.map((r) => r.nome))];
  $('pessoas').innerHTML = nomes.map((n) => `<option value="${esc(n)}">`).join('');
  const curP = $('eP').value || nomeAtual(); $('eP').innerHTML = nomes.map((n) => `<option>${esc(n)}</option>`).join('') || '<option value="">—</option>';
  if (nomes.includes(curP)) $('eP').value = curP;
  const meus = all.filter((r) => r.nome === $('eP').value), exs = [...new Map(meus.map((r) => [r.ex, r.exNome])).entries()];
  const curE = exPref || $('eE').value; $('eE').innerHTML = exs.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('') || '<option value="">—</option>';
  if (exs.some(([id]) => id === curE)) $('eE').value = curE;
  const p = PRESETS.find((x) => x.id === $('eE').value), regs = meus.filter((r) => r.ex === $('eE').value), kind = regs[0] ? regs[0].kind : 'rep';
  const ms = METRICAS(kind, p).filter(([k]) => regs.some((r) => ok(getv(r, k)))), curM = $('eM').value;
  $('eM').innerHTML = ms.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('') || '<option value="">—</option>';
  if (ms.some(([k]) => k === curM)) $('eM').value = curM;
  evoChart(regs); hist(regs, kind, p);
}
['eP', 'eE', 'eM'].forEach((id) => { $(id).onchange = () => evoFill(id === 'eP' ? null : undefined); });
function evoChart(regs) {
  const s = $('evo'), W = s.clientWidth, H = s.clientHeight, k = $('eM').value; if (!W) return;
  const D = regs.map((r) => ({ t: new Date(r.quando), v: getv(r, k), lado: r.lado })).filter((d) => ok(d.v));
  if (D.length < 1) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="var(--mut)">Salve sessões para ver a evolução aqui.</text>`; return; }
  const pl = 44, pr = 14, pt = 16, pb = 28; let lo = Math.min(...D.map((d) => d.v)), hi = Math.max(...D.map((d) => d.v)); const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.05, 1); lo -= pad; hi += pad;
  const X = (i) => D.length === 1 ? (pl + W - pr) / 2 : pl + i / (D.length - 1) * (W - pl - pr), Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  let g = ''; for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${Math.abs(v) < 10 ? (Math.round(v * 10) / 10).toLocaleString('pt-BR') : Math.round(v)}</text>`; }
  const every = Math.ceil(D.length / (W < 520 ? 4 : 8));
  D.forEach((d, i) => { if (i % every === 0 || i === D.length - 1) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--mut)">${d.t.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>`; });
  const lados = [...new Set(D.map((d) => d.lado))], cor = { L: 'var(--teal)', R: 'var(--amb)' };
  for (const ld of lados) { const idx = D.map((d, i) => [d, i]).filter(([d]) => d.lado === ld || lados.length === 1); if (idx.length > 1) g += `<path d="${idx.map(([d, i], j) => (j ? 'L' : 'M') + X(i) + ' ' + Y(d.v)).join('')}" fill="none" stroke="${lados.length > 1 ? cor[ld] || 'var(--teal)' : 'var(--teal)'}" stroke-width="2.2"/>`; }
  g += D.map((d, i) => `<circle cx="${X(i)}" cy="${Y(d.v)}" r="4.5" fill="${lados.length > 1 ? cor[d.lado] || 'var(--teal)' : 'var(--teal)'}"/>`).join('');
  if (lados.length > 1) g += `<text x="${W - pr}" y="${pt}" text-anchor="end" font-size="12" fill="var(--teal)">● esquerdo</text><text x="${W - pr}" y="${pt + 16}" text-anchor="end" font-size="12" fill="var(--amb)">● direito</text>`;
  s.innerHTML = g;
}
new ResizeObserver(() => evoFill()).observe($('evo'));
function hist(regs, kind, p) {
  if (!regs.length) { $('hist').innerHTML = '<p class="none">Nenhuma sessão salva ainda. Depois de uma análise, toque em “Salvar sessão”.</p>'; return; }
  const R = regs.slice().reverse();
  $('hist').innerHTML = R.slice(0, 40).map((r) => {
    const prev = regs.filter((o) => o.id < r.id && o.lado === r.lado).pop();
    const dl = (a, b, u, inv) => { if (!ok(a) || !ok(b)) return ''; const d = a - b; if (Math.abs(d) < 0.05) return ' <span>(=)</span>'; const good = inv ? d < 0 : d > 0; return ` <span class="${good ? 'up' : 'down'}">(${d > 0 ? '+' : ''}${f1(d, u)})</span>`; };
    const t = r.teste || {}, it = [];
    if (kind === 'tug') it.push(`TUG <b>${f1(t.tempo, ' s')}</b>${dl(t.tempo, prev && prev.teste && prev.teste.tempo, ' s', true)}`);
    else if (kind === 'unip') it.push(`apoio <b>${f1(t.tempo, ' s')}</b>${dl(t.tempo, prev && prev.teste && prev.teste.tempo, ' s')}`);
    else if (kind === 'marcha') it.push(`<b>${f2(t.velocidade, ' m/s')}</b>${dl(t.velocidade, prev && prev.teste && prev.teste.velocidade, ' m/s')}`, `${f0(t.cadencia)} passos/min`);
    else { it.push(`<b>${r.n}</b> reps${dl(r.n, prev && prev.n, '')}`, `${p && p.ref ? 'pico' : p && p.rest === 'lo' ? 'maior' : 'menor'} <b>${f0(r.peak)}</b>${dl(r.peak, prev && prev.peak, '', p && p.rest === 'hi')}`); if (ok(r.nota)) it.push(`nota <b>${f0(r.nota)}</b>`); if (r.carga) it.push(`<b>${r.carga} kg</b>${ok(r.pse) ? ` · PSE ${r.pse}` : ''}`); if (ok(r.eva0) || ok(r.eva1)) it.push(`dor ${ok(r.eva0) ? r.eva0 : '–'}→${ok(r.eva1) ? r.eva1 : '–'}`); }
    return `<article class="hc"><h3>${esc(r.exNome)}</h3><div class="d">${esc(new Date(r.quando).toLocaleString('pt-BR'))}${r.lado && kind === 'rep' ? ` · lado ${LADO[r.lado]}` : ''}</div><div class="row">${it.map((x) => `<span>${x}</span>`).join('')}</div><button data-del="${r.id}">Excluir</button></article>`;
  }).join('');
}
$('hist').onclick = (e) => { const id = e.target.dataset && e.target.dataset.del; if (!id) return; ls.set('fvmov-sessoes-v1', sessoes().filter((r) => String(r.id) !== id)); evoFill(); rxBanner(); };

// ---------- prescrição ----------
const b64e = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
$('rP').value = ls.get('fvmov-prof', '') || '';
$('bRx').onclick = () => {
  const p = preset(), nm = nomeAtual();
  if (!nm) { msg('Preencha o nome do aluno/paciente antes de gerar o link.'); $('nome').focus(); return; }
  ls.set('fvmov-prof', $('rP').value.trim());
  const rx = { v: 1, n: nm, m: p.m, ex: p.id, s: num('rS') || 3, r: num('rR') || 10, f: num('rF') || 3, o: $('rO').value.trim().slice(0, 300), pr: $('rP').value.trim().slice(0, 60), alt: num('dAlt') || undefined, meta: num('dMeta') || undefined, d: new Date().toISOString().slice(0, 10) };
  const url = location.origin + location.pathname + '#rx=' + b64e(rx);
  $('rxLink').textContent = url; $('bRxCopy').hidden = false; $('bRxShare').hidden = !navigator.share;
  $('bRxCopy').onclick = async () => { try { await navigator.clipboard.writeText(url); msg('Link copiado.'); } catch { msg('Não foi possível copiar; selecione o link acima.'); } };
  $('bRxShare').onclick = async () => { try { await navigator.share({ title: 'Prescrição de exercício', text: `${p.nome}: ${rx.s}×${rx.r}, ${rx.f}x por semana. Abra o link no celular:`, url }); } catch {} };
};
function semana() { const d = new Date(), w = (d.getDay() + 6) % 7; d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - w); return d; }
function rxBanner() {
  const rx = ls.get('fvmov-rx', null), el = $('rxBan');
  if (!rx || (nomeAtual() && rx.n !== nomeAtual())) { el.hidden = true; return; }
  const p = PRESETS.find((x) => x.id === rx.ex); if (!p) { el.hidden = true; return; }
  const ini = semana(), feitas = sessoes().filter((r) => r.nome === rx.n && r.ex === rx.ex && new Date(r.quando) >= ini);
  const dias = new Set(feitas.map((r) => new Date(r.quando).toDateString())).size, reps = feitas.reduce((a, r) => a + (r.n || 0), 0), alvoReps = rx.s * rx.r * rx.f;
  el.hidden = false;
  el.innerHTML = `<b>Sua prescrição${rx.pr ? ' de ' + esc(rx.pr) : ''}: ${esc(p.nome)} — ${rx.s} × ${rx.r}, ${rx.f}x por semana</b>${rx.o ? `<span>${esc(rx.o)}</span>` : ''}
    <span>Esta semana: <b>${dias} de ${rx.f}</b> dias · ${reps} de ${alvoReps} repetições</span><span class="bar"><i style="width:${Math.min(100, dias / rx.f * 100)}%"></i></span>
    <div class="actions" style="margin:0"><button class="btn pri" id="bRxSend">Enviar resumo da semana</button><button class="btn" id="bRxOff">Encerrar prescrição</button></div>`;
  $('bRxSend').onclick = () => {
    const ult = feitas.slice(-6).map((r) => `• ${new Date(r.quando).toLocaleDateString('pt-BR')}: ${r.n ?? '–'} reps${ok(r.peak) ? `, ${p.ref ? 'pico' : 'ângulo'} ${Math.round(r.peak)}°` : ''}${ok(r.eva1) ? `, dor ${r.eva1}/10` : ''}${ok(r.pse) ? `, PSE ${r.pse}` : ''}`).join('\n');
    compartilhar(`Resumo da semana — ${rx.n}\n${p.nome}: ${dias} de ${rx.f} dias, ${reps} de ${alvoReps} repetições.\n${ult || 'Nenhuma sessão salva ainda.'}\n(FisioVision Movimento)`, 'Resumo copiado: cole no WhatsApp do profissional.');
  };
  $('bRxOff').onclick = () => { ls.set('fvmov-rx', null); el.hidden = true; };
}
function lerRx() {
  const m = location.hash.match(/^#rx=([\w-]+)/); if (!m) return;
  try {
    const rx = b64d(m[1]); if (!rx || !rx.ex || !rx.n) throw 0;
    ls.set('fvmov-rx', rx); $('nome').value = rx.n; ls.set('fvmov-nome', rx.n);
    if (rx.alt) $('dAlt').value = rx.alt; if (rx.meta) $('dMeta').value = rx.meta;
    if (rx.m === 'clin' || rx.m === 'acad') modo = rx.m;
    history.replaceState(null, '', location.pathname);
    setTimeout(() => { $('ex').value = rx.ex; showDica(); }, 0);
  } catch { msg('Link de prescrição inválido.'); }
}

// ---------- instalação e início ----------
let instEv = null; const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instEv = e; if (!standalone) $('bInst').hidden = false; });
$('bInst').onclick = async () => { if (!instEv) return; instEv.prompt(); try { await instEv.userChoice; } catch {} instEv = null; $('bInst').hidden = true; };
window.addEventListener('appinstalled', () => { $('bInst').hidden = true; msg('App instalado na tela inicial.'); });
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $('iosInst').hidden = false;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.addEventListener('error', (e) => status('Erro: ' + e.message));
window.addEventListener('unhandledrejection', (e) => status('Erro: ' + ((e.reason && e.reason.message) || e.reason)));

modo = ls.get('fvmov-modo', 'acad') === 'clin' ? 'clin' : 'acad';
{ const qm = new URLSearchParams(location.search).get('modo'); if (qm === 'acad' || qm === 'clin') modo = qm; }
lerRx(); setModo(modo); rxBanner(); evoFill();
$('kpis').innerHTML = ['repetições', 'duração média', 'fases', 'amplitude média', 'valor-alvo', 'velocidade'].map((l) => K('–', l)).join('');
