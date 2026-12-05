import { expenseWonAmount } from './expenseStatistics.js';

export const PAYMENT_CURRENCIES = ['KRW', 'CNY', 'MOP', 'HKD', 'JPY', 'USD'];
export const currencyDigits = currency => ['KRW', 'JPY'].includes(currency) ? 0 : 2;
export const emptyPaymentBudgets = () => ({ version: 1, cash: {}, card: null });
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const allowedAmount = (value, currency) => {
  const scale = 10 ** currencyDigits(currency);
  return Number.isFinite(value) && value >= 0 && value <= 1e12 &&
    Math.abs(value * scale - Math.round(value * scale)) < 1e-6;
};

// No coercion: missing, zero, negative and malformed budgets are distinct.
export function validatePaymentBudgets(value) {
  if (!record(value) || Object.keys(value).sort().join(',') !== 'card,cash,version' || value.version !== 1 || !record(value.cash) ||
      !(value.card === null || allowedAmount(value.card, 'KRW'))) return null;
  if (Object.keys(value.cash).some(currency => !PAYMENT_CURRENCIES.includes(currency) || !allowedAmount(value.cash[currency], currency))) return null;
  return { version: 1, cash: Object.fromEntries(PAYMENT_CURRENCIES.filter(currency => Object.hasOwn(value.cash, currency))
    .map(currency => [currency, value.cash[currency]])), card: value.card };
}

export function calculatePaymentBudgets(expenses, config = emptyPaymentBudgets()) {
  const budgets = validatePaymentBudgets(config) ?? emptyPaymentBudgets();
  const wallets = new Map();
  const wallet = currency => {
    if (!wallets.has(currency)) wallets.set(currency, { currency, units: 0, count: 0, missing: 0 });
    return wallets.get(currency);
  };
  for (const currency of Object.keys(budgets.cash)) wallet(currency);
  let cardSpent = 0, cardCount = 0, cardMissing = 0, estimated = 0, missingCurrency = 0;
  const otherMethods = new Map(), seen = new Set();
  for (const expense of expenses) {
    const { id, fields, posting } = expense;
    if (seen.has(id) || posting?.status !== '결제완료' || !['지출', '환불'].includes(posting.type)) continue;
    seen.add(id);
    if (fields.결제수단 === '현금') {
      const currency = fields.통화;
      if (!PAYMENT_CURRENCIES.includes(currency)) { missingCurrency++; continue; }
      const cash = wallet(currency), scale = 10 ** currencyDigits(currency), amount = fields['현지 금액'];
      if (!Number.isFinite(amount)) { cash.missing++; continue; }
      const units = Math.round(Math.abs(amount) * scale) * (amount < 0 || posting.type === '환불' ? -1 : 1);
      if (!Number.isSafeInteger(units) || !Number.isSafeInteger(cash.units + units)) { cash.missing++; continue; }
      cash.units += units; cash.count++;
    } else if (fields.결제수단 === '카드') {
      const amount = expenseWonAmount(expense);
      if (amount === null || !Number.isSafeInteger(cardSpent + amount)) { cardMissing++; continue; }
      cardSpent += amount; cardCount++;
      if (!Number.isFinite(fields['원화 확정액']) && fields.통화 !== 'KRW') estimated++;
    } else {
      const method = typeof fields.결제수단 === 'string' && fields.결제수단.trim() ? fields.결제수단.trim() : '결제수단 미입력';
      otherMethods.set(method, (otherMethods.get(method) ?? 0) + 1);
    }
  }
  const cash = PAYMENT_CURRENCIES.filter(currency => wallets.has(currency)).map(currency => {
    const item = wallets.get(currency), scale = 10 ** currencyDigits(currency);
    const budget = budgets.cash[currency] ?? null;
    // Unknown cash currencies can affect any wallet, so never present its balance as complete.
    const incomplete = item.missing > 0 || missingCurrency > 0;
    return { currency, budget, spent: item.units / scale, count: item.count, missing: item.missing,
      incomplete, remaining: budget === null || incomplete ? null : (Math.round(budget * scale) - item.units) / scale };
  });
  return { cash, card: { currency: 'KRW', budget: budgets.card, spent: cardSpent, count: cardCount,
    missing: cardMissing, estimated, incomplete: cardMissing > 0,
    remaining: budgets.card === null || cardMissing ? null : budgets.card - cardSpent }, missingCurrency,
    otherMethods: [...otherMethods].map(([method, count]) => ({ method, count })) };
}


// Stable order for supported currencies; callers filter out currencies with no records.
// Destination preferences change order only; they never convert or mix money.
export function paymentCurrencyOrder(trip, config = emptyPaymentBudgets()) {
  const countries = new Set((trip.cities ?? []).map(city => city.countryCode));
  const destination = trip.fields?.여행지 ?? '';
  const preferred = [];
  if (countries.has('CN') || /중국|광저우|상하이|주하이|China|Guangzhou|Shanghai/i.test(destination)) preferred.push('CNY');
  if (countries.has('MO') || /마카오|Macau|Macao/i.test(destination)) preferred.push('MOP', 'HKD');
  if (countries.has('HK') || /홍콩|Hong Kong/i.test(destination)) preferred.push('HKD');
  if (countries.has('JP') || /일본|도쿄|오사카|Japan|Tokyo/i.test(destination)) preferred.push('JPY');
  if (countries.has('US') || /미국|United States/i.test(destination)) preferred.push('USD');
  if (countries.has('KR') || /한국|대한민국|부산|서울|목포|Korea|Busan|Seoul/i.test(destination)) preferred.push('KRW');
  return [...new Set([...preferred, ...Object.keys(config.cash ?? {}), ...PAYMENT_CURRENCIES])]
    .filter(currency => PAYMENT_CURRENCIES.includes(currency));
}

export function existingPaymentSources(rows = []) {
  const byCurrency = new Map(), seen = new Set();
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const source = row.nativeBudget;
    if (!source || !PAYMENT_CURRENCIES.includes(source.currency) || !allowedAmount(source.amount, source.currency)) continue;
    const scale = 10 ** currencyDigits(source.currency);
    const item = byCurrency.get(source.currency) ?? { currency: source.currency, units: 0, cash: null, card: null, titles: [], issue: false };
    const units = Math.round(source.amount * scale);
    if (!Number.isSafeInteger(item.units + units)) { item.issue = true; byCurrency.set(source.currency, item); continue; }
    item.units += units; item.titles.push(row.title);
    for (const method of ['cash', 'card']) {
      if (allowedAmount(source[method], source.currency)) item[method] = (item[method] ?? 0) + source[method];
    }
    byCurrency.set(source.currency, item);
  }
  return [...byCurrency.values()].map(item => ({ ...item, amount: item.units / 10 ** currencyDigits(item.currency) }));
}

export function effectivePaymentBudgets(rows, config) {
  const sources = existingPaymentSources(rows);
  const saved = validatePaymentBudgets(config) ?? emptyPaymentBudgets();
  return { version: 1, cash: { ...Object.fromEntries(sources.filter(item => item.cash !== null).map(item => [item.currency, item.cash])), ...saved.cash },
    card: saved.card ?? sources.find(item => item.currency === 'KRW')?.card ?? null };
}

export function nativeWallet(expenses, currency, budget, method = null) {
  const scale = 10 ** currencyDigits(currency), seen = new Set();
  let units = 0, count = 0, missing = 0;
  for (const expense of expenses) {
    const { fields, posting } = expense;
    if (seen.has(expense.id) || fields.통화 !== currency || (method && fields.결제수단 !== method) ||
        posting?.status !== '결제완료' || !['지출', '환불'].includes(posting.type)) continue;
    seen.add(expense.id);
    const amount = Number.isFinite(fields['현지 금액']) ? fields['현지 금액'] : currency === 'KRW' ? fields['원화 확정액'] : null;
    if (!Number.isFinite(amount)) { missing++; continue; }
    const delta = Math.round(Math.abs(amount) * scale) * (amount < 0 || posting.type === '환불' ? -1 : 1);
    if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(units + delta)) { missing++; continue; }
    units += delta; count++;
  }
  return { currency, budget, spent: units / scale, count, missing, incomplete: missing > 0,
    remaining: budget === null || missing ? null : (Math.round(budget * scale) - units) / scale };
}

export function visibleCurrencyBudgets(trip, expenses, rows, saved) {
  const sources = existingPaymentSources(rows), config = effectivePaymentBudgets(rows, saved);
  const active = new Set([...sources.map(item => item.currency), ...Object.keys(config.cash), ...(config.card !== null ? ['KRW'] : []),
    ...expenses.map(item => item.fields.통화).filter(currency => PAYMENT_CURRENCIES.includes(currency))]);
  const totals = calculatePaymentBudgets(expenses, config);
  return paymentCurrencyOrder(trip, config).filter(currency => active.has(currency)).map(currency => {
    const source = sources.find(item => item.currency === currency);
    const configured = Object.hasOwn(config.cash, currency) || (currency === 'KRW' && config.card !== null);
    const budget = source ? source.amount : configured ? (config.cash[currency] ?? 0) + (currency === 'KRW' ? config.card ?? 0 : 0) : null;
    const result = nativeWallet(expenses, currency, budget, !source && configured && (currency !== 'KRW' || config.card === null) ? '현금' : null);
    if (!source && currency === 'KRW' && config.card !== null) {
      const cash = totals.cash.find(item => item.currency === 'KRW');
      result.spent = totals.card.spent + (cash?.spent ?? 0);
      result.incomplete = totals.card.incomplete || Boolean(cash?.incomplete);
      result.remaining = result.incomplete ? null : budget - result.spent;
      result.converted = true;
    }
    return { ...result, source, origin: source ? '기존 예산 DB' : configured ? currency === 'KRW' && config.card !== null ? '현금·카드 설정' : '현금 설정' : '지출 내역',
      remaining: source?.issue ? null : result.remaining };
  });
}
