/* FINANCE OS INTELLIGENCE · fi-ui.js — aba "Consultor"
   Só monta HTML e guarda o histórico de conversa em 'fos_ai_hist' (local). Nunca altera os dados
   financeiros (fos2). Histórico de demonstração é separado do real. */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {};
  const KEY = 'fos_ai_hist', MAXH = 60;
  let ref = null, sess = { pending: null };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hide = () => !!(ref && ref.prefs && ref.prefs.hide);
  const T = s => esc(hide() ? String(s).replace(/-?R\$\s*\d[\d.,]*/g, 'R$ ••••') : s);
  const F = c => hide() ? 'R$ ••••' : FI.money.format(c);

  function css() {
    if (typeof document === 'undefined' || document.getElementById('fi-css')) return;
    const s = document.createElement('style'); s.id = 'fi-css';
    s.textContent = '.fi-hero{display:flex;gap:16px;align-items:center}.fi-ring{flex:none;width:92px;height:92px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--y) calc(var(--v)*1%),var(--c2) 0)}.fi-ring i{width:72px;height:72px;border-radius:50%;background:var(--c1);display:grid;place-items:center;font-style:normal;font-weight:800;font-size:26px}'
      + '.fi-chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.fi-chip{border:1px solid var(--ln);background:var(--c2);color:var(--tx);border-radius:99px;padding:9px 14px;font:inherit;font-size:13px;cursor:pointer}.fi-chip:hover{background:var(--c1)}'
      + '.fi-chat{display:flex;flex-direction:column;gap:12px}.fi-mq{align-self:flex-end;background:linear-gradient(120deg,var(--y),var(--b));color:var(--ink);border-radius:18px 18px 4px 18px;padding:10px 14px;max-width:90%;font-weight:600}'
      + '.fi-ma{background:var(--c2);border-radius:18px 18px 18px 4px;padding:14px}.fi-ma h4{margin:12px 0 4px;font-size:13px;color:var(--mu);font-weight:700}.fi-ma p{margin:8px 0}.fi-ma ul{margin:4px 0 8px;padding-left:20px}.fi-ma li{margin:4px 0}'
      + '.fi-v{font-weight:700;padding:10px 12px;border-radius:12px;background:var(--c1);border-left:4px solid var(--b);margin-bottom:8px}.fi-v.ok{border-color:var(--ok)}.fi-v.warn{border-color:#e8c36a}.fi-v.bad{border-color:var(--bad)}'
      + '.fi-warn{background:var(--c1);border-radius:12px;padding:10px 12px;margin:8px 0;font-size:13px;border-left:4px solid #e8c36a}'
      + '.fi-kv>div{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid var(--ln);font-size:14px}.fi-kv>div:last-child{border:0}.fi-kv span{color:var(--mu)}.fi-kv b{text-align:right}.fi-kv .ok b{color:var(--ok)}.fi-kv .bad b{color:var(--bad)}.fi-kv .warn b{color:#e8c36a}'
      + '.fi-ma details{margin-top:10px;font-size:13px;color:var(--mu)}.fi-ma summary{cursor:pointer;display:block}.fi-note{font-size:12px;color:var(--mu);margin-top:8px}'
      + '.fi-in{display:flex;gap:8px;margin-top:12px}.fi-in input{flex:1}.fi-in button{flex:none;width:auto;margin:0;padding:0 18px}'
      + '.fi-pr{display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--ln);font-size:14px}.fi-pr em{flex:none;font-style:normal;font-size:11px;font-weight:800;border-radius:99px;padding:3px 9px;height:fit-content;background:var(--c2)}.fi-pr .alta{color:var(--bad)}.fi-pr .media{color:#e8c36a}'
      + '@media(min-width:900px){#app>.fi-wide{grid-column:1/-1}}';
    document.head.appendChild(s);
  }
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const save = a => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(-MAXH))); } catch (e) { } };
  function hist(S) {
    let a = load();
    if (!S.demo && a.some(x => x.demo)) { a = a.filter(x => !x.demo); save(a); } // dados de demonstração não se misturam com os reais
    return a.map((x, i) => Object.assign({ _i: i }, x)).filter(x => !!x.demo === !!S.demo);
  }

  function blk(b) {
    if (b.t === 'p') return '<p>' + T(b.x) + '</p>';
    if (b.t === 'warn') return '<div class="fi-warn">' + T(b.x) + '</div>';
    const h = b.title ? '<h4>' + T(b.title) + '</h4>' : '';
    if (b.t === 'list') return h + '<ul>' + b.items.map(i => '<li>' + T(i) + '</li>').join('') + '</ul>';
    if (b.t === 'kv') return h + '<div class="fi-kv">' + b.rows.map(r => '<div class="' + esc(r[2] || '') + '"><span>' + T(r[0]) + '</span><b>' + T(r[1]) + '</b></div>').join('') + '</div>';
    return '';
  }
  function ansHtml(a, idx) {
    let h = a.verdict ? '<div class="fi-v ' + esc(a.verdict.level) + '">' + T(a.verdict.text) + '</div>' : '';
    h += (a.blocks || []).map(blk).join('');
    if (a.options) h += '<div class="fi-chips">' + a.options.map(o => '<button class="fi-chip" onclick="FI.ui.pick(' + idx + ",'" + esc(o.id) + "')\">" + T(o.label) + '</button>').join('') + '</div>';
    if (a.basis && a.basis.length) h += '<details><summary>Como cheguei a isso</summary><ul>' + a.basis.map(x => '<li>' + T(x) + '</li>').join('') + '</ul></details>';
    if (a.hypothetical) h += '<div class="fi-note">Valores citados na pergunta são hipotéticos e não foram salvos nos seus dados.</div>';
    if (a.followups && a.followups.length) h += '<div class="fi-chips">' + a.followups.map(q => '<button class="fi-chip" data-q="' + esc(q) + '" onclick="FI.ui.chip(this)">' + esc(q) + '</button>').join('') + '</div>';
    return h;
  }

  function view(S) {
    css(); ref = S;
    const snap = FI.snapshot.fromState(S), d = FI.diag.diagnose(snap), sc = d.score, L = d.liabilities, m = d.metrics;
    const cashFree = d.balance.toDateCents - L.dueNowCents, recs = FI.response.recommendations(snap, { hide: hide() });
    let h = '';
    h += '<div class="box fi-wide"><div class="fi-hero">' + (sc.value != null ? '<div class="fi-ring" style="--v:' + sc.value + '"><i>' + sc.value + '</i></div>' : '<div class="fi-ring" style="--v:0"><i>—</i></div>')
      + '<div><h3>Saúde financeira' + (S.demo ? ' <span class="tag">demonstração</span>' : '') + '</h3><p class="mu sm" style="margin:4px 0">' + (sc.value != null ? esc(sc.band) + ' · nota ' + esc(sc.status) + ' (' + Math.round(sc.coverage * 100) + '% dos critérios com dados)' : esc(sc.reason || 'Dados insuficientes.')) + '</p><p class="mu sm" style="margin:0">Não é avaliação de crédito.</p></div></div>'
      + '<details style="margin-top:12px"><summary class="mu sm" style="cursor:pointer">Ver critérios e fatores da nota</summary><div class="fi-kv" style="margin-top:8px">'
      + sc.factors.map(f => '<div class="' + (f.available ? (f.direction === 'diminui' ? 'bad' : f.direction === 'aumenta' ? 'ok' : '') : 'warn') + '"><span>' + esc(f.label) + ' · peso ' + f.weight + '</span><b>' + (f.available ? f.score + '/100' : 'sem dados') + '</b></div>').join('')
      + '</div><ul class="sm mu">' + sc.criteria.map(c => '<li><b>' + esc(c.label) + ':</b> ' + esc(c.rule) + '</li>').join('') + '</ul><p class="sm mu">' + esc(sc.rules) + '</p>'
      + (d.missing.length ? '<h4 class="sm">O que falta para melhorar</h4><ul class="sm">' + d.missing.map(x => '<li>' + esc(x.ask) + '</li>').join('') + '</ul>' : '') + '</details></div>';
    h += '<div class="tiles"><div class="tile"><span class="mu sm">Saldo calculado</span><b>' + F(d.balance.cents) + '</b></div><div class="tile"><span class="mu sm">Livre após faturas</span><b class="' + (cashFree < 0 ? 't-bad' : 't-ok') + '">' + F(cashFree) + '</b></div><div class="tile"><span class="mu sm">Sobra da renda</span><b>' + (m.savingsRatePct == null ? '—' : String(m.savingsRatePct).replace('.', ',') + '%') + '</b></div><div class="tile"><span class="mu sm">Cartões em aberto</span><b>' + F(L.usedCents) + '</b></div></div>';
    h += '<div class="box"><h3>Prioridades</h3>' + (recs.length ? recs.slice(0, 5).map(r => '<div class="fi-pr"><em class="' + r.priority + '">' + r.priority.toUpperCase() + '</em><div><b>' + T(r.found) + '</b><div class="sm">' + T(r.numbers) + '</div><div class="sm mu">' + T(r.risk) + '</div><div class="sm">' + T(r.action) + (r.impact ? ' <span class="mu">' + T(r.impact) + '</span>' : '') + '</div></div></div>').join('') : '<p class="mu sm" style="margin-top:6px">Nada urgente nos dados registrados.</p>') + '</div>';
    const H = hist(S).slice(-12);
    h += '<div class="box fi-wide"><div class="row" style="align-items:center"><h3>Pergunte ao consultor</h3>' + (H.length ? '<button class="x sm" onclick="FI.ui.clear()">Limpar histórico</button>' : '') + '</div>'
      + '<p class="mu sm" style="margin:2px 0 0">Respostas calculadas no seu aparelho, com os dados registrados. Nada é enviado para fora.</p>'
      + '<div class="fi-chips">' + FI.response.SUGGESTED.map(q => '<button class="fi-chip" data-q="' + esc(q) + '" onclick="FI.ui.chip(this)">' + esc(q) + '</button>').join('') + '</div>'
      + '<div class="fi-chat">' + H.map(x => '<div class="fi-mq">' + T(x.q) + '</div><div class="fi-ma"><b>' + T(x.a.title) + '</b>' + ansHtml(x.a, x._i) + '</div>').join('') + '</div><div id="fi_end"></div>'
      + '<div class="fi-in"><input id="fi_q" placeholder="Ex.: posso comprar um celular de 2 mil?" maxlength="200" autocomplete="off" onkeydown="if(event.key===\'Enter\')FI.ui.send()"><button class="btn" onclick="FI.ui.send()">Enviar</button></div></div>';
    return h;
  }
  function teaser(S) {
    css(); ref = S;
    try { const d = FI.diag.diagnose(FI.snapshot.fromState(S)), sc = d.score;
      return '<div class="box"><div class="row" style="align-items:center"><span><h3>Consultor financeiro</h3><span class="mu sm">' + (sc.value != null ? 'Saúde financeira: <b style="color:var(--tx)">' + sc.value + '/100</b> · ' + esc(sc.band) : 'Pergunte sobre gastos, cartões e metas') + '</span></span><button class="btn s" onclick="go(\'ai\')">Abrir</button></div></div>';
    } catch (e) { return ''; }
  }
  function ask(q, force) {
    q = String(q || '').trim(); if (!q || !ref) return;
    const r = FI.response.answer(q, FI.snapshot.fromState(ref), sess, { hide: hide(), forceIntent: force || null });
    sess.pending = r.session.pending;
    const all = load(); all.push({ q, t: Date.now(), demo: !!ref.demo, intent: r.intent, a: r.answer }); save(all);
    if (typeof render === 'function') render();
    setTimeout(() => { const e = document.getElementById('fi_end'); if (e && e.scrollIntoView) e.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, 60);
  }
  const send = () => { const e = document.getElementById('fi_q'); if (e) { const v = e.value; e.value = ''; ask(v); } };
  const chip = el => ask(el.getAttribute('data-q'));
  const pick = (i, id) => { const x = load()[i]; if (x) ask(x.q, id); };
  function clear() { if (typeof confirm === 'function' && !confirm('Apagar o histórico de conversas do consultor neste modo?')) return; const demo = !!(ref && ref.demo); save(load().filter(x => !!x.demo !== demo)); sess.pending = null; if (typeof render === 'function') render(); }

  FI.ui = { view, teaser, ask, send, chip, pick, clear };
  if (typeof module !== 'undefined') module.exports = FI.ui;
})(typeof window !== 'undefined' ? window : globalThis);
