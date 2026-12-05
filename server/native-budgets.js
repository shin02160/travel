import { propertyValue } from './notion-reader.js';
import { PAYMENT_CURRENCIES, currencyDigits } from '../src/paymentBudgets.js';

// Legacy budgets recorded local currency amounts in their title while the KRW
// property stayed empty. Read only explicit amounts; never infer exchange rates
// or turn a recharge/ATM transfer into an expense. No Notion writes occur here.
export function nativeBudget(page) {
  const title = propertyValue(page.properties.예산항목);
  const note = propertyValue(page.properties.메모) ?? '';
  const matches = typeof title === 'string' && /예산/.test(title)
    ? [...title.matchAll(/(?<![\d.,+-])(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(KRW|CNY|MOP|HKD|JPY|USD)\b/gi)] : [];
  let currency, amount, source;
  if (matches.length === 1) {
    currency = matches[0][2].toUpperCase(); amount = Number(matches[0][1].replaceAll(',', '')); source = '예산항목';
  } else if (!matches.length && !/\b(KRW|CNY|MOP|HKD|JPY|USD)\b/i.test(title ?? '') && Number.isFinite(propertyValue(page.properties['예산 KRW']))) {
    currency = 'KRW'; amount = propertyValue(page.properties['예산 KRW']); source = '예산 KRW';
  } else return null;
  const scale = 10 ** currencyDigits(currency);
  if (!PAYMENT_CURRENCIES.includes(currency) || amount < 0 || !Number.isSafeInteger(Math.round(amount * scale)) ||
    Math.abs(amount * scale - Math.round(amount * scale)) > 1e-6) return null;
  let cash = null, card = null;
  // Only accept the complete, explicitly reconciled allocation sentence. Other
  // notes (fees, exchange rates, duplicate withdrawals) are not added to funds.
  const allocation = note.match(/현금\s+([\d,]+(?:\.\d{1,2})?)\s+(KRW|CNY|MOP|HKD|JPY|USD)\s*,\s*외화잔액\s+([\d,]+(?:\.\d{1,2})?)\s+\2\s*,\s*합계\s+([\d,]+(?:\.\d{1,2})?)\s+\2/i);
  if (allocation && allocation[2].toUpperCase() === currency && /트래블로그|트래블GO 체크카드/.test(`${title} ${note}`)) {
    const first = Number(allocation[1].replaceAll(',', '')), second = Number(allocation[3].replaceAll(',', ''));
    const total = Number(allocation[4].replaceAll(',', ''));
    if ([first, second, total].every(value => Math.abs(value * scale - Math.round(value * scale)) < 1e-6) && Math.round(total * scale) === Math.round(amount * scale) && Math.round((first + second) * scale) === Math.round(amount * scale)) {
      cash = first; card = second;
    }
  }
  return { currency, amount, cash, card, source };
}
