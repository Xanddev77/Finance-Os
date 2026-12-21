/* FINANCE OS INTELLIGENCE · fi-intent.js
   Interpreta perguntas em português do Brasil: normaliza o texto, extrai valores/percentuais/prazos
   e classifica a intenção com pontuação de confiança. Sem IA e sem rede: regras + dicionários.
   Para ensinar um assunto novo basta FI.intent.register({...}); o núcleo não muda. */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money;
  const ABBR = { vc: 'voce', vcs: 'voces', pq: 'porque', q: 'que', qto: 'quanto', qnt: 'quanto', qnto: 'quanto', qtos: 'quantos', tb: 'tambem', tbm: 'tambem', mt: 'muito', mto: 'muito', cel: 'celular', pra: 'para', pro: 'para', ta: 'esta', tou: 'estou', n: 'nao', msm: 'mesmo', td: 'tudo', hj: 'hoje', p: 'para', d: 'de', c: 'com', qd: 'quando', qdo: 'quando', gastano: 'gastando', vlw: 'valeu', obg: 'obrigado' };
  const strip = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const base = s => strip(s).replace(/\s+/g, ' ').trim();
  const tokenize = b => b.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).map(t => ABBR[t] || t);

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // erro de digitação: só para radicais com 7+ letras, 1 edição, comparando com o início da palavra
  const fuzzy = (t, s) => { if (s.length < 7 || t.length < s.length - 1) return false; return [s.length, s.length - 1, s.length + 1].some(L => t.length >= L && lev(t.slice(0, L), s, 1) <= 1); };
  const hasStem = (toks, s) => toks.some(t => t === s || (s.length >= 4 && t.startsWith(s)) || fuzzy(t, s));
  const matchAlt = (a, ctx) => a.charAt(0) === '=' ? ctx.toks.indexOf(a.slice(1)) >= 0 : a.indexOf(' ') >= 0 ? (' ' + ctx.joined + ' ').indexOf(' ' + a + ' ') >= 0 : hasStem(ctx.toks, a);
  const hasEnt = (e, k) => Array.isArray(e[k]) ? e[k].length > 0 : e[k] != null;

  // ---------- extração de entidades ----------
  const parseBR = s => { s = String(s); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return parseFloat(s); };
  const WN = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000, milhao: 1e6, milhoes: 1e6 };
  const NUM = '\\d+(?:[.,]\\d+)*';
  const NWRE = new RegExp('(?:' + Object.keys(WN).sort((a, b) => b.length - a.length).join('|') + '|' + NUM + ')');
  const SEQ = new RegExp('\\b' + NWRE.source + '(?:\\s+(?:e\\s+)?' + NWRE.source + ')*\\b', 'g');
  function words2digits(t) {
    t = t.replace(/\s*por\s+cento\b/g, '%').replace(/(\d+(?:[.,]\d+)?)\s*k\b/g, (m, n) => ' ' + parseBR(n) * 1000 + ' ');
    return t.replace(SEQ, m => {
      const tk = m.split(/\s+/).filter(w => w !== 'e');
      if (!tk.some(w => WN[w] != null)) return m;                       // só números: não mexe
      if (tk.length === 1 && (tk[0] === 'um' || tk[0] === 'uma')) return m; // "um celular"
      let tot = 0, cur = 0;
      for (let i = 0; i < tk.length; i++) {
        const w = tk[i], v = WN[w] != null ? WN[w] : parseBR(w);
        if ((w === 'um' || w === 'uma') && !/^mil/.test(tk[i + 1] || '')) return m;
        if (w === 'mil') { tot += (cur || 1) * 1000; cur = 0; } else if (w === 'milhao' || w === 'milhoes') { tot += (cur || 1) * 1e6; cur = 0; } else cur += v;
      }
      return ' ' + (tot + cur) + ' ';
    });
  }
  const cents = v => { try { return M.toCents(v); } catch (e) { return null; } };
  function extract(b) {
    let t = ' ' + words2digits(b) + ' '; const e = {};
    const take = (re, fn) => { t = t.replace(re, function () { const r = fn.apply(null, arguments); return ' '; }); };
    take(/(\d+(?:[.,]\d+)?)\s*%\s*(?:ao\s+(mes|ano)|a\.?\s*(m|a)\b\.?)/g, (m, n, p1, p2) => { e.rate = { pct: parseBR(n), period: p1 ? (p1 === 'mes' ? 'm' : 'a') : p2 }; });
    take(/(\d+(?:[.,]\d+)?)\s*%/g, (m, n) => { (e.percent = e.percent || []).push(parseBR(n)); });
    take(/(\d{1,3})\s*x\b/g, (m, n) => { e.installments = +n; });
    take(/(?:em\s+)?(\d{1,3})\s+(?:vezes|parcelas|prestacoes)\b/g, (m, n) => { e.installments = +n; });
    take(/parcelad[oa]\s+em\s+(\d{1,3})\b/g, (m, n) => { e.installments = +n; });
    take(/(\d+(?:[.,]\d+)?)\s*(meses|mes|anos|ano)\b/g, (m, n, u) => { e.months = Math.round(parseBR(n) * (u[0] === 'a' ? 12 : 1)); });
    const money = []; const add = n => { const c = cents(parseBR(n)); if (c != null && c > 0) money.push(c); };
    take(/r\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g, (m, n) => add(n));
    take(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais|real|conto|contos|pila|pilas)\b/g, (m, n) => add(n));
    t = t.replace(/(\bem\s+|\bano\s+|\bate\s+)(19|20)\d{2}\b/g, ' ');
    take(/\b(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{3,}(?:,\d{1,2})?)\b/g, (m, n) => add(n));
    if (money.length) e.money = money;
    if (/\b(este|esse|neste|nesse)\s+mes\b|\bmes\s+atual\b/.test(b)) e.when = 'atual'; else if (/\bproximo\s+mes\b|\bmes\s+que\s+vem\b/.test(b)) e.when = 'proximo'; else if (/\bmes\s+passado\b/.test(b)) e.when = 'passado';
    return e;
  }

  // ---------- classificador ----------
  const INTENTS = [], MIN = 0.5, MARGIN = 0.06;
  function register(def) { const i = INTENTS.findIndex(x => x.id === def.id); if (i >= 0) INTENTS[i] = def; else INTENTS.push(def); }
  function ruleHit(r, ctx) {
    if (r.maxTok && ctx.toks.length > r.maxTok) return false;
    if (r.needEnt && !r.needEnt.every(k => hasEnt(ctx.ent, k))) return false;
    if (r.noEnt && r.noEnt.some(k => hasEnt(ctx.ent, k))) return false;
    if (r.not && r.not.some(a => matchAlt(a, ctx))) return false;
    return r.all.every(g => g.some(a => matchAlt(a, ctx)));
  }
  function score(def, ctx) {
    let best = 0, n = 0;
    def.rules.forEach(r => { if (ruleHit(r, ctx)) { n++; best = Math.max(best, r.w + (r.ent && r.ent.some(k => hasEnt(ctx.ent, k)) ? 0.04 : 0)); } });
    return best ? Math.min(1, best + Math.min(0.06, (n - 1) * 0.03)) : 0;
  }
  function classify(text) {
    const b = base(text), ent = extract(b), toks = tokenize(b), ctx = { toks, joined: toks.join(' '), ent };
    const c0 = INTENTS.map(d => ({ id: d.id, conf: Math.round(score(d, ctx) * 100) / 100 })).filter(x => x.conf > 0).sort((a, b) => b.conf - a.conf);
    // uma intenção com `beats` (true = vence as que não têm `beats`; ou lista de ids) prevalece quando empata de perto
    const wins = (a, b) => { const da = get(a.id), db = get(b.id); return !!(da && da.beats && (da.beats === true ? !(db && db.beats) : da.beats.indexOf(b.id) >= 0)); };
    const c = c0.filter(x => !c0.some(y => y !== x && y.conf >= MIN && y.conf >= x.conf - MARGIN && wins(y, x)));
    const top = c[0]; let intent = null, ambiguous = false, options = [];
    if (top && top.conf >= MIN) {
      intent = top.id;
      const rivals = c.filter(x => x.id !== top.id && x.conf >= MIN && x.conf >= top.conf - MARGIN);
      if (rivals.length) { ambiguous = true; options = [top].concat(rivals).slice(0, 3).map(x => x.id); }
    }
    return { text: String(text == null ? '' : text), entities: ent, intent, confidence: top ? top.conf : 0, candidates: c.slice(0, 4), ambiguous, options };
  }
  const get = id => INTENTS.find(d => d.id === id) || null;

  // ---------- intenções conhecidas ----------
  const R = (w, all, x) => Object.assign({ w, all }, x || {});
  const D = (id, kind, label, rules) => register({ id, kind, label, rules });
  const CPR = ['posso', 'consigo', 'tenho condicoes', 'tenho como', 'da para', 'cabe', 'compensa', 'dou conta'];
  D('saudacao', 'meta', 'Saudação', [R(.9, [['oi', 'ola', 'eai', 'opa', 'salve', 'bom dia', 'boa tarde', 'boa noite']], { maxTok: 4 })]);
  D('ajuda', 'meta', 'O que posso perguntar', [R(.9, [['ajuda', 'socorro', 'exemplos', 'comandos', 'funcoes', 'o que voce faz', 'o que voce sabe', 'o que posso perguntar', 'como voce funciona']], { maxTok: 9 })]);
  D('gastar_mes', 'data', 'Quanto posso gastar', [
    R(.95, [['quanto', 'qual', 'quantos'], ['posso', 'pode', 'consigo', 'tenho', 'sobra', 'resta'], ['gast', 'usar', 'dispon', 'livre', 'sobr']], { noEnt: ['money'] }),
    R(.85, [['sobr', 'livre', 'dispon'], ['mes', 'hoje', 'agora']], { noEnt: ['money'] })]);
  D('gastos_total', 'data', 'Quanto gastei', [R(.88, [['quanto'], ['gastei', 'gastou', 'gastos', 'despesas', 'gastado'], ['mes', 'ano', 'total', 'ate agora', 'agora', 'passado']], { noEnt: ['money'] })]);
  D('gastando_demais', 'data', 'Estou gastando demais?', [
    R(.95, [['gast', 'despes', 'exager', 'estour'], ['demais', 'muito', 'exager', 'alem', 'acima', 'excess', 'tanto']], { noEnt: ['money'] }),
    R(.85, [['apertad', 'sufocad', 'estourad', 'no limite'], ['estou', 'esta', 'ando', 'vivo']], { noEnt: ['money'] })]);
  D('categoria_maior', 'data', 'Onde mais gasto', [
    R(.95, [['categor'], ['mais', 'maior', 'consum', 'pesa', 'gast', 'domina']]),
    R(.92, [['onde', 'aonde'], ['gast', 'vai', 'dinheiro'], ['mais', 'maior']]),
    R(.85, [['maior', 'principal'], ['despesa', 'gasto', 'gastos', 'despesas']])]);
  D('capacidade_compra', 'data', 'Posso comprar?', [
    R(.95, [CPR.concat(['vale', 'devo']), ['compr', 'celular', 'telefone', 'notebook', 'carro', 'moto', 'tv', 'geladeira', 'produto', 'trocar', 'viagem', 'curso', 'bicicleta']], { ent: ['money'] }),
    R(.9, [CPR, ['gast', 'pagar', 'desembols']], { needEnt: ['money'], not: ['prestac', 'parcela', 'mensalidade', 'divid'] }),
    R(.88, [['compr', 'gast'], ['apertad', 'sufoc', 'quebr', 'problem', 'vou ficar', 'fico no vermelho', 'estourar']]),
    R(.7, [['compr']], { needEnt: ['money'], not: ['quanto', 'juros', 'financi', 'vista'] })]);
  D('prestacao', 'data', 'Consigo pagar essa parcela?', [
    R(.95, [['prestac', 'parcela', 'mensalidade', 'pagamento mensal'], CPR.concat(['pagar', 'assumir', 'aguento'])], { needEnt: ['money'], not: ['futur', 'proxim'] }),
    R(.92, [['posso', 'consigo', 'devo', 'da para'], ['assumir', 'pegar', 'fazer', 'contratar', 'abrir'], ['divid', 'emprestimo', 'financiamento', 'prestac', 'parcela']], { not: ['quitar'] })]);
  D('economizar', 'data', 'Quanto economizar', [
    R(.95, [['quanto'], ['preciso', 'devo', 'tenho que', 'tenho de', 'posso', 'consigo', 'da para'], ['economiz', 'poupar', 'guard', 'juntar']], { noEnt: ['months'] }),
    R(.85, [['como'], ['economiz', 'poupar', 'guard'], ['dinheiro', 'mais', 'mes']])]);
  D('meta_tempo', 'data', 'Tempo para a meta', [
    R(.95, [['quanto tempo', 'quando', 'ate quando', 'falta', 'faltam'], ['meta', 'metas', 'objetivo', 'sonho']]),
    R(.9, [['quanto tempo', 'em quanto tempo'], ['atingir', 'alcancar', 'juntar', 'conseguir', 'chegar', 'completar']])]);
  D('cartao_comprometido', 'data', 'Cartão mais comprometido', [
    R(.95, [['qual', 'quais'], ['cartao', 'cartoes'], ['mais', 'maior', 'comprometid', 'cheio', 'estourad', 'pesado', 'usado']]),
    R(.9, [['qual', 'quais'], ['fatura'], ['maior', 'mais alta', 'mais cara', 'mais pesada']]),
    R(.85, [['cartao', 'cartoes'], ['comprometid', 'cheio', 'estourad', 'no limite']])]);
  D('parcelas_futuras', 'data', 'Parcelas e compromissos futuros', [
    R(.95, [['parcela', 'parcelas', 'parcelad', 'parcelamento', 'prestac'], ['futur', 'proxim', 'restan', 'faltam', 'pendente', 'ainda']], { noEnt: ['money'] }),
    R(.9, [['comprometid', 'compromisso', 'compromissos'], ['proxim', 'futur', 'meses', 'adiante']])]);
  D('divida_cartoes', 'data', 'Quanto devo nos cartões', [
    R(.95, [['devo', 'devendo', 'divida', 'dividas', 'debito', 'deve', 'devedor'], ['cartao', 'cartoes', 'fatura']]),
    R(.9, [['quanto'], ['fatura'], ['total', 'aberta', 'pagar', 'tenho', 'devo']])]);
  D('reserva', 'data', 'Reserva de emergência', [
    R(.95, [['reserv', 'emergenc']], { not: ['invest'] }),
    R(.92, [['guard', 'ter', 'juntar', 'acumular'], ['meses', 'mes']], { needEnt: ['months'] })]);
  D('saude', 'data', 'Saúde financeira', [
    R(.95, [['saude', 'nota', 'pontuac', 'score', 'situacao', 'panorama', 'diagnostic', 'raio x'], ['financeir', 'financas', 'dinheiro', 'minha', 'minhas']]),
    R(.9, [['como'], ['estao', 'esta', 'anda', 'vao'], ['minhas financas', 'minha vida financeira', 'financas']]),
    R(.85, [['diagnostic', 'resumo', 'balanco', 'panorama']])]);
  D('organizar', 'data', 'Como organizar as finanças', [
    R(.95, [['como'], ['organiz', 'arrum', 'control', 'planej'], ['financ', 'dinheiro', 'gastos', 'contas', 'vida financeira', 'orcamento']]),
    R(.9, [['organiz', 'orcamento', 'planejamento'], ['financeir', 'financas', 'mensal']])]);
  D('sair_vermelho', 'data', 'Sair do vermelho', [
    R(.95, [['sair', 'saio', 'tirar', 'voltar', 'reverter'], ['vermelho', 'negativo', 'endividad', 'dividas']]),
    R(.9, [['vermelho']]), R(.9, [['conta', 'saldo'], ['negativ', 'zerad', 'estourad']])]);
  D('estrategia_dividas', 'data', 'Estratégia para quitar dívidas', [
    R(.95, [['estrateg', 'melhor forma', 'melhor jeito', 'como', 'plano'], ['quitar', 'pagar', 'eliminar', 'acabar'], ['divida', 'dividas']]),
    R(.9, [['avalanche', 'bola de neve', 'snowball', 'renegoci']])]);
  D('investir_inicio', 'data', 'Como começar a investir', [
    R(.95, [['como'], ['comecar', 'iniciar', 'inicio', 'aprender', 'investir'], ['invest']]),
    R(.85, [['invest', 'aplicar', 'aplicacao']], { not: ['ou'] })]);
  D('divida_ou_guardar', 'data', 'Pagar dívida ou guardar', [
    R(.95, [['pagar', 'quitar', 'amortizar'], ['divid', 'fatura', 'emprestimo', 'financiamento'], ['ou'], ['guard', 'poup', 'invest', 'reserv']]),
    R(.9, [['melhor', 'vale', 'compensa'], ['quitar', 'pagar'], ['antes', 'primeiro', 'ou'], ['invest', 'guard', 'poup']])]);
  D('avista_parcelado', 'data', 'À vista ou parcelado', [
    R(.95, [['vista'], ['parcel', 'prazo', 'vezes', 'cartao']]),
    R(.9, [['parcelar'], ['ou'], ['pagar', 'comprar', 'vista']]), R(.9, [['vista'], ['ou']], { needEnt: ['installments'] }), R(.85, [['desconto'], ['vista']])]);
  D('juros_quanto', 'data', 'Quanto pago de juros', [
    R(.9, [['quanto'], ['juros', 'juro'], ['pagar', 'pago', 'vou', 'paga', 'custa', 'custar', 'sobra', 'gasto']]),
    R(.9, [['calcul', 'simul', 'quanto', 'qual'], ['juros', 'juro', 'cet', 'custo total']], { not: ['compostos', 'simples', 'o que'] })]);
  D('antecipar', 'data', 'Antecipar parcelas', [R(.95, [['antecip', 'adiant', 'quitar antes'], ['parcela', 'parcelas', 'fatura', 'financiamento', 'emprestimo', 'divida']]), R(.9, [['antecip', 'adiantar']])]);
  D('renda_cair', 'data', 'Cenário: renda menor', [
    R(.95, [['renda', 'salario', 'ganho', 'ganhos', 'receita', 'receitas'], ['cair', 'cai', 'reduz', 'diminu', 'baix', 'menos', 'perder', 'perco', 'corte', 'cortar', 'caindo']]),
    R(.95, [['perder', 'perco', 'perdi', 'demitid', 'demissao', 'desempreg', 'mandado embora'], ['emprego', 'trabalho', 'renda', 'salario']]),
    R(.92, [['desemprego', 'demissao', 'demitido', 'demitida']])]);
  // Reconhecidas, mas ainda sem regra/cálculo (o motor avisa em vez de inventar)
  D('financiar_veiculo', 'planned', 'Financiar um veículo', [R(.95, [['financiar', 'financiamento', 'financio', 'financia', 'financiado'], ['veicul', 'carro', 'moto', 'automovel', 'caminhonete']])]);
  D('financiar_imovel', 'planned', 'Imóvel', [R(.95, [['financiar', 'financiamento', 'financio', 'financiado'], ['imovel', 'casa', 'apartamento', 'apto', 'terreno']]), R(.93, [['compr', 'adquirir'], ['casa', 'apartamento', 'imovel']])]);
  D('morar_sozinho', 'planned', 'Morar sozinho', [R(.95, [['morar', 'sair de casa', 'independ'], ['sozinh', 'apartament', 'aluguel', 'kitnet']])]);
  D('custo_carro', 'planned', 'Custo de manter um carro', [R(.95, [['custa', 'custo', 'gasto', 'gastos', 'quanto'], ['manter', 'ter', 'mantem'], ['carro', 'moto', 'veiculo', 'automovel']])]);
  D('emprestimo', 'planned', 'Empréstimos e crédito', [R(.9, [['emprestimo', 'consignado', 'credito pessoal', 'cheque especial', 'rotativo', 'consorcio']])]);
  D('aposentadoria', 'planned', 'Aposentadoria', [R(.95, [['aposent', 'previdenc', 'pgbl', 'vgbl']])]);
  D('impostos', 'planned', 'Impostos e obrigações', [R(.95, [['imposto', 'irpf', 'imposto de renda', 'declaracao', 'inss', 'fgts', 'mei', 'darf', 'tributo', 'tributacao']])]);
  D('conceitos', 'planned', 'Conceitos de investimento e crédito', [R(.92, [['o que e', 'oque e', 'que e', 'significa', 'explica', 'explique', 'me explica'], ['cdb', 'selic', 'tesouro', 'lci', 'lca', 'fii', 'fiis', 'acoes', 'etf', 'cdi', 'juros compostos', 'juros simples', 'cet', 'sac', 'price', 'poupanca', 'inflacao', 'ipca', 'renda fixa', 'renda variavel', 'fundos', 'diversificacao']])]);
  D('planejamento_vida', 'planned', 'Planejamento de vida', [R(.9, [['casar', 'casamento', 'filhos', 'filho', 'bebe', 'mudar de cidade', 'mudar de pais', 'abrir um negocio', 'empreender', 'trabalhar por conta', 'trocar de emprego', 'novo emprego', 'faculdade']])]);

  FI.intent = { register, classify, extract, get, normalize: base, tokenize, list: () => INTENTS.slice(), MIN, MARGIN };
  if (typeof module !== 'undefined') module.exports = FI.intent;
})(typeof window !== 'undefined' ? window : globalThis);
