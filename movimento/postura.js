import { VISTAS, REGIOES, analisarVista, consolidar, checarCaptura } from './posturaCore.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const okn = (x) => x != null && isFinite(x);
const nv = (x, d = 1) => (okn(x) ? (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('pt-BR') : '–');
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const COR = { ok: '#009DA6', lim: '#d79a00', err: '#c22d63', na: '#9fb3b6' };
const NIV = { ok: 'dentro da faixa', lim: 'vale olhar', err: 'atenção' };
const CON = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32], [29, 31], [30, 32]];
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const status = (t) => { $('status').textContent = t || ''; };
const msg = (t) => { $('msg').textContent = t || ''; };

const fotos = {}; let res = null, vision = null, lmImg = null, lmVid = null, stream = null, loop = 0, guiada = null, regiaoSel = 'ombros';

// ---------- pessoa ----------
$('nome').value = ls.get('fvmov-nome', '') || '';
const alturaPerfil = () => { const p = ls.get('fvmov-perfis', {})[$('nome').value.trim()]; return p && p.altura; };
if (alturaPerfil()) $('alt').value = alturaPerfil();
$('nome').onchange = () => { ls.set('fvmov-nome', $('nome').value.trim()); if (alturaPerfil()) $('alt').value = alturaPerfil(); evoFill(); };
$('alt').onchange = () => { const n = $('nome').value.trim(), a = +$('alt').value; if (n && a) { const P = ls.get('fvmov-perfis', {}); P[n] = { ...(P[n] || {}), altura: a }; ls.set('fvmov-perfis', P); } reanalisar(); };
$('voz').value = ls.get('fvmov-voz', '1'); $('voz').onchange = () => ls.set('fvmov-voz', $('voz').value);
$('cam').value = ls.get('fvmov-pcam', 'environment'); $('cam').onchange = () => { ls.set('fvmov-pcam', $('cam').value); if (stream) { const i = guiada ? guiada.i : 0; pararCam(); iniciarGuia(i); } };
const altura = () => { const a = +$('alt').value; return a >= 90 && a <= 230 ? a : null; };

// ---------- modelos ----------
async function carregar(mode) {
  const { FilesetResolver, PoseLandmarker } = await import(MP + '/vision_bundle.mjs');
  vision ??= await FilesetResolver.forVisionTasks(MP + '/wasm');
  const mk = (d) => PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: mode, numPoses: 1 });
  try { return await mk('GPU'); } catch { return await mk('CPU'); }
}
async function getImg() { if (!lmImg) { status('Carregando o modelo de pose…'); lmImg = await carregar('IMAGE'); status(''); } return lmImg; }
async function getVid() { if (!lmVid) { status('Carregando o modelo de pose…'); lmVid = await carregar('VIDEO'); status(''); } return lmVid; }

// ---------- cartões das vistas ----------
const SIL = { front: '<svg viewBox="0 0 60 120"><circle cx="30" cy="12" r="8" fill="currentColor"/><path d="M18 24h24l4 40-6 2-2-26v80h-7l-1-46-1 46h-7v-80l-2 26-6-2z" fill="currentColor"/></svg>', lat: '<svg viewBox="0 0 60 120"><circle cx="30" cy="12" r="8" fill="currentColor"/><path d="M24 24h12l3 42-4 1-1-22v75h-8l-1-50-1 50h-4v-75l-2 22-4-1z" fill="currentColor"/></svg>' };
function cards() {
  $('views').innerHTML = VISTAS.map((v, i) => {
    const f = fotos[v.id], th = f ? `style="background-image:url('${f.thumb}')"` : '';
    const st = f ? (f.aviso ? `<span class="st lim">${esc(f.aviso)}</span>` : '<span class="st okk">✓ capturada</span>') : '<span class="st">pendente</span>';
    return `<div class="vw${guiada && guiada.i === i ? ' on' : ''}"><div class="th" ${th}>${f ? '' : SIL[v.tipo === 'lat' ? 'lat' : 'front']}</div><b>${i + 1}. ${esc(v.nome)}</b>${st}
      <div class="row"><button class="btn" data-cam="${i}">Câmera</button><label class="btn">Foto<input type="file" accept="image/*" data-up="${v.id}" hidden></label></div></div>`;
  }).join('');
}
$('views').addEventListener('click', (e) => { const b = e.target.closest('[data-cam]'); if (b) iniciarGuia(+b.dataset.cam, true); });
$('views').addEventListener('change', (e) => { const inp = e.target.closest('[data-up]'); if (inp && inp.files[0]) carregarFoto(inp.dataset.up, inp.files[0]); });

async function carregarFoto(vid, file) {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    await registrar(vid, c);
  } catch (err) { status('Não consegui ler esta foto: ' + err.message); }
}
async function registrar(vistaId, canvas) {
  const lm = await getImg(), r = lm.detect(canvas), L = r.landmarks && r.landmarks[0];
  if (!L) { status(`Não encontrei uma pessoa na foto (${VISTAS.find((v) => v.id === vistaId).nome}). Tente outra com o corpo inteiro.`); return false; }
  const vista = VISTAS.find((v) => v.id === vistaId), chk = checarCaptura(L, canvas.width, canvas.height, vista);
  const t = document.createElement('canvas'), k = 240 / canvas.height; t.width = Math.round(canvas.width * k); t.height = 240; t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
  fotos[vistaId] = { canvas, lm: L, W: canvas.width, H: canvas.height, thumb: t.toDataURL('image/jpeg', 0.8), aviso: !chk.corpo ? 'corpo cortado' : !chk.vista ? 'vista diferente da esperada' : '' };
  status(''); reanalisar(); cards(); return true;
}
function reanalisar() {
  for (const v of VISTAS) { const f = fotos[v.id]; if (f) f.an = analisarVista(f.lm, f.W, f.H, v.id, altura()); }
  const ans = VISTAS.map((v) => fotos[v.id] && fotos[v.id].an).filter(Boolean);
  if (!ans.length) { $('res').hidden = true; res = null; return; }
  res = consolidar(ans); $('res').hidden = false; render();
}
$('bLimpar').onclick = () => { for (const k of Object.keys(fotos)) delete fotos[k]; pararCam(); res = null; $('res').hidden = true; cards(); status(''); };

// ---------- captura guiada ----------
function falar(t) {
  if ($('voz').value !== '1' || !window.speechSynthesis) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; u.rate = 1.05; const v = speechSynthesis.getVoices().find((x) => /pt(-|_)BR/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch {}
}
async function iniciarGuia(i = 0, so = false) {
  try {
    if (!stream) stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: ls.get('fvmov-pcam', 'environment'), width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false });
  } catch (err) { status(`A câmera não abriu (${err.name}). Use “Foto” em cada vista.`); return; }
  const vid = $('vid'); vid.srcObject = stream; await vid.play(); await getVid();
  $('idle').hidden = true; $('ins').hidden = false; $('chk').hidden = false; $('bParar').hidden = false; $('bGuia').hidden = true;
  guiada = { i, so, okDesde: 0, cont: 0, hist: [], ultFala: '', ultT: 0, ts: performance.now() };
  anunciar(); cards(); cancelAnimationFrame(loop); loop = requestAnimationFrame(tick);
}
function anunciar() { const v = VISTAS[guiada.i]; $('insT').textContent = `${guiada.i + 1} de 4 · ${v.nome}`; $('insS').textContent = v.instr; falar(v.instr); guiada.ultFala = v.instr; guiada.ultT = performance.now(); }
function pararCam() { cancelAnimationFrame(loop); if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } guiada = null; $('ins').hidden = true; $('chk').hidden = true; $('idle').hidden = false; $('bParar').hidden = true; $('bGuia').hidden = false; $('cd').textContent = ''; const c = $('cv'); c.getContext('2d').clearRect(0, 0, c.width, c.height); cards(); }
$('bParar').onclick = pararCam;
$('bGuia').onclick = () => { const i = VISTAS.findIndex((v) => !fotos[v.id]); iniciarGuia(i < 0 ? 0 : i); };
function tick() {
  if (!guiada) return; const vid = $('vid'), c = $('cv'), g = c.getContext('2d'), W = vid.videoWidth, H = vid.videoHeight;
  if (!W) { loop = requestAnimationFrame(tick); return; }
  if (c.width !== W) { c.width = W; c.height = H; $('stage').style.aspectRatio = `${W}/${H}`; }
  const now = performance.now(), r = lmVid.detectForVideo(vid, now), L = r.landmarks && r.landmarks[0], vista = VISTAS[guiada.i];
  g.clearRect(0, 0, W, H);
  // moldura-guia
  const bw = W * 0.5, bh = H * 0.86; g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([10, 8]); g.lineWidth = 3; g.strokeRect((W - bw) / 2, H * 0.07, bw, bh); g.setLineDash([]);
  let chk = { corpo: false, distancia: false, vista: false, dica: vista.instr };
  if (L) {
    chk = checarCaptura(L, W, H, vista);
    const P = (i) => [L[i].x * W, L[i].y * H], u = Math.max(W, H) / 600;
    g.strokeStyle = 'rgba(39,192,201,.9)'; g.lineWidth = 3 * u; for (const [a, b] of CON) { if (L[a].visibility < 0.4 || L[b].visibility < 0.4) continue; g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
    const hip = [(L[23].x + L[24].x) / 2, (L[23].y + L[24].y) / 2, L[0].x, L[0].y];
    guiada.hist.push(hip); if (guiada.hist.length > 20) guiada.hist.shift();
  } else guiada.hist = [];
  const H2 = guiada.hist, mov = H2.length >= 12 ? Math.max(...[0, 1, 2, 3].map((k) => Math.max(...H2.map((h) => h[k])) - Math.min(...H2.map((h) => h[k])))) : 1;
  const parado = mov < 0.012, tudo = chk.corpo && chk.distancia && chk.vista && parado;
  $('chk').innerHTML = [['Corpo inteiro', chk.corpo], ['Distância', chk.distancia], ['Vista certa', chk.vista], ['Parado', parado]].map(([t, o]) => `<span class="${o ? 'ok' : ''}">${o ? '✓' : '○'} ${t}</span>`).join('');
  const dica = !L ? 'Entre no quadro, de corpo inteiro.' : chk.corpo && chk.distancia && chk.vista && !parado ? 'Fique parado.' : chk.dica;
  $('insS').textContent = dica;
  if (dica !== guiada.ultFala && now - guiada.ultT > 3500) { falar(dica); guiada.ultFala = dica; guiada.ultT = now; }
  if (tudo) { guiada.okDesde ||= now; const t = now - guiada.okDesde, n = 3 - Math.floor(t / 1000);
    if (t > 300 && !guiada.contou) { guiada.contou = true; falar('Três, dois, um'); }
    $('cd').textContent = n > 0 ? n : '';
    if (t >= 3000) { capturar(); return; }
  } else { guiada.okDesde = 0; guiada.contou = false; $('cd').textContent = ''; }
  loop = requestAnimationFrame(tick);
}
async function capturar() {
  const vid = $('vid'), c = document.createElement('canvas'); c.width = vid.videoWidth; c.height = vid.videoHeight; c.getContext('2d').drawImage(vid, 0, 0);
  $('cd').textContent = '✓'; const v = VISTAS[guiada.i];
  const ok = await registrar(v.id, c);
  if (!guiada) return;
  if (!ok) { guiada.okDesde = 0; guiada.contou = false; loop = requestAnimationFrame(tick); return; }
  const prox = guiada.so ? -1 : VISTAS.findIndex((x) => !fotos[x.id]);
  if (prox < 0) { falar('Fotos concluídas. Veja o resultado abaixo.'); pararCam(); $('res').scrollIntoView({ behavior: 'smooth' }); return; }
  guiada.i = prox; guiada.okDesde = 0; guiada.contou = false; guiada.hist = []; $('cd').textContent = '';
  falar('Foto capturada.'); setTimeout(() => { if (guiada) anunciar(); }, 900); cards(); loop = requestAnimationFrame(tick);
}

// ---------- resultado ----------
function render() { gauge(); radar(); corpo(); popup(); fotosAnot(); tabela(); plano(); }
function gauge() {
  const n = res.nota ?? 0, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, ang = a0 + (a1 - a0) * n / 100, R = 80, cx = 110, cy = 100;
  const pt = (a) => [cx + R * Math.cos(a), cy + R * Math.sin(a)], arc = (s, e) => { const [x0, y0] = pt(s), [x1, y1] = pt(e); return `M${x0} ${y0} A${R} ${R} 0 ${e - s > Math.PI ? 1 : 0} 1 ${x1} ${y1}`; };
  const cor = n >= 85 ? 'var(--teal)' : n >= 70 ? 'var(--amb)' : 'var(--mag)';
  $('gauge').innerHTML = `<path d="${arc(a0, a1)}" stroke="var(--line)" stroke-width="14" fill="none" stroke-linecap="round"/><path d="${arc(a0, ang)}" stroke="${cor}" stroke-width="14" fill="none" stroke-linecap="round"/><text x="110" y="104" text-anchor="middle" font-size="46" font-weight="800" fill="var(--ink)">${res.nota ?? '–'}</text><text x="110" y="126" text-anchor="middle" font-size="13" fill="var(--mut)">/100 · ${esc(res.rot)}</text>`;
  $('resumo').textContent = res.resumo + (Object.values(fotos).some((f) => f.an && f.an.estimada) ? ' Informe a altura para medidas em cm mais confiáveis.' : '');
}
function radar() {
  const s = $('radar'), W = s.clientWidth, H = s.clientHeight; if (!W) return;
  const D = REGIOES.map((r) => ({ ...r, v: res.dominios[r.id] })), cx = W / 2, cy = H / 2 + 6, R = Math.min(W * 0.3, H * 0.36), n = D.length;
  const P = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
  let g = ''; for (const k of [0.25, 0.5, 0.75, 1]) g += `<polygon points="${D.map((_, i) => P(i, R * k).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`;
  D.forEach((d, i) => { const [x, y] = P(i, R), [lx, ly] = P(i, R + 22); g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/><text x="${lx}" y="${ly}" text-anchor="${Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}" font-size="12" fill="var(--mut)">${esc(d.nome)}</text><text x="${lx}" y="${ly + 15}" text-anchor="${Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}" font-size="13" font-weight="700" fill="var(--ink)">${d.v ?? '–'}</text>`; });
  g += `<polygon points="${D.map((d, i) => P(i, R * (d.v ?? 0) / 100).join(',')).join(' ')}" fill="var(--teal)" fill-opacity=".18" stroke="var(--teal)" stroke-width="2"/>`;
  g += D.map((d, i) => { const [x, y] = P(i, R * (d.v ?? 0) / 100); return `<circle cx="${x}" cy="${y}" r="4" fill="var(--teal)"/>`; }).join('');
  s.innerHTML = g;
}
new ResizeObserver(() => { if (res) radar(); }).observe($('radar'));
const piorDe = (rid) => { const it = res.itens.filter((i) => i.regiao === rid && i.nivel); return !it.length ? 'na' : it.some((i) => i.nivel === 'err') ? 'err' : it.some((i) => i.nivel === 'lim') ? 'lim' : 'ok'; };
function corpo() {
  const HS = { cabeca: [[60, 20], [44, 20]], ombros: [[60, 50], [44, 52]], tronco: [[60, 92], [44, 92]], pelve: [[60, 132], [44, 134]], joelhos: [[60, 190], [44, 190]], global: [[60, 246], [44, 246]] };
  const dot = (rid, [x, y]) => { const c = COR[piorDe(rid)], on = rid === regiaoSel; return `<g class="rg" data-r="${rid}" role="button" tabindex="0" aria-label="${esc(REGIOES.find((r) => r.id === rid).nome)}"><circle cx="${x}" cy="${y}" r="${on ? 9 : 7}" fill="${c}" stroke="#fff" stroke-width="2"/>${on ? `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="${c}" stroke-width="2"/>` : ''}</g>`; };
  const frente = `<svg viewBox="0 0 120 262" aria-label="Vista de frente"><g fill="var(--line)"><circle cx="60" cy="20" r="13"/><rect x="54" y="32" width="12" height="8" rx="3"/><path d="M38 42 Q60 36 82 42 L86 96 Q84 122 80 134 L40 134 Q36 122 34 96 Z"/><path d="M38 44 L26 100 L22 132 L28 133 L36 102 L42 60 Z"/><path d="M82 44 L94 100 L98 132 L92 133 L84 102 L78 60 Z"/><path d="M41 132 L59 132 L57 196 L55 248 L45 248 L44 196 Z"/><path d="M61 132 L79 132 L76 196 L75 248 L65 248 L63 196 Z"/></g>
    <line x1="60" y1="4" x2="60" y2="256" stroke="var(--mut)" stroke-dasharray="2 3" stroke-width=".8"/>${Object.entries(HS).map(([k, v]) => dot(k, v[0])).join('')}<text x="60" y="260" text-anchor="middle" font-size="8" fill="var(--mut)">frente</text></svg>`;
  const lado = `<svg viewBox="0 0 88 262" aria-label="Vista de perfil"><g fill="var(--line)"><circle cx="44" cy="20" r="12"/><path d="M50 30 L46 40 L40 40 Z"/><path d="M34 40 Q46 36 54 42 L56 96 Q56 122 52 134 L34 134 Q30 110 32 90 Z"/><path d="M40 44 L48 98 L50 130 L45 131 L41 100 L36 58 Z"/><path d="M34 132 L52 132 L50 196 L52 246 L42 248 L40 196 Z"/></g>
    <line x1="46" y1="4" x2="46" y2="256" stroke="var(--mut)" stroke-dasharray="2 3" stroke-width=".8"/>${Object.entries(HS).map(([k, v]) => dot(k, v[1])).join('')}<text x="44" y="260" text-anchor="middle" font-size="8" fill="var(--mut)">perfil</text></svg>`;
  $('body').innerHTML = frente + lado + `<div class="legend">${['ok', 'lim', 'err', 'na'].map((k) => `<span><i style="background:${COR[k]}"></i>${k === 'na' ? 'sem medida' : NIV[k]}</span>`).join('')}</div>`;
}
$('body').addEventListener('click', (e) => { const g = e.target.closest('.rg'); if (g) { regiaoSel = g.dataset.r; corpo(); popup(); } });
$('body').addEventListener('keydown', (e) => { const g = e.target.closest('.rg'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); regiaoSel = g.dataset.r; corpo(); popup(); } });
function popup() {
  const r = REGIOES.find((x) => x.id === regiaoSel), it = res.itens.filter((i) => i.regiao === regiaoSel);
  $('pop').innerHTML = `<span class="tag">${esc(r.nome)}</span>` + (it.length ? it.map((i) => `<div class="pi"><b style="font-size:14px">${esc(i.nome)}</b><div class="v"><b>${nv(i.valor)}${esc(i.un)}</b>${i.nivel ? `<span class="badge ${i.nivel}">${NIV[i.nivel]}</span>` : ''}</div>
    <dl>${i.dir ? `<dt>Direção</dt><dd>${esc(i.dir)}</dd>` : ''}<dt>Faixa de referência</dt><dd>${esc(i.faixa)}</dd>${okn(i.cm) && i.un !== ' cm' ? `<dt>Em cm</dt><dd>${nv(Math.abs(i.cm))} cm</dd>` : ''}</dl><p>${esc(i.signif)}</p></div>`).join('') : '<p class="note">Nenhuma medida desta região nas fotos enviadas.</p>');
}
function desenharFoto(f, maxW = 640) {
  const c = document.createElement('canvas'), k = Math.min(1, maxW / f.W); c.width = Math.round(f.W * k); c.height = Math.round(f.H * k);
  const g = c.getContext('2d'); g.drawImage(f.canvas, 0, 0, c.width, c.height); g.scale(k, k);
  const an = f.an, d = an.desenho, u = Math.max(f.W, f.H) / 700, byId = Object.fromEntries(an.itens.map((i) => [i.id, i]));
  // grade de 10 cm (parede quadriculada)
  const passo = 10 / an.cmpx; g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1 * u;
  for (let x = (d.prumo ? d.prumo.x : f.W / 2) % passo; x < f.W; x += passo) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, f.H); g.stroke(); }
  for (let y = f.H % passo; y < f.H; y += passo) { g.beginPath(); g.moveTo(0, y); g.lineTo(f.W, y); g.stroke(); }
  if (d.prumo) { g.setLineDash([8 * u, 6 * u]); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(d.prumo.x, Math.max(0, d.prumo.y0)); g.lineTo(d.prumo.x, Math.min(f.H, d.prumo.y1)); g.stroke(); g.setLineDash([]); }
  const label = (x, y, t, cor) => { g.font = `700 ${Math.round(15 * u)}px Inter,sans-serif`; const w = g.measureText(t).width + 12 * u; x = Math.max(2, Math.min(f.W - w - 2, x)); g.fillStyle = cor; g.beginPath(); g.roundRect(x, y - 15 * u, w, 22 * u, 6 * u); g.fill(); g.fillStyle = '#fff'; g.fillText(t, x + 6 * u, y + 1 * u); };
  for (const l of d.linhas) {
    const it = byId[l.id], cor = COR[it && it.nivel || 'na']; g.strokeStyle = cor; g.lineWidth = 4 * u;
    if (l.c) { g.beginPath(); g.moveTo(l.a.x, l.a.y); g.lineTo(l.b.x, l.b.y); g.lineTo(l.c.x, l.c.y); g.stroke(); if (it) label(l.b.x + 12 * u, l.b.y, `${nv(it.valor)}${it.un}`, cor); continue; }
    if (['ombros', 'pelve', 'cabecaInc'].includes(l.id)) { // linha estendida e rótulo
      const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, e = 0.35; g.beginPath(); g.moveTo(l.a.x - dx * e, l.a.y - dy * e); g.lineTo(l.b.x + dx * e, l.b.y + dy * e); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5 * u; g.setLineDash([4 * u, 4 * u]); g.beginPath(); g.moveTo(l.a.x - dx * e, (l.a.y + l.b.y) / 2); g.lineTo(l.b.x + dx * e, (l.a.y + l.b.y) / 2); g.stroke(); g.setLineDash([]);
      if (it) label(Math.max(l.a.x, l.b.x) + Math.abs(dx) * e + 6 * u, (l.a.y + l.b.y) / 2, `${nv(it.valor)}°`, COR[it.nivel]);
    } else { g.beginPath(); g.moveTo(l.a.x, l.a.y); g.lineTo(l.b.x, l.b.y); g.stroke(); }
  }
  if (d.offsets) for (const o of d.offsets) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(d.prumo.x, o.y); g.stroke(); if (o.nome !== 'tornozelo') label(Math.max(o.x, d.prumo.x) + 8 * u, o.y + 6 * u, `${o.cm > 0 ? '+' : ''}${nv(o.cm)} cm`, 'rgba(12,20,22,.8)'); }
  for (const p of d.pontos) { g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, 5 * u, 0, 7); g.fill(); g.strokeStyle = '#009DA6'; g.lineWidth = 2 * u; g.stroke(); }
  return c;
}
function fotosAnot() {
  const el = $('fotos'); el.innerHTML = '';
  for (const v of VISTAS) {
    const f = fotos[v.id], fig = document.createElement('figure');
    if (f && f.an) { fig.append(desenharFoto(f)); } else { const p = document.createElement('div'); p.style.cssText = 'aspect-ratio:3/4;display:grid;place-items:center;color:#93a9ac;font-size:13px'; p.textContent = 'sem foto'; fig.append(p); }
    const cap = document.createElement('figcaption'); cap.textContent = v.nome + (v.tipo === 'lat' ? ' · fio de prumo e distâncias' : ' · linhas de nível'); fig.append(cap); el.append(fig);
  }
}
function tabela() {
  let h = '<thead><tr><th>Medida</th><th>Valor</th><th>Direção</th><th>Faixa</th><th>Situação</th></tr></thead><tbody>';
  for (const r of REGIOES) {
    const it = res.itens.filter((i) => i.regiao === r.id); if (!it.length) continue;
    h += `<tr class="grp"><td colspan="5">${esc(r.nome)} · ${res.dominios[r.id] ?? '–'}/100</td></tr>` + it.map((i) => `<tr><td>${esc(i.nome)}</td><td class="n">${nv(i.valor)}${esc(i.un)}</td><td class="dr">${esc(i.dir || '')}</td><td class="fx">${esc(i.faixa)}</td><td class="${i.nivel || ''}">${i.nivel ? NIV[i.nivel] : 'informativo'}</td></tr>`).join('');
  }
  $('itens').innerHTML = h + '</tbody>';
}
function plano() {
  $('plano').innerHTML = res.plano.length ? res.plano.map((p) => `<article class="pc ${p.nivel}"><h3>${esc(p.titulo)}</h3><p>${esc(p.motivo)}</p><ul>${p.ex.map(([n, d]) => `<li>${esc(n)} <span>· ${esc(d)}</span></li>`).join('')}</ul></article>`).join('')
    : '<p class="note">Nenhum desvio acima das faixas de referência: manter o programa atual e reavaliar na próxima data.</p>';
  if (!$('prox').value) { const d = new Date(); d.setDate(d.getDate() + 30); $('prox').value = d.toLocaleDateString('sv'); }
}

// ---------- salvar, resumo, PDF ----------
const regs = () => ls.get('fvmov-posturas-v1', []);
function textoResumo() {
  const nm = $('nome').value.trim() || 'Sem nome', L = [`Avaliação postural — ${nm} — ${new Date().toLocaleDateString('pt-BR')}`, res.resumo, ''];
  for (const r of REGIOES) { const it = res.itens.filter((i) => i.regiao === r.id && i.nivel && i.nivel !== 'ok'); if (it.length) L.push(`${r.nome}: ` + it.map((i) => `${i.nome.toLowerCase()} ${nv(i.valor)}${i.un}${i.dir ? ' (' + i.dir + ')' : ''}`).join('; ')); }
  if (res.plano.length) L.push('', 'Plano: ' + res.plano.map((p) => `${p.titulo} (${p.ex.map((e) => e[0]).join(', ')})`).join(' · '));
  if ($('nota').value.trim()) L.push('', 'Nota do profissional: ' + $('nota').value.trim());
  L.push('', 'Protótipo experimental, sem validação clínica.'); return L.join('\n');
}
$('bCopiar').onclick = async () => { try { if (navigator.share) { await navigator.share({ text: textoResumo() }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(textoResumo()); msg('Resumo copiado.'); } catch { msg('Não foi possível copiar aqui.'); } };
$('bSalvar').onclick = () => {
  if (!res) return; const all = regs(), nm = $('nome').value.trim() || 'Sem nome';
  all.push({ id: Date.now(), quando: new Date().toISOString(), nome: nm, altura: altura(), nota: res.nota, dominios: res.dominios, vistas: VISTAS.filter((v) => fotos[v.id]).map((v) => v.id),
    itens: res.itens.map((i) => ({ id: i.id, vista: i.vista, nome: i.nome, valor: +i.valor.toFixed(2), un: i.un, dir: i.dir, nivel: i.nivel })), plano: res.plano.map((p) => p.titulo), notaProf: $('nota').value.trim(), prox: $('prox').value });
  msg(ls.set('fvmov-posturas-v1', all.slice(-200)) ? 'Avaliação salva neste aparelho (só as medidas, sem as fotos).' : 'Este navegador não permite salvar; use o PDF.');
  $('eP').value = nm; evoFill();
};
function baixar(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }
const loadPdf = () => (window.jspdf ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload = ok; s.onerror = () => no(new Error('biblioteca de PDF não carregou')); document.head.append(s); }));
function radarPng() {
  const c = document.createElement('canvas'); c.width = 900; c.height = 640; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 640);
  const D = REGIOES.map((r) => ({ ...r, v: res.dominios[r.id] })), cx = 450, cy = 330, R = 220, n = D.length, P = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
  g.strokeStyle = '#d6e5e6'; g.lineWidth = 2; for (const k of [0.25, 0.5, 0.75, 1]) { g.beginPath(); D.forEach((_, i) => { const [x, y] = P(i, R * k); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke(); }
  g.font = '26px sans-serif'; g.textBaseline = 'middle';
  D.forEach((d, i) => { const [x, y] = P(i, R); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); const [lx, ly] = P(i, R + 48); g.textAlign = Math.abs(lx - cx) < 10 ? 'center' : lx > cx ? 'left' : 'right'; g.fillStyle = '#566b6e'; g.fillText(d.nome, lx, ly - 14); g.fillStyle = '#0f1f22'; g.font = 'bold 28px sans-serif'; g.fillText(String(d.v ?? '–'), lx, ly + 18); g.font = '26px sans-serif'; });
  g.fillStyle = 'rgba(0,157,166,.18)'; g.strokeStyle = '#009DA6'; g.lineWidth = 4; g.beginPath(); D.forEach((d, i) => { const [x, y] = P(i, R * (d.v ?? 0) / 100); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.stroke();
  return c.toDataURL('image/jpeg', 0.9);
}
$('bPdf').onclick = async () => {
  if (!res) return; try { await loadPdf(); } catch (e) { msg('Não consegui gerar o PDF: ' + e.message); return; }
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4' }); let y = 18;
  const T = (t, sz = 10.5, cor = [15, 31, 34], b = false, x = 14, w = 182) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(sz); doc.setTextColor(...cor); const L = doc.splitTextToSize(t, w); if (y + L.length * sz * 0.45 > 286) { doc.addPage(); y = 18; } doc.text(L, x, y); y += L.length * sz * 0.45 + 2; };
  doc.setFillColor(0, 157, 166); doc.rect(0, 0, 210, 6, 'F');
  T('Avaliação postural por fotos', 17, [15, 31, 34], true); T(`${$('nome').value.trim() || 'Sem nome'} · ${altura() ? altura() + ' cm · ' : ''}${new Date().toLocaleString('pt-BR')}`, 10.5, [86, 107, 110]);
  y += 2; doc.setFont('helvetica', 'bold'); doc.setFontSize(40); doc.setTextColor(0, 157, 166); doc.text(String(res.nota ?? '–'), 14, y + 14); doc.setFontSize(11); doc.setTextColor(86, 107, 110); doc.text(`/100 · ${res.rot}`, 14 + doc.getTextWidth(String(res.nota)) * 40 / 11 * 0.36 + 18, y + 14);
  doc.addImage(radarPng(), 'JPEG', 100, y - 4, 96, 68); y += 22; const yR = y + 44;
  T(res.resumo, 10.5, [15, 31, 34], false, 14, 82); y = Math.max(y, yR) + 2;
  const fs = VISTAS.filter((v) => fotos[v.id] && fotos[v.id].an);
  if (fs.length) { if (y > 150) { doc.addPage(); y = 18; } T('Fotos com marcações', 12, [15, 31, 34], true); const w = 44, gap = 2.6; let x = 14, hmax = 0;
    fs.forEach((v) => { const c = desenharFoto(fotos[v.id], 700), h = w * c.height / c.width; doc.addImage(c.toDataURL('image/jpeg', 0.85), 'JPEG', x, y, w, h); doc.setFontSize(8); doc.setTextColor(86, 107, 110); doc.text(v.nome, x, y + h + 4); x += w + gap; hmax = Math.max(hmax, h); });
    y += hmax + 10; }
  doc.addPage(); y = 18; T('Medidas', 12, [15, 31, 34], true);
  for (const r of REGIOES) { const it = res.itens.filter((i) => i.regiao === r.id); if (!it.length) continue; T(`${r.nome} · ${res.dominios[r.id] ?? '–'}/100`, 10.5, [0, 120, 128], true);
    for (const i of it) T(`${i.nome}: ${nv(i.valor)}${i.un}${i.dir ? ' · ' + i.dir : ''} · faixa ${i.faixa}${i.nivel ? ' · ' + NIV[i.nivel] : ''}`, 9.5); y += 1; }
  y += 3; T('Plano de ação (sugestões para revisão profissional)', 12, [15, 31, 34], true);
  if (res.plano.length) for (const p of res.plano) { T(p.titulo, 10.5, [15, 31, 34], true); T(p.motivo, 9.5, [86, 107, 110]); for (const [n, d] of p.ex) T(`• ${n} — ${d}`, 9.5); } else T('Nenhum desvio acima das faixas de referência.', 9.5);
  if ($('nota').value.trim()) { y += 2; T('Nota do profissional', 11, [15, 31, 34], true); T($('nota').value.trim(), 9.5); }
  if ($('prox').value) T('Próxima avaliação: ' + new Date($('prox').value + 'T12:00').toLocaleDateString('pt-BR'), 10, [15, 31, 34], true);
  y += 3; T('Protótipo experimental, sem validação clínica. Fotogrametria 2D com pontos do MediaPipe Pose, sem marcadores anatômicos; depende de câmera nivelada e perpendicular. Faixas de referência do protótipo, para triagem e acompanhamento, não para diagnóstico.', 8.5, [86, 107, 110]);
  baixar(`postura-${($('nome').value.trim() || 'avaliacao').normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase()}-${new Date().toLocaleDateString('sv')}.pdf`, doc.output('blob')); msg('PDF gerado.');
};

// ---------- evolução ----------
function evoFill() {
  const all = regs(), nomes = [...new Set(all.map((r) => r.nome))], cur = $('eP').value || $('nome').value.trim();
  $('pessoas').innerHTML = [...new Set([...nomes, ...Object.keys(ls.get('fvmov-perfis', {}))])].map((n) => `<option value="${esc(n)}">`).join('');
  $('eP').innerHTML = nomes.map((n) => `<option>${esc(n)}</option>`).join('') || '<option value="">—</option>';
  if (nomes.includes(cur)) $('eP').value = cur;
  const R = all.filter((r) => r.nome === $('eP').value); evoChart(R); comparar(R); historico(R);
}
$('eP').onchange = () => evoFill();
function evoChart(R) {
  const s = $('evo'), W = s.clientWidth, H = s.clientHeight; if (!W) return;
  if (!R.length) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="var(--mut)">Salve avaliações para ver a evolução aqui.</text>`; return; }
  const pts = R.map((r) => ({ t: new Date(r.quando).getTime(), v: r.nota })), last = R[R.length - 1], prox = last.prox ? new Date(last.prox + 'T12:00').getTime() : null;
  const t0 = pts[0].t, t1 = Math.max(prox || 0, pts[pts.length - 1].t) || t0 + 1, pl = 40, pr = 24, pt = 18, pb = 30, span = t1 - t0 || 864e5;
  const X = (t) => pl + (t - t0) / span * (W - pl - pr), Y = (v) => pt + (1 - (v - 40) / 60) * (H - pt - pb);
  let g = ''; for (const v of [40, 60, 80, 100]) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${v}</text>`;
  if (pts.length > 1) g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p.t) + ' ' + Y(Math.max(40, p.v))).join('')}" fill="none" stroke="var(--teal)" stroke-width="2.5"/>`;
  const lp = pts[pts.length - 1];
  if (prox && prox > lp.t) g += `<line x1="${X(lp.t)}" y1="${Y(Math.max(40, lp.v))}" x2="${X(prox)}" y2="${Y(Math.max(40, lp.v))}" stroke="var(--teal)" stroke-dasharray="5 5"/><circle cx="${X(prox)}" cy="${Y(Math.max(40, lp.v))}" r="9" fill="none" stroke="var(--teal)" stroke-dasharray="3 3"/><text x="${X(prox)}" y="${Y(Math.max(40, lp.v)) + 4}" text-anchor="middle" font-size="11" fill="var(--teal)">?</text><text x="${X(prox)}" y="${H - 10}" text-anchor="end" font-size="11" fill="var(--teal)">próxima ${new Date(prox).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>`;
  g += pts.map((p) => `<circle cx="${X(p.t)}" cy="${Y(Math.max(40, p.v))}" r="6" fill="var(--teal)"/><text x="${X(p.t)}" y="${Y(Math.max(40, p.v)) - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${p.v}</text>`).join('');
  g += `<text x="${X(pts[0].t)}" y="${H - 10}" text-anchor="start" font-size="11" fill="var(--mut)">${new Date(pts[0].t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>`;
  s.innerHTML = g;
}
new ResizeObserver(() => evoChart(regs().filter((r) => r.nome === $('eP').value))).observe($('evo'));
function comparar(R) {
  if (R.length < 2) { $('cmp').innerHTML = ''; return; }
  const a = R[R.length - 2], b = R[R.length - 1], mapA = Object.fromEntries(a.itens.map((i) => [i.vista + i.id, i]));
  const linhas = b.itens.filter((i) => i.nivel && mapA[i.vista + i.id]).map((i) => { const o = mapA[i.vista + i.id], d = Math.abs(i.valor) - Math.abs(o.valor), melhor = i.id === 'pelveFT' ? Math.abs(i.valor - 1.5) < Math.abs(o.valor - 1.5) : d < 0;
    return `<tr><td>${esc(i.nome)}</td><td>${nv(o.valor)}${esc(i.un)}</td><td>${nv(i.valor)}${esc(i.un)}</td><td class="${Math.abs(d) < 0.3 ? '' : melhor ? 'ok' : 'err'}">${Math.abs(d) < 0.3 ? '=' : (melhor ? '▼ melhorou ' : '▲ piorou ') + nv(Math.abs(d))}</td></tr>`; });
  $('cmp').innerHTML = `<thead><tr><th>Medida</th><th>${esc(new Date(a.quando).toLocaleDateString('pt-BR'))}</th><th>${esc(new Date(b.quando).toLocaleDateString('pt-BR'))}</th><th>Mudança</th></tr></thead><tbody><tr><td><b>Nota postural</b></td><td>${a.nota}</td><td>${b.nota}</td><td class="${b.nota >= a.nota ? 'ok' : 'err'}">${b.nota === a.nota ? '=' : (b.nota > a.nota ? '+' : '') + (b.nota - a.nota)}</td></tr>${linhas.join('')}</tbody>`;
}
function historico(R) {
  $('hist').innerHTML = R.slice().reverse().slice(0, 30).map((r) => `<article class="hc"><b>Nota ${r.nota}/100</b><span class="d">${esc(new Date(r.quando).toLocaleString('pt-BR'))} · ${r.vistas.length} vista${r.vistas.length > 1 ? 's' : ''}</span><span>${r.plano.length ? 'Plano: ' + esc(r.plano.join(', ')) : 'Sem desvios relevantes'}</span><button data-del="${r.id}">Excluir</button></article>`).join('');
}
$('hist').onclick = (e) => { const id = e.target.dataset && e.target.dataset.del; if (!id) return; ls.set('fvmov-posturas-v1', regs().filter((r) => String(r.id) !== id)); evoFill(); };

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.addEventListener('error', (e) => status('Erro: ' + e.message));
window.addEventListener('unhandledrejection', (e) => status('Erro: ' + ((e.reason && e.reason.message) || e.reason)));
window.__post = { fotos, get res() { return res; }, registrar };
cards(); evoFill();
