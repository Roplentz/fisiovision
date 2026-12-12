// FisioVision Postura — avaliação postural por fotos (frente, perfis e costas), sem DOM.
// Entrada por vista: pontos do MediaPipe (x, y normalizados, visibilidade), largura e altura da imagem e a altura da pessoa (cm).
// Medidas em 2D no plano da foto; lados descritos pelo lado da PESSOA, deduzidos da posição na imagem e do tipo de vista.

export const VISTAS = [
  { id: 'frente', nome: 'Frente', tipo: 'front', instr: 'Fique de frente para a câmera, braços soltos e um pouco afastados do corpo.' },
  { id: 'esq', nome: 'Perfil esquerdo', tipo: 'lat', lado: 'L', instr: 'Vire o lado esquerdo do corpo para a câmera.' },
  { id: 'dir', nome: 'Perfil direito', tipo: 'lat', lado: 'R', instr: 'Vire o lado direito do corpo para a câmera.' },
  { id: 'costas', nome: 'Costas', tipo: 'back', instr: 'Fique de costas para a câmera, braços soltos.' },
];
export const REGIOES = [
  { id: 'cabeca', nome: 'Cabeça e pescoço' }, { id: 'ombros', nome: 'Ombros' }, { id: 'tronco', nome: 'Tronco' },
  { id: 'pelve', nome: 'Pelve' }, { id: 'joelhos', nome: 'Joelhos e pernas' }, { id: 'global', nome: 'Alinhamento global' },
];

const K = { nose: 0, earL: 7, earR: 8, shL: 11, shR: 12, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankL: 27, ankR: 28, heelL: 29, heelR: 30 };
const P = (lm, i, W, H) => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 1 });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
const deg = (r) => r * 180 / Math.PI;
const tilt = (a, b) => deg(Math.atan2(Math.abs(a.y - b.y), Math.abs(a.x - b.x) || 1e-6)); // inclinação de uma linha em relação à horizontal
const vertAng = (from, to) => deg(Math.atan2(to.x - from.x, from.y - to.y)); // segmento em relação à vertical (com sinal)
const ang3 = (a, b, c) => { const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y; return deg(Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1))))); };
const nv = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('pt-BR');
const nivel = (v, ok, lim) => (Math.abs(v) <= ok ? 'ok' : Math.abs(v) <= lim ? 'lim' : 'err');
const faixa = (ok, un) => `até ${nv(ok)}${un}`;

// tipo de vista pela largura dos ombros em relação ao tronco; perfil pelo lado mais visível
export function classificarVista(lm, W, H) {
  const sL = P(lm, K.shL, W, H), sR = P(lm, K.shR, W, H), hL = P(lm, K.hipL, W, H), hR = P(lm, K.hipR, W, H);
  const tor = Math.hypot(mid(sL, sR).x - mid(hL, hR).x, mid(sL, sR).y - mid(hL, hR).y) || 1, r = Math.abs(sL.x - sR.x) / tor;
  const visL = [K.shL, K.hipL, K.kneeL, K.ankL, K.earL].reduce((a, i) => a + (lm[i].visibility ?? 0), 0);
  const visR = [K.shR, K.hipR, K.kneeR, K.ankR, K.earR].reduce((a, i) => a + (lm[i].visibility ?? 0), 0);
  return { tipo: r > 0.42 ? 'frontal' : r < 0.3 ? 'lat' : 'obliqua', lado: visL >= visR ? 'L' : 'R', razao: r };
}

// verificação de enquadramento para a captura guiada
export function checarCaptura(lm, W, H, vista) {
  const pts = [K.nose, K.shL, K.shR, K.hipL, K.hipR, K.ankL, K.ankR, K.heelL, K.heelR].map((i) => P(lm, i, W, H));
  const dentro = pts.every((q) => q.x > W * 0.02 && q.x < W * 0.98 && q.y > H * 0.02 && q.y < H * 0.985);
  const visivel = [K.nose, K.ankL, K.ankR].every((i) => (lm[i].visibility ?? 0) > 0.5) || (vista.tipo === 'lat' && (lm[K.ankL].visibility > 0.5 || lm[K.ankR].visibility > 0.5));
  const alto = (Math.max(P(lm, K.heelL, W, H).y, P(lm, K.heelR, W, H).y) - P(lm, K.nose, W, H).y) / H;
  const c = classificarVista(lm, W, H);
  const vistaOk = vista.tipo === 'lat' ? c.tipo === 'lat' && c.lado === vista.lado : c.tipo === 'frontal';
  return {
    corpo: dentro && visivel, distancia: alto > 0.55 && alto < 0.93, vista: vistaOk, deteccao: c,
    dica: !visivel || !dentro ? 'Afaste-se: o corpo inteiro, da cabeça aos pés, precisa aparecer.' : alto <= 0.55 ? 'Chegue mais perto da câmera.' : alto >= 0.93 ? 'Afaste-se um pouco da câmera.'
      : !vistaOk ? (vista.tipo === 'lat' ? (c.tipo === 'lat' ? `Vire o outro lado: preciso do lado ${vista.lado === 'L' ? 'esquerdo' : 'direito'} voltado para a câmera.` : vista.instr) : vista.instr) : 'Fique parado.',
  };
}

// escala cm por pixel: nariz fica a ~90% da estatura acima do calcanhar
function escala(lm, W, H, alturaCm) {
  const n = P(lm, K.nose, W, H), hl = P(lm, K.heelL, W, H), hr = P(lm, K.heelR, W, H);
  const heelY = hl.v > 0.4 && hr.v > 0.4 ? Math.max(hl.y, hr.y) : hl.v > hr.v ? hl.y : hr.y, px = (heelY - n.y) / 0.9;
  return px > 0 ? alturaCm / px : null;
}

const SIGNIF = {
  ombros: 'Ombros em alturas diferentes podem refletir assimetria de força ou de tônus da musculatura escapular, escoliose funcional ou hábito postural.',
  pelve: 'Inclinação lateral da pelve pode vir de diferença de comprimento das pernas, fraqueza de glúteo médio ou apoio assimétrico.',
  cabecaInc: 'A cabeça inclinada para um lado costuma acompanhar tensão assimétrica do pescoço ou compensação dos ombros.',
  cabecaDesv: 'Cabeça deslocada da linha média do tronco.',
  troncoDesv: 'O tronco deslocado lateralmente em relação à pelve sugere compensação ou curva lateral da coluna.',
  valgo: 'No joelho em valgo, o joelho fica para dentro da linha quadril–tornozelo; no varo, para fora.',
  pernas: 'Diferença aparente de comprimento das pernas na foto; confirme com medida clínica (fita métrica).',
  peso: 'Quadril deslocado para um lado em relação aos pés indica mais carga sobre uma perna.',
  cabecaFrente: 'Cabeça projetada à frente dos ombros aumenta a carga na coluna cervical.',
  ombroFrente: 'Ombros à frente da linha do quadril sugerem protração escapular e postura curvada.',
  troncoInc: 'Tronco inclinado para frente ou para trás em relação à vertical.',
  pelveFT: 'Posição da pelve à frente ou atrás da linha do tornozelo (fio de prumo).',
  joelhoLat: 'Joelho travado para trás (hiperextensão) ou dobrado (flexo) em pé.',
  prumo: 'Inclinação do corpo inteiro (tornozelo → orelha) em relação à vertical.',
};

// ---------- medidas por vista ----------
export function analisarVista(lm, W, H, vistaId, alturaCm) {
  const vista = VISTAS.find((v) => v.id === vistaId), cmpx = escala(lm, W, H, alturaCm || 170), cm = (px) => px * cmpx;
  const itens = [], des = { linhas: [], pontos: [], prumo: null, rotulos: [] }, add = (o) => itens.push({ vista: vistaId, ...o });
  if (vista.tipo !== 'lat') {
    const front = vista.tipo === 'front';
    // lado da PESSOA a partir da posição na imagem: de frente, o lado esquerdo da imagem é o direito da pessoa
    const ladoImg = (x, cx) => ((x < cx) === front ? 'direito' : 'esquerdo');
    const a = P(lm, K.shL, W, H), b = P(lm, K.shR, W, H), ha = P(lm, K.hipL, W, H), hb = P(lm, K.hipR, W, H);
    const ea = P(lm, K.earL, W, H), eb = P(lm, K.earR, W, H), ka = P(lm, K.kneeL, W, H), kb = P(lm, K.kneeR, W, H), aa = P(lm, K.ankL, W, H), ab = P(lm, K.ankR, W, H);
    const sm = mid(a, b), hm = mid(ha, hb), am = mid(aa, ab), cx = am.x, larg = Math.abs(a.x - b.x) || 1;
    const alto = (p, q) => (p.y < q.y ? p : q);
    const linha = (p, q, id) => des.linhas.push({ a: p, b: q, id });
    // ombros
    let v = tilt(a, b); add({ id: 'ombros', regiao: 'ombros', nome: 'Diferença de altura dos ombros', valor: v, un: '°', dir: v < 0.5 ? 'nivelados' : `${ladoImg(alto(a, b).x, sm.x)} mais alto`, nivel: nivel(v, 3, 5), faixa: 'menos de 3°', signif: SIGNIF.ombros, cm: cm(Math.abs(a.y - b.y)) });
    linha(a, b, 'ombros');
    v = tilt(ha, hb); add({ id: 'pelve', regiao: 'pelve', nome: 'Inclinação lateral da pelve', valor: v, un: '°', dir: v < 0.5 ? 'nivelada' : `${ladoImg(alto(ha, hb).x, hm.x)} mais alto`, nivel: nivel(v, 3, 5), faixa: 'menos de 3°', signif: SIGNIF.pelve, cm: cm(Math.abs(ha.y - hb.y)) });
    linha(ha, hb, 'pelve');
    if (ea.v > 0.5 && eb.v > 0.5) { v = tilt(ea, eb); add({ id: 'cabecaInc', regiao: 'cabeca', nome: 'Inclinação lateral da cabeça', valor: v, un: '°', dir: v < 0.5 ? 'alinhada' : `inclina para o lado ${ladoImg(alto(ea, eb).x === ea.x ? eb.x : ea.x, (ea.x + eb.x) / 2)}`, nivel: nivel(v, 3, 6), faixa: 'menos de 3°', signif: SIGNIF.cabecaInc }); linha(ea, eb, 'cabecaInc'); }
    if (front) { const n = P(lm, K.nose, W, H), d = (n.x - sm.x) / larg * 100; add({ id: 'cabecaDesv', regiao: 'cabeca', nome: 'Desvio lateral da cabeça', valor: Math.abs(d), un: '%', dir: Math.abs(d) < 1 ? 'centrada' : `para o lado ${ladoImg(n.x, sm.x)}`, nivel: nivel(d, 5, 10), faixa: 'até 5% da largura dos ombros', signif: SIGNIF.cabecaDesv, cm: cm(Math.abs(n.x - sm.x)) }); des.pontos.push({ ...n, id: 'cabecaDesv' }); }
    v = (sm.x - hm.x) / larg * 100; add({ id: 'troncoDesv', regiao: 'tronco', nome: 'Desvio lateral do tronco', valor: Math.abs(v), un: '%', dir: Math.abs(v) < 1 ? 'centrado' : `para o lado ${ladoImg(sm.x, hm.x)}`, nivel: nivel(v, 4, 8), faixa: 'até 4% da largura dos ombros', signif: SIGNIF.troncoDesv, cm: cm(Math.abs(sm.x - hm.x)) });
    // joelhos (valgo positivo, varo negativo)
    for (const [h, k, an] of [[ha, ka, aa], [hb, kb, ab]]) {
      if (Math.min(h.v, k.v, an.v) < 0.5) continue;
      const lineX = h.x + (an.x - h.x) * ((k.y - h.y) / ((an.y - h.y) || 1)), medial = Math.abs(k.x - hm.x) < Math.abs(lineX - hm.x);
      const fppa = (180 - ang3(h, k, an)) * (medial ? 1 : -1), lado = ladoImg(k.x, hm.x);
      add({ id: 'joelho_' + (lado === 'direito' ? 'D' : 'E'), regiao: 'joelhos', nome: `Alinhamento do joelho ${lado}`, valor: Math.abs(fppa), un: '°', dir: Math.abs(fppa) < 1 ? 'alinhado' : fppa > 0 ? 'para dentro (valgo)' : 'para fora (varo)', nivel: nivel(fppa, 5, 10), faixa: 'até 5°', signif: SIGNIF.valgo, sinal: fppa });
      des.linhas.push({ a: h, b: k, c: an, id: 'joelho_' + (lado === 'direito' ? 'D' : 'E') });
    }
    const la = Math.hypot(ha.x - aa.x, ha.y - aa.y), lb = Math.hypot(hb.x - ab.x, hb.y - ab.y), dl = cm(Math.abs(la - lb));
    add({ id: 'pernas', regiao: 'joelhos', nome: 'Diferença aparente de comprimento das pernas', valor: dl, un: ' cm', dir: dl < 0.3 ? 'iguais' : `${ladoImg((la > lb ? ha : hb).x, hm.x)} maior`, nivel: nivel(dl, 1.5, 3), faixa: 'até 1,5 cm', signif: SIGNIF.pernas });
    const lp = Math.abs(aa.x - ab.x) || larg; v = (hm.x - am.x) / lp * 100;
    add({ id: 'peso', regiao: 'global', nome: 'Deslocamento do quadril sobre os pés', valor: Math.abs(v), un: '%', dir: Math.abs(v) < 2 ? 'centrado' : `para o lado ${ladoImg(hm.x, am.x)}`, nivel: nivel(v, 10, 20), faixa: 'até 10% da largura entre os pés', signif: SIGNIF.peso });
    add({ id: 'proporcao', regiao: 'global', nome: 'Proporção ombros / quadril (pontos articulares)', valor: larg / (Math.abs(ha.x - hb.x) || 1), un: '×', dir: '', nivel: null, faixa: 'informativo', signif: 'Largura entre os ombros dividida pela largura entre os quadris, medida nos pontos articulares (não é circunferência).' });
    des.prumo = { x: am.x, y0: Math.min(P(lm, K.nose, W, H).y, sm.y) - 30, y1: am.y };
    [a, b, ha, hb, ka, kb, aa, ab].forEach((q) => des.pontos.push(q));
  } else {
    const s = vista.lado === 'L' ? { ear: K.earL, sh: K.shL, hip: K.hipL, knee: K.kneeL, ank: K.ankL } : { ear: K.earR, sh: K.shR, hip: K.hipR, knee: K.kneeR, ank: K.ankR };
    const e = P(lm, s.ear, W, H), sh = P(lm, s.sh, W, H), hp = P(lm, s.hip, W, H), kn = P(lm, s.knee, W, H), an = P(lm, s.ank, W, H), no = P(lm, K.nose, W, H);
    const f = Math.sign(no.x - e.x) || 1; // +1: pessoa olhando para a direita da imagem
    const fr = (px) => px * f; // positivo = à frente
    const plumbX = an.x + f * (1.5 / cmpx); // fio de prumo ~1,5 cm à frente do maléolo
    let d = fr(e.x - sh.x), v = deg(Math.atan2(d, sh.y - e.y));
    add({ id: 'cabecaFrente', regiao: 'cabeca', nome: 'Cabeça à frente do ombro', valor: v, un: '°', dir: v > 2 ? `${nv(cm(d))} cm à frente` : v < -2 ? 'atrás do ombro' : 'alinhada', nivel: nivel(v, 15, 25), faixa: 'até 15°', signif: SIGNIF.cabecaFrente, cm: cm(d) });
    d = cm(fr(sh.x - hp.x)); add({ id: 'ombroFrente', regiao: 'ombros', nome: 'Ombro à frente da linha do quadril', valor: d, un: ' cm', dir: d > 0.5 ? 'à frente' : d < -0.5 ? 'atrás' : 'alinhado', nivel: d > 0 ? nivel(d, 3, 6) : nivel(d, 5, 8), faixa: 'até 3 cm à frente (ou 5 cm atrás)', signif: SIGNIF.ombroFrente });
    v = vertAng(hp, sh) * f; add({ id: 'troncoInc', regiao: 'tronco', nome: 'Inclinação do tronco', valor: v, un: '°', dir: Math.abs(v) < 1 ? 'vertical' : v > 0 ? 'para frente' : 'para trás', nivel: nivel(v, 3, 6), faixa: 'até 3°', signif: SIGNIF.troncoInc });
    d = cm(fr(hp.x - plumbX)); add({ id: 'pelveFT', regiao: 'pelve', nome: 'Posição frente–trás da pelve', valor: d, un: ' cm', dir: d > 0.5 ? 'à frente' : d < -0.5 ? 'atrás' : 'na linha', nivel: nivel(d - 1.5, 3.5, 6), faixa: 'de -2 a 5 cm', signif: SIGNIF.pelveFT });
    const lineX = hp.x + (an.x - hp.x) * ((kn.y - hp.y) / ((an.y - hp.y) || 1)), tras = fr(lineX - kn.x) > 0, ka = (180 - ang3(hp, kn, an)) * (tras ? 1 : -1);
    add({ id: 'joelhoLat', regiao: 'joelhos', nome: 'Joelho em pé (vista lateral)', valor: Math.abs(ka), un: '°', dir: Math.abs(ka) < 1 ? 'neutro' : ka > 0 ? 'hiperestendido' : 'flexionado', nivel: nivel(ka, 5, 10), faixa: 'até 5°', signif: SIGNIF.joelhoLat, sinal: ka });
    v = vertAng(an, e) * f; add({ id: 'prumo', regiao: 'global', nome: 'Alinhamento vertical do corpo', valor: v, un: '°', dir: Math.abs(v) < 0.5 ? 'vertical' : v > 0 ? 'inclinado para frente' : 'inclinado para trás', nivel: nivel(v, 3, 5), faixa: 'até 3°', signif: SIGNIF.prumo });
    for (const it of itens) it.nome += vista.lado === 'L' ? ' (perfil esq.)' : ' (perfil dir.)';
    des.prumo = { x: plumbX, y0: e.y - 40, y1: an.y + 10 };
    des.offsets = [['orelha', e], ['ombro', sh], ['quadril', hp], ['joelho', kn], ['tornozelo', an]].map(([n, q]) => ({ nome: n, x: q.x, y: q.y, cm: cm(fr(q.x - plumbX)) }));
    [e, sh, hp, kn, an].forEach((q) => des.pontos.push(q));
    des.linhas.push({ a: e, b: sh, id: 'cabecaFrente' }, { a: sh, b: hp, id: 'troncoInc' }, { a: hp, b: kn, c: an, id: 'joelhoLat' });
  }
  return { vista: vistaId, itens, desenho: des, cmpx, estimada: !alturaCm };
}

// ---------- consolidação: notas por região, nota geral, resumo e plano ----------
const PEN = { ok: 0, lim: 25, err: 55 };
const PLANO = {
  ombros: { titulo: 'Igualar os ombros', ex: [['Remada unilateral com halter', '3 × 12, começando pelo lado mais baixo'], ['Elevação escapular controlada no espelho', '2 × 10, foco em simetria']] },
  pelve: { titulo: 'Estabilizar a pelve', ex: [['Abdução de quadril deitado de lado', '3 × 12 cada lado'], ['Prancha lateral', '3 × 20–30 s cada lado']] },
  cabecaInc: { titulo: 'Centralizar a cabeça', ex: [['Alongamento do trapézio superior', '3 × 30 s do lado tenso'], ['Retração cervical (queixo para trás)', '3 × 10, segurando 5 s']] },
  cabecaDesv: { titulo: 'Centralizar a cabeça', ex: [['Retração cervical (queixo para trás)', '3 × 10, segurando 5 s']] },
  troncoDesv: { titulo: 'Centralizar o tronco', ex: [['Prancha lateral', '3 × 20–30 s cada lado'], ['Bird-dog (perdigueiro)', '3 × 8 cada lado']] },
  joelho: { titulo: 'Alinhar os joelhos', ex: [['Abdução em concha (clam) com miniband', '3 × 15'], ['Agachamento com miniband nos joelhos', '3 × 10, joelho na direção do 2º dedo']] },
  pernas: { titulo: 'Confirmar comprimento das pernas', ex: [['Medida com fita métrica (EIAS ao maléolo medial)', 'avaliação clínica']] },
  peso: { titulo: 'Distribuir o peso entre as pernas', ex: [['Agachamento com apoio igual nos pés (balança ou espelho)', '3 × 10'], ['Apoio unipodal alternado', '3 × 30 s cada perna']] },
  cabecaFrente: { titulo: 'Trazer a cabeça para trás', ex: [['Retração cervical (queixo para trás)', '3 × 10, segurando 5 s'], ['Superman / Y-T-W em decúbito ventral', '3 × 10']] },
  ombroFrente: { titulo: 'Abrir os ombros', ex: [['Face pull ou remada alta com elástico', '3 × 12'], ['Alongamento de peitoral na porta', '3 × 30 s']] },
  troncoInc: { titulo: 'Alinhar o tronco', ex: [['Extensão torácica no rolo', '2 × 10'], ['Prancha frontal', '3 × 30 s']] },
  pelveFT: { titulo: 'Reposicionar a pelve', ex: [['Ponte de glúteo', '3 × 12'], ['Dead bug', '3 × 8 cada lado']] },
  joelhoLat: { titulo: 'Controlar os joelhos em pé', ex: [['Flexão de joelhos em pé com isquiotibiais (elástico)', '3 × 12'], ['Agachamento parcial sem travar os joelhos', '3 × 10']] },
  prumo: { titulo: 'Alinhar o corpo na vertical', ex: [['Treino de postura no espelho com fio de prumo', '2 min por dia'], ['Elevação de calcanhar com apoio', '3 × 15']] },
};
export function consolidar(analises) {
  const itens = analises.flatMap((a) => a.itens), dominios = {};
  for (const r of REGIOES) {
    const it = itens.filter((i) => i.regiao === r.id && i.nivel);
    dominios[r.id] = it.length ? Math.round(100 - it.reduce((s, i) => s + PEN[i.nivel], 0) / it.length) : null;
  }
  const vals = Object.values(dominios).filter((v) => v != null), nota = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  const rot = nota == null ? '–' : nota >= 85 ? 'Boa' : nota >= 70 ? 'Atenção moderada' : 'Atenção';
  const prob = itens.filter((i) => i.nivel === 'err' || i.nivel === 'lim').sort((a, b) => PEN[b.nivel] - PEN[a.nivel] || Math.abs(b.valor) - Math.abs(a.valor));
  const plano = [], vistos = new Set();
  for (const i of prob) {
    const key = i.id.startsWith('joelho_') ? 'joelho' : i.id, P2 = PLANO[key]; if (!P2 || vistos.has(P2.titulo)) continue;
    if ((key === 'ombroFrente' || key === 'cabecaFrente') && i.valor <= 0) continue; // plano só para projeção à frente
    vistos.add(P2.titulo); plano.push({ ...P2, motivo: `${i.nome}: ${nv(Math.abs(i.valor))}${i.un}${i.dir ? ', ' + i.dir : ''} (faixa: ${i.faixa}).`, nivel: i.nivel });
    if (plano.length === 3) break;
  }
  const melhor = REGIOES.filter((r) => dominios[r.id] != null).sort((a, b) => dominios[b.id] - dominios[a.id])[0];
  const pior = REGIOES.filter((r) => dominios[r.id] != null).sort((a, b) => dominios[a.id] - dominios[b.id])[0];
  const resumo = nota == null ? '' : `Nota postural ${nota}/100 (${rot.toLowerCase()}). ${melhor ? `Melhor região: ${melhor.nome.toLowerCase()} (${dominios[melhor.id]}).` : ''}${pior && pior !== melhor && dominios[pior.id] < 85 ? ` Pede mais atenção: ${pior.nome.toLowerCase()} (${dominios[pior.id]}).` : ''}${plano.length ? ` O plano começa por: ${plano.map((p) => p.titulo.toLowerCase()).join(', ')}.` : ' Nenhum desvio acima das faixas de referência.'}`;
  return { itens, dominios, nota, rot, plano, resumo, alertas: prob.length };
}
