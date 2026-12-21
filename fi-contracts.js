/* FINANCE OS · fi-contracts.js — Consórcios e Financiamentos
   Dados, validação, cálculos e histórico. Dinheiro em CENTAVOS INTEIROS; percentuais em número (1,5 = 1,5%).
   Funções PURAS: recebem um `db` ({contracts, installments, history}) e devolvem um NOVO db; quem chama grava.
   Armazenamento próprio (não toca em "fos2"): fos_contracts, fos_contract_installments, fos_contract_history.
   Nunca inventa taxa, saldo devedor ou contemplação: o que o usuário não informou fica vazio (null). */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money, Cc = FI.calc;
  const KEYS = { c: 'fos_contracts', i: 'fos_contract_installments', h: 'fos_contract_history' };
  const KINDS = { consorcio: 'Consórcio', financiamento: 'Financiamento' };
  const PURPOSES = [['carro', 'Carro'], ['moto', 'Moto'], ['casa', 'Casa'], ['apartamento', 'Apartamento'], ['terreno', 'Terreno'], ['caminhao', 'Caminhão'], ['outros', 'Outros bens ou serviços']];
  const PLABEL = {}; PURPOSES.forEach(p => { PLABEL[p[0]] = p[1]; });
  const CONTEMPL = [['nao_contemplado', 'Não contemplado'], ['sorteio', 'Contemplado por sorteio'], ['lance', 'Contemplado por lance'], ['nao_informada', 'Contemplado (modalidade não informada)'], ['cancelado', 'Cancelado'], ['quitado', 'Quitado']];
  const CLABEL = {}; CONTEMPL.forEach(p => { CLABEL[p[0]] = p[1]; });
  const AMORT = [['price', 'Price'], ['sac', 'SAC'], ['outro', 'Outro'], ['nao_informado', 'Não informado']];
  const isInt = Number.isInteger, cp = o => JSON.parse(JSON.stringify(o)), pad = n => String(n).padStart(2, '0');
  const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function pd(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s)); if (!m) return null; const y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > dim(y, mo)) return null; return { y, m: mo, d }; }
  const validDate = s => pd(s) != null;
  const iso = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  function addMonths(s, k, day) { const p = pd(s), t = p.y * 12 + p.m - 1 + k, y = Math.floor(t / 12), m = t % 12 + 1; return iso(y, m, Math.min(day || p.d, dim(y, m))); }
  const dayNum = s => { const p = pd(s); return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 864e5); };
  const diffDays = (a, b) => dayNum(a) - dayNum(b);
  let seq = 0;
  const gid = (ctx, p) => ctx && ctx.id ? ctx.id(p) : p + '_' + Date.now().toString(36) + (++seq).toString(36) + Math.random().toString(36).slice(2, 5);
  const nowOf = ctx => { const n = ctx && ctx.now; if (n && validDate(n.iso)) return { iso: n.iso, at: n.at || n.iso + 'T12:00:00' }; const t = new Date(); return { iso: iso(t.getFullYear(), t.getMonth() + 1, t.getDate()), at: t.toISOString() }; };
  const emptyDb = () => ({ contracts: [], installments: [], history: [] });
  const err = (code, msg, extra) => Object.assign({ ok: false, error: code, message: msg }, extra || {});

  // ---------- armazenamento ----------
  const MONEY = ['originalCents', 'updatedCents', 'installmentCents', 'assetCents', 'downCents', 'financedCents', 'reserveFundCents', 'insuranceCents', 'feesCents', 'otherCents', 'reportedBalanceCents', 'importedPaidCents'];
  const PCT = ['adminFeePct', 'reserveFundPct', 'monthlyRatePct', 'annualRatePct', 'cetPct'];
  function sanitize(raw) {
    const db = emptyDb(), issues = [], arr = x => Array.isArray(x) ? x : [];
    const ids = new Set();
    arr(raw && raw.contracts).forEach((c, i) => {
      if (!c || typeof c !== 'object' || !c.id || !KINDS[c.kind] || !c.name || !isInt(c.totalInstallments) || c.totalInstallments < 1) { issues.push({ code: 'contrato_invalido', ref: i }); return; }
      const o = Object.assign({}, c);
      MONEY.forEach(k => { if (o[k] != null && !(isInt(o[k]) && o[k] >= 0)) { issues.push({ code: 'valor_invalido', ref: c.id + ':' + k }); o[k] = null; } if (o[k] === undefined) o[k] = null; });
      PCT.forEach(k => { if (o[k] != null && !(typeof o[k] === 'number' && isFinite(o[k]) && o[k] >= 0)) o[k] = null; if (o[k] === undefined) o[k] = null; });
      if (!['ativo', 'quitado', 'cancelado'].includes(o.status)) o.status = 'ativo';
      o.archived = !!o.archived; o.contemplation = o.kind === 'consorcio' ? Object.assign({ state: 'nao_contemplado', date: null, bidCents: null, bidPct: null, creditAvailableCents: null, creditUsedCents: null }, o.contemplation || {}) : null;
      ids.add(o.id); db.contracts.push(o);
    });
    arr(raw && raw.installments).forEach((x, i) => {
      if (!x || !x.id || !ids.has(x.contractId) || !isInt(x.n) || x.n < 1 || !validDate(x.dueDate)) { issues.push({ code: 'parcela_invalida', ref: i }); return; }
      const o = Object.assign({}, x); if (o.expectedCents != null && !(isInt(o.expectedCents) && o.expectedCents >= 0)) o.expectedCents = null; if (o.expectedCents === undefined) o.expectedCents = null;
      o.payments = arr(o.payments).filter(p => p && p.id && (p.cents === null || (isInt(p.cents) && p.cents > 0)) && (p.date === null || validDate(p.date)));
      if (!['pendente', 'paga', 'parcial', 'cancelada'].includes(o.status)) o.status = baseStatus(o); db.installments.push(o);
    });
    arr(raw && raw.history).forEach((h, i) => { if (!h || !h.id || !ids.has(h.contractId) || !h.type || !h.at) { issues.push({ code: 'historico_invalido', ref: i }); return; } db.history.push(h); });
    return { db, issues };
  }
  function load(storage) {
    storage = storage || root.localStorage; const raw = {}, issues = [];
    [['contracts', KEYS.c], ['installments', KEYS.i], ['history', KEYS.h]].forEach(([k, key]) => { try { const s = storage && storage.getItem(key); raw[k] = s ? JSON.parse(s) : []; } catch (e) { raw[k] = []; issues.push({ code: 'dados_corrompidos', ref: key }); } });
    const r = sanitize(raw); return { db: r.db, issues: issues.concat(r.issues) };
  }
  function save(db, storage) {
    storage = storage || root.localStorage;
    try { storage.setItem(KEYS.c, JSON.stringify(db.contracts)); storage.setItem(KEYS.i, JSON.stringify(db.installments)); storage.setItem(KEYS.h, JSON.stringify(db.history)); return { ok: true }; }
    catch (e) { return { ok: false, error: 'falha_ao_salvar', message: 'Não foi possível salvar (armazenamento cheio ou bloqueado).' }; }
  }

  // ---------- validação ----------
  function validate(inp, opt) {
    const e = [], bad = (f, m) => e.push({ field: f, msg: m }), edit = opt && opt.edit;
    if (!KINDS[inp.kind]) bad('kind', 'Escolha consórcio ou financiamento.');
    if (!inp.name || !String(inp.name).trim()) bad('name', 'Informe o nome ou a identificação do contrato.');
    if (!inp.institution || !String(inp.institution).trim()) bad('institution', inp.kind === 'consorcio' ? 'Informe a administradora.' : 'Informe o banco ou a instituição.');
    if (!PLABEL[inp.purpose]) bad('purpose', 'Escolha a finalidade.');
    if (!validDate(inp.contractedAt)) bad('contractedAt', 'Informe a data de contratação (AAAA-MM-DD).');
    ['startAt', 'endAt'].forEach(f => { if (inp[f] != null && inp[f] !== '' && !validDate(inp[f])) bad(f, 'Data inválida.'); });
    if (!isInt(inp.totalInstallments) || inp.totalInstallments < 1 || inp.totalInstallments > 600) bad('totalInstallments', 'Informe a quantidade total de parcelas (1 a 600).');
    if (!isInt(inp.installmentCents) || inp.installmentCents <= 0) bad('installmentCents', 'Informe o valor atual da parcela.');
    if (!edit) {
      if (!validDate(inp.firstDue)) bad('firstDue', 'Informe a data do primeiro vencimento.');
      const pb = inp.paidBefore == null ? 0 : inp.paidBefore;
      if (!isInt(pb) || pb < 0 || (isInt(inp.totalInstallments) && pb > inp.totalInstallments)) bad('paidBefore', 'Parcelas já pagas deve ser de 0 até o total.');
    }
    if (inp.dueDay != null && inp.dueDay !== '' && !(isInt(inp.dueDay) && inp.dueDay >= 1 && inp.dueDay <= 31)) bad('dueDay', 'Dia de vencimento de 1 a 31.');
    MONEY.forEach(f => { if (inp[f] != null && !(isInt(inp[f]) && inp[f] >= 0)) bad(f, 'Valor inválido.'); });
    PCT.forEach(f => { if (inp[f] != null && !(typeof inp[f] === 'number' && isFinite(inp[f]) && inp[f] >= 0 && inp[f] <= 1000)) bad(f, 'Percentual inválido.'); });
    ['adminFeePct', 'reserveFundPct'].forEach(f => { if (inp[f] != null && inp[f] > 100) bad(f, 'Percentual de 0 a 100.'); });
    if (inp.reportedBalanceCents != null && !validDate(inp.reportedBalanceAt)) bad('reportedBalanceAt', 'Informe a data do saldo devedor informado pela instituição.');
    return e;
  }
  function warnings(inp) {
    const w = [];
    if (inp.kind === 'financiamento' && inp.assetCents != null && inp.downCents != null && inp.financedCents != null && inp.downCents + inp.financedCents !== inp.assetCents) w.push('Entrada + valor financiado (' + M.format(inp.downCents + inp.financedCents) + ') é diferente do valor do bem (' + M.format(inp.assetCents) + '). Pode haver taxas incluídas; confira os valores.');
    if (inp.kind === 'financiamento' && inp.monthlyRatePct == null && inp.annualRatePct == null && inp.reportedBalanceCents == null) w.push('Sem taxa de juros nem saldo devedor informado, o sistema não terá como estimar o saldo.');
    if (inp.kind === 'consorcio' && inp.originalCents == null) w.push('O valor da carta não foi informado.');
    return w;
  }
  const BASE = ['kind', 'name', 'institution', 'number', 'group', 'quota', 'purpose', 'purposeOther', 'contractedAt', 'startAt', 'endAt', 'dueDay', 'totalInstallments', 'installmentCents'].concat(MONEY, PCT, ['amort', 'reportedBalanceAt']);

  // ---------- parcelas ----------
  const paidOf = i => i.payments.reduce((a, p) => a + (p.cents || 0), 0);
  function baseStatus(i) {
    if (i.status === 'cancelada') return 'cancelada';
    if (i.payments.some(p => p.imported)) return 'paga';
    const paid = paidOf(i), exp = i.expectedCents;
    if (paid > 0 && (exp == null || paid >= exp)) return 'paga';
    return paid > 0 ? 'parcial' : 'pendente';
  }
  function instView(i, today) {
    const paid = paidOf(i), exp = i.expectedCents, rem = i.status === 'paga' || i.status === 'cancelada' || exp == null ? 0 : Math.max(0, exp - paid);
    let status = i.status, overdue = false;
    if (i.status === 'paga') { const ds = i.payments.filter(p => p.date).map(p => p.date).sort(); if (ds.length && ds[ds.length - 1] < i.dueDate) status = 'antecipada'; }
    else if (i.status !== 'cancelada' && i.dueDate < today) { overdue = true; status = 'atrasada'; }
    return { status, overdue, paidCents: paid, remainingCents: rem, partial: i.status === 'parcial' };
  }
  const findC = (db, id) => db.contracts.find(c => c.id === id) || null;
  const findI = (db, id) => db.installments.find(i => i.id === id) || null;
  const insOf = (db, cid) => db.installments.filter(i => i.contractId === cid).sort((a, b) => a.n - b.n);
  function hist(db, ctx, cid, type, o) { db.history.push({ id: gid(ctx, 'hi'), contractId: cid, installmentId: (o && o.inst) || null, at: nowOf(ctx).at, date: nowOf(ctx).iso, type, oldValue: o && o.old !== undefined ? o.old : null, newValue: o && o.neu !== undefined ? o.neu : null, desc: (o && o.desc) || '' }); }

  function createContract(db, inp, ctx) {
    const e = validate(inp); if (e.length) return err('dados_invalidos', e[0].msg, { errors: e });
    const out = cp(db), now = nowOf(ctx), id = gid(ctx, 'ct'), N = inp.totalInstallments, pb = inp.paidBefore || 0;
    const c = { id, status: 'ativo', archived: false, createdAt: now.at, updatedAt: now.at };
    BASE.forEach(k => { c[k] = inp[k] === undefined || inp[k] === '' ? null : inp[k]; });
    c.amort = c.amort || (c.kind === 'financiamento' ? 'nao_informado' : null); c.dueDay = c.dueDay || pd(inp.firstDue).d; c.firstDue = inp.firstDue;
    c.contemplation = Object.assign({ state: 'nao_contemplado', date: null, bidCents: null, bidPct: null, creditAvailableCents: null, creditUsedCents: null }, inp.contemplation || {});
    if (c.kind !== 'consorcio') c.contemplation = null;
    out.contracts.push(c);
    for (let k = 1; k <= N; k++) {
      const imp = k <= pb;
      out.installments.push({ id: gid(ctx, 'in'), contractId: id, n: k, dueDate: addMonths(inp.firstDue, k - 1, c.dueDay), expectedCents: imp ? null : c.installmentCents, projected: !imp && k > pb + 1, status: imp ? 'paga' : 'pendente', payments: imp ? [{ id: gid(ctx, 'pg'), date: null, cents: null, imported: true, txId: null }] : [], notes: '' });
    }
    hist(out, ctx, id, 'criacao', { neu: N, desc: KINDS[c.kind] + ' cadastrado' + (pb ? ' com ' + pb + ' parcela(s) já paga(s) antes do cadastro' : '') });
    return { ok: true, db: out, id, warnings: warnings(inp) };
  }
  function updateContract(db, id, patch, ctx) {
    const c0 = findC(db, id); if (!c0) return err('contrato_inexistente', 'Contrato não encontrado.');
    if ('totalInstallments' in patch && patch.totalInstallments !== c0.totalInstallments) return err('parcelas_fixas', 'A quantidade de parcelas não pode ser mudada na edição, para não desalinhar o cronograma. Exclua e cadastre de novo, ou cancele as parcelas que sobram.');
    if ('installmentCents' in patch && patch.installmentCents !== c0.installmentCents) return err('use_reajuste', 'Para mudar o valor da parcela use "Registrar reajuste": ele atualiza as parcelas em aberto e guarda o histórico.');
    if ('dueDay' in patch && patch.dueDay !== c0.dueDay) return err('use_vencimento', 'Para mudar o vencimento use "Alterar vencimento" em cada parcela.');
    const merged = Object.assign({}, c0, patch), e = validate(merged, { edit: true }); if (e.length) return err('dados_invalidos', e[0].msg, { errors: e });
    const out = cp(db), c = findC(out, id), ch = [];
    BASE.forEach(k => { if (k in patch && patch[k] !== c[k]) { ch.push(k); c[k] = patch[k] === '' ? null : patch[k]; } });
    if (ch.length) { c.updatedAt = nowOf(ctx).at; hist(out, ctx, id, 'edicao', { desc: 'Campos alterados: ' + ch.join(', ') }); }
    return { ok: true, db: out, changed: ch, warnings: warnings(c) };
  }
  const setArchived = (db, id, flag, ctx) => { if (!findC(db, id)) return err('contrato_inexistente', 'Contrato não encontrado.'); const out = cp(db); findC(out, id).archived = !!flag; hist(out, ctx, id, 'arquivado', { old: !flag, neu: !!flag, desc: flag ? 'Contrato arquivado' : 'Contrato restaurado' }); return { ok: true, db: out }; };
  function deleteContract(db, id) {
    if (!findC(db, id)) return err('contrato_inexistente', 'Contrato não encontrado.');
    const linked = linkedTxIds(db, id), out = cp(db);
    out.contracts = out.contracts.filter(c => c.id !== id); out.installments = out.installments.filter(i => i.contractId !== id); out.history = out.history.filter(h => h.contractId !== id);
    return { ok: true, db: out, linkedTxIds: linked };
  }
  function linkedTxIds(db, cid) { const r = []; insOf(db, cid).forEach(i => i.payments.forEach(p => { if (p.txId) r.push(p.txId); })); return r; }

  function registerPayment(db, instId, p, ctx) {
    const i0 = findI(db, instId); if (!i0) return err('parcela_inexistente', 'Parcela não encontrada.');
    if (i0.status === 'cancelada') return err('parcela_cancelada', 'Esta parcela foi cancelada.');
    if (!isInt(p.cents) || p.cents <= 0) return err('valor_invalido', 'Informe um valor de pagamento maior que zero.');
    if (!validDate(p.date)) return err('data_invalida', 'Informe a data do pagamento.');
    if (i0.status === 'paga') return err('parcela_ja_paga', 'Esta parcela já está paga. Para ajustar, use "Corrigir pagamento".');
    const paid = paidOf(i0), exp = i0.expectedCents;
    if (exp != null && paid + p.cents > exp) return err('acima_do_restante', 'O valor passa do que falta (' + M.format(exp - paid) + '). Se pagou mais (juros/multa), edite o valor previsto da parcela antes.', { remainingCents: exp - paid });
    if (i0.payments.some(x => !x.imported && x.date === p.date && x.cents === p.cents)) return err('pagamento_duplicado', 'Já existe um pagamento com a mesma data e valor nesta parcela.');
    const out = cp(db), i = findI(out, instId), pay = { id: gid(ctx, 'pg'), date: p.date, cents: p.cents, txId: p.txId || null };
    i.payments.push(pay); i.status = baseStatus(i);
    const type = i.status === 'paga' ? (p.date < i.dueDate ? 'antecipacao' : 'pagamento') : 'pagamento_parcial';
    hist(out, ctx, i.contractId, type, { inst: i.id, neu: p.cents, desc: 'Parcela ' + i.n + ': ' + M.format(p.cents) + ' em ' + p.date + (type === 'pagamento_parcial' ? ' (restam ' + M.format(Math.max(0, exp - paid - p.cents)) + ')' : '') });
    return { ok: true, db: out, paymentId: pay.id, type, status: i.status };
  }
  function correctPayment(db, instId, payId, patch, ctx) {
    const i0 = findI(db, instId), p0 = i0 && i0.payments.find(x => x.id === payId); if (!p0 || p0.imported) return err('pagamento_inexistente', 'Pagamento não encontrado.');
    const cents = patch.cents == null ? p0.cents : patch.cents, date = patch.date == null ? p0.date : patch.date;
    if (!isInt(cents) || cents <= 0) return err('valor_invalido', 'Informe um valor maior que zero.'); if (!validDate(date)) return err('data_invalida', 'Data inválida.');
    const others = paidOf(i0) - p0.cents; if (i0.expectedCents != null && others + cents > i0.expectedCents) return err('acima_do_previsto', 'O valor passa do previsto da parcela (' + M.format(i0.expectedCents) + '). Edite o valor previsto antes, se houve juros ou multa.');
    const out = cp(db), i = findI(out, instId), p = i.payments.find(x => x.id === payId); p.cents = cents; p.date = date; i.status = baseStatus(i);
    hist(out, ctx, i.contractId, 'correcao_pagamento', { inst: i.id, old: { cents: p0.cents, date: p0.date }, neu: { cents, date }, desc: 'Parcela ' + i.n + ': pagamento corrigido' });
    return { ok: true, db: out, txId: p.txId || null };
  }
  function removePayment(db, instId, payId, ctx) {
    const i0 = findI(db, instId), p0 = i0 && i0.payments.find(x => x.id === payId); if (!p0 || p0.imported) return err('pagamento_inexistente', 'Pagamento não encontrado.');
    const out = cp(db), i = findI(out, instId); i.payments = i.payments.filter(x => x.id !== payId); i.status = i.status === 'cancelada' ? 'cancelada' : baseStatus(i);
    hist(out, ctx, i.contractId, 'correcao_pagamento', { inst: i.id, old: { cents: p0.cents, date: p0.date }, neu: null, desc: 'Parcela ' + i.n + ': pagamento removido' });
    return { ok: true, db: out, txId: p0.txId || null };
  }
  function linkTx(db, instId, payId, txId) { const out = cp(db), i = findI(out, instId), p = i && i.payments.find(x => x.id === payId); if (!p) return err('pagamento_inexistente', 'Pagamento não encontrado.'); p.txId = txId; p.lostLink = false; return { ok: true, db: out }; }
  function changeDueDate(db, instId, date, ctx) {
    const i0 = findI(db, instId); if (!i0) return err('parcela_inexistente', 'Parcela não encontrada.'); if (!validDate(date)) return err('data_invalida', 'Data inválida.');
    if (i0.status === 'paga' || i0.status === 'cancelada') return err('parcela_encerrada', 'Não é possível mudar o vencimento de uma parcela paga ou cancelada.');
    const out = cp(db), i = findI(out, instId); i.dueDate = date; hist(out, ctx, i.contractId, 'alteracao_vencimento', { inst: i.id, old: i0.dueDate, neu: date, desc: 'Parcela ' + i.n + ': vencimento alterado' }); return { ok: true, db: out };
  }
  function editInstallment(db, instId, patch, ctx) {
    const i0 = findI(db, instId); if (!i0) return err('parcela_inexistente', 'Parcela não encontrada.');
    if (patch.expectedCents != null && !(isInt(patch.expectedCents) && patch.expectedCents > 0)) return err('valor_invalido', 'Valor previsto inválido.');
    const out = cp(db), i = findI(out, instId);
    if (patch.expectedCents != null && patch.expectedCents !== i.expectedCents) { const old = i.expectedCents; i.expectedCents = patch.expectedCents; i.projected = false; if (i.status !== 'cancelada') i.status = baseStatus(i); hist(out, ctx, i.contractId, 'alteracao_parcela', { inst: i.id, old, neu: i.expectedCents, desc: 'Parcela ' + i.n + ': valor previsto alterado' }); }
    if (patch.notes != null) i.notes = String(patch.notes).slice(0, 300);
    return { ok: true, db: out };
  }
  function cancelInstallment(db, instId, ctx) {
    const i0 = findI(db, instId); if (!i0) return err('parcela_inexistente', 'Parcela não encontrada.');
    if (i0.payments.length) return err('parcela_com_pagamento', 'Há pagamentos nesta parcela; remova-os antes de cancelar.');
    const out = cp(db), i = findI(out, instId); i.status = 'cancelada'; hist(out, ctx, i.contractId, 'cancelamento_parcela', { inst: i.id, desc: 'Parcela ' + i.n + ' cancelada' }); return { ok: true, db: out };
  }
  // reajuste: novo valor para as parcelas ainda não pagas a partir de fromN (padrão: a próxima em aberto)
  function adjustValue(db, cid, o, ctx) {
    const c0 = findC(db, cid); if (!c0) return err('contrato_inexistente', 'Contrato não encontrado.'); if (!isInt(o.cents) || o.cents <= 0) return err('valor_invalido', 'Informe o novo valor da parcela.');
    const out = cp(db), c = findC(out, cid), ins = insOf(out, cid), open = ins.filter(i => i.status === 'pendente' || i.status === 'parcial'), from = o.fromN || (open[0] && open[0].n);
    if (!from) return err('sem_parcelas_abertas', 'Não há parcelas em aberto para reajustar.');
    const old = c.installmentCents; c.installmentCents = o.cents; let n = 0;
    ins.forEach(i => { if (i.n >= from && i.status === 'pendente') { i.expectedCents = o.cents; i.projected = i.n > from; n++; } });
    hist(out, ctx, cid, 'reajuste', { old, neu: o.cents, desc: 'Parcela passou de ' + M.format(old) + ' para ' + M.format(o.cents) + ' a partir da parcela ' + from + ' (' + n + ' parcela(s) em aberto atualizadas)' });
    return { ok: true, db: out, updated: n };
  }
  function setReportedBalance(db, cid, o, ctx) {
    const c0 = findC(db, cid); if (!c0) return err('contrato_inexistente', 'Contrato não encontrado.');
    if (!isInt(o.cents) || o.cents < 0) return err('valor_invalido', 'Saldo inválido.'); if (!validDate(o.date)) return err('data_invalida', 'Informe a data do saldo.');
    const out = cp(db), c = findC(out, cid); const old = c.reportedBalanceCents; c.reportedBalanceCents = o.cents; c.reportedBalanceAt = o.date;
    hist(out, ctx, cid, 'saldo_informado', { old, neu: o.cents, desc: 'Saldo devedor informado pela instituição em ' + o.date }); return { ok: true, db: out };
  }
  function setContemplation(db, cid, patch, ctx) {
    const c0 = findC(db, cid); if (!c0 || c0.kind !== 'consorcio') return err('contrato_inexistente', 'Consórcio não encontrado.');
    const n = Object.assign({}, c0.contemplation, patch); if (!CLABEL[n.state]) return err('situacao_invalida', 'Situação inválida.');
    if (n.date != null && n.date !== '' && !validDate(n.date)) return err('data_invalida', 'Data da contemplação inválida.');
    ['bidCents', 'creditAvailableCents', 'creditUsedCents'].forEach(k => { if (n[k] === '') n[k] = null; });
    for (const k of ['bidCents', 'creditAvailableCents', 'creditUsedCents']) if (n[k] != null && !(isInt(n[k]) && n[k] >= 0)) return err('valor_invalido', 'Valor inválido.');
    if (n.bidPct != null && !(typeof n.bidPct === 'number' && n.bidPct >= 0 && n.bidPct <= 100)) return err('percentual_invalido', 'Percentual do lance de 0 a 100.');
    if (n.creditUsedCents != null && n.creditAvailableCents != null && n.creditUsedCents > n.creditAvailableCents) return err('credito_acima', 'O crédito utilizado não pode passar do crédito disponível.');
    const out = cp(db), c = findC(out, cid), o = c0.contemplation; c.contemplation = n;
    if (n.state !== o.state) hist(out, ctx, cid, 'contemplacao', { old: o.state, neu: n.state, desc: 'Situação: ' + CLABEL[n.state] }); else if (n.date !== o.date || n.bidCents !== o.bidCents || n.bidPct !== o.bidPct || n.creditAvailableCents !== o.creditAvailableCents) hist(out, ctx, cid, 'contemplacao', { desc: 'Dados da contemplação atualizados' });
    if (n.creditUsedCents !== o.creditUsedCents) hist(out, ctx, cid, 'uso_credito', { old: o.creditUsedCents, neu: n.creditUsedCents, desc: 'Crédito utilizado atualizado' });
    return { ok: true, db: out };
  }
  function setStatus(db, cid, status, ctx) {
    const c0 = findC(db, cid); if (!c0) return err('contrato_inexistente', 'Contrato não encontrado.'); if (!['ativo', 'quitado', 'cancelado'].includes(status)) return err('situacao_invalida', 'Situação inválida.');
    const open = insOf(db, cid).filter(i => i.status === 'pendente' || i.status === 'parcial');
    if (status === 'quitado' && open.length && !(ctx && ctx.force)) return err('parcelas_pendentes', 'Ainda há ' + open.length + ' parcela(s) em aberto.', { open: open.length });
    const out = cp(db), c = findC(out, cid), old = c.status; c.status = status;
    if (status === 'quitado' && open.length) insOf(out, cid).forEach(i => { if (i.status === 'pendente') i.status = 'cancelada'; });
    hist(out, ctx, cid, 'situacao', { old, neu: status, desc: 'Situação do contrato: ' + status + (status === 'quitado' && open.length ? ' (quitação antecipada: parcelas em aberto canceladas)' : '') });
    return { ok: true, db: out };
  }
  // movimentação vinculada removida no app: preserva o pagamento no contrato e registra o fato uma única vez
  function reconcile(db, txIds) {
    let out = null;
    db.installments.forEach(i => i.payments.forEach(p => { if (p.txId && !txIds.has(p.txId)) { out = out || cp(db); const ii = findI(out, i.id), pp = ii.payments.find(x => x.id === p.id); pp.lostTxId = pp.txId; pp.txId = null; pp.lostLink = true; hist(out, null, i.contractId, 'movimentacao_removida', { inst: i.id, neu: p.cents, desc: 'Parcela ' + i.n + ': a despesa vinculada nas Movimentações foi removida. O pagamento continua registrado no contrato.' }); } }));
    return { db: out || db, changed: !!out };
  }

  // ---------- indicadores ----------
  function estimateBalance(c, paidCount) {
    if (c.kind !== 'financiamento') return null;
    const miss = []; if (c.amort !== 'price' && c.amort !== 'sac') miss.push('sistema de amortização Price ou SAC'); const i = c.monthlyRatePct != null ? c.monthlyRatePct / 100 : c.annualRatePct != null ? Cc.annualToMonthly(c.annualRatePct / 100) : null;
    if (i == null) miss.push('taxa de juros'); if (!(c.financedCents > 0)) miss.push('valor financiado');
    if (miss.length) return { cents: null, missing: miss };
    const rows = c.amort === 'price' ? Cc.priceSchedule(c.financedCents, i, c.totalInstallments) : Cc.sacSchedule(c.financedCents, i, c.totalInstallments);
    return { cents: paidCount <= 0 ? c.financedCents : paidCount >= rows.length ? 0 : rows[paidCount - 1].balance, missing: [] };
  }
  function summary(db, cid, today) {
    const c = findC(db, cid); if (!c) return null;
    const ins = insOf(db, cid), views = ins.map(i => Object.assign({ inst: i }, instView(i, today)));
    const settled = views.filter(v => v.inst.status === 'paga'), open = views.filter(v => v.inst.status === 'pendente' || v.inst.status === 'parcial').sort((a, b) => a.inst.dueDate < b.inst.dueDate ? -1 : a.inst.dueDate > b.inst.dueDate ? 1 : a.inst.n - b.inst.n);
    const registered = M.sum(ins.map(paidOf)), imported = ins.filter(i => i.payments.some(p => p.imported)).length, overdue = open.filter(v => v.overdue);
    const known = open.filter(v => v.inst.expectedCents != null), total = c.totalInstallments;
    const status = c.status !== 'ativo' ? c.status : overdue.length ? 'atrasado' : 'ativo';
    return {
      contract: c, views, installments: ins, totalInstallments: total, paidCount: settled.length, remainingCount: open.length, cancelledCount: views.filter(v => v.inst.status === 'cancelada').length,
      pctPaid: Math.round(settled.length / total * 1000) / 10, registeredPaidCents: registered, importedCount: imported, importedPaidCents: c.importedPaidCents, importedUnknown: imported > 0 && c.importedPaidCents == null,
      totalPaidCents: registered + (c.importedPaidCents || 0), next: open[0] || null, overdue, overdueCents: M.sum(overdue.map(v => v.remainingCents)), openViews: open,
      futureKnownCents: M.sum(known.map(v => v.remainingCents)), futureUnknownCount: open.length - known.length, plannedKnownCents: M.sum(ins.filter(i => i.status !== 'cancelada' && i.expectedCents != null).map(i => i.expectedCents)),
      estimate: estimateBalance(c, settled.length), status, lastDue: ins.length ? ins[ins.length - 1].dueDate : null,
      contemplated: !!c.contemplation && ['sorteio', 'lance', 'nao_informada'].includes(c.contemplation.state),
      creditRemainingCents: c.contemplation && c.contemplation.creditAvailableCents != null && c.contemplation.creditUsedCents != null ? c.contemplation.creditAvailableCents - c.contemplation.creditUsedCents : null
    };
  }
  const activeContracts = db => db.contracts.filter(c => !c.archived && c.status === 'ativo');
  function portfolio(db, today) {
    const items = activeContracts(db).map(c => summary(db, c.id, today)), ym = today.slice(0, 7);
    let paidMonth = 0; db.installments.forEach(i => i.payments.forEach(p => { if (p.date && p.date.slice(0, 7) === ym && !p.imported) paidMonth += p.cents; }));
    const nextDues = items.filter(s => s.next).map(s => ({ s, days: diffDays(s.next.inst.dueDate, today) })).sort((a, b) => a.days - b.days);
    return {
      items, consorcios: items.filter(s => s.contract.kind === 'consorcio').length, financiamentos: items.filter(s => s.contract.kind === 'financiamento').length,
      monthlyCents: M.sum(items.map(s => s.next && s.next.inst.expectedCents != null ? s.next.inst.expectedCents : (s.contract.installmentCents || 0))),
      nextDues, overdueCount: M.sum(items.map(s => s.overdue.length)), overdueCents: M.sum(items.map(s => s.overdueCents)), paidThisMonthCents: paidMonth,
      futureCents: M.sum(items.map(s => s.futureKnownCents)), unknownCount: M.sum(items.map(s => s.futureUnknownCount)), nearQuit: items.filter(s => s.remainingCount > 0 && s.remainingCount <= 3)
    };
  }
  // alertas internos (sem push). Texto estável por janela => sem duplicar e o "lida" do app continua valendo.
  function alerts(db, today, F) {
    F = F || M.format; const out = [];
    activeContracts(db).forEach(c => {
      const s = summary(db, c.id, today); if (!s) return;
      s.openViews.forEach(v => {
        const d = diffDays(v.inst.dueDate, today), lab = 'Parcela ' + v.inst.n + '/' + c.totalInstallments + ' de "' + c.name + '"', val = v.inst.expectedCents != null ? ': ' + F(v.remainingCents) : '';
        if (d < 0) out.push({ l: 'bad', o: d, t: lab + ' está atrasada' + val });
        else if (d === 0) out.push({ l: 'warn', o: 0, t: lab + ' vence hoje' + val });
        else if (d === 1) out.push({ l: 'warn', o: 1, t: lab + ' vence amanhã' + val });
        else if (d <= 3) out.push({ l: 'warn', o: d, t: lab + ' vence em até 3 dias' + val });
        else if (d <= 7) out.push({ l: 'info', o: d, t: lab + ' vence em até 7 dias' + val });
      });
      if (s.remainingCount > 0 && s.remainingCount <= 3) out.push({ l: 'info', o: 40, t: '"' + c.name + '" está perto de quitar: faltam ' + s.remainingCount + ' parcela(s)' });
      db.history.filter(h => h.contractId === c.id && h.type === 'reajuste' && diffDays(today, h.date) >= 0 && diffDays(today, h.date) <= 30).forEach(h => out.push({ l: 'info', o: 45, t: 'Reajuste em "' + c.name + '": parcela de ' + F(h.oldValue) + ' para ' + F(h.newValue) + ' (' + h.date + ')' }));
    });
    return out.sort((a, b) => a.o - b.o);
  }

  FI.contracts = { KEYS, KINDS, PURPOSES, PLABEL, CONTEMPL, CLABEL, AMORT, emptyDb, load, save, sanitize, validate, warnings, createContract, updateContract, setArchived, deleteContract, linkedTxIds, registerPayment, correctPayment, removePayment, linkTx, changeDueDate, editInstallment, cancelInstallment, adjustValue, setReportedBalance, setContemplation, setStatus, reconcile, summary, portfolio, alerts, instView, estimateBalance, activeContracts, util: { pd, validDate, addMonths, diffDays, iso, dayNum } };
  if (typeof module !== 'undefined') module.exports = FI.contracts;
})(typeof window !== 'undefined' ? window : globalThis);
