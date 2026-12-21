/* FINANCE OS · fi-contracts-ui.js — tela "Consórcios e Financiamentos"
   Lista, cadastro em 5 etapas, painel individual, pagamentos (sempre com confirmação), histórico e
   a seção do início. Grava só em fos_contracts*; em "fos2" só acrescenta uma despesa quando o usuário
   escolhe "Registrar também nas Movimentações" (com vínculo, sem duplicar). */
(function (root) {
  'use strict';
  const FI = root.FI, M = FI.money, CT = FI.contracts, U = CT.util;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AS = () => typeof S !== 'undefined' ? S : null;
  const hide = () => { const s = AS(); return !!(s && s.prefs && s.prefs.hide); };
  const F = c => c == null ? '—' : hide() ? 'R$ ••••' : M.format(c);
  const br = s => s ? s.split('-').reverse().join('/') : '—';
  const todayIso = () => { const t = new Date(); return U.iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  const pct = v => String(v).replace('.', ',') + '%';
  const rerender = () => { if (typeof render === 'function') render(); };
  const say = m => { if (typeof toast === 'function') toast(m); };
  const SL = { pendente: 'Pendente', paga: 'Paga', atrasada: 'Atrasada', antecipada: 'Antecipada', parcial: 'Parcialmente paga', cancelada: 'Cancelada' };
  const CL = { ativo: 'Ativo', atrasado: 'Atrasado', quitado: 'Quitado', cancelado: 'Cancelado' };
  const HL = { criacao: 'Cadastro', pagamento: 'Pagamento', pagamento_parcial: 'Pagamento parcial', antecipacao: 'Antecipação', correcao_pagamento: 'Correção de pagamento', alteracao_parcela: 'Alteração de parcela', reajuste: 'Reajuste', alteracao_vencimento: 'Alteração de vencimento', saldo_informado: 'Saldo informado', situacao: 'Situação', contemplacao: 'Contemplação', uso_credito: 'Uso do crédito', edicao: 'Edição', arquivado: 'Arquivamento', movimentacao_removida: 'Movimentação removida', cancelamento_parcela: 'Cancelamento de parcela' };

  // ---------- conversão de campos ----------
  function toC(v) { v = String(v == null ? '' : v).trim(); if (v === '') return null; let s = v.replace(/[^\d.,]/g, ''); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); if (!isFinite(n) || n < 0 || /-/.test(v)) return NaN; try { return M.toCents(n); } catch (e) { return NaN; } }
  const toP = v => { v = String(v == null ? '' : v).trim().replace(',', '.'); if (v === '') return null; const n = parseFloat(v); return isFinite(n) && n >= 0 ? n : NaN; };
  const toI = v => { v = String(v == null ? '' : v).trim(); if (v === '') return null; const n = Number(v); return Number.isInteger(n) ? n : NaN; };
  const cs = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');

  // ---------- estado ----------
  const V = { view: 'list', id: null, filter: 'ativos', all: false }; let W = null, okFn = null;
  function css() {
    if (typeof document === 'undefined' || document.getElementById('ct-css')) return;
    const s = document.createElement('style'); s.id = 'ct-css';
    s.textContent = '.ct-card{background:var(--c1);border-radius:20px;padding:14px;margin-bottom:10px;cursor:pointer;transition:transform .15s}.ct-card:active{transform:scale(.99)}.ct-card:hover{background:var(--c2)}.ct-st,.ct-b{font-style:normal;font-size:11px;font-weight:800;border-radius:99px;padding:3px 9px;background:var(--c2);white-space:nowrap}'
      + '.ct-st.ativo,.ct-b.paga,.ct-b.antecipada{color:var(--ok)}.ct-st.atrasado,.ct-b.atrasada{color:var(--bad)}.ct-st.quitado{color:var(--b)}.ct-st.cancelado,.ct-b.cancelada{color:var(--mu)}.ct-b.parcial,.ct-b.pendente{color:#e8c36a}'
      + '.ct-in{border-top:1px solid var(--ln);padding:10px 0}.ct-in summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:8px;align-items:center}.ct-in summary::-webkit-details-marker{display:none}.ct-acts{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 4px}'
      + '.ct-steps{display:flex;gap:6px;margin:6px 0 14px}.ct-steps i{flex:1;height:5px;border-radius:9px;background:var(--c2)}.ct-steps i.on{background:linear-gradient(90deg,var(--y),var(--b))}'
      + '.ct-hist{font-size:13px;padding:7px 0;border-top:1px solid var(--ln)}.ct-note{font-size:12px;color:var(--mu);margin-top:6px}.ct-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ct-k{background:var(--c2);border-radius:14px;padding:10px 12px}.ct-k span{display:block;font-size:12px;color:var(--mu)}.ct-k b{font-size:15px}'
      + '.ct-radio{display:flex;gap:10px;align-items:flex-start;margin:8px 0;font-size:14px}.ct-radio input{width:auto;margin-top:3px}.ct-btnrow{display:flex;gap:8px;margin-top:12px}.ct-btnrow .btn{margin:0}'
      + '@media(min-width:900px){#app>.ct-wide{grid-column:1/-1}}';
    document.head.appendChild(s);
  }
  const loadDb = () => { const r = CT.load(); const s = AS(); let db = r.db; if (s && s.tx) { const rr = CT.reconcile(db, new Set(s.tx.map(t => t.id))); if (rr.changed) { db = rr.db; CT.save(db); } } return db; };
  function commit(r, okMsg) { if (!r.ok) { say(r.message || 'Não foi possível concluir.'); return false; } const w = CT.save(r.db); if (!w.ok) { say(w.message); return false; } if (okMsg) say(okMsg); return true; }
  const ctxNow = () => ({ now: { iso: todayIso(), at: new Date().toISOString() } });

  // ---------- campos do cadastro ----------
  const FD = {
    purpose: { l: 'Finalidade', t: 'select', o: CT.PURPOSES, req: 1 }, purposeOther: { l: 'Descreva a finalidade (se escolheu "Outros")', t: 'text' },
    institution: { l: k => k === 'consorcio' ? 'Administradora do consórcio' : 'Banco ou instituição financeira', t: 'text', req: 1 }, name: { l: 'Nome ou identificação do contrato', t: 'text', req: 1, ph: 'Ex.: Honda Civic 2024' },
    number: { l: 'Número do contrato (opcional)', t: 'text' }, group: { l: 'Grupo (opcional)', t: 'text', k: 'consorcio' }, quota: { l: 'Cota (opcional)', t: 'text', k: 'consorcio' },
    contractedAt: { l: 'Data de contratação', t: 'date', req: 1 }, startAt: { l: 'Data de início (opcional)', t: 'date' }, endAt: { l: 'Data prevista de término (opcional)', t: 'date', k: 'financiamento' },
    originalCents: { l: 'Valor original da carta', t: 'money', k: 'consorcio' }, updatedCents: { l: 'Valor atualizado da carta (opcional)', t: 'money', k: 'consorcio' },
    assetCents: { l: 'Valor original do bem', t: 'money', k: 'financiamento' }, downCents: { l: 'Valor da entrada', t: 'money', k: 'financiamento' }, financedCents: { l: 'Valor efetivamente financiado', t: 'money', k: 'financiamento' },
    installmentCents: { l: 'Valor atual da parcela', t: 'money', req: 1 }, totalInstallments: { l: 'Quantidade total de parcelas', t: 'int', req: 1 },
    adminFeePct: { l: 'Taxa de administração (%)', t: 'pct', k: 'consorcio' }, reserveFundPct: { l: 'Fundo de reserva (%)', t: 'pct', k: 'consorcio' }, reserveFundCents: { l: 'Fundo de reserva (valor, se preferir)', t: 'money', k: 'consorcio' },
    insuranceCents: { l: 'Seguro (valor mensal, opcional)', t: 'money' }, feesCents: { l: 'Tarifas (opcional)', t: 'money', k: 'financiamento' }, otherCents: { l: 'Outros encargos (opcional)', t: 'money' },
    monthlyRatePct: { l: 'Taxa de juros mensal (%) — opcional', t: 'pct', k: 'financiamento' }, annualRatePct: { l: 'Taxa de juros anual (%) — opcional', t: 'pct', k: 'financiamento' }, cetPct: { l: 'CET (%) — opcional', t: 'pct', k: 'financiamento' },
    amort: { l: 'Sistema de amortização', t: 'select', o: CT.AMORT, k: 'financiamento' }, reportedBalanceCents: { l: 'Saldo devedor informado pela instituição (opcional)', t: 'money', k: 'financiamento' }, reportedBalanceAt: { l: 'Data desse saldo', t: 'date', k: 'financiamento' },
    cState: { l: 'Situação da contemplação', t: 'select', o: CT.CONTEMPL, k: 'consorcio' }, cDate: { l: 'Data da contemplação (se houver)', t: 'date', k: 'consorcio' }, cBid: { l: 'Valor do lance (opcional)', t: 'money', k: 'consorcio' }, cBidPct: { l: 'Percentual do lance (opcional)', t: 'pct', k: 'consorcio' }, cCredit: { l: 'Crédito disponível (opcional)', t: 'money', k: 'consorcio' }, cUsed: { l: 'Crédito utilizado (opcional)', t: 'money', k: 'consorcio' },
    firstDue: { l: 'Data do primeiro vencimento', t: 'date', req: 1 }, dueDay: { l: 'Dia de vencimento mensal (opcional; padrão: o do 1º vencimento)', t: 'int' },
    paidBefore: { l: 'Parcelas já pagas antes de cadastrar aqui', t: 'int' }, importedPaidCents: { l: 'Total já pago nessas parcelas (opcional)', t: 'money' }
  };
  const STEPS = [['Modalidade', ['purpose', 'purposeOther']], ['Informações gerais', ['institution', 'name', 'number', 'group', 'quota', 'contractedAt', 'startAt']],
    ['Dados financeiros', null], ['Parcelas e vencimentos', ['firstDue', 'dueDay', 'paidBefore', 'importedPaidCents', 'endAt']], ['Revisão', []]];
  const FIN3 = { consorcio: ['originalCents', 'updatedCents', 'installmentCents', 'totalInstallments', 'adminFeePct', 'reserveFundPct', 'reserveFundCents', 'insuranceCents', 'otherCents', 'cState', 'cDate', 'cBid', 'cBidPct', 'cCredit', 'cUsed'], financiamento: ['assetCents', 'downCents', 'financedCents', 'monthlyRatePct', 'annualRatePct', 'cetPct', 'amort', 'installmentCents', 'totalInstallments', 'insuranceCents', 'feesCents', 'otherCents', 'reportedBalanceCents', 'reportedBalanceAt'] };
  const stepList = () => W.edit ? [0, 1, 2, 4] : [0, 1, 2, 3, 4];
  const fieldsOf = n => n === 2 ? FIN3[W.kind] : STEPS[n][1];
  const visible = k => !FD[k].k || FD[k].k === W.kind;

  function field(k) {
    const f = FD[k], v = W.data[k] == null ? '' : W.data[k], lab = typeof f.l === 'function' ? f.l(W.kind) : f.l, id = 'data-w="' + k + '" id="w_' + k + '"';
    let inp;
    if (f.t === 'select') inp = '<select ' + id + '>' + (k === 'purpose' || k === 'cState' ? '' : '<option value="">—</option>') + f.o.map(o => '<option value="' + o[0] + '"' + (String(v || (k === 'cState' ? 'nao_contemplado' : '')) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
    else inp = '<input ' + id + ' type="' + (f.t === 'date' ? 'date' : 'text') + '" ' + (f.t === 'money' || f.t === 'pct' ? 'inputmode="decimal"' : f.t === 'int' ? 'inputmode="numeric"' : '') + ' value="' + esc(v) + '" placeholder="' + esc(f.ph || '') + '" maxlength="80">';
    return '<label>' + esc(lab) + (f.req ? ' *' : '') + '</label>' + inp;
  }
  function collect() { if (!W || typeof document === 'undefined' || !document.querySelectorAll) return; Array.prototype.forEach.call(document.querySelectorAll('[data-w]'), el => { W.data[el.getAttribute('data-w')] = el.value; }); }
  function stepErrors(n) {
    const e = [];
    (fieldsOf(n) || []).filter(visible).forEach(k => {
      const f = FD[k], v = String(W.data[k] == null ? '' : W.data[k]).trim(), lab = typeof f.l === 'function' ? f.l(W.kind) : f.l;
      if (f.req && v === '') e.push('Preencha: ' + lab + '.');
      else if (v !== '' && ((f.t === 'money' && Number.isNaN(toC(v))) || (f.t === 'pct' && Number.isNaN(toP(v))) || (f.t === 'int' && Number.isNaN(toI(v))))) e.push('Valor inválido em: ' + lab + '.');
      else if (v !== '' && f.t === 'date' && !U.validDate(v)) e.push('Data inválida em: ' + lab + '.');
    });
    return e;
  }
  function buildInput() {
    const d = W.data, o = { kind: W.kind }, t = k => { const v = String(d[k] == null ? '' : d[k]).trim(); return v === '' ? null : v; };
    ['name', 'institution', 'number', 'group', 'quota', 'purpose', 'purposeOther', 'amort'].forEach(k => { o[k] = t(k); });
    ['contractedAt', 'startAt', 'endAt', 'firstDue', 'reportedBalanceAt'].forEach(k => { o[k] = t(k); });
    ['originalCents', 'updatedCents', 'assetCents', 'downCents', 'financedCents', 'installmentCents', 'reserveFundCents', 'insuranceCents', 'feesCents', 'otherCents', 'reportedBalanceCents', 'importedPaidCents'].forEach(k => { o[k] = toC(d[k]); });
    ['adminFeePct', 'reserveFundPct', 'monthlyRatePct', 'annualRatePct', 'cetPct'].forEach(k => { o[k] = toP(d[k]); });
    o.totalInstallments = toI(d.totalInstallments); o.dueDay = toI(d.dueDay); o.paidBefore = toI(d.paidBefore) == null ? 0 : toI(d.paidBefore);
    if (W.kind === 'consorcio') o.contemplation = { state: d.cState || 'nao_contemplado', date: t('cDate'), bidCents: toC(d.cBid), bidPct: toP(d.cBidPct), creditAvailableCents: toC(d.cCredit), creditUsedCents: toC(d.cUsed) };
    return o;
  }
  const prefill = c => {
    const d = {}; ['name', 'institution', 'number', 'group', 'quota', 'purpose', 'purposeOther', 'contractedAt', 'startAt', 'endAt', 'amort', 'reportedBalanceAt', 'dueDay', 'totalInstallments'].forEach(k => { d[k] = c[k] == null ? '' : c[k]; });
    ['originalCents', 'updatedCents', 'assetCents', 'downCents', 'financedCents', 'installmentCents', 'reserveFundCents', 'insuranceCents', 'feesCents', 'otherCents', 'reportedBalanceCents', 'importedPaidCents'].forEach(k => { d[k] = cs(c[k]); });
    ['adminFeePct', 'reserveFundPct', 'monthlyRatePct', 'annualRatePct', 'cetPct'].forEach(k => { d[k] = c[k] == null ? '' : String(c[k]).replace('.', ','); });
    if (c.contemplation) { const t = c.contemplation; d.cState = t.state; d.cDate = t.date || ''; d.cBid = cs(t.bidCents); d.cBidPct = t.bidPct == null ? '' : String(t.bidPct).replace('.', ','); d.cCredit = cs(t.creditAvailableCents); d.cUsed = cs(t.creditUsedCents); }
    return d;
  };

  // ---------- views ----------
  function view(S0) {
    css(); const db = loadDb();
    if (V.view === 'wizard' && W) return wizardView();
    if (V.view === 'detail' && V.id && db.contracts.some(c => c.id === V.id)) return detailView(db, V.id);
    V.view = 'list'; return listView(db);
  }
  function listView(db) {
    const today = todayIso(), pf = CT.portfolio(db, today);
    const shown = db.contracts.filter(c => V.filter === 'ativos' ? !c.archived && c.status === 'ativo' : V.filter === 'arquivados' ? c.archived : !c.archived && c.status !== 'ativo');
    let h = '<div class="tiles ct-wide"><div class="tile"><span class="mu sm">Em andamento</span><b>' + pf.consorcios + ' consórcio(s) · ' + pf.financiamentos + ' financ.</b></div><div class="tile"><span class="mu sm">Parcelas por mês</span><b>' + F(pf.monthlyCents) + '</b></div><div class="tile"><span class="mu sm">Atrasadas</span><b class="' + (pf.overdueCount ? 't-bad' : 't-ok') + '">' + pf.overdueCount + (pf.overdueCount ? ' · ' + F(pf.overdueCents) : '') + '</b></div><div class="tile"><span class="mu sm">Faltam pagar (nominal)</span><b>' + F(pf.futureCents) + '</b></div></div>';
    h += '<div class="box ct-wide"><div class="row" style="align-items:center"><h3>Consórcios e Financiamentos</h3><button class="btn s" onclick="FI.ctui.newContract()">Novo contrato</button></div>'
      + '<div class="seg" style="margin-top:10px">' + [['ativos', 'Em andamento'], ['encerrados', 'Quitados/cancelados'], ['arquivados', 'Arquivados']].map(x => '<button class="' + (V.filter === x[0] ? 'on' : '') + '" onclick="FI.ctui.filter(\'' + x[0] + '\')">' + x[1] + '</button>').join('') + '</div>';
    if (!db.contracts.length) h += '<p class="mu sm">Você ainda não cadastrou contratos. Toque em "Novo contrato" para registrar um consórcio ou financiamento. Eu só guardo o que você informar: nada é inventado.</p>';
    else if (!shown.length) h += '<p class="mu sm">Nenhum contrato nesta aba.</p>';
    h += shown.map(c => { const s = CT.summary(db, c.id, today); return card(s); }).join('') + '</div>';
    return h;
  }
  function card(s) {
    const c = s.contract, nx = s.next;
    return '<div class="ct-card" onclick="FI.ctui.open(\'' + esc(c.id) + '\')"><div class="row" style="align-items:center;padding-top:0"><b>' + esc(c.name) + '</b><span class="ct-st ' + s.status + '">' + CL[s.status] + (s.contemplated ? ' · contemplado' : '') + '</span></div><div class="mu sm">' + CT.KINDS[c.kind] + ' · ' + esc(c.purpose === 'outros' && c.purposeOther ? c.purposeOther : CT.PLABEL[c.purpose]) + ' · ' + esc(c.institution) + '</div>'
      + '<div class="prog" style="height:8px"><span style="width:' + Math.min(100, s.pctPaid) + '%"></span></div><div class="row sm" style="padding:0"><span>' + s.paidCount + ' de ' + s.totalInstallments + ' parcelas · ' + pct(s.pctPaid) + '</span><span>' + F(c.installmentCents) + '/mês</span></div>'
      + '<div class="mu sm">' + (nx ? 'Próximo vencimento: ' + br(nx.inst.dueDate) + (nx.overdue ? ' (atrasada)' : '') : 'Sem parcelas em aberto') + '</div></div>';
  }
  function kvs(rows) { return '<div class="ct-grid">' + rows.map(r => '<div class="ct-k"><span>' + esc(r[0]) + '</span><b>' + r[1] + '</b></div>').join('') + '</div>'; }
  function detailView(db, id) {
    const today = todayIso(), s = CT.summary(db, id, today), c = s.contract, tp = c.purpose === 'outros' && c.purposeOther ? c.purposeOther : CT.PLABEL[c.purpose];
    let h = '<div class="box ct-wide"><button class="x sm" onclick="FI.ctui.back()">‹ Voltar</button><div class="row" style="align-items:center"><h3>' + esc(c.name) + '</h3><span class="ct-st ' + s.status + '">' + CL[s.status] + (s.contemplated ? ' · contemplado' : '') + (c.archived ? ' · arquivado' : '') + '</span></div>'
      + '<div class="mu sm">' + CT.KINDS[c.kind] + ' · ' + esc(tp) + ' · ' + esc(c.institution) + (c.number ? ' · nº ' + esc(c.number) : '') + (c.group ? ' · grupo ' + esc(c.group) : '') + (c.quota ? ' · cota ' + esc(c.quota) : '') + '</div>'
      + '<div class="ct-acts"><button class="btn s ghost" onclick="FI.ctui.edit(\'' + id + '\')">Editar</button><button class="btn s ghost" onclick="FI.ctui.archive(\'' + id + '\')">' + (c.archived ? 'Restaurar' : 'Arquivar') + '</button><button class="btn s ghost" onclick="FI.ctui.askDelete(\'' + id + '\')">Excluir</button></div></div>';
    h += '<div class="box"><h3>Progresso das parcelas</h3><div class="prog" style="height:14px"><span style="width:' + Math.min(100, s.pctPaid) + '%"></span></div><div class="row sm"><span>' + s.paidCount + ' de ' + s.totalInstallments + ' parcelas pagas</span><b>' + pct(s.pctPaid) + '</b></div><div class="ct-note">Mede só as parcelas pagas (pagas ÷ total). Não é a amortização real da dívida.</div></div>';
    h += '<div class="box"><h3>Resumo</h3>' + kvs([['Valor da parcela atual', F(c.installmentCents)], ['Parcelas restantes', s.remainingCount], ['Total pago (registrado)', F(s.totalPaidCents) + (s.importedUnknown ? ' *' : '')], ['Próximo vencimento', s.next ? br(s.next.inst.dueDate) + (s.next.overdue ? ' (atrasada)' : '') : '—']]) + (s.importedUnknown ? '<div class="ct-note">* ' + s.importedCount + ' parcela(s) foram pagas antes do cadastro e o valor delas não foi informado: o total real pode ser maior.</div>' : '') + '</div>';
    if (c.kind === 'consorcio') {
      const t = c.contemplation;
      h += '<div class="box"><div class="row" style="align-items:center"><h3>Consórcio</h3><button class="btn s ghost" onclick="FI.ctui.contemplationForm(\'' + id + '\')">Atualizar contemplação</button></div>' + kvs([['Valor original da carta', F(c.originalCents)], ['Carta atualizada', F(c.updatedCents)], ['Taxa de administração', c.adminFeePct != null ? pct(c.adminFeePct) : '—'], ['Fundo de reserva', c.reserveFundPct != null ? pct(c.reserveFundPct) : F(c.reserveFundCents)], ['Contemplação', CT.CLABEL[t.state] + (t.date ? ' em ' + br(t.date) : '')], ['Lance', t.bidCents != null ? F(t.bidCents) + (t.bidPct != null ? ' (' + pct(t.bidPct) + ')' : '') : '—'], ['Crédito disponível', F(t.creditAvailableCents)], ['Crédito restante', s.creditRemainingCents != null ? F(s.creditRemainingCents) : '—']]) + '<div class="ct-note">Taxa de administração não é juro de financiamento. Não calculo saldo devedor oficial de consórcio.</div></div>';
    } else {
      h += '<div class="box"><div class="row" style="align-items:center"><h3>Financiamento</h3><button class="btn s ghost" onclick="FI.ctui.balanceForm(\'' + id + '\')">Atualizar saldo informado</button></div>' + kvs([['Valor do bem', F(c.assetCents)], ['Entrada', F(c.downCents)], ['Valor financiado', F(c.financedCents)], ['Total previsto das parcelas restantes (nominal)', F(s.futureKnownCents)], ['Total efetivamente pago', F(s.totalPaidCents)], ['Saldo devedor informado pela instituição', c.reportedBalanceCents != null ? F(c.reportedBalanceCents) + '<div class="mu sm">em ' + br(c.reportedBalanceAt) + '</div>' : 'não informado'], ['Estimativa do sistema (NÃO oficial)', s.estimate && s.estimate.cents != null ? '≈ ' + F(s.estimate.cents) : 'indisponível']])
        + '<div class="ct-note">' + (s.estimate && s.estimate.cents != null ? 'A estimativa usa valor financiado, taxa, sistema ' + (c.amort === 'price' ? 'Price' : 'SAC') + ' e parcelas pagas; ignora seguros, tarifas, reajustes e atrasos. O saldo oficial é o da instituição.' : 'Para estimar o saldo faltam: ' + (s.estimate ? s.estimate.missing.join(', ') : '—') + '. Nunca mostro estimativa como se fosse o saldo do banco.') + '</div></div>';
    }
    h += '<div class="box ct-wide"><div class="row" style="align-items:center"><h3>Parcelas</h3><span><button class="btn s ghost" onclick="FI.ctui.adjustForm(\'' + id + '\')">Registrar reajuste</button></span></div><div class="ct-note">Parcelas futuras usam o valor atual como projeção nominal; reajustes podem mudar isso.</div>';
    const open = s.views.filter(v => v.inst.status !== 'paga' && v.inst.status !== 'cancelada'), done = s.views.filter(v => v.inst.status === 'paga' || v.inst.status === 'cancelada');
    const list = V.all ? s.views : done.slice(-3).concat(open.slice(0, 12));
    h += list.map(v => instRow(v, c)).join('') + (s.views.length > list.length || V.all ? '<button class="x sm" onclick="FI.ctui.toggleAll()">' + (V.all ? 'Mostrar menos' : 'Mostrar todas as ' + s.views.length + ' parcelas') + '</button>' : '') + '</div>';
    h += '<div class="box"><h3>Situação do contrato</h3><div class="ct-acts">' + (c.status === 'ativo' ? '<button class="btn s ghost" onclick="FI.ctui.statusForm(\'' + id + '\',\'quitado\')">Marcar como quitado</button><button class="btn s ghost" onclick="FI.ctui.statusForm(\'' + id + '\',\'cancelado\')">Marcar como cancelado</button>' : '<button class="btn s ghost" onclick="FI.ctui.statusForm(\'' + id + '\',\'ativo\')">Reativar</button>') + '</div>' + (c.status === 'ativo' && s.remainingCount === 0 ? '<div class="ct-note">Todas as parcelas estão pagas: você pode marcar como quitado.</div>' : '') + '</div>';
    const hs = db.history.filter(x => x.contractId === id).slice().reverse().slice(0, 40);
    h += '<div class="box ct-wide"><h3>Histórico</h3>' + hs.map(x => '<div class="ct-hist"><b>' + HL[x.type] + '</b> · ' + br(x.date) + '<div class="mu">' + esc(hideTxt(x.desc)) + '</div></div>').join('') + '</div>';
    return h;
  }
  const hideTxt = t => hide() ? String(t).replace(/R\$\s*[\d.]+,\d{2}/g, 'R$ ••••') : t;
  function instRow(v, c) {
    const i = v.inst, N = c.totalInstallments, open = i.status !== 'paga' && i.status !== 'cancelada';
    let h = '<details class="ct-in"><summary><span>' + i.n + '/' + N + ' · ' + br(i.dueDate) + (i.projected ? ' <span class="mu sm">(projeção)</span>' : '') + '</span><span><b>' + (i.expectedCents != null ? F(i.expectedCents) : (i.payments.some(p => p.imported) ? 'paga antes' : '—')) + '</b> <em class="ct-b ' + v.status + '">' + SL[v.status] + (v.partial && v.status === 'atrasada' ? ' (parcial)' : '') + '</em></span></summary>';
    h += '<div class="sm mu">Pago: ' + F(v.paidCents) + (open && i.expectedCents != null ? ' · falta ' + F(v.remainingCents) : '') + (i.notes ? ' · ' + esc(i.notes) : '') + '</div>';
    h += i.payments.filter(p => !p.imported).map(p => '<div class="row sm"><span>' + br(p.date) + ' · ' + F(p.cents) + (p.txId ? ' · <span class="mu">nas Movimentações</span>' : p.lostLink ? ' · <span class="mu">despesa vinculada removida</span>' : '') + '</span><span><button class="x sm" onclick="FI.ctui.correctForm(\'' + i.id + '\',\'' + p.id + '\')">Corrigir</button><button class="x sm" onclick="FI.ctui.removeForm(\'' + i.id + '\',\'' + p.id + '\')">Remover</button></span></div>').join('');
    h += '<div class="ct-acts">' + (open ? '<button class="btn s" onclick="FI.ctui.payForm(\'' + i.id + '\')">Registrar pagamento</button><button class="btn s ghost" onclick="FI.ctui.dueForm(\'' + i.id + '\')">Alterar vencimento</button>' : '') + '<button class="btn s ghost" onclick="FI.ctui.instForm(\'' + i.id + '\')">Editar parcela</button>' + (i.status !== 'cancelada' && !i.payments.length ? '<button class="btn s ghost" onclick="FI.ctui.cancelInst(\'' + i.id + '\')">Cancelar parcela</button>' : '') + '</div></details>';
    return h;
  }
  function wizardView() {
    const sl = stepList(), idx = sl.indexOf(W.step), n = W.step, title = STEPS[n][0];
    let h = '<div class="box ct-wide"><button class="x sm" onclick="FI.ctui.cancelWizard()">‹ Cancelar</button><h3>' + (W.edit ? 'Editar contrato' : 'Novo contrato') + ' · ' + title + '</h3><div class="mu sm">Etapa ' + (idx + 1) + ' de ' + sl.length + '</div><div class="ct-steps">' + sl.map((s, i) => '<i class="' + (i <= idx ? 'on' : '') + '"></i>').join('') + '</div>';
    if (n === 0) h += '<label>Modalidade</label><div class="seg">' + [['consorcio', 'Consórcio'], ['financiamento', 'Financiamento']].map(x => '<button class="' + (W.kind === x[0] ? 'on' : '') + '" ' + (W.edit ? 'disabled' : 'onclick="FI.ctui.pickKind(\'' + x[0] + '\')"') + '>' + x[1] + '</button>').join('') + '</div>';
    if (n === 4) h += review();
    else if (n === 0 && !W.kind) h += '<p class="mu sm">Escolha a modalidade para continuar.</p>';
    else (fieldsOf(n) || []).filter(visible).forEach(k => { h += field(k); });
    if (n === 3) h += '<div class="ct-note">As parcelas já pagas ficam marcadas como pagas, sem valor, a menos que você informe o total. O sistema monta o cronograma a partir do 1º vencimento; depois você pode ajustar cada parcela.</div>';
    h += '<div class="err" id="w_err">' + (W.err ? esc(W.err).replace(/\n/g, '<br>') : '') + '</div><div class="ct-btnrow">' + (idx > 0 ? '<button class="btn ghost" onclick="FI.ctui.prev()">Voltar</button>' : '') + (n === 4 ? '<button class="btn" onclick="FI.ctui.save()">' + (W.edit ? 'Salvar alterações' : 'Confirmar e cadastrar') + '</button>' : '<button class="btn" onclick="FI.ctui.next()">Avançar</button>') + '</div></div>';
    return h;
  }
  function review() {
    const o = buildInput(), rows = [['Modalidade', CT.KINDS[o.kind]], ['Finalidade', CT.PLABEL[o.purpose] || '—'], [o.kind === 'consorcio' ? 'Administradora' : 'Instituição', o.institution], ['Contrato', o.name], ['Contratação', br(o.contractedAt)], ['Valor da parcela', F(o.installmentCents)], ['Total de parcelas', o.totalInstallments]];
    if (!W.edit) rows.push(['1º vencimento', br(o.firstDue)], ['Já pagas antes do cadastro', o.paidBefore]);
    if (o.kind === 'consorcio') rows.push(['Valor da carta', o.originalCents != null ? F(o.originalCents) : 'não informado'], ['Contemplação', CT.CLABEL[o.contemplation.state]]);
    else rows.push(['Valor financiado', o.financedCents != null ? F(o.financedCents) : 'não informado'], ['Taxa de juros', o.monthlyRatePct != null ? pct(o.monthlyRatePct) + ' ao mês' : o.annualRatePct != null ? pct(o.annualRatePct) + ' ao ano' : 'não informada'], ['Saldo informado pelo banco', o.reportedBalanceCents != null ? F(o.reportedBalanceCents) : 'não informado']);
    const w = CT.warnings(o);
    return '<div class="ct-grid">' + rows.map(r => '<div class="ct-k"><span>' + esc(r[0]) + '</span><b>' + esc(r[1] == null ? '—' : r[1]) + '</b></div>').join('') + '</div>' + w.map(x => '<div class="fi-warn" style="background:var(--c2);border-radius:12px;padding:10px;margin:8px 0;font-size:13px">' + esc(x) + '</div>').join('') + '<div class="ct-note">Nada além do que você informou será gravado. Campos vazios ficam vazios.</div>';
  }

  // ---------- ações da lista e do cadastro ----------
  const api = {};
  api.filter = f => { V.filter = f; rerender(); };
  api.open = id => { V.view = 'detail'; V.id = id; V.all = false; rerender(); if (typeof scrollTo === 'function') scrollTo(0, 0); };
  api.back = () => { V.view = 'list'; V.id = null; rerender(); };
  api.toggleAll = () => { V.all = !V.all; rerender(); };
  api.newContract = () => { W = { step: 0, kind: null, data: { purpose: 'carro' }, edit: null, err: '' }; V.view = 'wizard'; rerender(); };
  api.edit = id => { const c = loadDb().contracts.find(x => x.id === id); if (!c) return; W = { step: 0, kind: c.kind, data: prefill(c), edit: id, err: '' }; V.view = 'wizard'; rerender(); };
  api.cancelWizard = () => { W = null; V.view = V.id ? 'detail' : 'list'; rerender(); };
  api.pickKind = k => { collect(); W.kind = k; W.err = ''; rerender(); };
  api.next = () => { collect(); if (!W.kind) { W.err = 'Escolha a modalidade.'; return rerender(); } const e = stepErrors(W.step); if (e.length) { W.err = e.join('\n'); return rerender(); } W.err = ''; const sl = stepList(); W.step = sl[sl.indexOf(W.step) + 1]; rerender(); if (typeof scrollTo === 'function') scrollTo(0, 0); };
  api.prev = () => { collect(); W.err = ''; const sl = stepList(); W.step = sl[Math.max(0, sl.indexOf(W.step) - 1)]; rerender(); };
  api.save = () => {
    const o = buildInput(), ctx = ctxNow(), db = loadDb();
    if (o.contemplation && o.contemplation.creditUsedCents != null && o.contemplation.creditAvailableCents != null && o.contemplation.creditUsedCents > o.contemplation.creditAvailableCents) { W.err = 'O crédito utilizado não pode passar do crédito disponível.'; return rerender(); }
    if (W.edit) {
      const patch = Object.assign({}, o); delete patch.firstDue; delete patch.paidBefore; delete patch.kind; const cont = patch.contemplation; delete patch.contemplation;
      let r = CT.updateContract(db, W.edit, patch, ctx); if (!r.ok) { W.err = r.message; return rerender(); }
      let db2 = r.db; if (cont) { const r2 = CT.setContemplation(db2, W.edit, cont, ctx); if (!r2.ok) { W.err = r2.message; return rerender(); } db2 = r2.db; }
      if (commit({ ok: true, db: db2 }, 'Contrato atualizado')) { V.view = 'detail'; V.id = W.edit; W = null; rerender(); } return;
    }
    const r = CT.createContract(db, o, ctx); if (!r.ok) { W.err = (r.errors || [{ msg: r.message }]).map(x => x.msg).join('\n'); return rerender(); }
    if (commit(r, 'Contrato cadastrado')) { V.view = 'detail'; V.id = r.id; W = null; rerender(); }
  };
  api.archive = id => { const c = loadDb().contracts.find(x => x.id === id); if (!c) return; if (commit(CT.setArchived(loadDb(), id, !c.archived, ctxNow()), c.archived ? 'Contrato restaurado' : 'Contrato arquivado')) { if (!c.archived) { V.view = 'list'; V.id = null; } rerender(); } };

  // ---------- janelas de confirmação ----------
  function modal(title, body, label, fn) {
    okFn = fn; const el = document.getElementById('sheet'); if (!el) return;
    el.innerHTML = '<div class="sheet" onclick="if(event.target===this)closeSheet()"><div><h3>' + title + '</h3>' + body + '<div class="err" id="m_err"></div><div class="ct-btnrow"><button class="btn ghost" onclick="closeSheet()">Cancelar</button><button class="btn" onclick="FI.ctui._ok()">' + label + '</button></div></div></div>';
  }
  const gv = id => { const e = document.getElementById(id); return e ? e.value : ''; }, gc = id => { const e = document.getElementById(id); return !!(e && e.checked); };
  api._ok = () => { const r = okFn && okFn(); const e = document.getElementById('m_err'); if (typeof r === 'string') { if (e) e.textContent = r; return; } if (typeof closeSheet === 'function') closeSheet(); rerender(); };
  const find = (db, iid) => { const i = db.installments.find(x => x.id === iid); return i ? { i, c: db.contracts.find(x => x.id === i.contractId) } : null; };
  const inp = (id, l, v, t, ph) => '<label>' + l + '</label><input id="' + id + '" ' + (t === 'date' ? 'type="date"' : 'inputmode="' + (t === 'int' ? 'numeric' : 'decimal') + '"') + ' value="' + esc(v == null ? '' : v) + '" placeholder="' + esc(ph || '') + '">';
  api.payForm = iid => {
    const db = loadDb(), f = find(db, iid); if (!f) return; const v = CT.instView(f.i, todayIso()), rem = v.remainingCents;
    modal('Registrar pagamento · parcela ' + f.i.n + '/' + f.c.totalInstallments, '<div class="sm mu">' + esc(f.c.name) + ' · vence em ' + br(f.i.dueDate) + (f.i.expectedCents != null ? ' · falta ' + F(rem) : '') + '</div>' + inp('p_v', 'Valor pago (R$)', cs(rem || null), 'money') + inp('p_d', 'Data do pagamento', todayIso(), 'date')
      + '<div class="ct-radio"><input type="radio" name="p_tx" id="p_tx0" checked><label for="p_tx0" style="margin:0">Registrar somente no histórico do contrato</label></div><div class="ct-radio"><input type="radio" name="p_tx" id="p_tx1"><label for="p_tx1" style="margin:0">Registrar também como despesa nas Movimentações <span class="mu">(se você já lançou essa despesa manualmente, escolha a opção acima para não duplicar)</span></label></div><div class="ct-note" id="p_pre"></div><div class="ct-note">O pagamento só é registrado depois que você tocar em Confirmar.</div>', 'Confirmar pagamento', () => {
        const cents = toC(gv('p_v')), date = gv('p_d'); if (cents == null || Number.isNaN(cents)) return 'Informe o valor pago.';
        const r = CT.registerPayment(loadDb(), iid, { cents, date }, ctxNow()); if (!r.ok) return r.message;
        let db2 = r.db;
        if (gc('p_tx1')) { const tx = addTx(f.i, f.c, cents, date); if (tx) { const l = CT.linkTx(db2, iid, r.paymentId, tx.id); if (l.ok) db2 = l.db; } }
        if (!commit({ ok: true, db: db2 })) return 'Não foi possível salvar.'; say(r.type === 'pagamento_parcial' ? 'Pagamento parcial registrado' : r.type === 'antecipacao' ? 'Pagamento antecipado registrado' : 'Pagamento registrado'); return true;
      });
  };
  function addTx(i, c, cents, date) {
    const s = AS(); if (!s || !Array.isArray(s.tx) || typeof uid !== 'function') return null;
    const tx = { id: uid(), t: 'out', d: 'Parcela ' + i.n + '/' + c.totalInstallments + ' · ' + c.name, v: cents / 100, c: c.kind === 'consorcio' ? 'Consórcios' : 'Financiamentos', date, ctId: c.id, instId: i.id, src: 'contract' };
    s.tx.push(tx); if (typeof save === 'function') save(); return tx;
  }
  api.correctForm = (iid, pid) => {
    const db = loadDb(), f = find(db, iid), p = f && f.i.payments.find(x => x.id === pid); if (!p) return;
    modal('Corrigir pagamento', inp('c_v', 'Valor pago (R$)', cs(p.cents), 'money') + inp('c_d', 'Data do pagamento', p.date, 'date') + (p.txId ? '<div class="ct-note">A despesa vinculada nas Movimentações também será atualizada.</div>' : ''), 'Salvar correção', () => {
      const cents = toC(gv('c_v')), date = gv('c_d'); if (cents == null || Number.isNaN(cents)) return 'Informe o valor.';
      const r = CT.correctPayment(loadDb(), iid, pid, { cents, date }, ctxNow()); if (!r.ok) return r.message;
      const s = AS(); if (r.txId && s) { const t = s.tx.find(x => x.id === r.txId); if (t) { t.v = cents / 100; t.date = date; if (typeof save === 'function') save(); } }
      commit(r, 'Pagamento corrigido'); return true;
    });
  };
  api.removeForm = (iid, pid) => {
    const db = loadDb(), f = find(db, iid), p = f && f.i.payments.find(x => x.id === pid); if (!p) return;
    modal('Remover pagamento', '<p class="sm">Remover o pagamento de ' + F(p.cents) + ' de ' + br(p.date) + '? A parcela volta a ficar em aberto.</p>' + (p.txId ? '<div class="ct-radio"><input type="checkbox" id="r_tx" checked><label for="r_tx" style="margin:0">Remover também a despesa vinculada nas Movimentações</label></div>' : ''), 'Remover', () => {
      const r = CT.removePayment(loadDb(), iid, pid, ctxNow()); if (!r.ok) return r.message;
      const s = AS(); if (r.txId && s && gc('r_tx')) { s.tx = s.tx.filter(t => t.id !== r.txId); if (typeof save === 'function') save(); }
      commit(r, 'Pagamento removido'); return true;
    });
  };
  api.dueForm = iid => { const f = find(loadDb(), iid); if (!f) return; modal('Alterar vencimento · parcela ' + f.i.n, inp('d_d', 'Novo vencimento', f.i.dueDate, 'date'), 'Salvar', () => { const r = CT.changeDueDate(loadDb(), iid, gv('d_d'), ctxNow()); if (!r.ok) return r.message; commit(r, 'Vencimento alterado'); return true; }); };
  api.instForm = iid => { const f = find(loadDb(), iid); if (!f) return; modal('Editar parcela ' + f.i.n, inp('i_v', 'Valor previsto (R$)', cs(f.i.expectedCents), 'money') + '<label>Observações</label><input id="i_n" maxlength="300" value="' + esc(f.i.notes) + '">', 'Salvar', () => { const v = toC(gv('i_v')); if (Number.isNaN(v)) return 'Valor inválido.'; const r = CT.editInstallment(loadDb(), iid, { expectedCents: v, notes: gv('i_n') }, ctxNow()); if (!r.ok) return r.message; commit(r, 'Parcela atualizada'); return true; }); };
  api.cancelInst = iid => { const f = find(loadDb(), iid); if (!f) return; modal('Cancelar parcela ' + f.i.n, '<p class="sm">A parcela deixa de contar como pendente. Isso fica registrado no histórico.</p>', 'Cancelar parcela', () => { const r = CT.cancelInstallment(loadDb(), iid, ctxNow()); if (!r.ok) return r.message; commit(r, 'Parcela cancelada'); return true; }); };
  api.adjustForm = id => { const c = loadDb().contracts.find(x => x.id === id); if (!c) return; modal('Registrar reajuste', '<p class="sm">Novo valor para as parcelas em aberto, a partir da próxima. Parcelas já pagas não mudam.</p>' + inp('a_v', 'Novo valor da parcela (R$)', cs(c.installmentCents), 'money'), 'Confirmar reajuste', () => { const v = toC(gv('a_v')); if (v == null || Number.isNaN(v)) return 'Informe o novo valor.'; const r = CT.adjustValue(loadDb(), id, { cents: v }, ctxNow()); if (!r.ok) return r.message; commit(r, 'Reajuste registrado'); return true; }); };
  api.balanceForm = id => { const c = loadDb().contracts.find(x => x.id === id); if (!c) return; modal('Saldo devedor informado', '<p class="sm">Informe o saldo que a instituição mostrou. É esse valor, e não uma estimativa, que o app trata como oficial.</p>' + inp('b_v', 'Saldo devedor (R$)', cs(c.reportedBalanceCents), 'money') + inp('b_d', 'Data do saldo', todayIso(), 'date'), 'Salvar saldo', () => { const v = toC(gv('b_v')); if (v == null || Number.isNaN(v)) return 'Informe o saldo.'; const r = CT.setReportedBalance(loadDb(), id, { cents: v, date: gv('b_d') }, ctxNow()); if (!r.ok) return r.message; commit(r, 'Saldo atualizado'); return true; }); };
  api.contemplationForm = id => {
    const c = loadDb().contracts.find(x => x.id === id); if (!c) return; const t = c.contemplation;
    modal('Atualizar contemplação', '<label>Situação</label><select id="t_s">' + CT.CONTEMPL.map(o => '<option value="' + o[0] + '"' + (t.state === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>' + inp('t_d', 'Data da contemplação', t.date || '', 'date') + inp('t_b', 'Valor do lance (R$)', cs(t.bidCents), 'money') + inp('t_p', 'Percentual do lance (%)', t.bidPct == null ? '' : String(t.bidPct).replace('.', ','), 'money') + inp('t_a', 'Crédito disponível (R$)', cs(t.creditAvailableCents), 'money') + inp('t_u', 'Crédito utilizado (R$)', cs(t.creditUsedCents), 'money'), 'Salvar', () => {
      const patch = { state: gv('t_s'), date: gv('t_d') || null, bidCents: toC(gv('t_b')), bidPct: toP(gv('t_p')), creditAvailableCents: toC(gv('t_a')), creditUsedCents: toC(gv('t_u')) };
      if ([patch.bidCents, patch.bidPct, patch.creditAvailableCents, patch.creditUsedCents].some(x => Number.isNaN(x))) return 'Há um valor inválido.';
      let r = CT.setContemplation(loadDb(), id, patch, ctxNow()); if (!r.ok) return r.message;
      if (patch.state === 'quitado' || patch.state === 'cancelado') { const r2 = CT.setStatus(r.db, id, patch.state, Object.assign(ctxNow(), { force: patch.state === 'quitado' })); if (!r2.ok) return r2.message; r = r2; }
      commit(r, 'Contemplação atualizada'); return true;
    });
  };
  api.statusForm = (id, st) => {
    const db = loadDb(), s = CT.summary(db, id, todayIso()), open = s.remainingCount;
    modal(st === 'quitado' ? 'Marcar como quitado' : st === 'cancelado' ? 'Marcar como cancelado' : 'Reativar contrato', '<p class="sm">' + (st === 'quitado' && open ? 'Ainda há ' + open + ' parcela(s) em aberto. Se confirmar, elas serão canceladas (quitação antecipada) e isso ficará no histórico.' : st === 'ativo' ? 'O contrato volta para "em andamento".' : 'Isso fica registrado no histórico.') + '</p>', 'Confirmar', () => { const r = CT.setStatus(loadDb(), id, st, Object.assign(ctxNow(), { force: true })); if (!r.ok) return r.message; commit(r, 'Situação atualizada'); return true; });
  };
  api.askDelete = id => {
    const db = loadDb(), c = db.contracts.find(x => x.id === id); if (!c) return; const n = CT.linkedTxIds(db, id).length;
    modal('Excluir contrato', '<p class="sm">Excluir "' + esc(c.name) + '" apaga o contrato, as parcelas e o histórico dele. Isso não pode ser desfeito. Considere arquivar.</p>' + (n ? '<div class="ct-radio"><input type="checkbox" id="x_tx"><label for="x_tx" style="margin:0">Remover também as ' + n + ' despesa(s) vinculada(s) nas Movimentações (por padrão elas ficam, pois foram pagamentos reais)</label></div>' : ''), 'Excluir definitivamente', () => {
      const r = CT.deleteContract(loadDb(), id); if (!r.ok) return r.message; const s = AS();
      if (n && gc('x_tx') && s) { const set = new Set(r.linkedTxIds); s.tx = s.tx.filter(t => !set.has(t.id)); if (typeof save === 'function') save(); }
      if (commit(r, 'Contrato excluído')) { V.view = 'list'; V.id = null; } return true;
    });
  };

  // ---------- início, notificações ----------
  function dashboard() {
    css(); let db; try { db = loadDb(); } catch (e) { return ''; }
    const today = todayIso(), pf = CT.portfolio(db, today);
    const head = '<div class="row" style="align-items:center"><h3>Meus compromissos financeiros</h3><button class="x sm" onclick="go(\'ct\')">Ver contratos</button></div>';
    if (!pf.items.length) return '<div class="box">' + head + '<p class="mu sm" style="margin:6px 0 0">Cadastre consórcios e financiamentos para acompanhar parcelas e vencimentos. <button class="x sm" onclick="FI.ctui.newContract();go(\'ct\')">Cadastrar</button></p></div>';
    const k = (l, v, tone) => '<div class="ct-k"><span>' + l + '</span><b class="' + (tone || '') + '">' + v + '</b></div>';
    let h = '<div class="box">' + head + '<div class="mu sm" style="margin:4px 0 8px">Compromissos futuros e parcelas não entram nas despesas do mês até você registrar o pagamento.</div>'
      + '<div class="ct-grid">' + k('Consórcios ativos', pf.consorcios) + k('Financiamentos ativos', pf.financiamentos) + k('Parcelas por mês', F(pf.monthlyCents)) + k('Vencidas', pf.overdueCount ? pf.overdueCount + ' · ' + F(pf.overdueCents) : '0', pf.overdueCount ? 't-bad' : '') + k('Pago neste mês (realizado)', F(pf.paidThisMonthCents), 't-ok') + k('Compromissos futuros (nominal)', F(pf.futureCents)) + '</div>';
    if (pf.nextDues.length) h += '<h4 class="mu sm" style="margin:12px 0 4px">Próximos vencimentos</h4>' + pf.nextDues.slice(0, 3).map(x => '<div class="row sm"><span>' + esc(x.s.contract.name) + ' · parcela ' + x.s.next.inst.n + '<br><span class="mu">' + br(x.s.next.inst.dueDate) + (x.days < 0 ? ' · atrasada' : x.days === 0 ? ' · hoje' : ' · em ' + x.days + ' dia(s)') + '</span></span><b>' + F(x.s.next.remainingCents) + '</b></div>').join('');
    if (pf.nearQuit.length) h += '<h4 class="mu sm" style="margin:12px 0 4px">Perto de quitar</h4>' + pf.nearQuit.map(s => '<div class="row sm"><span>' + esc(s.contract.name) + '</span><span class="mu">faltam ' + s.remainingCount + ' parcela(s)</span></div>').join('');
    h += '<h4 class="mu sm" style="margin:12px 0 4px">Contratos em andamento</h4>' + pf.items.slice(0, 4).map(s => '<div style="margin:8px 0;cursor:pointer" onclick="FI.ctui.open(\'' + esc(s.contract.id) + '\');go(\'ct\')"><div class="row sm" style="padding:0"><span>' + esc(s.contract.name) + ' <span class="mu">· ' + CT.KINDS[s.contract.kind] + '</span></span><span class="ct-st ' + s.status + '">' + CL[s.status] + '</span></div><div class="prog" style="height:7px"><span style="width:' + Math.min(100, s.pctPaid) + '%"></span></div></div>').join('') + '</div>';
    return h;
  }
  function alerts(fmt) { const db = CT.load().db; return CT.alerts(db, todayIso(), fmt); }

  FI.ctui = Object.assign(api, { view, dashboard, alerts, _state: () => ({ V, W }), _setW: (w) => { W = w; } });
  if (typeof module !== 'undefined') module.exports = FI.ctui;
})(typeof window !== 'undefined' ? window : globalThis);
