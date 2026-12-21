/* FINANCE OS · fi-contracts-ai.js — o Consultor passa a responder sobre consórcios e financiamentos.
   Usa a arquitetura que já existe (FI.intent.register / FI.response.register). SOMENTE LEITURA: lê os
   contratos gravados e nunca altera nada. Não inventa contratos, taxas, contemplação nem saldo devedor. */
(function (root) {
  'use strict';
  const FI = root.FI, M = FI.money, CT = FI.contracts, I = FI.intent, RS = FI.response, H = RS.H, U = CT.util;
  const { p, kv, ul, warn, ans, verdict, pc } = H;
  const norm = I.normalize, br = s => s ? s.split('-').reverse().join('/') : '—';
  const dbOf = c => (c.opt && c.opt.contractsDb) || CT.load().db;
  const rule = (w, all, x) => Object.assign({ w, all }, x || {});
  const def = (id, label, rules) => I.register({ id, kind: 'data', label, beats: true, rules });
  const SRC = 'Considera só os contratos cadastrados em "Consórcios e Financiamentos".';

  // ---------- intenções ----------
  def('ct_quantos', 'Quantos contratos tenho', [rule(.97, [['=quantos', '=quantas', 'quantidade'], ['consorci', 'financiament', 'contrato']])]);
  def('ct_carta', 'Valor da carta', [rule(.97, [['valor', 'quanto', 'qual'], ['=carta', '=cartas']])]);
  def('ct_contemplado', 'Contemplação', [rule(.97, [['contempl']]), rule(.95, [['consorci', 'cota', '=carta'], ['sorteio', 'lance', 'sorteado']])]);
  def('ct_pago', 'Quanto já paguei', [rule(.97, [['=quanto'], ['paguei', 'total pago', 'ja pago', 'pago ate']])]);
  def('ct_faltam', 'Parcelas que faltam', [rule(.97, [['=quantas', '=quantos'], ['parcel'], ['falt', 'rest', 'sobr']])]);
  def('ct_vencimento', 'Próximo vencimento', [rule(.97, [['quando', 'qual', 'que dia', '=dia'], ['vence', 'vencimento', 'vencer'], ['parcela', 'proxima', 'proximo', 'consorcio', 'financiamento', 'contrato']], { not: ['atrasad', 'vencid'] })]);
  def('ct_quitacao', 'Mais próximo de quitar', [rule(.97, [['qual', 'quais'], ['consorci', 'financiament', 'contrato'], ['proxim', 'perto', 'mais'], ['quitar', 'quitacao', 'terminar', 'acabar', 'finalizar']])]);
  def('ct_termina', 'Quando termina', [rule(.97, [['quando'], ['termina', 'acaba', 'quita', 'quitar', 'final', 'fim', 'ultima', 'encerra'], ['consorci', 'financiament', 'contrato', 'parcela']])]);
  def('ct_mensal', 'Quanto pago por mês', [rule(.97, [['=quanto'], ['pago', 'pagar', 'gasto'], ['mes', 'mensal'], ['consorci', 'financiament', 'contrato']])]);
  def('ct_saldo', 'Quanto ainda devo', [rule(.97, [['=quanto'], ['devo', 'devendo', 'saldo', 'falta pagar', 'resta pagar'], ['consorci', 'financiament', 'contrato', '=carro', '=carros', '=moto', '=motos', '=casa', '=casas', '=apartamento', '=terreno', '=caminhao']])]);
  def('ct_parcela_valor', 'Valor da parcela', [rule(.97, [['qual', 'quanto', '=quanto'], ['valor'], ['parcela', 'prestacao', 'mensalidade']], { not: ['futur', 'faltam', 'restam'] })]);
  def('ct_maior', 'Maior compromisso', [rule(.97, [['qual', 'quais'], ['maior'], ['compromisso', 'contrato', 'consorci', 'financiament', 'parcela']])]);
  def('ct_renda', 'Renda comprometida', [rule(.97, [['=quanto', 'qual', 'que parte', 'que percentual', 'porcentagem'], ['renda', 'salario', 'ganho'], ['comprometid'], ['parcela', 'contrato', 'consorci', 'financiament']])]);
  def('ct_assumir', 'Assumir outro financiamento', [rule(.98, [['posso', 'consigo', 'tenho condicoes', 'da para', 'devo', 'cabe'], ['assumir', 'pegar', 'contratar', 'fazer', 'pagar', 'abrir'], ['outro', 'outra', 'mais uma', 'mais um', 'nova', 'novo'], ['financiament', 'consorci', 'parcela', 'prestacao']])]);
  def('ct_atrasadas', 'Parcelas atrasadas', [rule(.97, [['quais', 'qual', 'tenho', '=quantas'], ['atrasad', 'vencid', 'em atraso'], ['parcela', 'contrato', 'consorci', 'financiament']])]);
  def('ct_prioridade', 'Qual contrato priorizar', [rule(.97, [['qual', 'que', 'quais'], ['contrato', 'consorci', 'financiament', 'parcela'], ['prioriz', 'prioridade', 'primeiro']])]);
  def('ct_reservar', 'Quanto reservar para vencimentos', [rule(.97, [['=quanto'], ['reservar', 'separar', 'preciso ter', 'guardar', 'provisionar'], ['vencimento', 'parcelas', 'proximos', 'proximas']])]);

  // ---------- apoio ----------
  function scope(c) {
    const db = dbOf(c), today = c.snap.now.iso, t = ' ' + norm(c.text) + ' ';
    let list = db.contracts.filter(x => !x.archived);
    const wantC = /consorci/.test(t), wantF = /financiament|financi(ar|o)\b/.test(t);
    if (wantC && !wantF) list = list.filter(x => x.kind === 'consorcio'); else if (wantF && !wantC) list = list.filter(x => x.kind === 'financiamento');
    [['carro', /\b(carro|carros|automovel|veiculo)\b/], ['moto', /\bmotos?\b/], ['casa', /\bcasa\b/], ['apartamento', /\b(apartamento|apto)\b/], ['terreno', /\bterreno\b/], ['caminhao', /\bcaminha/]].forEach(([k, re]) => { if (re.test(t)) { const f = list.filter(x => x.purpose === k); if (f.length) list = f; } });
    const named = list.filter(x => norm(x.name).split(/\s+/).some(w => w.length >= 4 && t.indexOf(' ' + w + ' ') >= 0));
    if (named.length && named.length < list.length) list = named;
    const sum = x => CT.summary(db, x.id, today);
    return { db, today, list, act: list.filter(x => x.status === 'ativo'), sum, any: db.contracts.length > 0 };
  }
  const none = (x, what) => ans({ title: x.any ? 'Nenhum contrato encontrado' : 'Sem contratos cadastrados', blocks: [p(x.any ? 'Não encontrei contrato' + (what ? ' ' + what : '') + ' com esse filtro entre os cadastrados.' : 'Você ainda não cadastrou consórcios nem financiamentos. Cadastre em "Consórcios e Financiamentos" e eu respondo com os seus dados.'), p('Não vou inventar contratos.')], basis: [SRC] });
  const tag = s => s.contract.name + ' (' + CT.KINDS[s.contract.kind].toLowerCase() + ')';
  const R = {};
  const reg = (id, fn) => { R[id] = fn; RS.register(id, c => { const x = scope(c); return fn(c, x); }); };

  reg('ct_quantos', (c, x) => {
    const L = x.list, all = x.db.contracts.filter(y => !y.archived), a = all.filter(y => y.status === 'ativo'), k = CT.KINDS;
    if (!L.length) return none(x);
    const cnt = kd => all.filter(y => y.kind === kd).length, act = kd => a.filter(y => y.kind === kd).length;
    return ans({ title: 'Seus contratos', verdict: verdict('info', 'Você tem ' + cnt('consorcio') + ' consórcio(s) e ' + cnt('financiamento') + ' financiamento(s) cadastrado(s); ' + a.length + ' em andamento.'), blocks: [kv(L.map(y => [y.name, k[y.kind] + ' · ' + (y.status === 'ativo' ? 'ativo' : y.status)])), p('Em andamento: ' + act('consorcio') + ' consórcio(s) e ' + act('financiamento') + ' financiamento(s).')], basis: [SRC, 'Contratos arquivados não entram na contagem.'] });
  });
  reg('ct_carta', (c, x) => {
    const L = x.list.filter(y => y.kind === 'consorcio'); if (!L.length) return none(x, 'de consórcio');
    return ans({ title: 'Valor da carta', blocks: [kv(L.map(y => [y.name, y.originalCents != null ? c.F(y.originalCents) + (y.updatedCents != null ? ' · atualizada: ' + c.F(y.updatedCents) : '') : 'valor não informado']))], basis: ['Valor original e valor atualizado, como você cadastrou. Não calculo correção da carta.', SRC] });
  });
  reg('ct_contemplado', (c, x) => {
    const L = x.list.filter(y => y.kind === 'consorcio'); if (!L.length) return none(x, 'de consórcio');
    return ans({ title: 'Contemplação', blocks: [kv(L.map(y => { const s = x.sum(y), t = y.contemplation; return [y.name, CT.CLABEL[t.state] + (t.date ? ' em ' + br(t.date) : '') + (t.bidCents != null ? ' · lance ' + c.F(t.bidCents) : '') + (s.creditRemainingCents != null ? ' · crédito restante ' + c.F(s.creditRemainingCents) : ''), s.contemplated ? 'ok' : null]; }))], basis: ['É o que está registrado: eu não presumo contemplação nem consulto a administradora.', SRC] });
  });
  reg('ct_pago', (c, x) => {
    const L = x.list; if (!L.length) return none(x); const S = L.map(x.sum), tot = M.sum(S.map(s => s.totalPaidCents));
    const bl = [kv(S.map(s => [s.contract.name, c.F(s.totalPaidCents) + ' · ' + s.paidCount + ' de ' + s.totalInstallments + ' parcelas'])), ];
    if (S.some(s => s.importedUnknown)) bl.push(warn('Algumas parcelas foram pagas antes do cadastro e o valor delas não foi informado; o total real pode ser maior que o mostrado.'));
    return ans({ title: 'Quanto você já pagou', verdict: verdict('info', 'Total registrado: ' + c.F(tot) + '.'), blocks: bl, basis: ['Soma dos pagamentos registrados' + ' (mais o valor pago antes do cadastro, quando informado).', SRC] });
  });
  reg('ct_faltam', (c, x) => {
    if (!x.any) { const f = RS.get('parcelas_futuras'); return f(c); }
    const L = x.act.length ? x.act : x.list; if (!L.length) return none(x); const S = L.map(x.sum);
    return ans({ title: 'Parcelas que faltam', verdict: verdict('info', 'Faltam ' + M.sum(S.map(s => s.remainingCount)) + ' parcela(s) no total.'), blocks: [kv(S.map(s => [s.contract.name, s.remainingCount + ' de ' + s.totalInstallments + ' · pagas ' + s.paidCount + (s.cancelledCount ? ' · canceladas ' + s.cancelledCount : '')]))], basis: ['Parcelas ainda não pagas nem canceladas. Isso é contagem de parcelas, não saldo devedor.', SRC] });
  });
  reg('ct_vencimento', (c, x) => {
    const L = x.act.length ? x.act : x.list; if (!L.length) return none(x); const S = L.map(x.sum).filter(s => s.next).sort((a, b) => a.next.inst.dueDate < b.next.inst.dueDate ? -1 : 1);
    if (!S.length) return ans({ title: 'Próximo vencimento', verdict: verdict('ok', 'Não há parcelas em aberto nos contratos.'), blocks: [], basis: [SRC] });
    const f = S[0], d = U.diffDays(f.next.inst.dueDate, x.today);
    return ans({ title: 'Próximo vencimento', verdict: verdict(d < 0 ? 'bad' : d <= 3 ? 'warn' : 'info', 'A próxima parcela é a ' + f.next.inst.n + ' de "' + f.contract.name + '", em ' + br(f.next.inst.dueDate) + (d < 0 ? ' (atrasada há ' + (-d) + ' dia(s))' : d === 0 ? ' (hoje)' : ' (em ' + d + ' dia(s))') + (f.next.inst.expectedCents != null ? ': ' + c.F(f.next.remainingCents) : '') + '.'), blocks: [kv(S.map(s => [tag(s), 'parcela ' + s.next.inst.n + ' · ' + br(s.next.inst.dueDate) + (s.next.inst.expectedCents != null ? ' · ' + c.F(s.next.remainingCents) : '')]))], basis: ['Menor vencimento entre as parcelas em aberto, pelo cronograma cadastrado.', SRC] });
  });
  reg('ct_quitacao', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const S = L.map(x.sum).sort((a, b) => a.remainingCount - b.remainingCount || (a.lastDue < b.lastDue ? -1 : 1));
    return ans({ title: 'Mais próximo de quitar', verdict: verdict('info', tag(S[0]) + ' é o mais próximo: faltam ' + S[0].remainingCount + ' parcela(s), com a última em ' + br(S[0].lastDue) + '.'), blocks: [kv(S.map(s => [tag(s), 'faltam ' + s.remainingCount + ' · última em ' + br(s.lastDue) + ' · ' + pc(s.pctPaid) + ' das parcelas pagas']))], basis: ['Ordenado pelo número de parcelas restantes. O percentual mede parcelas pagas, não a amortização real da dívida.', SRC] });
  });
  reg('ct_termina', (c, x) => {
    const L = x.act.length ? x.act : x.list; if (!L.length) return none(x); const S = L.map(x.sum);
    return ans({ title: 'Quando terminam', blocks: [kv(S.map(s => [tag(s), 'última parcela em ' + br(s.lastDue) + (s.contract.endAt ? ' · previsto no contrato: ' + br(s.contract.endAt) : '')]))], basis: ['Data da última parcela do cronograma cadastrado. Reajustes e mudanças de vencimento podem alterar esse prazo.', SRC] });
  });
  reg('ct_mensal', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const pf = CT.portfolio({ contracts: L, installments: x.db.installments, history: x.db.history }, x.today);
    return ans({ title: 'Quanto você paga por mês', verdict: verdict('info', 'Soma das parcelas atuais: ' + c.F(pf.monthlyCents) + ' por mês.'), blocks: [kv(pf.items.map(s => [tag(s), c.F(s.next && s.next.inst.expectedCents != null ? s.next.inst.expectedCents : (s.contract.installmentCents || 0))]))], basis: ['Valor atual da próxima parcela de cada contrato em andamento; reajustes futuros não estão incluídos.', SRC] });
  });
  reg('ct_saldo', (c, x) => {
    const L = x.list.filter(y => y.status === 'ativo'); if (!L.length) return none(x); const S = L.map(x.sum), bl = [], F = c.F;
    S.forEach(s => {
      const k = s.contract, rows = [];
      if (k.kind === 'financiamento') {
        rows.push(['Saldo devedor informado pela instituição', k.reportedBalanceCents != null ? F(k.reportedBalanceCents) + ' (em ' + br(k.reportedBalanceAt) + ')' : 'não informado']);
        rows.push(['Estimativa do sistema (NÃO oficial)', s.estimate && s.estimate.cents != null ? '≈ ' + F(s.estimate.cents) : 'indisponível: falta ' + (s.estimate ? s.estimate.missing.join(', ') : '—')]);
      } else rows.push(['Saldo devedor', 'consórcio: eu não calculo saldo devedor oficial']);
      rows.push(['Parcelas restantes (nominal, valor atual)', s.futureUnknownCount ? F(s.futureKnownCents) + ' + ' + s.futureUnknownCount + ' sem valor' : F(s.futureKnownCents)]);
      bl.push(kv(rows, tag(s)));
    });
    const f = S[0].contract, v = S.length === 1 && f.kind === 'financiamento' ? (f.reportedBalanceCents != null ? verdict('info', 'Saldo devedor informado pela instituição: ' + F(f.reportedBalanceCents) + ' (em ' + br(f.reportedBalanceAt) + ').') : verdict('warn', 'Você não informou o saldo devedor deste financiamento.')) : null;
    return ans({ title: 'Quanto ainda deve', verdict: v, blocks: bl, basis: ['O saldo oficial é o que a instituição informa. A estimativa usa valor financiado, taxa, sistema (Price/SAC) e parcelas pagas; ignora seguros, tarifas, reajustes e atrasos.', 'Parcelas restantes × valor da parcela NÃO é saldo devedor: inclui juros futuros.', SRC] });
  });
  reg('ct_parcela_valor', (c, x) => {
    const L = x.act.length ? x.act : x.list; if (!L.length) return none(x);
    return ans({ title: 'Valor da parcela', blocks: [kv(L.map(y => [tag({ contract: y }), c.F(y.installmentCents)]))], basis: ['Valor atual cadastrado; pode mudar com reajustes.', SRC] });
  });
  reg('ct_maior', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const S = L.map(x.sum);
    const by = S.slice().sort((a, b) => (b.contract.installmentCents || 0) - (a.contract.installmentCents || 0)), top = by[0];
    const rem = S.slice().sort((a, b) => b.futureKnownCents - a.futureKnownCents)[0];
    return ans({ title: 'Maior compromisso', verdict: verdict('info', 'Pela parcela mensal: ' + tag(top) + ', ' + c.F(top.contract.installmentCents) + '. Pelo que falta pagar (nominal): ' + tag(rem) + ', ' + c.F(rem.futureKnownCents) + '.'), blocks: [kv(by.map(s => [tag(s), c.F(s.contract.installmentCents) + '/mês · faltam ' + c.F(s.futureKnownCents)]))], basis: ['Compara só os contratos cadastrados (cartões não entram).', 'Valores futuros são nominais, com o valor atual da parcela.', SRC] });
  });
  const monthly = (x) => CT.portfolio({ contracts: x.act, installments: x.db.installments, history: x.db.history }, x.today).monthlyCents;
  reg('ct_renda', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const m = monthly(x), card = c.commit, F = c.F;
    const rows = [['Consórcios e financiamentos', F(m) + '/mês'], ['Cartões (média das próximas faturas)', F(card) + '/mês'], ['Total', F(m + card) + '/mês']];
    if (c.inc == null) return ans({ title: 'Renda comprometida', verdict: verdict('warn', 'Sem renda cadastrada não consigo calcular o percentual.'), blocks: [kv(rows), warn('Registre a renda (receita) ou informe em Ajustes para eu calcular a parte comprometida.')], basis: [SRC] });
    return ans({ title: 'Renda comprometida', verdict: verdict(pctLvl(M.pct(m + card, c.inc)), 'Parcelas de contratos e cartões usam ' + pc(M.pct(m + card, c.inc)) + ' da sua renda média (' + pc(M.pct(m, c.inc)) + ' só os contratos).'), blocks: [kv(rows.concat([['Renda média', F(c.inc)]]))], basis: ['Percentual = parcelas mensais ÷ renda média dos últimos meses. Até ~30% costuma ser considerado confortável (referência prática).', SRC] });
  });
  const pctLvl = v => v > 50 ? 'bad' : v > 30 ? 'warn' : 'ok';
  reg('ct_assumir', (c, x) => {
    const P = c.ent.money && c.ent.money[0], F = c.F; if (!P) return ans({ title: 'Preciso de um dado', blocks: [p('Qual seria o valor mensal da nova parcela? (ex.: R$ 900)')], ask: { intent: 'ct_assumir', keys: ['money'], text: 'Valor mensal da nova parcela' } });
    if (c.inc == null || !c.hasExp) return ans({ title: 'Preciso da renda e das despesas', blocks: [p('Sem renda e despesas registradas eu não consigo avaliar com números reais.'), ul(c.d.missing.filter(y => ['renda', 'despesas'].includes(y.key)).map(y => y.ask))], basis: [SRC] });
    const m = monthly(Object.assign({}, x, { act: x.db.contracts.filter(y => !y.archived && y.status === 'ativo') })), inExp = c.snap.tx.some(t => t.type === 'expense' && (t.cat === 'Financiamentos' || t.cat === 'Consórcios')), commit = M.pct(c.commit + m + P, c.inc), left = c.inc - c.exp - (inExp ? 0 : m) - P, sr = M.pct(left, c.inc);
    const lvl = sr < 0 || commit > 50 ? 'bad' : sr < 10 || commit > 30 ? 'warn' : 'ok';
    return ans({ title: 'Cabe mais uma parcela de ' + F(P) + '?', verdict: verdict(lvl, { ok: 'Cabe com folga.', warn: 'Cabe, mas aperta.', bad: 'Não recomendado agora.' }[lvl]), blocks: [kv([['Parcela nova', F(P)], ['Contratos hoje', F(m) + '/mês'], ['Cartões (média)', F(c.commit) + '/mês'], ['Renda comprometida com a nova parcela', pc(commit)], ['Sobra mensal estimada depois', F(left), left < 0 ? 'bad' : 'ok']])], hypothetical: true, basis: ['Renda comprometida = (cartões + contratos + nova parcela) ÷ renda média. Referência prática: até ~30% confortável; acima de 50% ou sobra negativa, não recomendado.', inExp ? 'Os pagamentos de contratos já aparecem nas suas despesas, então não foram somados de novo.' : 'Os pagamentos de contratos ainda não estão nas despesas; somei as parcelas atuais.', 'Não considera juros, entrada, seguros nem aprovação de crédito: nenhuma análise aqui garante que o banco ou a administradora aprove.', SRC] });
  });
  reg('ct_atrasadas', (c, x) => {
    const L = x.act.length ? x.act : x.list; if (!L.length) return none(x); const rows = [];
    L.map(x.sum).forEach(s => s.overdue.forEach(v => rows.push([tag(s) + ' · parcela ' + v.inst.n, 'venceu em ' + br(v.inst.dueDate) + ' (há ' + (-U.diffDays(v.inst.dueDate, x.today)) + ' dia(s))' + (v.inst.expectedCents != null ? ' · ' + c.F(v.remainingCents) : ''), 'bad'])));
    return ans({ title: 'Parcelas atrasadas', verdict: rows.length ? verdict('bad', 'Há ' + rows.length + ' parcela(s) de contratos atrasada(s).') : verdict('ok', 'Nenhuma parcela de consórcio ou financiamento está atrasada.'), blocks: rows.length ? [kv(rows)] : [], basis: ['Parcelas em aberto com vencimento antes de hoje. Faturas de cartão são tratadas à parte.', SRC] });
  });
  reg('ct_prioridade', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const S = L.map(x.sum).filter(s => s.next);
    const key = s => [s.overdue.length ? 0 : 1, s.overdue.length ? s.overdue[0].inst.dueDate : s.next.inst.dueDate], rank = S.slice().sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0); });
    return ans({ title: 'Qual priorizar', verdict: rank.length ? verdict(rank[0].overdue.length ? 'bad' : 'info', 'Comece por ' + tag(rank[0]) + (rank[0].overdue.length ? ': está atrasado.' : ': é o que vence primeiro.')) : null, blocks: [ul(rank.map((s, i) => (i + 1) + '. ' + tag(s) + ' — ' + (s.overdue.length ? 'atrasada desde ' + br(s.overdue[0].inst.dueDate) : 'vence em ' + br(s.next.inst.dueDate)) + (s.next.inst.expectedCents != null ? ', ' + c.F(s.next.remainingCents) : '')))], basis: ['Critério simples e transparente: atrasados primeiro (do mais antigo), depois os que vencem antes. Não considero juros nem multa de cada contrato porque não os tenho.', SRC] });
  });
  reg('ct_reservar', (c, x) => {
    const L = x.act; if (!L.length) return none(x, 'em andamento'); const days = (c.ent.months || 1) * 30, rows = []; let tot = 0, unknown = 0;
    L.map(x.sum).forEach(s => s.openViews.forEach(v => { const d = U.diffDays(v.inst.dueDate, x.today); if (d <= days) { if (v.inst.expectedCents == null) unknown++; else { tot += v.remainingCents; rows.push([tag(s) + ' · parcela ' + v.inst.n, br(v.inst.dueDate) + (d < 0 ? ' (atrasada)' : '') + ' · ' + c.F(v.remainingCents), d < 0 ? 'bad' : null]); } } }));
    return ans({ title: 'Quanto reservar', verdict: verdict('info', 'Para os vencimentos dos próximos ' + days + ' dias (e atrasados), reserve ' + c.F(tot) + '.'), blocks: [rows.length ? kv(rows) : p('Não há parcelas de contratos nesse período.')].concat(unknown ? [warn(unknown + ' parcela(s) sem valor definido não entraram.')] : []), basis: ['Soma do que falta pagar das parcelas em aberto com vencimento até a data limite, mais as atrasadas.', 'Cartões não entram. ' + SRC] });
  });

  // as respostas antigas avisam quando há parcelas de contratos que NÃO entram no cálculo delas
  ['gastar_mes', 'capacidade_compra', 'prestacao', 'economizar', 'sair_vermelho', 'renda_cair', 'organizar'].forEach(id => {
    const o = RS.get(id); if (!o || o.__ct) return;
    const f = c => {
      const a = o(c);
      try { if (a && !a.ask && a.blocks) { const x = scope(c), pf = CT.portfolio({ contracts: x.db.contracts, installments: x.db.installments, history: x.db.history }, x.today); if (pf.items.length && pf.monthlyCents > 0) a.blocks.push(warn('Consórcios e financiamentos: ' + c.F(pf.monthlyCents) + ' por mês em parcelas' + (pf.overdueCents ? ' (' + c.F(pf.overdueCents) + ' atrasados)' : '') + '. Esses valores NÃO entram neste cálculo; leve-os em conta na sua decisão.')); } } catch (e) { }
      return a;
    };
    f.__ct = true; RS.register(id, f);
  });
  RS.SUGGESTED.push('Quanto pago por mês em consórcios e financiamentos?', 'Quais parcelas estão atrasadas?');
  FI.contractsAI = { scope };
  if (typeof module !== 'undefined') module.exports = FI.contractsAI;
})(typeof window !== 'undefined' ? window : globalThis);
