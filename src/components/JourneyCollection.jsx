import { Icon } from '../icons.jsx';
import { formatDateTime } from '../dateDisplay.js';
import { journeyCollection, journeyCountdown, journeyStage } from '../journeyPresentation.js';
import StatusChips from './StatusChips.jsx';
import JourneyCover from './JourneyCover.jsx';
import { useEffect, useRef } from 'react';

function JourneyCard({ trip, now, onSelect, diary = false, disabled = false }) {
  return <li><article className={`journey-card${diary ? ' journey-card-diary' : ''}`}>
    <JourneyCover key={trip.id} trip={trip} photoSrc={`/api/trips/${trip.id}?section=cover`} />
    <div className="journey-card-copy"><div className="travel-item-heading">
      <h3><button type="button" disabled={disabled} onClick={() => onSelect(trip.id)}>{trip.title}</button></h3><StatusChips statuses={{ 상태: trip.fields.상태 }} /></div>
      {trip.fields.여행기간 && <p className="journey-dates">{formatDateTime(trip.fields.여행기간)}</p>}
      {trip.fields.여행지 && <p>{trip.fields.여행지}</p>}
      {journeyCountdown(trip, now) && <span className="journey-countdown">{journeyCountdown(trip, now)}</span>}
    </div>
  </article></li>;
}

export default function JourneyCollection({ trips, now, navigate, enteringTrip = null, entryError = '' }) {
  const groups = journeyCollection(trips);
  const featured = groups.featured;
  const active = featured && journeyStage(featured) === 'active';
  const errorRef = useRef(null);
  useEffect(() => {
    if (entryError) errorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [entryError]);
  return <section className="journey-home" aria-labelledby="travel-list-title">
    <header className="journey-home-heading"><div><p className="journey-kicker" lang="en">Your travel collection</p>
      <h1 id="travel-list-title">여행을 펼치는 곳.</h1><p>다가오는 여정부터, 오래 간직할 순간까지.</p></div><span>{trips.length}개의 여행</span></header>
    {featured && <article className="journey-feature" aria-label={active ? '진행 중인 대표 여행' : '가장 가까운 예정 여행'}>
      <div className="journey-feature-copy"><p className="journey-kicker" lang="en">{active ? 'On the journey' : 'Next journey'}</p>
        <div className="journey-feature-title"><h2>{featured.title}</h2><StatusChips statuses={{ 상태: featured.fields.상태 }} /></div>
        {featured.fields.여행지 && <p className="journey-feature-place">{featured.fields.여행지}</p>}
        <p className="journey-dates">{formatDateTime(featured.fields.여행기간) || '여행 기간 미등록'}</p>
        {journeyCountdown(featured, now) && <p className="journey-countdown">{journeyCountdown(featured, now)}</p>}
        <button type="button" disabled={Boolean(enteringTrip)} className="travel-primary" onClick={() => navigate(featured.id, active ? 'today' : 'overview')}>
          {enteringTrip === featured.id ? '잠금 확인 중…' : active ? '오늘 일정 확인' : '여행 펼쳐보기'}<Icon name="arrowRight" size={18} /></button>
        <p className="journey-feature-note">목록에서 진입할 때마다 PIN을 확인합니다.</p>
      </div>
      <JourneyCover key={featured.id} trip={featured} photoSrc={`/api/trips/${featured.id}?section=cover`} />
    </article>}
    {entryError && <p ref={errorRef} className="travel-error-text" role="alert">{entryError}</p>}
    {[
      ['active', '지금, 여행 중', '진행 중인 여행을 놓치지 않도록.'],
      ['planned', '다가오는 여정', '다음 여행의 시작을 준비해 보세요.'],
      ['completed', '지난 여행, 남겨 둔 순간', '다시 펼쳐 보는 여행 컬렉션.'],
      ['cancelled', '취소된 여행', '기존 여행 정보는 계속 확인할 수 있습니다.'],
    ].map(([key, title, description]) => {
      const visible = groups[key].filter(trip => trip.id !== featured?.id);
      const label = visible.length < groups[key].length ? key === 'active' ? '다른 진행 중 여행' : '다른 예정 여행' : title;
      return visible.length > 0 && <section className={`journey-collection journey-collection-${key}`} key={key} aria-label={label}>
        <header><div><h2>{label}</h2><p>{description}</p></div><span>{visible.length}개</span></header>
        <ul className="journey-collection-grid">{visible.map(trip => <JourneyCard key={trip.id} trip={trip} now={now} onSelect={navigate} diary={key === 'completed'} disabled={Boolean(enteringTrip)} />)}</ul>
      </section>;
    })}
    {!trips.length && <div className="travel-empty"><h2>아직 등록된 여행이 없습니다.</h2><p>Notion에 여행이 등록되면 이곳에 표시됩니다.</p></div>}
    <footer className="journey-home-footer"><span lang="en">Plan. Explore. Remember.</span><p>My Travel Hub</p></footer>
  </section>;
}
