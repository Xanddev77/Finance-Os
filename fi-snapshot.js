/* FINANCE OS INTELLIGENCE · fi-snapshot.js
   Lê os dados do FINANCE OS (estrutura "fos2") SOMENTE PARA LEITURA e devolve uma cópia
   normalizada, em centavos e CONGELADA. O objeto original nunca é tocado e nada é gravado.
   Dados inválidos não derrubam nada: são deixados de fora e listados em `issues`. */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money;
  const TYPES = { in: 'income', out: 'expense', card: 'card_purchase', pay: 'invoice_payment' };
  const pad = n => String(n).padStart(2, '0');

  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s));
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
    return { y, m: mo, d, ym: y * 12 + mo - 1, iso: m[0] }; // ym = mesmo índice do app (ano*12 + mês 0-11)
  }
  function normNow(n) {
    if (n && n.y && n.m && n.d) return { y: n.y, m: n.m, d: n.d, ym: n.y * 12 + n.m - 1, iso: n.y + '-' + pad(n.m) + '-' + pad(n.d) };
    const t = new Date(); return normNow({ y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() });
  }
  function deepFreeze(o) { Object.getOwnPropertyNames(o).forEach(k => { const v = o[k]; if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); }
  const money = v => { try { return M.toCents(v); } catch (e) { return NaN; } };
  const optMoney = v => { if (v == null || v === '') return null; const c = money(v); return Number.isFinite(c) && c >= 0 ? c : null; };

  function fromState(S, opt) {
    opt = opt || {};
    const now = normNow(opt.now), issues = [];
    const add = (code, msg, ref) => issues.push({ code, msg, ref: ref == null ? null : String(ref) });
    (opt.extraIssues || []).forEach(x => add(x.code, x.msg));
    let src = {};
    try { if (S && typeof S === 'object') src = JSON.parse(JSON.stringify(S)); } // cópia profunda
    catch (e) { add('estado_ilegivel', 'Não foi possível ler os dados salvos.'); }

    const cards = [];
    (Array.isArray(src.cards) ? src.cards : []).forEach((c, i) => {
      const ref = (c && c.id) || '#' + i;
      if (!c || typeof c !== 'object' || !c.id) { add('cartao_invalido', 'Cartão sem identificação.', ref); return; }
      if (!Number.isInteger(c.close) || !Number.isInteger(c.due) || c.close < 1 || c.close > 31 || c.due < 1 || c.due > 31) {
        add('cartao_datas_invalidas', 'Cartão com fechamento ou vencimento inválido: ' + (c.name || ref), ref); return;
      }
      let lim = c.limit == null ? NaN : money(c.limit);
      if (!Number.isFinite(lim) || lim < 0) { add('limite_invalido', 'Limite inválido em ' + (c.name || ref), ref); lim = null; }
      cards.push({ id: String(c.id), name: String(c.name || c.id), bank: String(c.bank || ''), brand: String(c.brand || ''), limitCents: lim, close: c.close, due: c.due });
    });
    const known = new Set(cards.map(c => c.id));

    const tx = [];
    (Array.isArray(src.tx) ? src.tx : []).forEach((t, i) => {
      const ref = (t && t.id) || '#' + i;
      if (!t || typeof t !== 'object') { add('lancamento_invalido', 'Lançamento ilegível.', ref); return; }
      const type = TYPES[t.t];
      if (!type) { add('tipo_desconhecido', 'Tipo de lançamento desconhecido: ' + t.t, ref); return; }
      const cents = t.v == null ? NaN : money(t.v);
      if (!Number.isFinite(cents) || cents <= 0) { add('valor_invalido', 'Valor inválido em "' + (t.d || ref) + '".', ref); return; }
      const dt = parseDate(t.date);
      if (!dt) { add('data_invalida', 'Data inválida em "' + (t.d || ref) + '".', ref); return; }
      const o = { id: String(ref), type, desc: String(t.d || ''), cents, cat: String(t.c || ''), date: dt.iso, y: dt.y, m: dt.m, day: dt.d, ym: dt.ym, cardId: null, n: 1, payMonth: null };
      if (type === 'card_purchase') {
        if (!known.has(String(t.card))) { add('cartao_inexistente', 'Compra em cartão inexistente: "' + (t.d || ref) + '".', ref); return; }
        o.cardId = String(t.card);
        if (t.n != null) { if (Number.isInteger(t.n) && t.n >= 1 && t.n <= 120) o.n = t.n; else add('parcelas_invalidas', 'Parcelas inválidas em "' + (t.d || ref) + '"; tratado como 1x.', ref); }
      }
      if (type === 'invoice_payment') {
        if (!known.has(String(t.card))) { add('cartao_inexistente', 'Pagamento de fatura de cartão inexistente.', ref); return; }
        o.cardId = String(t.card);
        if (Number.isInteger(t.m)) o.payMonth = t.m; else add('pagamento_sem_mes', 'Pagamento sem mês de fatura definido.', ref);
      }
      tx.push(o);
    });

    const goals = [];
    (Array.isArray(src.goals) ? src.goals : []).forEach((g, i) => {
      const ref = (g && g.id) || '#' + i;
      const target = g && g.target != null ? money(g.target) : NaN, saved = g && g.saved != null ? money(g.saved) : 0;
      if (!g || !Number.isFinite(target) || target <= 0 || !Number.isFinite(saved) || saved < 0) { add('meta_invalida', 'Meta inválida: ' + ((g && g.name) || ref), ref); return; }
      const dl = parseDate(g.deadline);
      goals.push({ id: String(ref), name: String(g.name || ''), targetCents: target, savedCents: saved, deadline: dl ? dl.iso : null, deadlineYm: dl ? dl.ym : null, deadlineDay: dl ? dl.d : null });
    });

    const p = src.prefs && typeof src.prefs === 'object' ? src.prefs : {};
    const prefs = { name: String(p.name || ''), hide: !!p.hide, reserveCents: optMoney(p.reserve), incomeCents: optMoney(p.income) }; // reserve/income: campos opcionais, em reais
    return deepFreeze({ version: 1, now, demo: !!src.demo, tx, cards, goals, prefs, issues });
  }

  // Lê pelo getItem informado (ex.: k => localStorage.getItem(k)). Nunca chama setItem/removeItem.
  function fromStorage(getItem, key, opt) {
    key = key || 'fos2'; opt = Object.assign({}, opt); opt.extraIssues = (opt.extraIssues || []).slice();
    let raw = null; try { raw = getItem(key); } catch (e) { opt.extraIssues.push({ code: 'armazenamento_indisponivel', msg: 'Não foi possível acessar o armazenamento local.' }); }
    if (raw == null) { opt.extraIssues.push({ code: 'sem_dados', msg: 'Nenhum dado salvo encontrado.' }); return fromState(null, opt); }
    let st = null;
    try { st = JSON.parse(raw); } catch (e) { opt.extraIssues.push({ code: 'json_invalido', msg: 'Os dados salvos estão corrompidos e não puderam ser lidos.' }); }
    return fromState(st, opt);
  }

  FI.snapshot = { fromState, fromStorage, parseDate, normNow };
  if (typeof module !== 'undefined') module.exports = FI.snapshot;
})(typeof window !== 'undefined' ? window : globalThis);
