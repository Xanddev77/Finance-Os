/* FINANCE OS INTELLIGENCE · fi-tests.js — testes das Fases 1 e 2
   Node:      node fi-tests.js
   Navegador: abra tests.html */
(function (root) {
  'use strict';
  if (typeof module !== 'undefined' && typeof require !== 'undefined') ['fi-money', 'fi-calc', 'fi-snapshot', 'fi-diagnosis', 'fi-intent', 'fi-response'].forEach(f => require('./' + f + '.js'));
  const FI = root.FI, M = FI.money, C = FI.calc, S = FI.snapshot, D = FI.diag, I = FI.intent, RS = FI.response;
  const results = [];
  const T = (group, name, fn) => { try { fn(); results.push({ group, name, ok: true }); } catch (e) { results.push({ group, name, ok: false, err: e.message }); } };
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'esperado ' + JSON.stringify(b) + ' mas veio ' + JSON.stringify(a)); };
  const ok = (c, m) => { if (!c) throw new Error(m || 'condição falsa'); };
  const near = (a, b, tol, m) => { if (!(Math.abs(a - b) <= tol)) throw new Error((m ? m + ': ' : '') + 'esperado ≈' + b + ' mas veio ' + a); };
  const throws = fn => { try { fn(); } catch (e) { return; } throw new Error('deveria ter lançado erro'); };

  const NOW = { y: 2026, m: 12, d: 18 }, YM = (y, m) => y * 12 + m - 1;
  let seq = 0;
  const tx = (t, d, v, c, date, x) => Object.assign({ id: 't' + (++seq), t, d, v, c, date }, x);
  const state = o => Object.assign({ demo: false, tx: [], cards: [], goals: [], prefs: { name: 'T', hide: false }, read: {} }, o);
  const cardDef = (id, close, due, limit) => ({ id, name: id, bank: 'Nubank', brand: 'Visa', limit: limit == null ? 3000 : limit, close: close || 20, due: due || 27 });
  const diag = (st, now) => D.diagnose(S.fromState(st, { now: now || NOW }));
  const history = () => { const t = []; ['2026-09', '2026-10', '2026-11'].forEach(m => t.push(tx('in', 'Salário', 4200, 'Salário', m + '-05'), tx('out', 'Aluguel', 1100, 'Moradia', m + '-06'), tx('out', 'Mercado', 400, 'Alimentação', m + '-10'))); return t; };

  // ===== Dinheiro =====
  T('Dinheiro', 'toCents converte e arredonda sem erro de ponto flutuante', () => {
    eq(M.toCents(74.9), 7490); eq(M.toCents(0.01), 1); eq(M.toCents(1.005), 101); eq(M.toCents(-12.34), -1234);
    eq(M.toCents('19.99'), 1999); eq(M.toCents(0.1 + 0.2), 30); eq(M.toCents(0), 0);
  });
  T('Dinheiro', 'valores muito altos e muito pequenos', () => { eq(M.toCents(1000000000.01), 100000000001); eq(M.toCents(0.004), 0); eq(M.toCents(0.005), 1); eq(M.format(100000000001), 'R$ 1.000.000.000,01'); });
  T('Dinheiro', 'rejeita valores inválidos', () => { [NaN, Infinity, 'abc', null, undefined, {}, '', 1e30].forEach(v => throws(() => M.toCents(v))); });
  T('Dinheiro', 'format', () => { eq(M.format(123456), 'R$ 1.234,56'); eq(M.format(-5), '-R$ 0,05'); eq(M.format(0), 'R$ 0,00'); eq(M.format(99, { symbol: false }), '0,99'); throws(() => M.format(1.5)); });
  T('Dinheiro', 'split: soma exata e diferença máxima de 1 centavo', () => {
    eq(M.split(10000, 3), [3334, 3333, 3333]);
    [1, 99, 10000, 123457, 7490].forEach(t => [1, 2, 3, 7, 12].forEach(n => { const p = M.split(t, n); eq(M.sum(p), t, 'soma ' + t + '/' + n); ok(Math.max(...p) - Math.min(...p) <= 1, 'dispersão'); }));
  });
  T('Dinheiro', 'pct', () => { eq(M.pct(1, 3), 33.33); eq(M.pct(5, 0), null); eq(M.pct(0, 10), 0); });

  // ===== Fórmulas =====
  T('Fórmulas', 'conversão de taxas', () => { near(C.monthlyToAnnual(0.01), 0.126825, 1e-6); near(C.annualToMonthly(C.monthlyToAnnual(0.01)), 0.01, 1e-12); near(C.realRate(0.12, 0.05), 0.0666667, 1e-6); });
  T('Fórmulas', 'juros simples e compostos', () => { eq(C.simple(100000, 0.02, 6), { interest: 12000, total: 112000 }); eq(C.compound(100000, 0.01, 12), { interest: 12683, total: 112683 }); eq(C.compound(100000, 0, 12).total, 100000); });
  T('Fórmulas', 'valor futuro de aportes mensais', () => { eq(C.fvSeries(10000, 0.01, 12), 126825); eq(C.fvSeries(10000, 0, 12), 120000); });
  T('Fórmulas', 'Price: parcela, saldo final zero e soma da amortização', () => {
    eq(C.pricePayment(1000000, 0.01, 12), 88849);
    const r = C.priceSchedule(1000000, 0.01, 12), t = C.scheduleTotals(r);
    eq(r[0].interest, 10000); eq(r[0].amortization, 78849); eq(r[11].balance, 0); eq(t.amortization, 1000000); eq(t.payments - t.interest, 1000000);
    eq(C.pricePayment(120000, 0, 12), 10000);
  });
  T('Fórmulas', 'SAC: amortização constante e parcelas decrescentes', () => {
    const r = C.sacSchedule(1200000, 0.01, 12), t = C.scheduleTotals(r);
    eq(r[0].payment, 112000); eq(r[11].payment, 101000); eq(r[11].balance, 0); eq(t.amortization, 1200000);
    for (let i = 1; i < r.length; i++) ok(r[i].payment <= r[i - 1].payment, 'parcelas devem decrescer');
  });
  T('Fórmulas', 'meses até a meta', () => { eq(C.monthsToGoal(500000, 180000, 40000), 8); eq(C.monthsToGoal(100000, 0, 10000, 0.01), 10); eq(C.monthsToGoal(100000, 0, 0), null); eq(C.monthsToGoal(100000, 100000, 0), 0); });
  T('Fórmulas', 'aporte mensal necessário (mínimo que atinge a meta)', () => {
    eq(C.monthlyNeeded(500000, 180000, 6), 53334);
    const p = C.monthlyNeeded(500000, 180000, 6, 0.01), fv = x => C.fvSeries(x, 0.01, 6) + Math.round(180000 * Math.pow(1.01, 6));
    ok(fv(p) >= 500000, 'o aporte deve atingir a meta'); ok(fv(p - 2) < 500000, 'e não deve ser maior que o necessário');
    eq(C.monthlyNeeded(100, 200, 3), 0);
  });
  T('Fórmulas', 'reserva, poder de compra e quitação', () => {
    eq(C.emergencyFund(250000, 6), 1500000); eq(C.purchasingPower(100000, 0.05, 2), 90703);
    eq(C.payoffMonths(100000, 10000, 0.01), 11); eq(C.payoffMonths(100000, 1000, 0.01), null); eq(C.payoffMonths(100000, 10000, 0), 10);
  });
  T('Fórmulas', 'entradas inválidas são rejeitadas', () => { throws(() => C.pricePayment(1000.5, 0.01, 12)); throws(() => C.compound(100, -1, 3)); throws(() => C.monthlyNeeded(100, 0, 0)); });

  // ===== Cenários de usuário =====
  T('Cenário 1', 'sem nenhuma movimentação', () => {
    const d = diag(state());
    eq(d.balance.cents, 0); eq(d.month.expenseCents, 0); eq(d.score.value, null); eq(d.score.status, 'insuficiente');
    ok(d.missing.some(x => x.key === 'renda') && d.missing.some(x => x.key === 'despesas'), 'deve pedir renda e despesas');
    ok(d.score.reason && d.score.criteria.length === 6, 'mostra o motivo e os critérios');
  });
  T('Cenário 2', 'renda e despesas: médias, poupança e nota', () => {
    const d = diag(state({ tx: history() }));
    eq(d.metrics.incomeAvgCents, 420000); eq(d.metrics.expenseAvgCents, 150000); near(d.metrics.savingsRatePct, 64.29, 0.001);
    eq(d.score.value, null, 'sem reserva informada a cobertura (35%) é insuficiente'); ok(d.missing.some(x => x.key === 'reserva'), 'deve pedir a reserva');
    const e = diag(state({ tx: history(), prefs: { name: 'T', reserve: 10000 } }));
    near(e.metrics.reserveMonths, 6.7, 0.001); eq(e.score.value, 100); eq(e.score.status, 'provisória'); near(e.score.coverage, 0.55, 1e-9);
    ok(e.score.factors.filter(f => f.available).every(f => f.direction === 'aumenta'), 'fatores devem aparecer com direção');
  });
  T('Cenário 3', 'saldo negativo', () => {
    const d = diag(state({ tx: [tx('in', 'Freela', 1000, 'Outros', '2026-12-05'), tx('out', 'Conta', 1500, 'Moradia', '2026-12-06')] }));
    eq(d.balance.cents, -50000); eq(d.month.resultCents, -50000); eq(d.metrics.savingsRatePct, -50); eq(d.reference.partial, true);
  });
  T('Cenário 4', 'vários cartões: limite usado, a pagar e futuro', () => {
    const d = diag(state({ cards: [cardDef('A', 20, 27, 3000), cardDef('B', 10, 17, 1500)], tx: [tx('card', 'Fone', 600, 'Compras', '2026-12-10', { card: 'A', n: 3 }), tx('card', 'Delivery', 74.9, 'Alimentação', '2026-12-14', { card: 'A', n: 1 }), tx('card', 'Streaming', 39.9, 'Assinaturas', '2026-12-05', { card: 'B', n: 1 })] }));
    const A = d.liabilities.cards[0], B = d.liabilities.cards[1];
    eq(A.usedCents, 67490); eq(B.usedCents, 3990); eq(d.liabilities.usedCents, 71480); eq(d.liabilities.dueNowCents, 31480); eq(d.liabilities.futureCents, 40000);
    eq(A.utilizationPct, 22.5); eq(A.availableCents, 232510); eq(d.balance.cents, 0, 'limite e compras no cartão não alteram o saldo');
  });
  T('Cenário 5', 'compra parcelada: distribuição, fechamento e virada de ano', () => {
    const c = cardDef('A', 20, 27), mk = (v, date, n) => S.fromState(state({ cards: [c], tx: [tx('card', 'Compra', v, 'Compras', date, { card: 'A', n })] }), { now: NOW });
    const a = mk(1200, '2026-12-10', 6);
    eq(D.invoice(a, 'A', YM(2026, 12)), 20000); eq(D.invoice(a, 'A', YM(2027, 5)), 20000); eq(D.invoice(a, 'A', YM(2027, 6)), 0); eq(D.invoice(a, 'A', YM(2027, 3)), 20000, 'virada de ano');
    eq(D.commitments(a, 6).totalCents, 120000);
    const b = mk(100, '2026-12-10', 3); eq([YM(2026, 12), YM(2027, 1), YM(2027, 2)].map(m => D.invoice(b, 'A', m)), [3334, 3333, 3333]);
    const f = mk(1200, '2026-12-25', 6); eq(D.invoice(f, 'A', YM(2026, 12)), 0, 'compra após o fechamento vai para a próxima fatura'); eq(D.invoice(f, 'A', YM(2027, 1)), 20000);
  });
  T('Cenário 6', 'fatura paga: compra e pagamento NÃO são contados duas vezes', () => {
    const c = cardDef('A', 20, 27), buy = tx('card', 'Notebook', 1200, 'Compras', '2026-12-10', { card: 'A', n: 6 });
    const st = state({ cards: [c], tx: [tx('in', 'Salário', 4200, 'Salário', '2026-12-05'), buy, tx('pay', 'Fatura', 200, 'Fatura', '2026-12-15', { card: 'A', m: YM(2026, 12) })] });
    const s = S.fromState(st, { now: NOW }), d = D.diagnose(s);
    eq(d.month.expenseCents, 20000, 'despesa de dezembro = só a parcela'); eq(d.balance.cents, 400000); eq(D.invoiceState(s, 'A', YM(2026, 12)).status, 'paga');
    eq(d.liabilities.futureCents, 100000);
    const all = [0, 1, 2, 3, 4, 5].map(k => D.monthTotals(s, YM(2026, 12) + k).expenseCents); eq(M.sum(all), 120000, 'total de despesas = valor da compra, uma vez');
    const full = state({ cards: [c], tx: [tx('in', 'Salário', 4200, 'Salário', '2026-12-05'), buy].concat([0, 1, 2, 3, 4, 5].map(k => tx('pay', 'Fatura', 200, 'Fatura', '2026-12-15', { card: 'A', m: YM(2026, 12) + k }))) });
    eq(diag(full).balance.cents, 300000, 'pagar tudo reduz o caixa uma única vez');
  });
  T('Cenário 6b', 'pagamento com diferença de arredondamento é tolerado', () => {
    const s = S.fromState(state({ cards: [cardDef('A')], tx: [tx('card', 'X', 100, 'Compras', '2026-12-10', { card: 'A', n: 3 }), tx('pay', 'Fatura', 33.33, 'Fatura', '2026-12-15', { card: 'A', m: YM(2026, 12) })] }), { now: NOW });
    eq(D.invoice(s, 'A', YM(2026, 12)), 3334); eq(D.invoiceState(s, 'A', YM(2026, 12)).status, 'paga');
  });
  T('Cenário 6c', 'pagamento parcial é identificado e sinalizado', () => {
    const d = diag(state({ cards: [cardDef('A')], tx: [tx('card', 'X', 300, 'Compras', '2026-12-10', { card: 'A', n: 1 }), tx('pay', 'Fatura', 100, 'Fatura', '2026-12-15', { card: 'A', m: YM(2026, 12) })] }));
    eq(d.liabilities.cards[0].invoices[0].status, 'parcial'); eq(d.liabilities.usedCents, 20000); ok(d.issues.some(i => i.code === 'fatura_com_diferenca'), 'deve sinalizar');
  });
  T('Cenário 7', 'fatura atrasada', () => {
    const d = diag(state({ cards: [cardDef('A', 5, 10)], tx: [tx('card', 'Compra', 300, 'Compras', '2026-10-20', { card: 'A', n: 1 })] }));
    const v = d.liabilities.cards[0].invoices[0]; eq(v.ym, YM(2026, 11)); eq(v.status, 'atrasada'); eq(d.liabilities.lateInvoices, 1); eq(d.liabilities.overdueCents, 30000);
    eq(d.score.factors.find(f => f.key === 'atrasos').score, 40);
  });
  T('Cenário 8', 'metas financeiras', () => {
    const d = diag(state({ goals: [{ id: 'g1', name: 'Viagem', target: 5000, saved: 1800, deadline: '2027-06-30' }, { id: 'g2', name: 'Velha', target: 1000, saved: 100, deadline: '2026-11-01' }, { id: 'g3', name: 'Pronta', target: 500, saved: 500, deadline: '2027-01-01' }] }));
    const [a, b, c] = d.goals;
    eq(a.remainingCents, 320000); eq(a.progressPct, 36); eq(a.monthsLeft, 6); eq(a.neededPerMonthCents, 53334); eq(a.overdue, false);
    eq(b.overdue, true); eq(b.neededPerMonthCents, 90000); eq(c.remainingCents, 0); eq(c.neededPerMonthCents, 0);
  });
  T('Cenário 9', 'renda variável é detectada', () => {
    const t = []; [['2026-09', 2000], ['2026-10', 5000], ['2026-11', 3500]].forEach(([m, v]) => t.push(tx('in', 'Freela', v, 'Freelance', m + '-05'), tx('out', 'Conta', 1000, 'Moradia', m + '-06')));
    const d = diag(state({ tx: t })); near(d.metrics.incomeCvPct, 35, 0.1); eq(d.metrics.incomeVariable, true);
    eq(diag(state({ tx: history() })).metrics.incomeVariable, false);
  });
  T('Cenário 10', 'sem renda: sem nota, sem penalização e pedindo o dado', () => {
    const d = diag(state({ tx: [tx('out', 'Mercado', 300, 'Alimentação', '2026-11-10')] }));
    eq(d.metrics.savingsRatePct, null); eq(d.score.value, null); eq(d.score.status, 'insuficiente'); ok(d.missing.some(x => x.key === 'renda'));
    eq(diag(state({ tx: [tx('out', 'Mercado', 300, 'Alimentação', '2026-11-10')], prefs: { name: 'T', income: 3000 } })).metrics.incomeSource, 'informada');
  });
  T('Cenário 10b', 'sem renda não há nota, mesmo com outros critérios disponíveis', () => {
    const d = diag(state({ cards: [cardDef('A', 5, 10, 1000)], prefs: { name: 'T', reserve: 3000 }, tx: [tx('out', 'Aluguel', 1000, 'Moradia', '2026-11-03'), tx('card', 'Compra', 300, 'Compras', '2026-10-20', { card: 'A', n: 1 })] }));
    ok(d.score.factors.filter(f => f.available).reduce((a, f) => a + f.weight, 0) >= 40, 'pré-condição: critérios suficientes');
    eq(d.score.value, null); eq(d.score.status, 'insuficiente'); ok(/renda/i.test(d.score.reason), 'motivo cita a renda');
  });
  T('Cenário 11', 'dados incompletos ou inválidos não quebram nada', () => {
    const st = state({
      tx: [{ id: 'x1', t: 'out', d: 'ok', v: 50, c: 'Outros', date: '2026-12-01' }, { id: 'x2', t: 'out', d: 'neg', v: -5, c: 'Outros', date: '2026-12-01' }, { id: 'x3', t: 'zzz', v: 5, date: '2026-12-01' },
        { id: 'x4', t: 'out', d: 'data', v: 5, date: '31/12/2026' }, { id: 'x5', t: 'card', d: 'orf', v: 5, card: 'nope', n: 1, date: '2026-12-02' }, null, { id: 'x6', t: 'out', d: 'nan', v: 'abc', date: '2026-12-01' }],
      cards: [{ id: 'c9', name: 'sem datas', limit: 100 }], goals: [{ id: 'g', name: 'g', target: 0, saved: 0 }]
    });
    const s = S.fromState(st, { now: NOW }), codes = s.issues.map(i => i.code); let d; d = D.diagnose(s);
    eq(s.tx.length, 1); eq(d.balance.cents, -5000);
    ['valor_invalido', 'tipo_desconhecido', 'data_invalida', 'cartao_inexistente', 'lancamento_invalido', 'cartao_datas_invalidas', 'meta_invalida'].forEach(c => ok(codes.includes(c), 'faltou ' + c));
    eq(S.fromState(undefined, { now: NOW }).tx.length, 0); eq(S.fromState('lixo', { now: NOW }).tx.length, 0);
  });
  T('Cenário 12', 'mudança de mês e ano usa o mês certo', () => {
    const st = state({ cards: [cardDef('A')], tx: [tx('in', 'Salário', 4000, 'Salário', '2026-12-05'), tx('out', 'Conta', 1000, 'Moradia', '2026-12-10'), tx('card', 'Compra', 600, 'Compras', '2026-12-10', { card: 'A', n: 3 })] });
    const jan = diag(st, { y: 2027, m: 1, d: 5 });
    eq(jan.month.expenseCents, 20000, 'janeiro tem só a 2ª parcela'); eq(jan.reference.months, 1); eq(jan.metrics.incomeAvgCents, 400000); eq(jan.metrics.expenseAvgCents, 120000);
    eq(jan.commitments.months[0].ym, YM(2027, 1));
  });
  T('Cenário 13', 'saldo até hoje x lançamentos com data futura', () => {
    const d = diag(state({ tx: [tx('in', 'Salário', 1000, 'Salário', '2026-12-05'), tx('in', 'Bônus', 500, 'Outros', '2027-02-01')] }));
    eq(d.balance.cents, 150000); eq(d.balance.toDateCents, 100000); eq(d.balance.futureDatedNetCents, 50000);
  });
  T('Cenário 14', 'critérios da nota sempre disponíveis e transparentes', () => {
    const d = diag(state({ tx: history(), prefs: { name: 'T', reserve: 3000 }, cards: [cardDef('A', 5, 10, 1000)] }));
    eq(d.score.criteria.map(c => c.weight), [25, 20, 15, 20, 10, 10]); eq(M.sum(d.score.criteria.map(c => c.weight)), 100); ok(d.score.rules.includes('EXCLUÍDO'));
    ok(d.score.factors.every(f => f.available ? typeof f.impact === 'number' : typeof f.note === 'string'), 'cada fator explica impacto ou o que falta');
  });
  T('Cenário 15', 'dados de demonstração são sinalizados', () => { eq(diag(state({ demo: true })).demo, true); eq(diag(state()).demo, false); });

  // ===== O motor não modifica os dados originais =====
  T('Imutabilidade', 'diagnóstico não altera o estado original', () => {
    const st = state({ tx: history().concat([tx('card', 'X', 600, 'Compras', '2026-12-10', { card: 'A', n: 3 })]), cards: [cardDef('A')], goals: [{ id: 'g', name: 'g', target: 100, saved: 10, deadline: '2027-01-01' }], prefs: { name: 'T', reserve: 500 } });
    const before = JSON.stringify(st); const d = diag(st); D.commitments(S.fromState(st, { now: NOW })); eq(JSON.stringify(st), before); ok(d.score.status);
  });
  T('Imutabilidade', 'snapshot é congelado e independente do original', () => {
    const st = state({ tx: history() }), s = S.fromState(st, { now: NOW });
    ok(Object.isFrozen(s) && Object.isFrozen(s.tx) && Object.isFrozen(s.tx[0]) && Object.isFrozen(s.prefs), 'deve estar congelado');
    throws(() => { s.tx[0].cents = 1; }); throws(() => { s.tx.push({}); }); throws(() => { s.prefs.reserveCents = 1; });
    const c0 = s.tx[0].cents; st.tx[0].v = 999999; eq(s.tx[0].cents, c0, 'mudar o original não muda o snapshot');
  });
  T('Imutabilidade', 'leitura do armazenamento é somente getItem', () => {
    const calls = [], raw = JSON.stringify(state({ tx: history() })), store = { fos2: raw };
    const s = S.fromStorage(k => { calls.push(k); return k in store ? store[k] : null; }, 'fos2', { now: NOW }); D.diagnose(s);
    eq(calls, ['fos2']); eq(store.fos2, raw); eq(Object.keys(store), ['fos2']);
  });
  T('Imutabilidade', 'armazenamento vazio, corrompido ou indisponível', () => {
    ok(S.fromStorage(() => null, 'fos2', { now: NOW }).issues.some(i => i.code === 'sem_dados'));
    ok(S.fromStorage(() => '{quebrado', 'fos2', { now: NOW }).issues.some(i => i.code === 'json_invalido'));
    ok(S.fromStorage(() => { throw new Error('x'); }, 'fos2', { now: NOW }).issues.some(i => i.code === 'armazenamento_indisponivel'));
  });


  // ================= FASE 2 =================
  const cl = q => I.classify(q), ent = q => I.extract(I.normalize(q));
  const fx = () => state({ tx: history().concat([tx('out', 'Cinema', 300, 'Lazer', '2026-09-12'), tx('out', 'Cinema', 300, 'Lazer', '2026-10-12'), tx('out', 'Cinema', 300, 'Lazer', '2026-11-12'), tx('in', 'Salário', 4200, 'Salário', '2026-12-05'), tx('out', 'Aluguel', 1100, 'Moradia', '2026-12-06'), tx('card', 'Notebook', 1200, 'Compras', '2026-12-10', { card: 'A', n: 6 })]), cards: [cardDef('A', 20, 27, 3000)], goals: [{ id: 'g', name: 'Viagem', target: 5000, saved: 1800, deadline: '2027-06-30' }], prefs: { name: 'T', reserve: 6000 } });
  const ask = (q, st, sess, o) => RS.answer(q, S.fromState(st || fx(), { now: NOW }), sess || {}, o);
  const txt = a => JSON.stringify([a.title, a.verdict, a.blocks]);
  const QUESTIONS = [['Quanto posso gastar este mês?', 'gastar_mes'], ['Estou gastando demais?', 'gastando_demais'], ['Qual categoria está consumindo mais dinheiro?', 'categoria_maior'], ['Posso comprar um celular de R$ 2.500?', 'capacidade_compra'], ['É melhor pagar uma dívida ou guardar dinheiro?', 'divida_ou_guardar'], ['Quanto preciso economizar por mês?', 'economizar'], ['Quanto tempo falta para atingir minha meta?', 'meta_tempo'], ['Qual cartão está mais comprometido?', 'cartao_comprometido'], ['Quanto tenho de parcelas futuras?', 'parcelas_futuras'], ['Consigo pagar uma prestação de R$ 800?', 'prestacao'], ['Qual é a melhor estratégia para quitar minhas dívidas?', 'estrategia_dividas'], ['O que acontece se eu perder meu emprego?', 'renda_cair'], ['E se minha renda cair 30%?', 'renda_cair'], ['Quanto preciso ter guardado para seis meses?', 'reserva'], ['Vale a pena antecipar parcelas?', 'antecipar'], ['É melhor comprar à vista ou parcelado?', 'avista_parcelado'], ['Quanto vou pagar de juros?', 'juros_quanto'], ['Como organizar minhas finanças?', 'organizar'], ['Como sair do vermelho?', 'sair_vermelho'], ['Como começar a investir?', 'investir_inicio'], ['Quanto preciso ganhar para morar sozinho?', 'morar_sozinho'], ['Consigo financiar um veículo?', 'financiar_veiculo'], ['Quanto custa manter um carro?', 'custo_carro'], ['Posso assumir uma nova dívida?', 'prestacao'], ['Quanto posso economizar?', 'economizar'], ['Onde estou gastando mais?', 'categoria_maior'], ['Quanto estou devendo nos cartões?', 'divida_cartoes'], ['Qual cartão possui a maior fatura?', 'cartao_comprometido'], ['Quanto tenho comprometido para os próximos meses?', 'parcelas_futuras'], ['Consigo comprar determinado produto sem comprometer minhas contas?', 'capacidade_compra'], ['Quanto gastei este mês?', 'gastos_total'], ['Como está minha saúde financeira?', 'saude'], ['o que é CDB?', 'conceitos']];
  T('Interpretador', 'reconhece as perguntas do prompt e variações (' + QUESTIONS.length + ' perguntas)', () => { const bad = QUESTIONS.filter(([q, id]) => { const r = cl(q); return r.intent !== id || r.ambiguous; }).map(([q]) => q); eq(bad, []); });
  T('Interpretador', 'três formas de perguntar a mesma coisa = capacidade de compra', () => { ['Posso comprar um celular de 2 mil?', 'Tenho condições de gastar R$ 2.000?', 'Se eu comprar um telefone de dois mil reais, vou ficar apertado?'].forEach(q => { const r = cl(q); eq(r.intent, 'capacidade_compra', q); eq(r.entities.money, [200000], q); ok(!r.ambiguous, q); }); });
  T('Interpretador', 'informal, abreviações e erros simples de digitação', () => { [['qto posso gastar esse mes?', 'gastar_mes'], ['to gastando mt?', 'gastando_demais'], ['da pra comprar um cel de 3 mil?', 'capacidade_compra'], ['posso comprar um selular de 2000', 'capacidade_compra'], ['tenho como pagar uma parcela de 800?', 'prestacao'], ['como saio do vermelho', 'sair_vermelho'], ['vc acha q to gastando demais', 'gastando_demais'], ['oi', 'saudacao'], ['o que você faz?', 'ajuda'], ['quanto devo de fatura?', 'divida_cartoes']].forEach(([q, id]) => eq(cl(q).intent, id, q)); });
  T('Interpretador', 'perguntas desconhecidas não são inventadas', () => { ['qual a previsão do tempo amanhã?', 'me conta uma piada', 'qual a capital da frança?', 'asdkjh qwe', ''].forEach(q => { const r = cl(q); eq(r.intent, null, q); const a = ask(q).answer; ok(/não tenho uma regra/i.test(a.title) && /não reconheci/i.test(txt(a)), 'deve explicar a limitação'); }); });
  T('Entidades', 'valores em reais, por extenso e abreviados', () => { eq(ent('R$ 2.500,00').money, [250000]); eq(ent('2 mil').money, [200000]); eq(ent('1,5 mil').money, [150000]); eq(ent('dois mil e quinhentos reais').money, [250000]); eq(ent('mil reais').money, [100000]); eq(ent('3k').money, [300000]); eq(ent('800').money, [80000]); eq(ent('cento e vinte reais').money, [12000]); eq(ent('um celular de dois mil').money, [200000], '"um" não vira valor'); eq(ent('em 2026').money, undefined, 'ano não é valor'); });
  T('Entidades', 'percentuais, parcelas, prazos e taxas', () => { eq(ent('cair 30%').percent, [30]); eq(ent('trinta por cento').percent, [30]); eq(ent('em 10x de 250').installments, 10); eq(ent('parcelado em 12 vezes').installments, 12); eq(ent('seis meses').months, 6); eq(ent('2 anos').months, 24); eq(ent('1,5% ao mês').rate, { pct: 1.5, period: 'm' }); eq(ent('12% a.a.').rate, { pct: 12, period: 'a' }); eq(ent('este mês').when, 'atual'); });
  T('Ambiguidade', 'duas interpretações próximas geram pergunta de esclarecimento', () => {
    I.register({ id: 'zz_a', kind: 'data', label: 'Opção A', rules: [{ w: .9, all: [['xilofone']] }] }); I.register({ id: 'zz_b', kind: 'data', label: 'Opção B', rules: [{ w: .9, all: [['xilofone']] }] });
    const r = cl('xilofone'); eq(r.ambiguous, true); eq(r.options.sort(), ['zz_a', 'zz_b']);
    const a = ask('xilofone'); eq(a.answer.options.map(o => o.label).sort(), ['Opção A', 'Opção B']); eq(a.intent, null);
    eq(ask('xilofone', fx(), {}, { forceIntent: 'zz_a' }).intent, 'zz_a');
  });
  T('Extensibilidade', 'novo assunto sem mexer no núcleo', () => {
    I.register({ id: 'zz_novo', kind: 'data', label: 'Novo', rules: [{ w: .95, all: [['zorbulax']] }] });
    RS.register('zz_novo', c => ({ title: 'Cartões: ' + c.snap.cards.length, verdict: null, blocks: [], basis: [], followups: [], ask: null }));
    eq(ask('zorbulax').answer.title, 'Cartões: 1'); eq(ask('Quanto estou devendo nos cartões?').intent, 'divida_cartoes', 'intenção nova não atrapalha as existentes');
  });
  T('Respostas', 'quanto posso gastar: usa o menor entre caixa e orçamento', () => { const a = ask('Quanto posso gastar este mês?').answer; ok(a.verdict.text.includes('R$ 2.900,00'), a.verdict.text); eq(a.verdict.level, 'ok'); ok(txt(a).includes('R$ 10.100,00'), 'caixa livre = saldo − faturas'); ok(a.basis.length >= 2, 'mostra a explicação'); });
  T('Respostas', 'posso comprar: à vista, parcelado e dados hipotéticos', () => {
    const v = ask('Posso comprar um celular de R$ 2.500?').answer; ok(v.verdict.text.includes('sobrariam R$ 7.600,00'), v.verdict.text); ok(txt(v).includes('6x de') && txt(v).includes('12x de'), 'sem prazo informado, mostra opções'); eq(v.hypothetical, true);
    const p = ask('Posso comprar um celular de 2 mil em 10x?').answer; ok(p.verdict.text.includes('9,5%') && p.verdict.text.includes('52,4%'), p.verdict.text); eq(p.verdict.level, 'ok');
    const big = ask('Posso comprar um carro de 90 mil à vista?').answer; eq(big.verdict.level, 'bad'); ok(big.verdict.text.includes('não cabe'), big.verdict.text);
  });
  T('Respostas', 'compra com juros informados usa Price', () => { const a = ask('Posso comprar um celular de 3000 em 12x a 2% ao mês?').answer; ok(txt(a).includes('12x de R$ 283,68'), txt(a)); });
  T('Respostas', 'prestação de R$ 800 e nova dívida', () => { const a = ask('Consigo pagar uma prestação de R$ 800?').answer; eq(a.verdict.level, 'ok'); ok(txt(a).includes('23,8%'), 'comprometimento = (200 + 800) / 4.200'); const b = ask('Posso assumir uma nova dívida?'); ok(b.answer.ask && b.session.pending.intent === 'prestacao', 'pede o valor'); });
  T('Respostas', 'cartões, faturas, parcelas futuras e reserva', () => { ok(txt(ask('Quanto estou devendo nos cartões?').answer).includes('R$ 1.200,00'), 'dívida nos cartões'); const f = ask('Quanto tenho de parcelas futuras?').answer; ok(f.verdict.text.includes('R$ 1.200,00'), 'parcelas futuras: ' + f.verdict.text); ok(txt(ask('Quanto preciso ter guardado para seis meses?').answer).includes('R$ 9.000,00'), 'essenciais 1.500 x 6'); const k = ask('Qual cartão está mais comprometido?').answer; ok(txt(k).includes('40%'), 'uso do limite: ' + k.verdict.text); });
  T('Respostas', 'metas: aporte necessário e tempo', () => { ok(txt(ask('Quanto preciso economizar por mês?').answer).includes('R$ 533,34'), 'R$ 3.200 / 6 meses, arredondado para cima'); const t = ask('Quanto tempo falta para atingir minha meta?').answer; ok(txt(t).includes('Faltam R$ 3.200,00')); const g = ask('Quanto tempo falta para atingir minha meta guardando R$ 400 por mês?').answer; ok(txt(g).includes('8 mês'), txt(g)); eq(ask('Quanto tempo falta para minha meta?', state()).answer.title, 'Metas'); });
  T('Respostas', 'cenário: renda menor e perda de emprego (sem alterar dados)', () => { const st = fx(), before = JSON.stringify(st); const a = ask('E se minha renda cair 30%?', st).answer; eq(a.verdict.level, 'ok'); ok(txt(a).includes('R$ 2.940,00')); const j = ask('O que acontece se eu perder meu emprego?', st).answer; eq(j.verdict.level, 'bad'); ok(txt(j).includes('4 mês') || txt(j).includes('3 mês'), 'reserva 6.000 / déficit'); eq(JSON.stringify(st), before); });
  T('Respostas', 'à vista x parcelado: taxa implícita calculada', () => { const a = ask('R$ 1.000 à vista ou 12x de R$ 100').answer; ok(/2,9% ao mês/.test(txt(a)), txt(a)); const q = ask('É melhor comprar à vista ou parcelado?'); ok(q.answer.ask, 'pede os dados'); const w = ask('mil reais à vista ou 12x de 100, rende 1% ao mês').answer; ok(w.verdict.text.includes('À vista compensa'), w.verdict.text); const z = ask('R$ 1.000 à vista ou 5x de R$ 150').answer; ok(z.verdict.level, 'ok'); });
  T('Respostas', 'juros: calcula quando há dados e pede quando faltam', () => { const a = ask('Quanto vou pagar de juros? R$ 3.000 em 12x a 2% ao mês').answer; ok(txt(a).includes('R$ 283,68'), txt(a)); const m = ask('Quanto vou pagar de juros?'); ok(m.answer.ask && /taxa/.test(m.answer.ask.text) && /valor/.test(m.answer.ask.text)); });
  T('Conversa', 'pergunta incompleta + resposta curta completa a análise', () => {
    const a = ask('Posso comprar um celular?'); ok(a.answer.ask && a.session.pending.intent === 'capacidade_compra', 'deve pedir o valor');
    const b = ask('2500', fx(), a.session); eq(b.intent, 'capacidade_compra'); ok(b.answer.title.includes('R$ 2.500,00')); eq(b.session.pending, null);
    const c = ask('quanto posso gastar este mês?', fx(), a.session); eq(c.intent, 'gastar_mes', 'nova pergunta clara substitui a pendente');
  });
  T('Dados ausentes', 'sem dados: pede informação e não inventa', () => {
    const st = state(); ['Estou gastando demais?', 'Consigo pagar uma prestação de R$ 800?', 'E se minha renda cair 30%?', 'Quanto preciso economizar por mês?'].forEach(q => { const a = ask(q, st).answer; ok(/renda|despesa/i.test(txt(a)), q + ' deve pedir renda/despesas'); ok(!a.verdict || a.verdict.level !== 'ok', q + ' não pode dar aval sem dados'); });
    const g = ask('Quanto posso gastar este mês?', st).answer; ok(txt(g).includes('Sem renda registrada')); const sd = ask('Como está minha saúde financeira?', st).answer; ok(/indispon/i.test(sd.verdict.text));
  });
  T('Confiabilidade', 'não inventa taxas nem promete rendimento; assuntos futuros são admitidos', () => {
    const inv = txt(ask('Como começar a investir?').answer); ok(!/\d\s*%\s*(ao|a\.)/.test(inv), 'sem taxa inventada'); ok(/não indico produtos nem prometo rendimento/i.test(inv));
    ['Consigo financiar um veículo?', 'Quanto custa manter um carro?', 'Quanto preciso ganhar para morar sozinho?', 'o que é CDB?'].forEach(q => { const a = ask(q).answer; ok(/ainda não tenho regra/i.test(txt(a)) && /não vou inventar/i.test(txt(a)), q); });
  });
  T('Confiabilidade', 'saúde financeira mostra critérios e o que falta', () => { const a = ask('Como está minha saúde financeira?').answer; ok(/Critérios/.test(txt(a)) && /peso 25/.test(txt(a)), 'mostra os fatores'); ok(a.basis[0].includes('EXCLUÍDO'), 'regra de dados ausentes'); const e = ask('Como está minha saúde financeira?', state()).answer; ok(txt(e).includes('Para melhorar a análise')); });
  T('Confiabilidade', 'ocultar valores mascara os números das respostas', () => { const a = ask('Posso comprar um celular de R$ 2.500?', fx(), {}, { hide: true }).answer; ok(!/R\$ \d/.test(JSON.stringify([a.title, a.verdict, a.blocks])), 'nenhum valor visível'); });
  T('Imutabilidade', 'responder perguntas e recomendações não altera o estado', () => {
    const st = fx(), before = JSON.stringify(st), snap = S.fromState(st, { now: NOW }); QUESTIONS.forEach(([q]) => RS.answer(q, snap, {})); RS.recommendations(snap); eq(JSON.stringify(st), before); ok(Object.isFrozen(snap));
    const rd = ['2500', 'R$ 90 mil', 'E se minha renda cair 100%?'].map(q => RS.answer(q, snap, {})); ok(rd.length === 3); eq(JSON.stringify(st), before);
  });
  T('Recomendações', 'prioridade, números e ação; atraso e déficit primeiro', () => {
    const st = state({ cards: [cardDef('A', 5, 10, 1000)], tx: history().concat([tx('out', 'Extra', 3000, 'Lazer', '2026-11-20'), tx('card', 'Compra', 300, 'Compras', '2026-10-20', { card: 'A', n: 1 })]) });
    const r = RS.recommendations(S.fromState(st, { now: NOW })); eq(r[0].priority, 'alta'); ok(r[0].found.includes('atraso')); ok(r.every(x => x.found && x.risk && x.numbers && x.action), 'campos obrigatórios');
    ok(RS.recommendations(S.fromState(state(), { now: NOW })).every(x => x.priority === 'baixa'), 'sem dados: só pede dados');
  });
  root.FI.tests = { results, run: () => results };
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    let fail = 0, last = '';
    results.forEach(r => { if (r.group !== last) { console.log('\n' + r.group); last = r.group; } console.log('  ' + (r.ok ? 'OK    ' : 'FALHA ') + r.name + (r.ok ? '' : '\n        ' + r.err)); if (!r.ok) fail++; });
    console.log('\n' + (results.length - fail) + ' de ' + results.length + ' testes passaram' + (fail ? ' — ' + fail + ' FALHARAM' : ''));
    process.exit(fail ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
