/* FINANCE OS INTELLIGENCE · fi-money.js
   Dinheiro em CENTAVOS INTEIROS. Nada aqui lê ou grava dados do usuário. */
(function (root) {
  'use strict';
  const FI = root.FI = root.FI || {};
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  // reais (number ou string numérica) -> centavos inteiros. Lança RangeError se inválido.
  // Usa a representação decimal (6 casas) para evitar erros de ponto flutuante: 1.005 -> 101.
  function toCents(v) {
    if (typeof v === 'string' && v.trim() !== '') v = Number(v);
    if (!isNum(v)) throw new RangeError('valor monetário inválido: ' + String(v));
    const neg = v < 0, s = Math.abs(v).toFixed(6), parts = s.split('.');
    const c = Number(parts[0]) * 100 + Math.round(Number(parts[1]) / 10000);
    if (!Number.isSafeInteger(c)) throw new RangeError('valor fora do intervalo seguro');
    return neg ? -c : c;
  }
  const fromCents = c => c / 100; // só para exibição

  function format(c, opt) {
    if (!Number.isInteger(c)) throw new RangeError('centavos devem ser inteiros');
    const symbol = !(opt && opt.symbol === false);
    const neg = c < 0, a = Math.abs(c), reais = Math.floor(a / 100), ct = String(a % 100).padStart(2, '0');
    const ip = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + (symbol ? 'R$ ' : '') + ip + ',' + ct;
  }

  // Divide `total` (centavos) em n partes inteiras cuja soma é EXATAMENTE o total.
  // Os centavos que sobram vão para as primeiras parcelas (ex.: 100,00 em 3x = 33,34 + 33,33 + 33,33).
  function split(total, n) {
    if (!Number.isInteger(total) || !Number.isInteger(n) || n < 1) throw new RangeError('divisão inválida');
    const neg = total < 0, a = Math.abs(total), b = Math.floor(a / n), r = a % n;
    return Array.from({ length: n }, (_, k) => (neg ? -1 : 1) * (b + (k < r ? 1 : 0)));
  }

  const sum = arr => arr.reduce((x, y) => x + y, 0);
  const pct = (part, total) => total === 0 ? null : Math.round(part / total * 10000) / 100; // 2 casas
  const rnd = x => Math.sign(x) * Math.round(Math.abs(x)); // meio afasta do zero

  FI.money = { toCents, fromCents, format, split, sum, pct, rnd, isNum };
  if (typeof module !== 'undefined') module.exports = FI.money;
})(typeof window !== 'undefined' ? window : globalThis);
