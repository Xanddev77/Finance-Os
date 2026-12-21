/* FINANCE OS · fi-tests-ct.js — testes de Consórcios e Financiamentos
   Node:      node fi-tests-ct.js   (roda também todos os testes anteriores)
   Navegador: abra tests.html */
(function (root) {
  'use strict';
  if (typeof module !== 'undefined' && typeof require !== 'undefined') ['fi-money', 'fi-calc', 'fi-snapshot', 'fi-diagnosis', 'fi-intent', 'fi-response', 'fi-contracts', 'fi-contracts-ai', 'fi-tests'].forEach(f => require('./' + f + '.js'));
  const FI = root.FI, M = FI.money, CT = FI.contracts, RS = FI.response, S = FI.snapshot, I = FI.intent, Cc = FI.calc, U = CT.util;
  const results = FI.tests.results;
  const T = (group, name, fn) => { try { fn(); results.push({ group, name, ok: true }); } catch (e) { results.push({ group, name, ok: false, err: e.message }); } };
  const cut = x => { const s = JSON.stringify(x); return s && s.length > 240 ? s.slice(0, 240) + '…' : s; };
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'esperado ' + cut(b) + ' mas veio ' + cut(a)); };
  const ok = (c, m) => { if (!c) throw new Error(m || 'condição falsa'); };

  const NOW = '2026-12-19'; let seq = 0;
  const ctx = d => ({ now: { iso: d || NOW }, id: p => p + '_' + (++seq) });
  const plus = (k, from) => { const d = new Date(Date.UTC(+(from || NOW).slice(0, 4), +(from || NOW).slice(5, 7) - 1, +(from || NOW).slice(8, 10) + k)); return d.toISOString().slice(0, 10); };
  const fin = o => Object.assign({ kind: 'financiamento', name: 'Honda Civic', institution: 'Banco X', purpose: 'carro', contractedAt: '2026-01-10', firstDue: '2026-02-10', totalInstallments: 48, installmentCents: 185000, paidBefore: 10, financedCents: 6000000, monthlyRatePct: 1.5, amort: 'price' }, o || {});
  const con = o => Object.assign({ kind: 'consorcio', name: 'Moto Honda', institution: 'Adm Y', purpose: 'moto', contractedAt: '2026-03-01', firstDue: '2026-08-25', totalInstallments: 60, installmentCents: 80000, paidBefore: 4, originalCents: 5000000 }, o || {});
  const mk = (inp, now, db) => { const r = CT.createContract(db || CT.emptyDb(), inp, ctx(now)); if (!r.ok) throw new Error(JSON.stringify(r.errors || r.message)); return r; };
  const inst = (db, cid, n) => db.installments.find(i => i.contractId === cid && i.n === n);
  const two = () => { const a = mk(fin()), b = mk(con(), NOW, a.db); return { db: b.db, f: a.id, c: b.id }; };
  const pay = (db, id, cents, date, now) => { const r = CT.registerPayment(db, id, { cents, date }, ctx(now || date)); if (!r.ok) throw new Error(r.error); return r; };

  // ===== cadastro e gerenciamento =====
  T('Contratos: cadastro', 'consórcio: dados informados gravados; o resto fica vazio (nada inventado)', () => {
    const { db, id } = mk(con({ group: '123', quota: '45', adminFeePct: 18, insuranceCents: 2500 })), c = db.contracts[0];
    eq([c.kind, c.name, c.group, c.quota, c.originalCents, c.adminFeePct, c.insuranceCents], ['consorcio', 'Moto Honda', '123', '45', 5000000, 18, 2500]);
    eq([c.updatedCents, c.reserveFundPct, c.reserveFundCents, c.feesCents, c.reportedBalanceCents, c.monthlyRatePct, c.cetPct], [null, null, null, null, null, null, null], 'sem inventar');
    eq(c.contemplation, { state: 'nao_contemplado', date: null, bidCents: null, bidPct: null, creditAvailableCents: null, creditUsedCents: null }); eq(c.status, 'ativo'); eq(c.archived, false);
    eq(db.installments.length, 60); eq(db.history.map(h => h.type), ['criacao']);
  });
  T('Contratos: cadastro', 'financiamento: parcelas, vencimentos (virada de ano e fim de mês) e projeção', () => {
    const { db, id } = mk(fin({ firstDue: '2026-11-30', paidBefore: 0, totalInstallments: 4 })), d = db.installments.map(i => i.dueDate);
    eq(d, ['2026-11-30', '2026-12-30', '2027-01-30', '2027-02-28'], 'dia 30 vira 28 em fevereiro'); eq(db.contracts[0].dueDay, 30);
    eq(db.installments.map(i => i.projected), [false, true, true, true], 'a 1ª em aberto usa o valor informado; as seguintes são projeção'); ok(db.installments.every(i => i.expectedCents === 185000 && i.status === 'pendente' && i.payments.length === 0));
    const r = mk(fin()); eq(r.db.installments.filter(i => i.status === 'paga').length, 10); ok(r.db.installments.filter(i => i.n <= 10).every(i => i.expectedCents === null && i.payments[0].imported && i.payments[0].cents === null), 'pagas antes: sem valor inventado');
  });
  T('Contratos: cadastro', 'validação: campos obrigatórios e valores inválidos', () => {
    const e = o => CT.validate(o).map(x => x.field);
    eq(e({}).sort(), ['contractedAt', 'firstDue', 'installmentCents', 'institution', 'kind', 'name', 'purpose', 'totalInstallments']);
    ok(e(fin({ installmentCents: -5 })).includes('installmentCents')); ok(e(fin({ installmentCents: 10.5 })).includes('installmentCents'), 'só centavos inteiros'); ok(e(fin({ paidBefore: 49 })).includes('paidBefore')); ok(e(fin({ adminFeePct: 101 })).includes('adminFeePct'));
    ok(e(fin({ totalInstallments: 0 })).includes('totalInstallments')); ok(e(fin({ firstDue: '2026-02-30' })).includes('firstDue')); ok(e(fin({ reportedBalanceCents: 100 })).includes('reportedBalanceAt'), 'saldo informado exige data');
    eq(e(fin()), []); ok(!CT.createContract(CT.emptyDb(), fin({ name: '' }), ctx()).ok);
  });
  T('Contratos: cadastro', 'avisos de consistência sem bloquear', () => {
    ok(CT.warnings(fin({ assetCents: 8000000, downCents: 1000000, financedCents: 6000000 })).some(w => /diferente do valor do bem/.test(w)));
    ok(CT.warnings(fin({ monthlyRatePct: null, annualRatePct: null })).some(w => /não terá como estimar/.test(w))); eq(mk(fin({ assetCents: 8000000, downCents: 1000000, financedCents: 6000000 })).ok, true);
  });
  T('Contratos: gestão', 'edição preserva parcelas e histórico; arquivar e restaurar; excluir apaga só o contrato', () => {
    const { db, f, c } = two(); const u = CT.updateContract(db, f, { name: 'Civic EXL', insuranceCents: 9000 }, ctx());
    ok(u.ok); eq(u.db.contracts.find(x => x.id === f).name, 'Civic EXL'); eq(u.db.installments.length, db.installments.length); ok(u.db.history.filter(h => h.contractId === f).length === 2 && u.db.history.some(h => h.type === 'edicao'), 'histórico preservado e ampliado');
    ok(!CT.updateContract(db, f, { installmentCents: -1 }, ctx()).ok, 'edição inválida é recusada');
    eq(CT.updateContract(db, f, { totalInstallments: 40 }, ctx()).error, 'parcelas_fixas', 'não desalinha o cronograma'); eq(CT.updateContract(db, f, { installmentCents: 190000 }, ctx()).error, 'use_reajuste'); eq(CT.updateContract(db, f, { dueDay: 5 }, ctx()).error, 'use_vencimento');
    ok(CT.updateContract(db, f, { totalInstallments: 48, installmentCents: 185000, dueDay: 10, name: 'mesmo' }, ctx()).ok, 'valores iguais (como no formulário de edição) continuam permitidos');
    const a = CT.setArchived(u.db, f, true, ctx()); eq(a.db.contracts.find(x => x.id === f).archived, true); eq(CT.setArchived(a.db, f, false, ctx()).db.contracts.find(x => x.id === f).archived, false);
    const d = CT.deleteContract(a.db, f); eq(d.db.contracts.map(x => x.id), [c]); ok(d.db.installments.every(i => i.contractId === c) && d.db.history.every(h => h.contractId === c)); ok(!CT.deleteContract(db, 'nao').ok);
  });
  T('Contratos: armazenamento', 'grava e recarrega em chaves próprias; dados corrompidos não quebram', () => {
    const st = {}, fake = { getItem: k => k in st ? st[k] : null, setItem: (k, v) => { st[k] = v; } }; const { db } = two();
    ok(CT.save(db, fake).ok); eq(Object.keys(st).sort(), ['fos_contract_history', 'fos_contract_installments', 'fos_contracts']); ok(!('fos2' in st), 'não toca no fos2');
    const l = CT.load(fake); eq(l.db, db); eq(l.issues, []);
    st.fos_contracts = '{lixo'; const c = CT.load(fake); eq(c.db.contracts, []); ok(c.issues.some(x => x.code === 'dados_corrompidos'));
    st.fos_contracts = JSON.stringify([{ id: 'x', kind: 'consorcio', name: 'ok', totalInstallments: 5 }, { id: 'y' }, null, { id: 'z', kind: 'consorcio', name: 'neg', totalInstallments: 5, installmentCents: -9 }]); st.fos_contract_installments = JSON.stringify([{ id: 'i', contractId: 'inexistente', n: 1, dueDate: '2026-01-01' }]);
    const p = CT.load(fake); eq(p.db.contracts.map(x => x.id), ['x', 'z']); eq(p.db.contracts[1].installmentCents, null); eq(p.db.installments, []); ok(p.issues.length >= 3);
    eq(CT.load({ getItem: () => { throw new Error('x'); } }).db, CT.emptyDb()); ok(!CT.save(db, { setItem: () => { throw new Error('cheio'); } }).ok);
  });
  T('Contratos: armazenamento', 'todo dinheiro é inteiro (centavos)', () => {
    const { db } = two(), p = pay(db, inst(db, db.contracts[0].id, 11).id, 185000, '2026-12-19').db, bad = [];
    const MON = ['originalCents', 'updatedCents', 'installmentCents', 'assetCents', 'downCents', 'financedCents', 'reserveFundCents', 'insuranceCents', 'feesCents', 'otherCents', 'reportedBalanceCents', 'importedPaidCents'];
    p.contracts.forEach(c => MON.forEach(k => { if (c[k] != null && !Number.isInteger(c[k])) bad.push(k); })); p.installments.forEach(i => { if (i.expectedCents != null && !Number.isInteger(i.expectedCents)) bad.push('exp'); i.payments.forEach(x => { if (x.cents != null && !Number.isInteger(x.cents)) bad.push('pg'); }); }); eq(bad, []);
  });

  // ===== parcelas e pagamentos =====
  T('Contratos: parcelas', 'pagamento integral atualiza os indicadores', () => {
    const { db, f } = two(), i11 = inst(db, f, 11); eq(CT.instView(i11, NOW).status, 'atrasada');
    const r = pay(db, i11.id, 185000, '2026-12-19'); eq(r.type, 'pagamento'); eq(r.status, 'paga'); const s = CT.summary(r.db, f, NOW);
    eq([s.paidCount, s.remainingCount, s.pctPaid, s.registeredPaidCents, s.overdue.length, s.next.inst.n], [11, 37, 22.9, 185000, 0, 12]); eq(CT.instView(inst(r.db, f, 11), NOW).status, 'paga');
    ok(r.db.history.some(h => h.type === 'pagamento' && h.installmentId === i11.id));
  });
  T('Contratos: parcelas', 'pagamento parcial calcula o restante e pode ser completado', () => {
    const { db, f } = two(), i = inst(db, f, 11), a = pay(db, i.id, 100000, '2026-12-15'); eq(a.status, 'parcial'); eq(a.type, 'pagamento_parcial');
    let v = CT.instView(inst(a.db, f, 11), NOW); eq([v.paidCents, v.remainingCents, v.status, v.partial], [100000, 85000, 'atrasada', true]);
    const b = pay(a.db, i.id, 85000, '2026-12-19'); eq(b.status, 'paga'); eq(CT.summary(b.db, f, NOW).registeredPaidCents, 185000); eq(b.db.history.map(h => h.type).slice(-2), ['pagamento_parcial', 'pagamento']);
  });
  T('Contratos: parcelas', 'pagamento antecipado', () => {
    const { db, f } = two(), i12 = inst(db, f, 12), r = pay(db, i12.id, 185000, '2026-12-19'); eq(r.type, 'antecipacao'); eq(CT.instView(inst(r.db, f, 12), NOW).status, 'antecipada'); eq(CT.summary(r.db, f, NOW).paidCount, 11);
  });
  T('Contratos: parcelas', 'atraso e alteração de vencimento', () => {
    const { db, f } = two(), i = inst(db, f, 11); eq(CT.summary(db, f, NOW).status, 'atrasado'); const r = CT.changeDueDate(db, i.id, '2026-12-28', ctx()); ok(r.ok);
    eq(CT.instView(inst(r.db, f, 11), NOW).status, 'pendente'); eq(CT.summary(r.db, f, NOW).status, 'ativo'); const h = r.db.history.slice(-1)[0]; eq([h.type, h.oldValue, h.newValue], ['alteracao_vencimento', '2026-12-10', '2026-12-28']);
    ok(!CT.changeDueDate(r.db, i.id, '2026-13-01', ctx()).ok); ok(!CT.changeDueDate(pay(r.db, i.id, 185000, '2026-12-19').db, i.id, '2027-01-01', ctx()).ok, 'parcela paga não muda de data');
  });
  T('Contratos: parcelas', 'sem pagamento duplicado, acima do restante, em parcela paga ou cancelada', () => {
    const { db, f } = two(), i = inst(db, f, 11), a = pay(db, i.id, 50000, '2026-12-15');
    eq(CT.registerPayment(a.db, i.id, { cents: 50000, date: '2026-12-15' }, ctx()).error, 'pagamento_duplicado'); eq(CT.registerPayment(a.db, i.id, { cents: 200000, date: '2026-12-16' }, ctx()).error, 'acima_do_restante');
    const full = pay(db, i.id, 185000, '2026-12-19').db; eq(CT.registerPayment(full, i.id, { cents: 100, date: '2026-12-20' }, ctx()).error, 'parcela_ja_paga');
    eq(CT.registerPayment(db, i.id, { cents: 0, date: NOW }, ctx()).error, 'valor_invalido'); eq(CT.registerPayment(db, i.id, { cents: 100.5, date: NOW }, ctx()).error, 'valor_invalido'); eq(CT.registerPayment(db, i.id, { cents: 100, date: 'x' }, ctx()).error, 'data_invalida');
    const c = CT.cancelInstallment(db, inst(db, f, 20).id, ctx()); eq(CT.registerPayment(c.db, inst(db, f, 20).id, { cents: 100, date: NOW }, ctx()).error, 'parcela_cancelada'); eq(CT.cancelInstallment(a.db, i.id, ctx()).error, 'parcela_com_pagamento');
    eq(CT.summary(full, f, NOW).paidCount, 11, 'a mesma parcela nunca conta duas vezes');
  });
  T('Contratos: parcelas', 'correção e remoção de pagamento', () => {
    const { db, f } = two(), i = inst(db, f, 11), a = pay(db, i.id, 185000, '2026-12-19'), pid = a.db.installments.find(x => x.id === i.id).payments[0].id;
    const c = CT.correctPayment(a.db, i.id, pid, { cents: 120000 }, ctx()); ok(c.ok); eq(CT.instView(inst(c.db, f, 11), NOW).status, 'atrasada'); eq(CT.summary(c.db, f, NOW).registeredPaidCents, 120000);
    const h = c.db.history.slice(-1)[0]; eq([h.type, h.oldValue.cents, h.newValue.cents], ['correcao_pagamento', 185000, 120000]);
    eq(CT.correctPayment(a.db, i.id, pid, { cents: 999999 }, ctx()).error, 'acima_do_previsto'); eq(CT.correctPayment(a.db, i.id, 'nao', { cents: 1 }, ctx()).error, 'pagamento_inexistente');
    const r = CT.removePayment(a.db, i.id, pid, ctx()); eq(inst(r.db, f, 11).status, 'pendente'); eq(CT.summary(r.db, f, NOW).registeredPaidCents, 0);
  });
  T('Contratos: parcelas', 'editar parcela, reajuste e valores futuros', () => {
    const { db, f } = two(), e = CT.editInstallment(db, inst(db, f, 11).id, { expectedCents: 190000, notes: 'com multa' }, ctx()); eq([inst(e.db, f, 11).expectedCents, inst(e.db, f, 11).notes], [190000, 'com multa']);
    const a = pay(db, inst(db, f, 11).id, 185000, '2026-12-19').db, r = CT.adjustValue(a, f, { cents: 200000 }, ctx());
    eq([inst(r.db, f, 11).expectedCents, inst(r.db, f, 12).expectedCents, inst(r.db, f, 48).expectedCents, r.db.contracts.find(x => x.id === f).installmentCents], [185000, 200000, 200000, 200000], 'paga não muda');
    const h = r.db.history.slice(-1)[0]; eq([h.type, h.oldValue, h.newValue], ['reajuste', 185000, 200000]); ok(!CT.adjustValue(db, f, { cents: 0 }, ctx()).ok);
    eq(CT.summary(r.db, f, NOW).futureKnownCents, 37 * 200000, 'projeção nominal com o novo valor');
  });
  T('Contratos: indicadores', 'progresso = pagas ÷ total; total pago; pagas antes sem valor', () => {
    const { db, f } = two(), s = CT.summary(db, f, NOW); eq([s.paidCount, s.totalInstallments, s.pctPaid], [10, 48, 20.8]); eq(s.importedUnknown, true); eq(s.totalPaidCents, 0, 'não presume o que foi pago antes');
    const k = mk(fin({ importedPaidCents: 1500000 })).db; eq(CT.summary(k, k.contracts[0].id, NOW).totalPaidCents, 1500000); eq(CT.summary(k, k.contracts[0].id, NOW).importedUnknown, false);
    eq(CT.summary(db, f, NOW).plannedKnownCents, 38 * 185000, 'só valores conhecidos');
  });
  T('Contratos: indicadores', 'saldo informado x estimativa do sistema (nunca confundidos)', () => {
    const { db, f, c } = two(), s = CT.summary(db, f, NOW), rows = Cc.priceSchedule(6000000, .015, 48); eq(s.estimate.cents, rows[9].balance, 'estimativa = tabela Price após 10 parcelas'); eq(s.contract.reportedBalanceCents, null, 'saldo oficial continua vazio');
    const r = CT.setReportedBalance(db, f, { cents: 5200000, date: '2026-12-01' }, ctx()); eq([r.db.contracts[0].reportedBalanceCents, r.db.contracts[0].reportedBalanceAt], [5200000, '2026-12-01']); ok(CT.summary(r.db, f, NOW).estimate.cents !== 5200000);
    ok(!CT.setReportedBalance(db, f, { cents: 5, date: 'x' }, ctx()).ok);
    const semTaxa = mk(fin({ monthlyRatePct: null })).db; ok(CT.summary(semTaxa, semTaxa.contracts[0].id, NOW).estimate.missing.includes('taxa de juros')); eq(CT.summary(db, c, NOW).estimate, null, 'consórcio não tem saldo estimado');
    const sac = mk(fin({ amort: 'sac' })).db; eq(CT.summary(sac, sac.contracts[0].id, NOW).estimate.cents, Cc.sacSchedule(6000000, .015, 48)[9].balance);
  });
  T('Contratos: consórcio', 'contemplação: nada presumido, estados, crédito e histórico', () => {
    const { db, c } = two(); eq(db.contracts.find(x => x.id === c).contemplation.state, 'nao_contemplado'); eq(CT.summary(db, c, NOW).contemplated, false);
    const r = CT.setContemplation(db, c, { state: 'lance', date: '2026-11-10', bidCents: 1000000, bidPct: 20, creditAvailableCents: 4000000, creditUsedCents: 1500000 }, ctx()); ok(r.ok);
    const s = CT.summary(r.db, c, NOW); eq([s.contemplated, s.creditRemainingCents], [true, 2500000]); eq(r.db.history.slice(-2).map(h => h.type), ['contemplacao', 'uso_credito']);
    eq(CT.setContemplation(db, c, { creditAvailableCents: 100, creditUsedCents: 200 }, ctx()).error, 'credito_acima'); eq(CT.setContemplation(db, c, { state: 'xx' }, ctx()).error, 'situacao_invalida'); eq(CT.setContemplation(db, c, { bidPct: 120 }, ctx()).error, 'percentual_invalido');
    eq(CT.setContemplation(db, two().f, { state: 'lance' }, ctx()).ok, false, 'só consórcio');
  });
  T('Contratos: gestão', 'quitar exige parcelas pagas (ou quitação antecipada confirmada)', () => {
    const { db, f } = two(); eq(CT.setStatus(db, f, 'quitado', ctx()).error, 'parcelas_pendentes'); const r = CT.setStatus(db, f, 'quitado', Object.assign(ctx(), { force: true }));
    ok(r.ok && r.db.installments.filter(i => i.contractId === f && i.status === 'cancelada').length === 38); eq(CT.summary(r.db, f, NOW).status, 'quitado'); eq(CT.portfolio(r.db, NOW).items.length, 1, 'quitado sai dos ativos');
    eq(CT.setStatus(db, f, 'xx', ctx()).error, 'situacao_invalida'); eq(CT.setStatus(db, f, 'cancelado', ctx()).ok, true);
  });

  // ===== dashboard, alertas e integração com movimentações =====
  T('Contratos: dashboard', 'compromissos: contagens, mensal, vencimentos, pago no mês, futuro', () => {
    const { db, f } = two(), p0 = CT.portfolio(db, NOW); eq([p0.consorcios, p0.financiamentos, p0.monthlyCents, p0.overdueCount, p0.overdueCents, p0.paidThisMonthCents], [1, 1, 265000, 1, 185000, 0]);
    eq(p0.nextDues.map(x => x.s.contract.name), ['Honda Civic', 'Moto Honda']); eq(p0.futureCents, 38 * 185000 + 56 * 80000);
    const p1 = CT.portfolio(pay(db, inst(db, f, 11).id, 185000, '2026-12-19').db, NOW); eq([p1.paidThisMonthCents, p1.overdueCount], [185000, 0]);
    const q = mk(fin({ paidBefore: 46, firstDue: '2023-01-10' })).db; eq(CT.portfolio(q, NOW).nearQuit.length, 1, 'perto da quitação (≤ 3 parcelas)');
    const arq = CT.setArchived(db, f, true, ctx()).db; eq(CT.portfolio(arq, NOW).items.length, 1, 'arquivado não entra');
  });
  T('Contratos: alertas', 'janelas de 7, 3, 1 dia, hoje e atraso; sem duplicar; pausa quando arquivado', () => {
    const at = k => { const r = mk(con({ paidBefore: 0, totalInstallments: 5, firstDue: plus(k) })); return CT.alerts(r.db, NOW).filter(a => /Parcela 1\//.test(a.t)).map(a => a.t.replace(/: .*/, '')); };
    eq(at(8), [], '8 dias: sem alerta'); ok(/até 7 dias/.test(at(7)[0]) && /até 7 dias/.test(at(4)[0])); eq(at(7)[0], at(4)[0], 'texto estável entre 7 e 4 dias (não duplica)'); ok(/até 3 dias/.test(at(3)[0]) && at(3)[0] === at(2)[0]); ok(/amanhã/.test(at(1)[0])); ok(/hoje/.test(at(0)[0])); ok(/atrasada/.test(at(-2)[0]) && at(-2)[0] === at(-9)[0]);
    const r = mk(con({ paidBefore: 0, firstDue: plus(0) })); eq(CT.alerts(CT.setArchived(r.db, r.id, true, ctx()).db, NOW), []); ok(CT.alerts(r.db, NOW).every(a => a.l && typeof a.o === 'number' && a.t), 'formato igual ao dos alertas do app');
    const n = mk(con({ paidBefore: 58, totalInstallments: 60, firstDue: '2022-01-10' })).db; ok(CT.alerts(n, NOW).some(a => /perto de quitar: faltam 2/.test(a.t)));
  });
  T('Contratos: alertas', 'reajuste recente gera aviso por 30 dias', () => {
    const { db, f } = two(), r = CT.adjustValue(db, f, { cents: 200000 }, ctx('2026-12-10')).db; ok(CT.alerts(r, '2026-12-19').some(a => /Reajuste em "Honda Civic"/.test(a.t))); ok(!CT.alerts(r, '2027-02-01').some(a => /Reajuste/.test(a.t)));
  });
  T('Contratos: movimentações', 'despesa vinculada removida: contrato preserva o pagamento e registra uma vez', () => {
    const { db, f } = two(), i = inst(db, f, 11), a = pay(db, i.id, 185000, '2026-12-19'), pid = a.db.installments.find(x => x.id === i.id).payments[0].id, l = CT.linkTx(a.db, i.id, pid, 'tx9').db;
    eq(CT.linkedTxIds(l, f), ['tx9']); const same = CT.reconcile(l, new Set(['tx9'])); eq(same.changed, false);
    const r = CT.reconcile(l, new Set()); eq(r.changed, true); const p = inst(r.db, f, 11).payments[0]; eq([p.txId, p.lostLink, p.cents, inst(r.db, f, 11).status], [null, true, 185000, 'paga']);
    eq(r.db.history.filter(h => h.type === 'movimentacao_removida').length, 1); eq(CT.reconcile(r.db, new Set()).changed, false, 'não repete'); eq(CT.deleteContract(l, f).linkedTxIds, ['tx9']);
  });
  T('Contratos: integridade', 'nenhuma operação altera o db recebido', () => {
    const { db, f, c } = two(), snap = JSON.stringify(db), i = inst(db, f, 11).id;
    [() => CT.createContract(db, fin(), ctx()), () => CT.updateContract(db, f, { name: 'x' }, ctx()), () => CT.registerPayment(db, i, { cents: 100, date: NOW }, ctx()), () => CT.changeDueDate(db, i, '2027-01-01', ctx()), () => CT.adjustValue(db, f, { cents: 1 }, ctx()), () => CT.setStatus(db, f, 'quitado', Object.assign(ctx(), { force: true })), () => CT.setContemplation(db, c, { state: 'lance' }, ctx()), () => CT.deleteContract(db, f), () => CT.reconcile(db, new Set()), () => CT.portfolio(db, NOW), () => CT.alerts(db, NOW), () => CT.summary(db, f, NOW)].forEach(fn => fn());
    eq(JSON.stringify(db), snap);
  });

  // ===== Consultor =====
  const DB = () => two().db;
  const incomeState = () => ({ demo: false, tx: [{ id: 'a', t: 'in', d: 'Salário', v: 4200, c: 'Salário', date: '2026-11-05' }, { id: 'b', t: 'out', d: 'Aluguel', v: 1100, c: 'Moradia', date: '2026-11-06' }, { id: 'c', t: 'in', d: 'Salário', v: 4200, c: 'Salário', date: '2026-10-05' }, { id: 'd', t: 'out', d: 'Aluguel', v: 1100, c: 'Moradia', date: '2026-10-06' }, { id: 'e', t: 'card', d: 'Notebook', v: 1200, c: 'Compras', date: '2026-12-10', card: 'A', n: 6 }], cards: [{ id: 'A', name: 'Nubank', bank: 'Nubank', brand: 'Visa', limit: 3000, close: 20, due: 27 }], goals: [], prefs: { name: 'T' } });
  const ask = (q, db, st) => RS.answer(q, S.fromState(st || incomeState(), { now: { y: 2026, m: 12, d: 19 } }), {}, { contractsDb: db || DB() });
  const txt = a => JSON.stringify([a.title, a.verdict, a.blocks]);
  const QS = [['Quantos consórcios tenho?', 'ct_quantos'], ['Qual o valor da minha carta?', 'ct_carta'], ['Meu consórcio está contemplado?', 'ct_contemplado'], ['Quanto já paguei no consórcio?', 'ct_pago'], ['Quantas parcelas faltam?', 'ct_faltam'], ['Quando vence minha próxima parcela?', 'ct_vencimento'], ['Qual consórcio está mais próximo de quitar?', 'ct_quitacao'], ['Quanto pago por mês em consórcios?', 'ct_mensal'], ['Quantos financiamentos tenho?', 'ct_quantos'], ['Quanto ainda devo no financiamento do carro?', 'ct_saldo'], ['Qual é o valor da minha parcela?', 'ct_parcela_valor'], ['Quanto já paguei?', 'ct_pago'], ['Quando termina meu financiamento?', 'ct_termina'], ['Qual é meu maior compromisso financeiro?', 'ct_maior'], ['Quanto da minha renda está comprometida com parcelas?', 'ct_renda'], ['Posso assumir outro financiamento?', 'ct_assumir'], ['Tenho condições de pagar mais uma parcela?', 'ct_assumir'], ['Quanto pago mensalmente em consórcios e financiamentos?', 'ct_mensal'], ['Quais parcelas estão atrasadas?', 'ct_atrasadas'], ['Qual contrato devo priorizar no meu planejamento?', 'ct_prioridade'], ['Quanto preciso reservar para os próximos vencimentos?', 'ct_reservar'], ['qto pago por mes no consorcio?', 'ct_mensal'], ['quando vence a proxima parcela do financiamento?', 'ct_vencimento']];
  T('Contratos: Consultor', 'reconhece as ' + QS.length + ' perguntas sobre contratos', () => { const bad = QS.filter(([q, id]) => { const r = I.classify(q); return r.intent !== id || r.ambiguous; }).map(x => x[0]); eq(bad, []); });
  T('Contratos: Consultor', 'perguntas antigas continuam com a mesma interpretação', () => { ['Qual cartão está mais comprometido?', 'Qual cartão possui a maior fatura?', 'Quanto tenho de parcelas futuras?', 'Consigo pagar uma prestação de R$ 800?', 'Posso assumir uma nova dívida?', 'Quanto preciso ter guardado para seis meses?', 'Quanto estou devendo nos cartões?'].forEach((q, i) => eq(I.classify(q).intent, ['cartao_comprometido', 'cartao_comprometido', 'parcelas_futuras', 'prestacao', 'prestacao', 'reserva', 'divida_cartoes'][i], q)); });
  T('Contratos: Consultor', 'contagens, carta, contemplação, pago e parcelas que faltam usam os dados reais', () => {
    ok(ask('Quantos consórcios tenho?').answer.verdict.text.includes('1 consórcio(s) e 1 financiamento(s)'), ask('Quantos consórcios tenho?').answer.verdict.text); ok(txt(ask('Qual o valor da minha carta?').answer).includes('R$ 50.000,00'), txt(ask('Qual o valor da minha carta?').answer));
    const ct = ask('Meu consórcio está contemplado?').answer; ok(txt(ct).includes('Não contemplado'), 'mostra o que está registrado'); ok(/não presumo/i.test(JSON.stringify(ct)), 'e diz que não presume');
    const pg = ask('Quanto já paguei?').answer; ok(pg.verdict.text.includes('R$ 0,00') && /antes do cadastro/.test(txt(pg)), 'avisa que pagas antes não têm valor'); ok(ask('Quantas parcelas faltam?').answer.verdict.text.includes('94 parcela(s)'), ask('Quantas parcelas faltam?').answer.verdict.text);
  });
  T('Contratos: Consultor', 'vencimento, atrasadas, prioridade, mensal e reserva', () => {
    const v = ask('Quando vence minha próxima parcela?').answer.verdict; ok(v.text.includes('Honda Civic') && /atrasada há 9 dia/.test(v.text) && v.level === 'bad', v.text);
    ok(ask('Quais parcelas estão atrasadas?').answer.verdict.text.includes('1 parcela')); ok(ask('Qual contrato devo priorizar?').answer.verdict.text.includes('Honda Civic'));
    ok(ask('Quanto pago por mês em consórcios e financiamentos?').answer.verdict.text.includes('R$ 2.650,00')); ok(ask('Quanto pago por mês em financiamentos?').answer.verdict.text.includes('R$ 1.850,00'), 'filtra por modalidade'); ok(ask('Quanto preciso reservar para os próximos vencimentos?').answer.verdict.text.includes('R$ 4.500,00'), 'em 30 dias: 1.850 atrasada + 800 (consórcio, 25/12) + 1.850 (financiamento, 10/01)');
    eq(ask('Quais parcelas estão atrasadas?', mk(con({ paidBefore: 0 })).db).answer.verdict.level, 'bad', 'consórcio com 1ª parcela já vencida');
  });
  T('Contratos: Consultor', 'saldo: informado x estimado, e consórcio sem saldo oficial', () => {
    const a = ask('Quanto ainda devo no financiamento do carro?').answer, est = Cc.priceSchedule(6000000, .015, 48)[9].balance;
    ok(/Estimativa do sistema \(NÃO oficial\)/.test(txt(a)) && txt(a).includes(M.format(est)) && /não informado/.test(txt(a)) && a.verdict.level === 'warn', 'sem saldo informado, avisa'); ok(/NÃO é saldo devedor/.test(a.basis.join(' ')));
    const d = CT.setReportedBalance(two().db, two().f, { cents: 1, date: NOW }, ctx()); const idb = DB(); const r = CT.setReportedBalance(idb, idb.contracts[0].id, { cents: 5200000, date: '2026-12-01' }, ctx());
    const b = ask('Quanto ainda devo no financiamento do carro?', r.db).answer; ok(b.verdict.text.includes('Saldo devedor informado pela instituição: R$ 52.000,00') && b.verdict.text.includes('01/12/2026'), b.verdict.text);
    ok(/eu não calculo saldo devedor oficial/.test(txt(ask('Quanto devo no consórcio da moto?').answer)));
    const semTaxa = mk(fin({ monthlyRatePct: null })).db; ok(/indisponível: falta taxa de juros/.test(txt(ask('Quanto devo no financiamento?', semTaxa).answer)), 'não presume taxa');
  });
  T('Contratos: Consultor', 'renda comprometida e novo financiamento (com e sem renda)', () => {
    const r = ask('Quanto da minha renda está comprometida com parcelas?').answer; ok(r.verdict.text.includes('67,9%') && r.verdict.level === 'bad', r.verdict.text);
    const sem = ask('Quanto da minha renda está comprometida com parcelas?', DB(), { demo: false, tx: [], cards: [], goals: [], prefs: {} }).answer; ok(/Sem renda cadastrada/.test(sem.verdict.text) && !/%/.test(sem.verdict.text), 'sem renda não calcula percentual');
    const a = ask('Posso assumir outro financiamento de R$ 900?').answer; eq(a.verdict.level, 'bad', 'contratos atuais (R$ 2.650) + cartões + nova parcela'); ok(txt(a).includes('89,3%'), 'renda comprometida = (200 + 2.650 + 900) / 4.200'); ok(/garante/.test(a.basis.join(' ')), 'avisa que não garante aprovação');
    const q = ask('Posso assumir outro financiamento?'); ok(q.answer.ask && q.session.pending.intent === 'ct_assumir', 'pede o valor da parcela'); const c = RS.answer('900', S.fromState(incomeState(), { now: { y: 2026, m: 12, d: 19 } }), q.session, { contractsDb: DB() }); eq(c.intent, 'ct_assumir'); ok(c.answer.verdict);
  });
  T('Contratos: Consultor', 'sem contratos: não inventa nada', () => {
    const e = CT.emptyDb(); QS.filter(x => !/assumir|condições/.test(x[0])).forEach(([q]) => { const a = ask(q, e).answer; ok(!a.verdict || a.verdict.level !== 'ok' || /Não há|Nenhuma/.test(a.verdict.text), q + ' → ' + txt(a)); if (!/faltam/.test(q)) ok(/Sem contratos|não cadastrou|Nenhum contrato/i.test(txt(a)), q); });
    ok(/parcelas|futuras|compromet/i.test(ask('Quantas parcelas faltam?', e).answer.title), 'sem contratos, "parcelas que faltam" cai nos cartões');
  });
  T('Contratos: Consultor', 'somente leitura e avisos nas respostas antigas', () => {
    const db = DB(), before = JSON.stringify(db); QS.forEach(([q]) => ask(q, db)); eq(JSON.stringify(db), before);
    const a = ask('Quanto posso gastar este mês?', db).answer; ok(/Consórcios e financiamentos: R\$ 2\.650,00 por mês/.test(txt(a)) && /NÃO entram neste cálculo/.test(txt(a)));
    ok(!/Consórcios e financiamentos:/.test(txt(ask('Quanto posso gastar este mês?', CT.emptyDb()).answer)), 'sem contratos, sem aviso');
    ok(!/%\s*ao\s*(mês|ano)/.test(JSON.stringify(ask('Quanto ainda devo no financiamento?', mk(fin({ monthlyRatePct: null, annualRatePct: null })).db).answer.blocks)), 'nenhuma taxa inventada');
  });
  T('Contratos: Consultor', 'ocultar valores mascara os números das respostas', () => {
    const a = RS.answer('Quanto pago por mês em consórcios e financiamentos?', S.fromState(incomeState(), { now: { y: 2026, m: 12, d: 19 } }), {}, { contractsDb: DB(), hide: true }).answer; ok(!/R\$ \d/.test(txt(a)));
  });

  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    let fail = 0, last = '';
    results.forEach(r => { if (r.group !== last) { console.log('\n' + r.group); last = r.group; } console.log('  ' + (r.ok ? 'OK    ' : 'FALHA ') + r.name + (r.ok ? '' : '\n        ' + r.err)); if (!r.ok) fail++; });
    console.log('\n' + (results.length - fail) + ' de ' + results.length + ' testes passaram' + (fail ? ' — ' + fail + ' FALHARAM' : ''));
    process.exit(fail ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
