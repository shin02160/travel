import { useId, useState } from 'react';
import { calculatePaymentBudgets, currencyDigits, emptyPaymentBudgets, PAYMENT_CURRENCIES, paymentCurrencyOrder, validatePaymentBudgets, effectivePaymentBudgets, existingPaymentSources, nativeWallet, visibleCurrencyBudgets } from '../paymentBudgets.js';
import './PaymentBudgets.css';

const money = (amount, currency, withCode = true) => amount === null ? '미정' : `${amount.toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: currencyDigits(currency) })}${withCode ? ` ${currency}` : ''}`;
const CURRENCY_NAMES = { KRW: '원화', CNY: '위안', MOP: '파타카', HKD: '홍콩달러', JPY: '엔화', USD: '달러' };
const errors = {
  invalid_payment_budget_change: '예산은 0 이상의 금액으로 입력해 주세요. 원화·엔화는 정수만 입력할 수 있습니다.',
  payment_budget_conflict: '다른 곳에서 예산이 변경되었습니다. 새로고침 후 다시 설정해 주세요.',
  payment_budget_save_failed: '저장하지 못했습니다. Notion 연동 권한과 연결 상태를 확인해 주세요.',
  payment_budget_save_unknown: '저장 결과를 확인하지 못했습니다. 중복 저장하지 말고 새로고침해 확인해 주세요.',
  payment_budget_property_unavailable: '이 여행의 예산 설정 항목을 사용할 수 없습니다.',
  invalid_payment_budget_config: '저장된 예산 형식을 확인해 주세요. 기존 설정을 자동으로 덮어쓰지 않습니다.',
};

function Wallet({ title, item }) {
  const approximate = item.estimated > 0;
  return <article className="travel-reader-card payment-wallet" aria-label={title}>
    <h3>{title}</h3>
    <dl>
      <div><dt>설정 예산</dt><dd>{item.budget === null ? '미설정' : money(item.budget, item.currency)}</dd></div>
      <div><dt>사용액</dt><dd>{approximate && '≈ '}{money(item.spent, item.currency)}</dd></div>
      <div><dt>{approximate ? '예상 잔액' : '잔액'}</dt><dd className={item.remaining < 0 ? 'travel-error-text' : undefined}>{item.budget === null ? '예산 설정 필요' : `${approximate && item.remaining !== null ? '≈ ' : ''}${money(item.remaining, item.currency)}`}</dd></div>
    </dl>
    {item.remaining < 0 && <p className="travel-error-text">설정 예산을 초과했습니다.</p>}
    {item.incomplete && <p className="payment-budget-note">금액·통화가 미확인인 지출이 있어 잔액을 확정할 수 없습니다.</p>}
    {approximate && <p className="payment-budget-note">환율로 환산한 예상액 {item.estimated}건 포함 · 원화 확정액 입력 시 갱신</p>}
    <p className="payment-budget-note">반영된 결제완료 지출·환불 {item.count}건{item.missing ? ` · 금액 미확인 ${item.missing}건 제외` : ''}</p>
  </article>;
}

export default function PaymentBudgets({ data, onSaved, onPinRequired, onSavingChange }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const formId = useId();
  const trip = data.trip;
  const savedConfig = trip.paymentBudgets ?? emptyPaymentBudgets();
  const config = effectivePaymentBudgets(data.sections.budgets, savedConfig);
  const sources = existingPaymentSources(data.sections.budgets);
  const currencies = visibleCurrencyBudgets(trip, data.sections.expenses, data.sections.budgets, savedConfig);
  const totals = calculatePaymentBudgets(data.sections.expenses, config);
  const cashCurrencies = new Set([...Object.keys(config.cash), ...data.sections.expenses.filter(item => item.fields.결제수단 === '현금').map(item => item.fields.통화)]);
  const cash = paymentCurrencyOrder(trip, config).filter(currency => cashCurrencies.has(currency)).map(currency => totals.cash.find(item => item.currency === currency) ?? nativeWallet(data.sections.expenses, currency, null, '현금'));
  const cardCurrencies = new Set([...sources.filter(item => item.card !== null && item.currency !== 'KRW').map(item => item.currency), ...data.sections.expenses.filter(item => item.fields.결제수단 === '카드' && item.fields.통화 !== 'KRW').map(item => item.fields.통화)]);
  const cards = paymentCurrencyOrder(trip, config).filter(currency => cardCurrencies.has(currency)).map(currency => nativeWallet(data.sections.expenses, currency, sources.find(item => item.currency === currency)?.card ?? null, '카드'));
  const editable = trip.paymentBudgetEditable && trip.paymentBudgetVersion && !trip.paymentBudgetIssue;
  const startEdit = () => {
    setDraft({ cash: Object.fromEntries(PAYMENT_CURRENCIES.map(currency => [currency, config.cash[currency]?.toString() ?? ''])),
      card: config.card?.toString() ?? '', version: trip.paymentBudgetVersion });
    setError(''); setMessage('');
  };
  const save = async event => {
    event.preventDefault();
    if (busy) return;
    const budgets = validatePaymentBudgets({ version: 1, cash: Object.fromEntries(PAYMENT_CURRENCIES.filter(currency => draft.cash[currency].trim() !== '')
      .map(currency => [currency, Number(draft.cash[currency])])), card: draft.card.trim() === '' ? null : Number(draft.card) });
    if (!budgets) { setError(errors.invalid_payment_budget_change); return; }
    setBusy(true); setError(''); onSavingChange?.(true);
    try {
      const response = await fetch(`/api/trips/${trip.id}?section=paymentBudgets`, {
        method: 'PATCH', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: draft.version, budgets }),
      });
      if (response.status === 401 || response.status === 403) { onPinRequired(); throw new Error('여행 비밀번호를 다시 확인해 주세요.'); }
      const saved = await response.json();
      if (!response.ok) throw new Error(errors[saved.error] ?? '예산을 저장하지 못했습니다. 새로고침 후 확인해 주세요.');
      if (saved.saved !== true || !validatePaymentBudgets(saved.paymentBudgets) || !saved.paymentBudgetVersion) throw new Error(errors.payment_budget_save_unknown);
      onSaved({ ...data, trip: { ...trip, paymentBudgets: saved.paymentBudgets, paymentBudgetIssue: saved.paymentBudgetIssue,
        paymentBudgetEditable: saved.paymentBudgetEditable, paymentBudgetVersion: saved.paymentBudgetVersion } });
      setDraft(null); setMessage('결제 예산을 저장했습니다.');
    } catch (failure) { setError(failure.message || errors.payment_budget_save_unknown); }
    finally { setBusy(false); onSavingChange?.(false); }
  };
  return <section className="payment-budgets" aria-label="결제수단별 예산">
    <header className="payment-budget-heading"><div><h2>통화별 현금·카드 예산</h2><p>이 여행의 결제완료 지출에서 사용액과 잔액을 자동 계산합니다.</p></div>
      {!draft && <button type="button" className="travel-secondary" disabled={!editable} onClick={startEdit}>결제 예산 설정</button>}
    </header>
    <p className="payment-budget-note">기존 예산은 등록된 통화로 표시합니다. 현금·외화 카드 배정이 명시된 경우 나누어 보여주며, 환불은 잔액에 복원합니다. 원화 카드 한도는 결제 예산 설정에서 관리합니다.</p>
    {!editable && <p role="status" className="payment-budget-note">{trip.paymentBudgetIssue ? errors.invalid_payment_budget_config : '예산 설정을 사용할 수 없습니다. 새로고침 후에도 같으면 연동 설정을 확인해 주세요.'}</p>}
    {draft && <form id={formId} className="travel-reader-card payment-budget-form" onSubmit={save}>
      <h3>결제 예산 설정</h3><p>빈칸은 미설정입니다. 0을 입력하면 예산 0으로 저장됩니다.</p>
      <fieldset disabled={busy}><legend>현금 · 통화별 시작 예산</legend><div className="payment-budget-inputs">
        {PAYMENT_CURRENCIES.map(currency => <label key={currency}><span>현금 {currency}</span><input aria-label={`현금 ${currency} 예산`} inputMode={currencyDigits(currency) ? 'decimal' : 'numeric'} type="number" min="0" max="1000000000000" step={currencyDigits(currency) ? '0.01' : '1'} value={draft.cash[currency]}
          onChange={event => setDraft(previous => ({ ...previous, cash: { ...previous.cash, [currency]: event.target.value } }))} /></label>)}
      </div></fieldset>
      <fieldset disabled={busy}><legend>카드 · 여행 중 사용할 원화 예산</legend><label><span>카드 KRW</span><input aria-label="카드 원화 예산" type="number" inputMode="numeric" min="0" max="1000000000000" step="1" value={draft.card} onChange={event => setDraft(previous => ({ ...previous, card: event.target.value }))} /></label></fieldset>
      <div className="payment-budget-actions"><button type="submit" disabled={busy} className="travel-secondary">{busy ? '저장 중…' : '예산 저장'}</button><button type="button" className="travel-secondary" disabled={busy} onClick={() => { setDraft(null); setError(''); }}>취소</button></div>
    </form>}
    {error && <p role="alert" className="travel-error-text">{error}</p>}
    {message && <p role="status">{message}</p>}
    <h3 className="payment-budget-subheading">등록된 통화별 예산·지출</h3>
    {currencies.length ? <table className="payment-currency-table payment-existing-budgets">
      <caption>기존 예산 DB와 결제완료 순지출 기준 · 충전·출금 배정액은 예산에 중복 합산하지 않습니다.</caption>
      <thead><tr><th scope="col">통화</th><th scope="col">등록 예산</th><th scope="col">사용액</th><th scope="col">잔액</th></tr></thead>
      <tbody>{currencies.map(item => <tr key={item.currency} aria-label={`통화별 ${item.currency}`}>
        <th scope="row"><strong>{item.currency}</strong><small>{CURRENCY_NAMES[item.currency]}</small></th>
        <td>{item.budget === null ? '미설정' : money(item.budget, item.currency, false)}<small>{item.origin}</small>
          {item.source?.cash !== null && item.source?.cash !== undefined && <small>현금 {money(item.source.cash, item.currency, false)}</small>}
          {item.source?.card !== null && item.source?.card !== undefined && <small>외화 잔액 {money(item.source.card, item.currency, false)}</small>}
          {item.source && item.source.cash === null && item.source.card === null && <small>결제수단 미지정</small>}</td>
        <td>{money(item.spent, item.currency, false)}{item.converted && <small>카드 원화 환산 포함</small>}</td>
        <td className={item.remaining < 0 ? 'travel-error-text' : undefined}>{item.budget === null ? '미설정' : money(item.remaining, item.currency, false)}{item.incomplete && <small>금액 미확인</small>}</td>
      </tr>)}</tbody>
    </table> : <p className="payment-budget-note">등록된 예산·지출이 없습니다. 예산을 설정하면 해당 통화가 표시됩니다.</p>}
    {cash.length > 0 && <h3 className="payment-budget-subheading">현금 · 통화별</h3>}
    {cash.length > 0 && <table className="payment-currency-table payment-cash-budgets">
      <caption>금액은 각 행의 통화 기준입니다. 미설정 예산은 0으로 간주하지 않습니다.</caption>
      <thead><tr><th scope="col">통화</th><th scope="col">설정 예산</th><th scope="col">사용액</th><th scope="col">잔액</th></tr></thead>
      <tbody>{cash.map(item => <tr key={item.currency} aria-label={`현금 ${item.currency}`}>
        <th scope="row"><strong>{item.currency}</strong><small>{CURRENCY_NAMES[item.currency]}</small></th>
        <td>{item.budget === null ? '미설정' : money(item.budget, item.currency, false)}</td>
        <td>{money(item.spent, item.currency, false)}<small>{item.count}건</small></td>
        <td className={item.remaining < 0 ? 'travel-error-text' : undefined}>{item.budget === null ? '미설정' : money(item.remaining, item.currency, false)}
          {item.remaining < 0 && <small>예산 초과</small>}{item.missing > 0 && <small>금액 미확인 {item.missing}건</small>}</td>
      </tr>)}</tbody>
    </table>}
    {totals.missingCurrency > 0 && <p className="payment-budget-note">통화 미입력·미지원 현금 {totals.missingCurrency}건은 집계에서 제외했습니다. 통화를 확인하면 잔액을 계산할 수 있습니다.</p>}
    {cards.length > 0 && <h3 className="payment-budget-subheading">카드 · 외화 예산</h3>}
    {cards.map(item => <Wallet key={item.currency} title={`카드 ${item.currency}`} item={item} />)}
    {config.card !== null || data.sections.expenses.some(item => item.fields.결제수단 === '카드' && item.fields.통화 === 'KRW')
      ? <Wallet title="카드 · 원화" item={totals.card} />
      : data.sections.expenses.some(item => item.fields.결제수단 === '카드') && <details><summary>카드 원화 환산 참고</summary><Wallet title="카드 · 원화" item={totals.card} /></details>}
    {totals.otherMethods.length > 0 && <p className="payment-budget-note">현금·카드 집계 제외: {totals.otherMethods.map(item => `${item.method} ${item.count}건`).join(' · ')}. 실제 결제수단을 확인해 주세요.</p>}
  </section>;
}
