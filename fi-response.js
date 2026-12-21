/* FINANCE OS INTELLIGENCE · fi-response.js
   Transforma intenção + dados reais em respostas: números, explicação do cálculo, premissas e
   recomendação. Determinístico, local, sem IA e sem rede. Não grava nada e não altera os dados.
   Para ensinar um assunto novo: FI.response.register('id_da_intencao', ctx => resposta). */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money, C = FI.calc, D = FI.diag, I = FI.intent;
  const pc = v => v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ',') + '%';
  const hash = s => { let h = 0; String(s).split('').forEach(ch => { h = (h * 31 + ch.charCodeAt(0)) | 0; }); return Math.abs(h); };
  const pick = (arr, seed) => arr[seed % arr.length];
  const ESS = D.ESSENTIAL;
  const p = x => ({ t: 'p', x }), kv = (rows, title) => ({ t: 'kv', title, rows }), ul = (items, title) => ({ t: 'list', title, items }), warn = x => ({ t: 'warn', x });
  const ans = o => Object.assign({ title: '', verdict: null, blocks: [], basis: [], followups: [], ask: null }, o);
  const verdict = (level, text) => ({ level, text });
  const ym2 = ym => String(ym % 12 + 1).padStart(2, '0') + '/' + Math.floor(ym / 12);
  const NOT_PROMISE = 'Simulações usam apenas os números informados e não são promessa de resultado.';
  const SHARED = ['Considera só o que está registrado no FINANCE OS; compromissos fora dele não aparecem.', 'Limite de cartão não é dinheiro disponível.'];

  function build(snap, ent, text, opt) {
    const d = D.diagnose(snap), m = d.metrics, L = d.liabilities;
    const inc = m.incomeAvgCents > 0 ? m.incomeAvgCents : null, hasExp = d.reference.months > 0, exp = m.expenseAvgCents || 0;
    const commit = Math.round(d.commitments.months.slice(0, 3).reduce((a, x) => a + x.cents, 0) / 3);
    return {
      snap, d, m, L, ent: ent || {}, text, inc, hasExp, exp, commit, opt: opt || {},
      F: opt && opt.hide ? () => 'R$ ••••' : M.format,
      cashFree: d.balance.toDateCents - L.dueNowCents,
      budgetLeft: inc != null ? inc - d.month.expenseCents : null,
      surplus: inc != null && hasExp ? inc - exp : null,
      seed: hash(text || '')
    };
  }
  // categorias: mês atual, ou média dos meses de referência quando o mês atual está vazio
  function cats(c) {
    const cur = c.d.month; if (cur.expenseCents > 0) return { by: cur.byCategory, total: cur.expenseCents, src: 'neste mês (competência)' };
    const ms = []; for (let k = 1; k <= 3; k++) { const t = D.monthTotals(c.snap, c.snap.now.ym - k); if (t.expenseCents > 0) ms.push(t); }
    const by = {}; ms.forEach(t => Object.keys(t.byCategory).forEach(k => { by[k] = (by[k] || 0) + Math.round(t.byCategory[k] / ms.length); }));
    return { by, total: M.sum(Object.keys(by).map(k => by[k])), src: ms.length ? 'na média dos últimos ' + ms.length + ' mês(es)' : null };
  }
  const sorted = by => Object.keys(by).map(k => [k || 'Sem categoria', by[k]]).sort((a, b) => b[1] - a[1]);
  const needData = (c, keys) => keys.some(k => (k === 'renda' && c.inc == null) || (k === 'despesas' && !c.hasExp));
  const missingAns = (c, title, keys) => ans({ title, blocks: [p('Para responder com números reais eu preciso de mais informação:'), ul(c.d.missing.filter(x => keys.includes(x.key)).map(x => x.ask))], basis: SHARED.slice(0, 1) });
  const askFor = (intent, text, keys) => ans({ title: 'Preciso de mais um dado', blocks: [p(text)], ask: { intent, keys, text } });
  const moneyOf = c => c.ent.money && c.ent.money[0];
  // avalia o efeito de um novo compromisso mensal fixo P (centavos) sobre a renda
  function monthlyImpact(c, P) {
    const nc = M.pct(c.commit + P, c.inc), ns = M.pct(c.inc - c.exp - P, c.inc);
    const level = ns < 0 || nc > 50 ? 'bad' : ns < 10 || nc > 30 ? 'warn' : 'ok';
    return { newCommitPct: nc, newSavingsPct: ns, level };
  }
  const LV = { ok: 'Cabe com folga', warn: 'Cabe, mas aperta', bad: 'Não recomendado agora' };

  const R = {};
  R.saudacao = c => ans({ title: 'Olá!', blocks: [p(pick(['Oi! Sou o consultor do FINANCE OS. Respondo com base nos seus lançamentos e em cálculos, sem inventar números.', 'Olá! Posso analisar seus gastos, cartões, faturas e metas. É só perguntar.'], c.seed)), p('Experimente: "Quanto posso gastar este mês?" ou "Posso comprar um celular de R$ 2.500?"')] });
  R.ajuda = c => ans({ title: 'O que eu sei responder', blocks: [ul(['Quanto posso gastar este mês, onde mais gasto e se estou gastando demais', 'Se posso comprar algo ou assumir uma parcela, à vista ou parcelado', 'Quanto devo nos cartões, qual cartão está mais cheio e quais parcelas ainda vêm por aí', 'Metas: quanto guardar por mês e quanto tempo falta', 'Reserva de emergência, saúde financeira (nota de 0 a 100) e como sair do vermelho', 'Cenários: "e se minha renda cair 30%?" ou "e se eu perder o emprego?"', 'Cálculos com as taxas que você informar: juros de uma compra, à vista x parcelado'], 'Exemplos'), warn('Ainda não tenho regras para financiamentos, impostos, aposentadoria e conceitos de investimento. Quando perguntar, eu aviso.')] });

  R.gastar_mes = c => {
    const A = c.cashFree, B = c.budgetLeft, main = B == null ? A : Math.min(A, B), F = c.F;
    const rows = [['Saldo calculado hoje', F(c.d.balance.toDateCents)], ['Faturas a pagar (inclui atrasadas)', F(-c.L.dueNowCents)], ['Livre no caixa', F(A), A < 0 ? 'bad' : null]];
    if (B != null) rows.push(['Renda média mensal', F(c.inc)], ['Já gasto neste mês', F(c.d.month.expenseCents)], ['Folga no orçamento do mês', F(B), B < 0 ? 'bad' : null]);
    const blocks = [kv(rows)];
    if (B == null) blocks.push(warn('Sem renda registrada não consigo calcular a folga do orçamento; considerei só o caixa. Informe sua renda em Ajustes para uma resposta mais completa.'));
    return ans({
      title: 'Quanto você pode gastar neste mês', verdict: main > 0 ? verdict('ok', 'Pelos seus registros, a folga é de ' + F(main) + '.') : verdict('bad', 'Pelos seus registros não há folga: o valor está em ' + F(main) + '.'), blocks,
      basis: ['Livre no caixa = saldo calculado até hoje − faturas a pagar. Folga no orçamento = renda média − despesas do mês (compras no cartão entram pelas parcelas).', 'O valor destacado é o MENOR entre os dois, para não faltar caixa nem estourar o orçamento.'].concat(SHARED),
      followups: ['Estou gastando demais?', 'Onde estou gastando mais?', 'Posso comprar um celular de R$ 2.000?']
    });
  };
  R.gastos_total = c => {
    const w = c.ent.when, ym = c.snap.now.ym + (w === 'passado' ? -1 : 0), t = D.monthTotals(c.snap, ym), F = c.F;
    if (!t.expenseCount) return ans({ title: 'Gastos do mês', blocks: [p('Não há despesas registradas em ' + ym2(ym) + '.')] });
    return ans({ title: 'Gastos em ' + ym2(ym), blocks: [kv([['Despesas à vista', F(t.cashExpenseCents)], ['Parcelas de cartão do mês', F(t.cardExpenseCents)], ['Total de despesas', F(t.expenseCents)], ['Receitas', F(t.incomeCents)], ['Resultado', F(t.resultCents), t.resultCents < 0 ? 'bad' : 'ok']])], basis: ['Compras no cartão entram pelas parcelas do mês; o pagamento da fatura não é contado de novo.'], followups: ['Onde estou gastando mais?'] });
  };
  R.gastando_demais = c => {
    const F = c.F, k = cats(c), top = sorted(k.by).slice(0, 1)[0], ne = c.hasExp ? Math.max(0, c.exp - c.m.essentialAvgCents) : null;
    if (!c.hasExp) return missingAns(c, 'Ainda não dá para avaliar', ['despesas']);
    if (c.inc == null) return ans({ title: 'Gastos sem renda para comparar', blocks: [p('Suas despesas médias recentes são ' + F(c.exp) + ', mas sem renda registrada eu não consigo dizer se isso é demais.'), ul(c.d.missing.filter(x => x.key === 'renda').map(x => x.ask))] });
    const sr = c.m.savingsRatePct, lvl = sr < 0 ? 'bad' : sr < 10 ? 'warn' : 'ok';
    const txt = sr < 0 ? 'Sim: você gasta mais do que ganha.' : sr < 10 ? 'Está no limite: sobra pouco da sua renda.' : sr < 20 ? 'Está razoável, com folga para melhorar.' : 'Não: você está dentro de uma faixa saudável.';
    const rows = [['Renda média', F(c.inc)], ['Despesas médias', F(c.exp)], ['Sobra média', F(c.inc - c.exp), c.inc - c.exp < 0 ? 'bad' : 'ok'], ['Parte da renda que sobra', pc(sr)]];
    if (ne != null) rows.push(['Não essenciais (estimativa)', F(ne) + ' (' + pc(M.pct(ne, c.exp)) + ' das despesas)']);
    const blocks = [kv(rows)]; if (top) blocks.push(p('A maior categoria ' + k.src + ' é ' + top[0] + ': ' + F(top[1]) + '.'));
    return ans({ title: 'Você está gastando demais?', verdict: verdict(lvl, txt), blocks, basis: ['Referência prática (não é regra): guardar cerca de 20% da renda é saudável; abaixo de 10% é apertado; negativo significa gastar mais do que entra.', 'Médias dos últimos meses completos com lançamentos' + (c.d.reference.partial ? ' (só há o mês atual, ainda incompleto)' : '') + '.'].concat(SHARED.slice(0, 1)), followups: ['Como sair do vermelho?', 'Quanto posso economizar?'] });
  };
  R.categoria_maior = c => {
    const k = cats(c), l = sorted(k.by); if (!l.length) return ans({ title: 'Categorias', blocks: [p('Ainda não há despesas registradas para comparar categorias.')] });
    return ans({ title: 'Onde seu dinheiro mais vai', verdict: verdict('info', l[0][0] + ' é a maior categoria ' + k.src + ': ' + c.F(l[0][1]) + ' (' + pc(M.pct(l[0][1], k.total)) + ').'), blocks: [kv(l.slice(0, 6).map(x => [x[0] + (ESS.includes(x[0]) ? ' (essencial)' : ''), c.F(x[1]) + ' · ' + pc(M.pct(x[1], k.total))]))], basis: ['Compras no cartão entram pelas parcelas do mês. Categorias essenciais: ' + ESS.join(', ') + '.'], followups: ['Estou gastando demais?'] });
  };

  R.capacidade_compra = c => {
    const V = moneyOf(c), F = c.F; if (!V) return askFor('capacidade_compra', 'Qual é o valor da compra? Se for parcelar, diga também em quantas vezes (ex.: R$ 2.500 em 10x).', ['money']);
    const n = c.ent.installments, rate = c.ent.rate, after = c.cashFree - V;
    const rows = [['Valor da compra', F(V)], ['Livre no caixa hoje', F(c.cashFree)], ['Sobraria à vista', F(after), after < 0 ? 'bad' : 'ok']];
    const blocks = [kv(rows, 'À vista')], opts = n ? [n] : [6, 10, 12];
    let lvl = after >= 0 ? 'ok' : 'bad', head = after >= 0 ? 'À vista cabe no caixa: sobrariam ' + F(after) + '.' : 'À vista não cabe: faltariam ' + F(-after) + '.';
    if (c.inc == null || !c.hasExp) blocks.push(warn('Sem renda e despesas registradas eu só consigo checar o caixa. Registre-as para avaliar o parcelado.'));
    else {
      let mi = null;
      const lines = opts.map(k => {
        let P; if (rate) { const i = rate.period === 'a' ? C.annualToMonthly(rate.pct / 100) : rate.pct / 100; P = C.pricePayment(V, i, k); } else P = Math.ceil(V / k);
        const im = monthlyImpact(c, P); if (k === opts[0]) mi = im; return [k + 'x de ' + F(P), LV[im.level] + ' · sobra ' + pc(im.newSavingsPct) + ' da renda · cartões+parcelas ' + pc(im.newCommitPct) + ' da renda', im.level];
      });
      blocks.push(kv(lines, 'Parcelado' + (rate ? ' (com a taxa informada)' : ' (sem juros)')));
      if (n) { lvl = mi.level; head = LV[mi.level] + ' em ' + n + 'x: a renda comprometida com cartões e parcelas iria a ' + pc(mi.newCommitPct) + ' e a sobra mensal ficaria em ' + pc(mi.newSavingsPct) + ' da renda.'; }
      if (!rate) blocks.push(p('Se houver juros, me diga a taxa (ex.: "1,5% ao mês") e eu recalculo.'));
    }
    const lim = c.L.cards.filter(x => x.availableCents != null).map(x => x.availableCents), maxLim = lim.length ? Math.max(...lim) : null;
    if (maxLim != null && V > maxLim && n !== 1) blocks.push(warn('A compra (' + F(V) + ') é maior que o maior limite disponível em um cartão (' + F(maxLim) + '): parcelar no cartão pode não ser possível.'));
    return ans({ title: 'Posso comprar? ' + F(V), verdict: verdict(lvl, head), blocks, basis: ['À vista: livre no caixa = saldo calculado − faturas a pagar.', 'Parcelado: parcela = valor ÷ parcelas (ou Price, se você informou taxa). Cabe com folga se sobrar 10% ou mais da renda e cartões+parcelas ficarem em até 30% dela; passa de 50% ou deixa a sobra negativa, não recomendo. São referências práticas, não regras.', NOT_PROMISE].concat(SHARED.slice(0, 1)), followups: ['E se for em 12x?', 'Como estão minhas faturas futuras?'] });
  };
  R.prestacao = c => {
    const P = moneyOf(c), F = c.F; if (!P) return askFor('prestacao', 'Qual seria o valor mensal da parcela ou da dívida? (ex.: R$ 800)', ['money']);
    if (c.inc == null || !c.hasExp) return missingAns(c, 'Preciso da renda e das despesas', ['renda', 'despesas']);
    const im = monthlyImpact(c, P);
    return ans({ title: 'Cabe uma parcela de ' + F(P) + '?', verdict: verdict(im.level, LV[im.level] + '.'), blocks: [kv([['Parcela mensal', F(P)], ['Renda média', F(c.inc)], ['Cartões e parcelas hoje', pc(M.pct(c.commit, c.inc)) + ' da renda'], ['Com a nova parcela', pc(im.newCommitPct) + ' da renda'], ['Sobra mensal hoje', F(c.inc - c.exp)], ['Sobra com a parcela', F(c.inc - c.exp - P), c.inc - c.exp - P < 0 ? 'bad' : 'ok'], ['Parte da renda que sobraria', pc(im.newSavingsPct)]])], basis: ['Referência prática: manter cartões e parcelas em até ~30% da renda e ainda sobrar 10% ou mais. Acima de 50% ou com sobra negativa não é recomendável.', 'Não considera juros, tarifas, atrasos nem aprovação de crédito: nenhuma análise aqui garante que o banco aprove.'].concat(SHARED.slice(0, 1)), followups: ['Quanto vou pagar de juros?', 'Como está minha saúde financeira?'] });
  };
  R.economizar = c => {
    if (needData(c, ['renda', 'despesas'])) return missingAns(c, 'Preciso da renda e das despesas', ['renda', 'despesas']);
    const F = c.F, s = c.surplus, rows = [['Sobra média mensal', F(s), s < 0 ? 'bad' : 'ok'], ['Meta de 10% da renda', F(Math.round(c.inc * .1))], ['Meta de 20% da renda', F(Math.round(c.inc * .2))]];
    const blocks = [kv(rows)], gs = c.d.goals.filter(g => g.remainingCents > 0 && g.neededPerMonthCents != null);
    if (gs.length) { const tot = M.sum(gs.map(g => g.neededPerMonthCents)); blocks.push(kv(gs.map(g => [g.name, F(g.neededPerMonthCents) + '/mês' + (g.overdue ? ' (prazo vencido)' : '')]).concat([['Total para as metas', F(tot), tot > Math.max(0, s) ? 'bad' : 'ok']]), 'Para cumprir suas metas no prazo')); if (tot > Math.max(0, s)) blocks.push(warn('As metas pedem mais do que sobra hoje: faltam ' + F(tot - Math.max(0, s)) + ' por mês. Dá para estender prazos ou reduzir despesas.')); }
    return ans({ title: 'Quanto economizar', verdict: s > 0 ? verdict('ok', 'Hoje sobram cerca de ' + F(s) + ' por mês.') : verdict('bad', 'Hoje não sobra nada: as despesas passam da renda em ' + F(-s) + '.'), blocks, basis: ['Sobra = renda média − despesas médias dos últimos meses completos.', 'Guardar 10% a 20% da renda é uma referência comum, não uma regra.', 'Aporte da meta = (valor − guardado) ÷ meses até o prazo, arredondado para cima e sem rendimento.'].concat(SHARED.slice(0, 1)), followups: ['Quanto tempo falta para minha meta?', 'Onde estou gastando mais?'] });
  };
  R.meta_tempo = c => {
    const gs = c.d.goals; if (!gs.length) return ans({ title: 'Metas', blocks: [p('Você ainda não tem metas cadastradas. Crie uma na aba Metas (nome, valor e prazo) e eu calculo o tempo e o aporte necessários.')] });
    const F = c.F, given = moneyOf(c), contrib = given != null ? given : (c.surplus > 0 ? c.surplus : null);
    const rows = gs.map(g => {
      if (g.remainingCents === 0) return [g.name, 'Meta atingida', 'ok'];
      if (!contrib) return [g.name, 'Faltam ' + F(g.remainingCents) + ' · sem aporte mensal definido', 'warn'];
      const mo = C.monthsToGoal(g.targetCents + 0, g.savedCents, contrib), when = mo === 0 ? '' : ' (até ' + ym2(c.snap.now.ym + mo) + ')';
      return [g.name, 'Faltam ' + F(g.remainingCents) + ' · ~' + mo + ' mês(es) guardando ' + F(contrib) + '/mês' + when + (g.monthsLeft != null ? ' · prazo em ' + g.monthsLeft + ' mês(es)' : ''), g.monthsLeft != null && mo > g.monthsLeft ? 'bad' : 'ok'];
    });
    const bl = [kv(rows)]; if (!contrib) bl.push(warn('Hoje não sobra dinheiro por mês. Diga quanto pode guardar (ex.: "guardando R$ 400 por mês") e eu calculo.'));
    return ans({ title: 'Quanto tempo falta para suas metas', blocks: bl, basis: [(given != null ? 'Usei o aporte de ' + F(given) + ' por mês que você informou, para cada meta isoladamente.' : 'Usei toda a sobra média mensal (' + (contrib ? F(contrib) : 'nenhuma') + ') para cada meta isoladamente; se houver várias metas, o tempo real é maior.'), 'Sem rendimento: nenhuma taxa foi considerada.'], followups: ['Quanto preciso economizar por mês?'] });
  };
  R.cartao_comprometido = c => {
    const cs = c.L.cards; if (!cs.length) return ans({ title: 'Cartões', blocks: [p('Você ainda não tem cartões cadastrados.')] });
    const F = c.F, byUsed = cs.slice().sort((a, b) => b.usedCents - a.usedCents), top = byUsed[0];
    const rows = byUsed.map(x => [x.name, F(x.usedCents) + ' em aberto' + (x.utilizationPct != null ? ' · ' + pc(x.utilizationPct) + ' do limite' : '') + (x.lateInvoices ? ' · ATRASADA' : ''), x.lateInvoices ? 'bad' : (x.utilizationPct > 80 ? 'warn' : null)]);
    return ans({ title: 'Cartão mais comprometido', verdict: top.usedCents > 0 ? verdict(top.lateInvoices ? 'bad' : 'info', top.name + ' tem o maior valor em aberto: ' + F(top.usedCents) + (top.utilizationPct != null ? ' (' + pc(top.utilizationPct) + ' do limite)' : '') + '.') : verdict('ok', 'Nenhum cartão tem valor em aberto.'), blocks: [kv(rows)], basis: ['Em aberto = faturas e parcelas ainda não pagas, de todos os meses.'].concat(SHARED.slice(1)), followups: ['Quanto estou devendo nos cartões?'] });
  };
  R.divida_cartoes = c => {
    const L = c.L, F = c.F; if (!c.snap.cards.length) return ans({ title: 'Dívidas no cartão', blocks: [p('Você não tem cartões cadastrados.')] });
    const rows = [['Faturas a pagar (atual e atrasadas)', F(L.dueNowCents)], ['Atrasado', F(L.overdueCents), L.overdueCents ? 'bad' : null], ['Parcelas e faturas futuras', F(L.futureCents)], ['Total em aberto', F(L.usedCents)]];
    return ans({ title: 'Quanto você deve nos cartões', verdict: verdict(L.overdueCents ? 'bad' : 'info', 'Total em aberto: ' + F(L.usedCents) + (L.overdueCents ? ', sendo ' + F(L.overdueCents) + ' em atraso.' : '.')), blocks: [kv(rows), kv(L.cards.map(x => [x.name, F(x.usedCents)]), 'Por cartão')], basis: ['Inclui compras parceladas ainda não vencidas. O pagamento da fatura não é contado como nova despesa.'].concat(SHARED.slice(1)), followups: ['Qual cartão está mais comprometido?', 'Quanto tenho de parcelas futuras?'] });
  };
  R.parcelas_futuras = c => {
    const cm = c.d.commitments, F = c.F, last = c.snap.cards.length ? Math.max.apply(null, [c.snap.now.ym - 1].concat(D.inst(c.snap).map(x => x.ym))) : null;
    if (!cm.totalCents) return ans({ title: 'Compromissos futuros', verdict: verdict('ok', 'Não há faturas ou parcelas pendentes nos próximos 6 meses.'), blocks: [] });
    return ans({ title: 'O que já está comprometido', verdict: verdict('info', 'Nos próximos 6 meses há ' + F(cm.totalCents) + ' em faturas e parcelas.'), blocks: [kv(cm.months.map(x => [ym2(x.ym), F(x.cents)])), p('A última parcela registrada cai em ' + ym2(last) + '.')], basis: ['Soma o que ainda falta pagar por mês de fatura, considerando pagamentos já registrados.'].concat(SHARED.slice(1)), followups: ['Vale a pena antecipar parcelas?', 'Posso comprar um celular de R$ 2.000?'] });
  };
  R.reserva = c => {
    const n = c.ent.months || 6, F = c.F, base = c.m.essentialAvgCents > 0 ? c.m.essentialAvgCents : (c.exp > 0 ? c.exp : null);
    if (!base) return missingAns(c, 'Preciso das despesas', ['despesas']);
    const tgt = C.emergencyFund(base, n), have = c.snap.prefs.reserveCents, rows = [[c.m.essentialAvgCents > 0 ? 'Despesas essenciais médias/mês' : 'Despesas médias/mês', F(base)], ['Meta para ' + n + ' meses', F(tgt)]];
    if (have != null) rows.push(['Reserva informada', F(have)], [have >= tgt ? 'Excedente' : 'Falta', F(Math.abs(tgt - have)), have >= tgt ? 'ok' : 'warn']);
    const bl = [kv(rows)]; if (have == null) bl.push(warn('Informe quanto você já tem guardado (Ajustes › Dados financeiros) para eu dizer quanto falta.'));
    return ans({ title: 'Reserva para ' + n + ' meses', verdict: verdict('info', 'Para cobrir ' + n + ' meses de despesas essenciais, o alvo é ' + F(tgt) + '.'), blocks: bl, basis: ['Reserva = despesas essenciais médias × meses. ' + (c.m.essentialAvgCents > 0 ? 'Essenciais: ' + ESS.join(', ') + '.' : 'Sem categorias essenciais registradas, usei as despesas totais.'), 'Entre 3 e 6 meses é uma referência comum; quem tem renda variável costuma preferir mais.'], followups: ['Como está minha saúde financeira?'] });
  };
  R.saude = c => {
    const s = c.d.score, F = c.F, bl = [];
    if (s.value != null) bl.push(kv([['Nota', s.value + ' / 100 · ' + s.band], ['Situação da nota', s.status + ' (' + Math.round(s.coverage * 100) + '% dos critérios com dados)']])); else bl.push(warn('Ainda não dá para dar uma nota: ' + s.reason));
    bl.push(kv(s.factors.map(f => [f.label + ' (peso ' + f.weight + ')', f.available ? f.score + '/100 · ' + (f.direction === 'aumenta' ? 'ajuda' : f.direction === 'diminui' ? 'pesa contra' : 'neutro') : 'sem dados: ' + f.note, f.available ? (f.direction === 'diminui' ? 'bad' : f.direction === 'aumenta' ? 'ok' : null) : 'warn']), 'Critérios'));
    if (c.d.missing.length) bl.push(ul(c.d.missing.map(x => x.ask), 'Para melhorar a análise'));
    return ans({ title: 'Saúde financeira', verdict: s.value != null ? verdict(s.value >= 60 ? 'ok' : s.value >= 40 ? 'warn' : 'bad', 'Nota ' + s.value + ': ' + s.band + (s.status === 'provisória' ? ' (provisória)' : '') + '.') : verdict('info', 'Nota indisponível por falta de dados.'), blocks: bl, basis: [s.rules].concat(c.d.assumptions.slice(0, 2)), followups: ['Como organizar minhas finanças?', 'Como sair do vermelho?'] });
  };
  function priorities(c) {
    const steps = [], F = c.F, k = cats(c), ne = sorted(k.by).filter(x => !ESS.includes(x[0]));
    if (c.L.lateInvoices) steps.push('Regularize as faturas atrasadas (' + F(c.L.overdueCents) + '). Se não couber, procure o banco para renegociar.');
    if (c.cashFree < 0) steps.push('As faturas a pagar passam do saldo em ' + F(-c.cashFree) + ': defina de onde virá esse valor antes de novas compras.');
    if (c.surplus != null && c.surplus < 0) steps.push('Reduza o déficit de ' + F(-c.surplus) + '/mês' + (ne[0] ? ': a maior categoria não essencial é ' + ne[0][0] + ' (' + F(ne[0][1]) + ').' : '.'));
    if (needData(c, ['renda'])) steps.push('Registre sua renda para eu calcular folga, comprometimento e nota.');
    if (needData(c, ['despesas'])) steps.push('Registre suas despesas dos últimos meses para ver para onde o dinheiro vai.');
    if (c.m.reserveMonths != null && c.m.reserveMonths < 3) steps.push('Monte a reserva de emergência: hoje cobre ' + String(c.m.reserveMonths).replace('.', ',') + ' mês(es); a referência é de 3 a 6.');
    if (c.m.cardCommitmentPct != null && c.m.cardCommitmentPct > 30) steps.push('Evite novas compras parceladas: cartões e parcelas já usam ' + pc(c.m.cardCommitmentPct) + ' da renda.');
    if (c.d.goals.some(g => g.overdue)) steps.push('Revise as metas com prazo vencido: ajuste o prazo ou o valor.');
    return steps;
  }
  R.organizar = c => { const st = priorities(c); st.push('Revise o painel uma vez por mês e confira as faturas antes do fechamento.'); return ans({ title: 'Como organizar suas finanças', blocks: [ul(st, 'Passos, do mais urgente ao mais leve')], basis: ['A ordem vem dos seus números: atrasos, caixa, déficit, dados faltando, reserva e cartões.'].concat(SHARED.slice(0, 1)), followups: ['Como está minha saúde financeira?', 'Onde estou gastando mais?'] }); };
  R.sair_vermelho = c => {
    const F = c.F, inRed = c.d.balance.toDateCents < 0 || c.cashFree < 0 || (c.surplus != null && c.surplus < 0);
    if (!inRed) return ans({ title: 'Você está no vermelho?', verdict: verdict('ok', 'Pelos seus registros, não: o caixa livre é ' + F(c.cashFree) + (c.surplus != null ? ' e sobram ' + F(c.surplus) + ' por mês.' : '.')), blocks: [], basis: SHARED });
    const k = cats(c), ne = sorted(k.by).filter(x => !ESS.includes(x[0])), rows = [['Caixa livre (saldo − faturas)', F(c.cashFree), c.cashFree < 0 ? 'bad' : null]];
    if (c.surplus != null) rows.push(['Sobra mensal média', F(c.surplus), c.surplus < 0 ? 'bad' : null]);
    const bl = [kv(rows), ul(priorities(c), 'O que fazer, em ordem')];
    if (c.surplus != null && c.surplus < 0 && ne.length) { const tot = M.sum(ne.map(x => x[1])), need = -c.surplus; bl.push(p('Para zerar o déficit só cortando despesas não essenciais (' + F(tot) + '/mês), seria preciso reduzir cerca de ' + pc(M.pct(need, tot)) + ' delas.' + (need > tot ? ' Isso não basta sozinho: será preciso também aumentar a renda ou renegociar compromissos.' : ''))); }
    return ans({ title: 'Como sair do vermelho', verdict: verdict('bad', 'Sim, há sinais de aperto nos seus números.'), blocks: bl, basis: ['Não inclui contas fora do FINANCE OS. Não é aconselhamento financeiro individual: em caso de dívidas grandes, vale buscar renegociação ou orientação profissional.'], followups: ['Qual a melhor estratégia para quitar minhas dívidas?'] });
  };
  R.estrategia_dividas = c => {
    const F = c.F, cs = c.L.cards.filter(x => x.usedCents > 0).sort((a, b) => (b.overdueCents - a.overdueCents) || (b.usedCents - a.usedCents));
    return ans({ title: 'Estratégia para quitar dívidas', blocks: [ul(['1. Pare de aumentar a dívida: evite novas compras parceladas enquanto quita.', '2. Pague primeiro o que está atrasado: costuma ter juros e multa.', '3. Avalanche: quite primeiro a dívida com a MAIOR taxa de juros (economiza mais). Bola de neve: quite primeiro a MENOR dívida (dá motivação). Para ordenar pela taxa eu preciso das taxas de cada dívida.']), cs.length ? kv(cs.map(x => [x.name, F(x.usedCents) + (x.overdueCents ? ' · atrasado ' + F(x.overdueCents) : '')]), 'Seus cartões, por urgência (atraso e valor)') : p('Não há dívidas de cartão em aberto nos registros.'), warn('Informe a taxa de juros de cada dívida (ex.: "cartão a 12% ao mês") para uma comparação numérica; isso chega nas próximas fases.')], basis: ['Ordenei só por atraso e valor, porque o FINANCE OS ainda não guarda taxas.'], followups: ['Como sair do vermelho?'] });
  };
  R.investir_inicio = c => {
    const st = []; if (c.L.lateInvoices || c.L.overdueCents) st.push('Você tem fatura atrasada: quitar costuma vir antes de investir, porque os juros de atraso tendem a ser maiores que qualquer rendimento.');
    if (c.m.reserveMonths == null) st.push('Informe sua reserva atual em Ajustes para eu avaliar se já é hora de investir além dela.'); else if (c.m.reserveMonths < 3) st.push('Sua reserva cobre ' + String(c.m.reserveMonths).replace('.', ',') + ' mês(es): a referência é completar de 3 a 6 meses antes de assumir riscos.');
    return ans({ title: 'Como começar a investir', blocks: [ul(['Quite dívidas caras (cartão rotativo, cheque especial) e mantenha as contas em dia.', 'Monte uma reserva de emergência em algo de liquidez diária e baixo risco.', 'Defina o objetivo e o prazo de cada dinheiro: curto prazo pede segurança e liquidez; longo prazo tolera mais oscilação.', 'Entenda risco, liquidez, prazo e tributação de cada produto antes de aplicar, e diversifique.']), st.length ? ul(st, 'No seu caso') : p('Pelos seus registros não vejo impedimentos óbvios, mas considere só o que está no FINANCE OS.'), warn('Não indico produtos nem prometo rendimento, e não tenho taxas ou preços atuais de mercado. Se você me informar uma taxa, eu simulo os números.')], basis: ['Orientação educacional geral, sem conhecer seu perfil completo. Para decidir, converse com um profissional habilitado.'], followups: ['Quanto preciso ter guardado para seis meses?'] });
  };
  R.divida_ou_guardar = c => {
    const rows = []; if (c.L.overdueCents) rows.push('Há ' + c.F(c.L.overdueCents) + ' em atraso: quitar costuma ser a prioridade.'); if (c.m.reserveMonths != null) rows.push('Sua reserva cobre ' + String(c.m.reserveMonths).replace('.', ',') + ' mês(es).'); else rows.push('Não sei o tamanho da sua reserva (informe em Ajustes).');
    return ans({ title: 'Pagar dívida ou guardar?', blocks: [ul(['Regra geral: se o custo da dívida (juros) é MAIOR que o que o dinheiro renderia, quitar compensa mais.', 'Dívidas de cartão rotativo, cheque especial e atrasos costumam ter juros muito acima de qualquer aplicação segura.', 'Mantenha uma reserva mínima antes de quitar tudo, para não voltar a se endividar numa emergência.', 'Parcelado sem juros não pede pressa: compare com o rendimento do dinheiro.']), ul(rows, 'No seu caso'), p('Se você me disser a taxa da dívida e do investimento (ex.: "dívida a 8% ao mês, rende 1% ao mês"), eu comparo.')], basis: ['Comparação conceitual: não tenho taxas atuais. ' + NOT_PROMISE], followups: ['Qual a melhor estratégia para quitar minhas dívidas?'] });
  };
  function impliedRate(V, P, n) { if (P * n <= V) return null; let lo = 0, hi = 5; for (let k = 0; k < 100; k++) { const mid = (lo + hi) / 2, pv = P * (1 - Math.pow(1 + mid, -n)) / mid; if (pv > V) lo = mid; else hi = mid; } return (lo + hi) / 2; }
  R.avista_parcelado = c => {
    const mo = c.ent.money || [], n = c.ent.installments, F = c.F;
    if (mo.length < 2 || !n) return askFor('avista_parcelado', 'Para comparar, me diga o preço à vista, o número de parcelas e o valor de cada parcela. Exemplo: "R$ 1.000 à vista ou 12x de R$ 100".', ['money', 'installments']);
    const Vv = mo[0], Pp = mo[1], total = Pp * n;
    if (total < Vv) return ans({ title: 'À vista ou parcelado', verdict: verdict('info', 'O total parcelado (' + F(total) + ') é MENOR que o preço à vista (' + F(Vv) + '). Confira os valores.'), blocks: [], basis: ['Considerei o 1º número como preço à vista e o 2º como valor da parcela.'] });
    const i = impliedRate(Vv, Pp, n), rows = [['Preço à vista', F(Vv)], ['Parcelado', n + 'x de ' + F(Pp) + ' = ' + F(total)], ['Acréscimo total', F(total - Vv)]];
    if (i == null) return ans({ title: 'À vista ou parcelado', verdict: verdict('ok', 'Sem acréscimo: o parcelado custa o mesmo que o à vista.'), blocks: [kv(rows)] });
    const alt = c.ent.rate ? (c.ent.rate.period === 'a' ? C.annualToMonthly(c.ent.rate.pct / 100) : c.ent.rate.pct / 100) : null;
    const bl = [kv(rows.concat([['Taxa de juros implícita', pc(i * 100) + ' ao mês (' + pc(C.monthlyToAnnual(i) * 100) + ' ao ano)']]))]; let v = verdict('info', 'O parcelado embute ' + pc(i * 100) + ' de juros ao mês.');
    if (alt != null) { v = i > alt ? verdict('ok', 'À vista compensa: o parcelado custa ' + pc(i * 100) + ' ao mês, acima dos ' + pc(alt * 100) + ' que você informou como alternativa.') : verdict('warn', 'Parcelar pode compensar: o custo (' + pc(i * 100) + ' ao mês) é menor que a alternativa informada (' + pc(alt * 100) + ' ao mês), se o dinheiro realmente render isso.'); } else bl.push(p('Compare com o que seu dinheiro renderia ou com o que a dívida custaria. Me diga uma taxa (ex.: "rende 1% ao mês") e eu comparo.'));
    return ans({ title: 'À vista ou parcelado', verdict: v, blocks: bl, basis: ['Taxa implícita = taxa que iguala o preço à vista ao valor presente das parcelas (parcelas iguais, sem entrada).', 'Compara só juros; não considera descontos extras, risco nem sua liquidez. ' + NOT_PROMISE] });
  };
  R.juros_quanto = c => {
    const V = moneyOf(c), n = c.ent.installments || c.ent.months, r = c.ent.rate, F = c.F, miss = [];
    if (!V) miss.push('o valor'); if (!r) miss.push('a taxa de juros (ex.: "1,5% ao mês")'); if (!n) miss.push('o número de parcelas');
    if (miss.length) return askFor('juros_quanto', 'Para calcular os juros eu preciso de: ' + miss.join(', ') + '. Exemplo: "R$ 3.000 em 12x a 2% ao mês".', ['money', 'rate', 'installments']);
    const i = r.period === 'a' ? C.annualToMonthly(r.pct / 100) : r.pct / 100, rows = C.priceSchedule(V, i, n), t = C.scheduleTotals(rows);
    return ans({ title: 'Quanto de juros', verdict: verdict('info', 'Você pagaria ' + F(t.interest) + ' de juros, em ' + n + ' parcelas de cerca de ' + F(rows[0].payment) + '.'), blocks: [kv([['Valor', F(V)], ['Taxa', pc(r.pct) + (r.period === 'a' ? ' ao ano' : ' ao mês')], ['Parcela', F(rows[0].payment)], ['Total pago', F(t.payments)], ['Juros', F(t.interest)]])], basis: ['Tabela Price (parcelas iguais), sem tarifas, seguros ou IOF; o custo efetivo total (CET) real pode ser maior.', NOT_PROMISE], followups: ['É melhor comprar à vista ou parcelado?'] });
  };
  R.renda_cair = c => {
    const job = /emprego|demit|desempreg|demiss|mandado/.test(I.normalize(c.text)), pct = c.ent.percent ? c.ent.percent[0] : (job ? 100 : null), F = c.F;
    if (pct == null) return askFor('renda_cair', 'De quanto seria a queda da renda? (ex.: 30%) Se for perder o emprego, diga "perder o emprego".', ['percent']);
    if (c.inc == null || !c.hasExp) return missingAns(c, 'Preciso da renda e das despesas', ['renda', 'despesas']);
    const ni = Math.round(c.inc * (1 - pct / 100)), a = ni - c.exp, ess = c.m.essentialAvgCents || 0, b = ni - ess, have = c.snap.prefs.reserveCents;
    const rows = [['Renda hoje (média)', F(c.inc)], ['Renda no cenário', F(ni)], ['Mantendo o padrão de gastos', F(a) + ' por mês', a < 0 ? 'bad' : 'ok'], ['Só com despesas essenciais', F(b) + ' por mês', b < 0 ? 'bad' : 'ok'], ['Parcelas de cartão já assumidas', F(c.commit) + ' por mês']];
    const bl = [kv(rows, 'Cenário: renda ' + (pct === 100 ? 'zerada' : '−' + pc(pct)))];
    if (have != null) { const mA = a < 0 ? Math.floor(have / -a) : null, mB = b < 0 ? Math.floor(have / -b) : null; bl.push(kv([['Reserva informada', F(have)], ['Duração mantendo o padrão', mA == null ? 'sem déficit' : mA + ' mês(es)'], ['Duração só com essenciais', mB == null ? 'sem déficit' : mB + ' mês(es)']], 'Quanto a reserva aguenta')); } else bl.push(warn('Informe sua reserva em Ajustes para eu calcular por quanto tempo ela aguentaria.'));
    return ans({ title: 'E se a renda cair?', verdict: verdict(a >= 0 ? 'ok' : b >= 0 ? 'warn' : 'bad', a >= 0 ? 'Você ainda fecharia o mês no azul.' : b >= 0 ? 'Só fecha o mês no azul cortando o que não é essencial.' : 'Nem só com o essencial o mês fecharia.'), blocks: bl, basis: ['Simulação simplificada: não altera seus dados. Parcelas já assumidas continuam vencendo mesmo cortando gastos; benefícios como seguro-desemprego ou FGTS não foram considerados (verifique as regras vigentes).', NOT_PROMISE].concat(SHARED.slice(0, 1)), followups: ['Quanto preciso ter guardado para seis meses?'] });
  };
  R.antecipar = c => ans({ title: 'Antecipar parcelas', blocks: [p('Antecipar costuma compensar quando o desconto de juros que o banco dá é maior do que o dinheiro renderia (ou do que o custo de outra dívida). A conta exata depende da taxa do contrato e do desconto oferecido.'), c.d.commitments.totalCents ? kv(c.d.commitments.months.slice(0, 4).map(x => [ym2(x.ym), c.F(x.cents)]), 'O que você tem a pagar nos próximos meses') : p('Não há parcelas pendentes nos registros.'), warn('O cálculo de antecipação (com taxa e desconto) ainda não está implementado. Quando estiver, vou pedir esses dados.')], basis: SHARED.slice(0, 1), followups: ['Quanto tenho de parcelas futuras?'] });

  // intenções reconhecidas, mas sem regra/cálculo ainda
  const PLANNED = { financiar_veiculo: ['o valor do veículo, a entrada, o prazo, a taxa e o CET da proposta', 'simulação de financiamento (Price/SAC) e impacto na renda'], financiar_imovel: ['o valor do imóvel, a entrada, o prazo, a taxa e o sistema (SAC/Price)', 'simulação de financiamento e renda necessária'], morar_sozinho: ['aluguel, condomínio, contas e alimentação esperados na sua cidade', 'estimativa de renda necessária'], custo_carro: ['combustível, seguro, IPVA, manutenção e estacionamento esperados', 'custo mensal de manter um veículo'], emprestimo: ['valor, prazo e a taxa e o CET oferecidos', 'comparação de propostas'], aposentadoria: ['idade, renda alvo e aportes', 'projeção de longo prazo'], impostos: ['sua situação e a legislação vigente (não tenho regras tributárias atualizadas)', 'explicações gerais'], conceitos: ['nada: é uma explicação educacional', 'base de conhecimento sobre investimentos e crédito'], planejamento_vida: ['as mudanças esperadas na renda e nas despesas', 'impacto financeiro de cada cenário'] };
  const plannedAns = (id, label) => { const x = PLANNED[id] || ['mais detalhes', 'esta análise']; return ans({ title: label, verdict: verdict('info', 'Entendi o assunto, mas ainda não tenho regra nem cálculo para isso.'), blocks: [p('Para analisar bem eu precisaria de: ' + x[0] + '. O que está planejado: ' + x[1] + '.'), p('Não vou inventar uma resposta. Enquanto isso posso ajudar com gastos, cartões, faturas, metas, reserva e cenários de renda.')], followups: ['O que você sabe responder?'] }); };

  function register(id, fn) { R[id] = fn; }
  // ---------- ponto de entrada ----------
  function answer(text, snap, session, opt) {
    opt = opt || {}; session = session || {};
    let cls = I.classify(text), ent = cls.entities, intent = cls.intent, pending = session.pending || null;
    if (opt.forceIntent) { intent = opt.forceIntent; cls.ambiguous = false; }
    else if (pending && (!intent || cls.confidence < 0.6 || cls.ambiguous) && Object.keys(ent).length) { intent = pending.intent; cls.ambiguous = false; ent = Object.assign({}, pending.ent, ent); }
    const out = { intent, confidence: cls.confidence, entities: ent, answer: null, session: { pending: null } };
    if (cls.ambiguous && !opt.forceIntent) { out.answer = ans({ title: 'Qual destes você quer dizer?', blocks: [p('Sua pergunta pode ser interpretada de mais de uma forma:')], options: cls.options.map(id => ({ id, label: (I.get(id) || {}).label || id })) }); out.intent = null; return out; }
    if (!intent) { out.answer = ans({ title: 'Ainda não tenho uma regra para isso', blocks: [p('Não reconheci essa pergunta e prefiro não inventar uma resposta. Eu trabalho com os seus dados e cálculos financeiros (gastos, cartões, faturas, metas, reserva e cenários).'), p('Tente reformular ou escolha uma das perguntas sugeridas.')], followups: ['O que você sabe responder?', 'Quanto posso gastar este mês?'] }); return out; }
    const def = I.get(intent), c = build(snap, ent, text, opt);
    if (def && def.kind === 'planned' && !R[intent]) out.answer = plannedAns(intent, def.label);
    else if (R[intent]) out.answer = R[intent](c);
    else out.answer = plannedAns(intent, (def && def.label) || intent);
    if (out.answer.ask) out.session.pending = { intent, ent };
    out.answer.hypothetical = !!(ent.money || ent.percent || ent.rate || ent.installments || ent.months);
    return out;
  }

  function recommendations(snap, opt) {
    const c = build(snap, {}, '', opt), F = c.F, out = [], k = cats(c), ne = sorted(k.by).filter(x => !ESS.includes(x[0]));
    if (c.L.lateInvoices) out.push({ priority: 'alta', found: 'Faturas em atraso', risk: 'Risco de juros, multa e restrição de crédito (valores dependem do banco).', numbers: c.L.lateInvoices + ' fatura(s) · ' + F(c.L.overdueCents), action: 'Quitar ou renegociar primeiro.', impact: null });
    if (c.cashFree < 0) out.push({ priority: 'alta', found: 'Faturas maiores que o saldo', risk: 'Sem caixa para pagar o que vence.', numbers: 'Faltam ' + F(-c.cashFree) + ' (saldo ' + F(c.d.balance.toDateCents) + ' − faturas ' + F(c.L.dueNowCents) + ')', action: 'Definir a origem desse valor e evitar novas compras no cartão.', impact: null });
    if (c.surplus != null && c.surplus < 0) out.push({ priority: 'alta', found: 'Despesas acima da renda', risk: 'O caixa tende a acabar.', numbers: 'Déficit médio de ' + F(-c.surplus) + '/mês', action: ne[0] ? 'Rever ' + ne[0][0] + ' e outras categorias não essenciais.' : 'Rever as despesas.', impact: ne[0] ? 'Cortar 20% de ' + ne[0][0] + ' libera cerca de ' + F(Math.round(ne[0][1] * .2)) + '/mês.' : null });
    if (c.m.cardCommitmentPct != null && c.m.cardCommitmentPct > 30) out.push({ priority: 'media', found: 'Renda muito comprometida com cartões', risk: 'Pouca margem para imprevistos.', numbers: pc(c.m.cardCommitmentPct) + ' da renda nos próximos 3 meses', action: 'Evitar novas compras parceladas até reduzir.', impact: null });
    if (c.m.limitUtilizationPct != null && c.m.limitUtilizationPct > 70) out.push({ priority: 'media', found: 'Limite dos cartões quase todo usado', risk: 'Pouca folga e recusa de compras.', numbers: pc(c.m.limitUtilizationPct) + ' do limite usado', action: 'Priorizar o pagamento das faturas.', impact: null });
    if (c.m.reserveMonths != null && c.m.reserveMonths < 3 && c.m.reserveCents != null) { const base = c.m.essentialAvgCents > 0 ? c.m.essentialAvgCents : c.exp; out.push({ priority: 'media', found: 'Reserva abaixo de 3 meses', risk: 'Vulnerável a imprevistos.', numbers: 'Cobre ' + String(c.m.reserveMonths).replace('.', ',') + ' mês(es)', action: 'Guardar até chegar a 3–6 meses de essenciais.', impact: 'Faltam ' + F(Math.max(0, C.emergencyFund(base, 3) - c.m.reserveCents)) + ' para 3 meses.' }); }
    if (c.surplus != null && c.surplus >= 0 && c.m.savingsRatePct < 10) out.push({ priority: 'media', found: 'Sobra pequena da renda', risk: 'Pouca capacidade de poupar.', numbers: 'Sobram ' + pc(c.m.savingsRatePct) + ' da renda', action: 'Buscar guardar de 10% a 20%.', impact: 'Guardar 10% da renda seria ' + F(Math.round(c.inc * .1)) + '/mês.' });
    if (c.d.missing.some(x => x.key === 'renda' || x.key === 'despesas')) out.push({ priority: 'baixa', found: 'Faltam dados para o diagnóstico', risk: 'Respostas e nota ficam limitadas.', numbers: c.d.missing.map(x => x.key).join(', '), action: 'Registrar renda e despesas recentes.', impact: null });
    else if (c.m.reserveCents == null) out.push({ priority: 'baixa', found: 'Reserva de emergência não informada', risk: 'A nota perde um critério.', numbers: '—', action: 'Informar a reserva em Ajustes.', impact: null });
    return out;
  }
  const SUGGESTED = ['Quanto posso gastar este mês?', 'Estou gastando demais?', 'Onde estou gastando mais?', 'Posso comprar um celular de R$ 2.000?', 'Quanto estou devendo nos cartões?', 'Quanto preciso economizar por mês?', 'E se minha renda cair 30%?', 'Como organizar minhas finanças?'];

  FI.response = { answer, recommendations, register, SUGGESTED, build, get: id => R[id] || null, H: { p, kv, ul, warn, ans, verdict, pc, ym2 } };
  if (typeof module !== 'undefined') module.exports = FI.response;
})(typeof window !== 'undefined' ? window : globalThis);
