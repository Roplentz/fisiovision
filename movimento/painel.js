// Painel desenhado em canvas para o vídeo exportado (9:16): leituras em cima, vídeo com marcações embaixo.
// Recebe um "estado" pronto (sem acessar o DOM) para poder ser reaproveitado.

const C = { bg: '#0c1416', card: '#142225', line: '#24393c', ink: '#eef6f6', mut: '#8fa7aa', teal: '#27c0c9', amb: '#f0a500', mag: '#ef5b8f', down: '#7d97a6' };
const nf = (v, d = 0) => (v == null || !isFinite(v) ? '–' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pt-BR'));

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function txt(g, s, x, y, size, color, weight = 400, align = 'left') { g.font = `${weight} ${size}px Inter, system-ui, sans-serif`; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }
function fit(g, s, max, size, weight) { let z = size; g.font = `${weight} ${z}px Inter, sans-serif`; while (g.measureText(s).width > max && z > 12) { z -= 1; g.font = `${weight} ${z}px Inter, sans-serif`; } return z; }

// st: { titulo, sub, nota, fases[], faseAtual, reps[{n, nota, segs[]}], repAtual, serie[{t,a,v}], unidade, tituloGrafico, t, t0, t1, bandas[{t0,t2,n}],
//       velAgora, velUn, subindo, live[{n,nome,val,cor}], dica{texto,nivel}, marca }
export function desenharPainel(g, W, H, st) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const P = 44; let y = 70;
  // título e nota
  const tz = fit(g, st.titulo.toUpperCase(), W - P * 2 - 260, 54, 800);
  txt(g, st.titulo.toUpperCase(), P, y, tz, C.ink, 800);
  if (st.nota != null) { txt(g, nf(st.nota), W - P - 74, y + 4, 76, C.ink, 800, 'right'); txt(g, '/100', W - P, y + 4, 24, C.teal, 600, 'right'); }
  y += 40; txt(g, st.sub, P, y, 26, C.mut, 500);
  // fases
  y += 28; const fw = (W - P * 2 - 3 * 10) / 4;
  st.fases.forEach((f, i) => { const on = f === st.faseAtual; g.fillStyle = on ? C.teal : C.card; rr(g, P + i * (fw + 10), y, fw, 50, 10); g.fill(); txt(g, f, P + i * (fw + 10) + fw / 2, y + 33, 24, on ? '#062024' : C.mut, 600, 'center'); });
  // cartões de repetição
  y += 66; const n = Math.max(1, Math.min(6, st.reps.length)), cw = (W - P * 2 - (n - 1) * 10) / n;
  for (let i = 0; i < n; i++) {
    const r = st.reps[i], x = P + i * (cw + 10), on = r && r.n === st.repAtual;
    g.fillStyle = C.card; rr(g, x, y, cw, 110, 12); g.fill(); if (on) { g.strokeStyle = C.teal; g.lineWidth = 4; g.stroke(); }
    txt(g, 'rep ' + (i + 1), x + 14, y + 32, 22, C.mut, 500);
    txt(g, r ? (r.nota != null ? nf(r.nota) : nf(r.rom) + '°') : '–', x + cw - 14, y + 70, 44, r ? C.ink : C.line, 800, 'right');
    const segs = r ? r.segs : []; const sw = segs.length ? (cw - 28 - (segs.length - 1) * 4) / segs.length : 0;
    segs.forEach((c, k) => { g.fillStyle = c === 'ok' ? C.teal : c === 'lim' ? C.amb : c === 'err' ? C.mag : C.line; g.fillRect(x + 14 + k * (sw + 4), y + 90, sw, 7); });
  }
  // gráfico
  y += 134; txt(g, st.tituloGrafico, P, y, 26, C.ink, 600); txt(g, `${nf(st.t - st.t0, 1)} de ${nf(st.t1 - st.t0, 1)} s`, W - P, y, 22, C.mut, 500, 'right');
  y += 16; const gh = 230, vh = 56, gx = P + 56, gw = W - P - gx; const S = st.serie || [];
  g.fillStyle = C.card; rr(g, P, y, W - P * 2, gh + vh + 20, 14); g.fill();
  if (S.length > 1) {
    let lo = Math.min(...S.map((s) => s.a)), hi = Math.max(...S.map((s) => s.a)); const pad = Math.max(2, (hi - lo) * 0.1); lo -= pad; hi += pad;
    const X = (t) => gx + (t - st.t0) / (st.t1 - st.t0 || 1) * (gw - 14), Y = (a) => y + 14 + (1 - (a - lo) / (hi - lo)) * (gh - 28);
    for (const b of st.bandas) { g.fillStyle = b.n % 2 ? 'rgba(39,192,201,.10)' : 'rgba(39,192,201,.05)'; g.fillRect(X(b.t0), y + 8, Math.max(2, X(b.t2) - X(b.t0)), gh - 16); txt(g, String(b.n), (X(b.t0) + X(b.t2)) / 2, y + 34, 22, C.mut, 600, 'center'); }
    txt(g, nf(hi - pad), gx - 10, y + 28, 20, C.mut, 500, 'right'); txt(g, nf(lo + pad), gx - 10, y + gh - 14, 20, C.mut, 500, 'right'); txt(g, st.unidade, gx - 10, y + gh + 4, 18, C.mut, 500, 'right');
    // linha: futuro apagado, passado forte, área sob o passado
    g.lineWidth = 3; g.strokeStyle = 'rgba(143,167,170,.35)'; g.beginPath(); S.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s.a)) : g.moveTo(X(s.t), Y(s.a)))); g.stroke();
    const past = S.filter((s) => s.t <= st.t);
    if (past.length > 1) {
      g.beginPath(); past.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s.a)) : g.moveTo(X(s.t), Y(s.a)))); g.lineTo(X(past[past.length - 1].t), y + gh - 8); g.lineTo(X(past[0].t), y + gh - 8); g.closePath();
      const gr = g.createLinearGradient(0, y, 0, y + gh); gr.addColorStop(0, 'rgba(39,192,201,.35)'); gr.addColorStop(1, 'rgba(39,192,201,0)'); g.fillStyle = gr; g.fill();
      g.lineWidth = 5; g.strokeStyle = C.teal; g.beginPath(); past.forEach((s, i) => (i ? g.lineTo(X(s.t), Y(s.a)) : g.moveTo(X(s.t), Y(s.a)))); g.stroke();
      const l = past[past.length - 1]; g.fillStyle = C.teal; g.beginPath(); g.arc(X(l.t), Y(l.a), 10, 0, 7); g.fill(); g.strokeStyle = C.bg; g.lineWidth = 3; g.stroke();
    }
    // barras de velocidade (subindo / descendo)
    const vy = y + gh + 4, vmax = Math.max(0.01, ...S.map((s) => Math.abs(s.v || 0))), step = Math.max(1, Math.floor(S.length / 140));
    for (let i = 0; i < S.length; i += step) { const s = S[i]; if (s.t > st.t) break; const hgt = Math.abs(s.v || 0) / vmax * (vh - 6); g.fillStyle = (s.v || 0) >= 0 ? C.teal : C.down; g.fillRect(X(s.t) - 2, vy + vh - hgt, 4, hgt); }
    txt(g, st.velUn, gx - 10, vy + vh - 4, 18, C.mut, 500, 'right');
    g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(X(st.t), y + 8); g.lineTo(X(st.t), vy + vh); g.stroke();
  }
  y += gh + vh + 20 + 26;
  // velocidade agora + lista ao vivo
  const colW = 360;
  const vtxt = nf(Math.abs(st.velAgora ?? NaN), st.velUn === 'm/s' ? 2 : 0), vz = fit(g, vtxt, colW - 90, 104, 800);
  txt(g, vtxt, P, y + 86, vz, C.ink, 800); const vw = g.measureText(vtxt).width;
  txt(g, st.velUn, P + 8, y + 126, 26, C.mut, 500);
  g.fillStyle = C.teal; g.beginPath(); const ax = Math.min(P + vw + 44, P + colW - 30), ay = y + 40; if (st.subindo) { g.moveTo(ax, ay - 20); g.lineTo(ax + 20, ay + 16); g.lineTo(ax - 20, ay + 16); } else { g.moveTo(ax, ay + 20); g.lineTo(ax + 20, ay - 16); g.lineTo(ax - 20, ay - 16); } g.fill();
  txt(g, st.dirTxt || (st.subindo ? 'subindo' : 'descendo'), ax, y + 92, 22, C.teal, 600, 'center');
  let ly = y + 10; const lx = P + colW + 20;
  for (const it of st.live) {
    g.fillStyle = it.cor; g.beginPath(); g.arc(lx + 16, ly + 12, 16, 0, 7); g.fill(); txt(g, String(it.n), lx + 16, ly + 20, 20, '#062024', 800, 'center');
    txt(g, it.nome, lx + 44, ly + 20, 24, C.ink, 500); txt(g, it.val, W - P, ly + 22, 30, it.cor, 700, 'right'); ly += 44;
  }
  y += Math.max(150, st.live.length * 44 + 10);
  // dica principal
  if (st.dica) {
    const cor = st.dica.nivel === 'ok' ? C.teal : st.dica.nivel === 'lim' ? C.amb : C.mag;
    g.fillStyle = cor; rr(g, P, y, W - P * 2, 64, 12); g.fill();
    const z = fit(g, st.dica.texto, W - P * 2 - 36, 28, 700); txt(g, st.dica.texto, P + 18, y + 42, z, '#0c1416', 700);
    y += 80;
  }
  return y;
}

// legenda pequena de rodapé
export function rodape(g, W, H, s) { txt(g, s, W / 2, H - 24, 22, 'rgba(238,246,246,.8)', 500, 'center'); }
