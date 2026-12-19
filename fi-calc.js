/* FINANCE OS INTELLIGENCE · fi-calc.js
   Fórmulas financeiras PURAS: recebem números e devolvem números. Dinheiro em centavos inteiros,
   taxas em decimal (0,01 = 1%), prazos em meses. Não leem nem alteram dados do usuário.
   Os valores só valem para as taxas informadas: nada aqui é promessa de rendimento. */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {}, M = FI.money;
  const need = (ok, msg) => { if (!ok) throw new RangeError(msg); };
  const cents = c => { need(Number.isInteger(c), 'valor deve estar em centavos inteiros'); return c; };
  const rate = i => { need(M.isNum(i) && i > -1, 'taxa inválida'); return i; };
  const nper = n => { need(Number.isInteger(n) && n >= 0, 'prazo inválido'); return n; };
  const rnd = M.rnd;

  // (1+r)^(to/from) - 1 ; períodos em meses. Ex.: mensal->anual = convertRate(r,1,12)
  function convertRate(r, fromMonths, toMonths) {
    rate(r); need(fromMonths > 0 && toMonths > 0, 'período inválido');
    return Math.pow(1 + r, toMonths / fromMonths) - 1;
  }
  const monthlyToAnnual = i => convertRate(i, 1, 12);
  const annualToMonthly = a => convertRate(a, 12, 1);
  const realRate = (nominal, inflation) => (1 + rate(nominal)) / (1 + rate(inflation)) - 1;

  // Juros simples: J = P·i·n
  function simple(P, i, n) { cents(P); rate(i); nper(n); const j = rnd(P * i * n); return { interest: j, total: P + j }; }
  // Juros compostos: M = P·(1+i)^n
  function compound(P, i, n) { cents(P); rate(i); nper(n); const t = rnd(P * Math.pow(1 + i, n)); return { interest: t - P, total: t }; }
  // Valor futuro de aportes iguais no FIM de cada mês: PMT·((1+i)^n − 1)/i
  function fvSeries(pmt, i, n) { cents(pmt); rate(i); nper(n); return rnd(pmt * (i === 0 ? n : (Math.pow(1 + i, n) - 1) / i)); }

  // Price: PMT = P·i / (1 − (1+i)^−n)
  function pricePayment(P, i, n) {
    cents(P); rate(i); nper(n); need(n >= 1, 'prazo inválido');
    return i === 0 ? rnd(P / n) : rnd(P * i / (1 - Math.pow(1 + i, -n)));
  }
  function priceSchedule(P, i, n) {
    const pmt = pricePayment(P, i, n); let bal = P; const rows = [];
    for (let k = 1; k <= n; k++) {
      const jur = rnd(bal * i); let pay = pmt, am = pay - jur;
      if (k === n || am > bal) { am = bal; pay = am + jur; } // última parcela zera o saldo
      bal -= am; rows.push({ k, payment: pay, interest: jur, amortization: am, balance: bal });
    }
    return rows;
  }
  // SAC: amortização constante (centavos distribuídos), juros sobre o saldo devedor
  function sacSchedule(P, i, n) {
    cents(P); rate(i); nper(n); need(n >= 1, 'prazo inválido');
    let bal = P;
    return M.split(P, n).map((am, idx) => { const jur = rnd(bal * i); bal -= am; return { k: idx + 1, payment: am + jur, interest: jur, amortization: am, balance: bal }; });
  }
  const scheduleTotals = rows => ({ payments: M.sum(rows.map(r => r.payment)), interest: M.sum(rows.map(r => r.interest)), amortization: M.sum(rows.map(r => r.amortization)) });

  // Meses para atingir uma meta com aporte mensal fixo (taxa 0 por padrão). null = inalcançável.
  function monthsToGoal(target, saved, contrib, i) {
    i = i || 0; cents(target); cents(saved); cents(contrib); rate(i);
    const rem = target - saved; if (rem <= 0) return 0; if (contrib <= 0) return null;
    if (i === 0) return Math.ceil(rem / contrib);
    const num = target * i + contrib, den = saved * i + contrib;
    if (num <= 0 || den <= 0) return null;
    return Math.max(0, Math.ceil(Math.log(num / den) / Math.log(1 + i) - 1e-12));
  }
  // Aporte mensal necessário (arredondado PARA CIMA, para não ficar abaixo da meta)
  function monthlyNeeded(target, saved, months, i) {
    i = i || 0; cents(target); cents(saved); rate(i); need(Number.isInteger(months) && months >= 1, 'prazo inválido');
    const rem = target - saved; if (rem <= 0) return 0;
    if (i === 0) return Math.ceil(rem / months);
    const g = Math.pow(1 + i, months), p = (target - saved * g) * i / (g - 1);
    return p <= 0 ? 0 : Math.ceil(p);
  }
  const emergencyFund = (monthlyEssential, months) => { cents(monthlyEssential); need(M.isNum(months) && months >= 0, 'meses inválidos'); return rnd(monthlyEssential * months); };
  const purchasingPower = (amount, inflationAnnual, years) => { cents(amount); rate(inflationAnnual); return rnd(amount / Math.pow(1 + inflationAnnual, years)); };
  const inflate = (amount, inflationAnnual, years) => { cents(amount); rate(inflationAnnual); return rnd(amount * Math.pow(1 + inflationAnnual, years)); };
  // Meses para quitar uma dívida pagando `pmt` por mês. null = a parcela não cobre os juros.
  function payoffMonths(balance, pmt, i) {
    cents(balance); cents(pmt); rate(i); if (balance <= 0) return 0; if (pmt <= 0) return null;
    if (i === 0) return Math.ceil(balance / pmt);
    const x = 1 - balance * i / pmt; if (x <= 0) return null;
    return Math.ceil(-Math.log(x) / Math.log(1 + i) - 1e-12);
  }

  FI.calc = { convertRate, monthlyToAnnual, annualToMonthly, realRate, simple, compound, fvSeries, pricePayment, priceSchedule, sacSchedule, scheduleTotals, monthsToGoal, monthlyNeeded, emergencyFund, purchasingPower, inflate, payoffMonths };
  if (typeof module !== 'undefined') module.exports = FI.calc;
})(typeof window !== 'undefined' ? window : globalThis);
