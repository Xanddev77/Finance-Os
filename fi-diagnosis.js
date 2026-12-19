/* FINANCE OS INTELLIGENCE · fi-diagnosis.js
   Diagnóstico e nota de saúde financeira (0-100) a partir de um snapshot congelado.
   Premissas: o saldo é CALCULADO pelos lançamentos (não é saldo bancário); limite de cartão
   NÃO é dinheiro disponível; só dados registrados são considerados; informação ausente NÃO
   reduz a nota (o critério sai do cálculo e o app pede o dado). */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money, Cc = FI.calc;
  const ESSENTIAL = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação'];
  const memo = new WeakMap();
  const cardOf = (s, id) => s.cards.find(c => c.id === id) || null;
  const firstYm = (p, c) => p.ym + (p.day > c.close ? 1 : 0); // compra após o fechamento cai na fatura seguinte (igual ao app)

  // Todas as parcelas de cartão, com a soma exata de cada compra (centavos distribuídos)
  function inst(s) {
    if (memo.has(s)) return memo.get(s);
    const out = [];
    s.tx.forEach(p => {
      if (p.type !== 'card_purchase') return;
      const c = cardOf(s, p.cardId); if (!c) return;
      M.split(p.cents, p.n).forEach((cents, k) => out.push({ txId: p.id, cardId: p.cardId, ym: firstYm(p, c) + k, k: k + 1, n: p.n, cents, cat: p.cat }));
    });
    memo.set(s, out); return out;
  }
  const invoice = (s, cardId, ym) => M.sum(inst(s).filter(x => x.cardId === cardId && x.ym === ym).map(x => x.cents));
  const paidOn = (s, cardId, ym) => M.sum(s.tx.filter(t => t.type === 'invoice_payment' && t.cardId === cardId && t.payMonth === ym).map(t => t.cents));
  const invoiceMonths = (s, cardId) => [...new Set(inst(s).filter(x => x.cardId === cardId).map(x => x.ym))].sort((a, b) => a - b);

  // Estado de uma fatura. Diferenças de até 1 centavo por parcela entre o valor pago e o calculado
  // são tratadas como arredondamento (o app guarda parcelas em decimal; o motor, em centavos exatos).
  function invoiceState(s, cardId, ym) {
    const c = cardOf(s, cardId), items = inst(s).filter(x => x.cardId === cardId && x.ym === ym).length;
    const total = invoice(s, cardId, ym), paid = paidOn(s, cardId, ym), diff = total - paid;
    const settled = paid > 0 && Math.abs(diff) <= items;
    const residual = settled ? 0 : Math.max(0, diff), over = settled ? 0 : Math.max(0, -diff);
    const nowYm = s.now.ym, closed = nowYm > ym || (nowYm === ym && s.now.d > c.close);
    const late = residual > 0 && closed && (nowYm > ym || s.now.d > c.due);
    const status = total === 0 ? 'vazia' : residual === 0 ? 'paga' : late ? 'atrasada' : paid > 0 ? 'parcial' : closed ? 'fechada' : 'aberta';
    return { cardId, ym, totalCents: total, paidCents: paid, residualCents: residual, overpaidCents: over, status, closed, dueDay: c.due };
  }

  function monthTotals(s, ym) {
    const inc = s.tx.filter(t => t.type === 'income' && t.ym === ym), exp = s.tx.filter(t => t.type === 'expense' && t.ym === ym), ins = inst(s).filter(x => x.ym === ym);
    const byCategory = {};
    exp.forEach(t => { byCategory[t.cat] = (byCategory[t.cat] || 0) + t.cents; });
    ins.forEach(x => { byCategory[x.cat] = (byCategory[x.cat] || 0) + x.cents; });
    const income = M.sum(inc.map(t => t.cents)), cash = M.sum(exp.map(t => t.cents)), card = M.sum(ins.map(x => x.cents));
    // Despesa de cartão = parcelas do mês (competência). O PAGAMENTO da fatura nunca entra como despesa.
    return { ym, incomeCents: income, cashExpenseCents: cash, cardExpenseCents: card, expenseCents: cash + card, resultCents: income - cash - card, byCategory, incomeCount: inc.length, expenseCount: exp.length + ins.length };
  }

  // Saldo calculado = receitas − despesas à vista − pagamentos de fatura (compra no cartão não é saída de caixa)
  function balance(s) {
    const calc = pred => { let b = 0; s.tx.forEach(t => { if (t.type === 'card_purchase' || !pred(t)) return; b += t.type === 'income' ? t.cents : -t.cents; }); return b; };
    const all = calc(() => true), toDate = calc(t => t.date <= s.now.iso);
    return { cents: all, toDateCents: toDate, futureDatedNetCents: all - toDate };
  }

  function liabilities(s) {
    const cards = s.cards.map(c => {
      const invoices = invoiceMonths(s, c.id).map(m => invoiceState(s, c.id, m));
      let used = 0, due = 0, fut = 0, over = 0, late = 0;
      invoices.forEach(v => { used += v.residualCents; if (v.ym <= s.now.ym) due += v.residualCents; else fut += v.residualCents; if (v.status === 'atrasada') { over += v.residualCents; late++; } });
      return { cardId: c.id, name: c.name, limitCents: c.limitCents, usedCents: used, availableCents: c.limitCents == null ? null : c.limitCents - used, utilizationPct: c.limitCents ? M.pct(used, c.limitCents) : null, dueNowCents: due, futureCents: fut, overdueCents: over, lateInvoices: late, invoices };
    });
    const t = k => M.sum(cards.map(c => c[k]));
    return { cards, usedCents: t('usedCents'), dueNowCents: t('dueNowCents'), futureCents: t('futureCents'), overdueCents: t('overdueCents'), lateInvoices: t('lateInvoices') };
  }

  function commitments(s, horizon) {
    horizon = horizon || 6; const months = [];
    for (let k = 0; k < horizon; k++) { const ym = s.now.ym + k; months.push({ ym, cents: M.sum(s.cards.map(c => invoiceState(s, c.id, ym).residualCents)) }); }
    return { months, totalCents: M.sum(months.map(m => m.cents)) };
  }

  // Meses de referência: até 3 meses COMPLETOS anteriores com lançamentos; se não houver, o mês atual (parcial).
  function reference(s) {
    const ms = [];
    for (let k = 3; k >= 1; k--) { const t = monthTotals(s, s.now.ym - k); if (t.incomeCount || t.expenseCount) ms.push(t); }
    if (ms.length) return { months: ms, partial: false };
    const cur = monthTotals(s, s.now.ym);
    return { months: (cur.incomeCount || cur.expenseCount) ? [cur] : [], partial: true };
  }
  const cv = arr => { const m = M.sum(arr) / arr.length; if (m <= 0) return null; const v = M.sum(arr.map(x => (x - m) * (x - m))) / arr.length; return Math.round(Math.sqrt(v) / m * 1000) / 10; };
  const interp = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (x <= b[0]) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return pts[pts.length - 1][1]; };

  // Critérios transparentes da nota. Interpolação linear entre os pontos [valor, nota].
  const CRITERIA = [
    { key: 'poupanca', label: 'Poupança mensal', weight: 25, pts: [[-20, 0], [0, 40], [10, 70], [20, 100]], rule: 'Parte da renda que sobra depois das despesas: 20% ou mais = 100; 10% = 70; 0% = 40; −20% ou menos = 0.', na: 'Precisa de renda e de despesas registradas.' },
    { key: 'cartoes', label: 'Renda comprometida com cartões', weight: 20, pts: [[0, 100], [15, 100], [30, 60], [50, 20], [70, 0]], rule: 'Média das faturas dos próximos 3 meses sobre a renda: até 15% = 100; 30% = 60; 50% = 20; 70% ou mais = 0.', na: 'Precisa de renda e de pelo menos um cartão cadastrado.' },
    { key: 'atrasos', label: 'Faturas em atraso', weight: 15, pts: [[0, 100], [1, 40], [2, 20], [3, 0]], rule: 'Nenhuma fatura atrasada = 100; 1 = 40; 2 = 20; 3 ou mais = 0.', na: 'Precisa de pelo menos uma fatura registrada.' },
    { key: 'reserva', label: 'Reserva de emergência', weight: 20, pts: [[0, 0], [1, 35], [3, 70], [6, 100]], rule: 'Meses de despesas essenciais cobertos pela reserva: 6 ou mais = 100; 3 = 70; 1 = 35; 0 = 0.', na: 'Informe quanto você tem guardado como reserva.' },
    { key: 'limite', label: 'Uso do limite dos cartões', weight: 10, pts: [[0, 100], [30, 100], [50, 70], [80, 20], [100, 0]], rule: 'Limite utilizado: até 30% = 100; 50% = 70; 80% = 20; 100% = 0.', na: 'Precisa de cartão com limite cadastrado.' },
    { key: 'previsibilidade', label: 'Previsibilidade das despesas', weight: 10, pts: [[0, 100], [10, 100], [30, 60], [60, 0]], rule: 'Variação (desvio-padrão ÷ média) das despesas mensais: até 10% = 100; 30% = 60; 60% ou mais = 0.', na: 'Precisa de 3 ou mais meses com despesas.' }
  ];
  const RULES = 'Nota = média ponderada dos critérios com dados disponíveis. Critério sem dado é EXCLUÍDO (não reduz a nota). Sem renda, ou com menos de 40% dos pesos disponíveis, não há nota. Com 40% a 69% a nota é provisória. Não é avaliação de crédito nem indicador oficial.';

  function diagnose(s) {
    const ym = s.now.ym, bal = balance(s), month = monthTotals(s, ym), liab = liabilities(s), ref = reference(s), n = ref.months.length;
    const avg = k => n ? Math.round(M.sum(ref.months.map(m => m[k])) / n) : null;
    const incomeRec = avg('incomeCents'), expense = avg('expenseCents'), expenseCount = M.sum(ref.months.map(m => m.expenseCount));
    let income = null, incomeSource = null;
    if (incomeRec > 0) { income = incomeRec; incomeSource = 'registrada'; } else if (s.prefs.incomeCents > 0) { income = s.prefs.incomeCents; incomeSource = 'informada'; }
    const essAvg = n ? Math.round(M.sum(ref.months.map(m => M.sum(Object.keys(m.byCategory).filter(k => ESSENTIAL.includes(k)).map(k => m.byCategory[k])))) / n) : null;
    const incM = ref.months.filter(m => m.incomeCents > 0).map(m => m.incomeCents), expM = ref.months.filter(m => m.expenseCents > 0).map(m => m.expenseCents);

    const cm = commitments(s, 3), commitAvg = Math.round(cm.totalCents / 3);
    const limits = s.cards.filter(c => c.limitCents > 0);
    const usedOf = id => liab.cards.find(x => x.cardId === id).usedCents;
    const base = essAvg > 0 ? essAvg : (expense > 0 ? expense : null);
    const incomeCvPct = incM.length >= 3 ? cv(incM) : null;
    const metrics = {
      incomeAvgCents: income, incomeSource, expenseAvgCents: expense, essentialAvgCents: essAvg,
      savingsRatePct: income > 0 && expenseCount > 0 ? M.pct(income - expense, income) : null,
      cardCommitmentPct: income > 0 && s.cards.length ? M.pct(commitAvg, income) : null,
      limitUtilizationPct: limits.length ? M.pct(M.sum(limits.map(c => usedOf(c.id))), M.sum(limits.map(c => c.limitCents))) : null,
      lateInvoices: liab.cards.some(c => c.invoices.length) ? liab.lateInvoices : null,
      reserveCents: s.prefs.reserveCents,
      reserveMonths: s.prefs.reserveCents != null && base ? Math.round(s.prefs.reserveCents / base * 10) / 10 : null,
      expenseCvPct: expM.length >= 3 ? cv(expM) : null,
      incomeCvPct, incomeVariable: incomeCvPct != null ? incomeCvPct > 25 : null
    };

    const missing = [];
    if (!(income > 0)) missing.push({ key: 'renda', ask: 'Registre ao menos uma receita (por exemplo, o salário) ou informe sua renda mensal para calcular a maior parte do diagnóstico.', affects: ['poupanca', 'cartoes'] });
    if (expenseCount === 0) missing.push({ key: 'despesas', ask: 'Registre suas despesas recentes para avaliar quanto sobra da renda.', affects: ['poupanca', 'previsibilidade'] });
    if (s.prefs.reserveCents == null) missing.push({ key: 'reserva', ask: 'Informe quanto você tem guardado como reserva de emergência para avaliar a cobertura.', affects: ['reserva'] });
    if (ref.months.length < 3) missing.push({ key: 'historico', ask: 'Com 3 ou mais meses de lançamentos, a previsibilidade das despesas também passa a ser avaliada.', affects: ['previsibilidade'] });

    const val = { poupanca: metrics.savingsRatePct, cartoes: metrics.cardCommitmentPct, atrasos: metrics.lateInvoices, reserva: metrics.reserveMonths, limite: metrics.limitUtilizationPct, previsibilidade: metrics.expenseCvPct };
    const factors = CRITERIA.map(c => { const v = val[c.key], av = v != null; return { key: c.key, label: c.label, weight: c.weight, available: av, value: av ? v : null, score: av ? Math.round(interp(c.pts, v)) : null, note: av ? null : c.na }; });
    const aw = M.sum(factors.filter(f => f.available).map(f => f.weight));
    let value = null, status = 'insuficiente', reason = null;
    if (!(income > 0)) reason = 'Sem renda registrada ou informada.';
    else if (aw < 40) reason = 'Os dados cobrem ' + aw + '% dos critérios; o mínimo para dar uma nota é 40%.';
    else { value = Math.round(M.sum(factors.filter(f => f.available).map(f => f.weight * f.score)) / aw); status = aw >= 70 ? 'completa' : 'provisória'; }
    factors.forEach(f => { if (f.available) { f.impact = Math.round((f.score - 50) * f.weight / aw * 10) / 10; f.direction = f.score >= 70 ? 'aumenta' : f.score <= 50 ? 'diminui' : 'neutro'; } });
    const band = value == null ? null : value >= 80 ? 'Muito boa' : value >= 60 ? 'Boa' : value >= 40 ? 'Atenção' : 'Crítica';

    const goals = s.goals.map(g => {
      const remaining = Math.max(0, g.targetCents - g.savedCents), ml = g.deadlineYm == null ? null : Math.max(0, g.deadlineYm - ym);
      return { id: g.id, name: g.name, targetCents: g.targetCents, savedCents: g.savedCents, remainingCents: remaining, progressPct: M.pct(g.savedCents, g.targetCents), monthsLeft: ml, neededPerMonthCents: remaining === 0 ? 0 : ml == null ? null : (ml >= 1 ? Cc.monthlyNeeded(g.targetCents, g.savedCents, ml) : remaining), overdue: g.deadline != null && g.deadline < s.now.iso && remaining > 0 };
    });

    const issues = s.issues.slice();
    liab.cards.forEach(c => c.invoices.forEach(v => {
      if (v.paidCents > 0 && v.residualCents > 0) issues.push({ code: 'fatura_com_diferenca', msg: 'A fatura de ' + c.name + ' tem pagamento menor que o total; restam ' + M.format(v.residualCents) + '.', ref: c.cardId });
      if (v.overpaidCents > 0) issues.push({ code: 'pagamento_acima_da_fatura', msg: 'Pagamento maior que a fatura de ' + c.name + ' em ' + M.format(v.overpaidCents) + '.', ref: c.cardId });
    }));

    return {
      asOf: s.now.iso, demo: s.demo, reference: { months: n, partial: ref.partial },
      balance: bal, month, liabilities: liab, commitments: commitments(s, 6), metrics, goals, issues, missing,
      score: { value, status, band, reason, coverage: aw / 100, factors, criteria: CRITERIA.map(c => ({ key: c.key, label: c.label, weight: c.weight, rule: c.rule })), rules: RULES },
      assumptions: ['O saldo é calculado pelos lançamentos; não é o saldo do banco.', 'Limite de cartão não é dinheiro disponível.', 'Só os dados registrados no FINANCE OS são considerados; compromissos fora dele não aparecem.', 'Categorias essenciais: ' + ESSENTIAL.join(', ') + '.']
    };
  }

  FI.diag = { inst, invoice, paidOn, invoiceState, invoiceMonths, monthTotals, balance, liabilities, commitments, reference, diagnose, CRITERIA, ESSENTIAL };
  if (typeof module !== 'undefined') module.exports = FI.diag;
})(typeof window !== 'undefined' ? window : globalThis);
