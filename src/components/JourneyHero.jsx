import JourneyCover from './JourneyCover.jsx';
import { journeyStage, journeyCountdown } from '../journeyPresentation.js';
import { formatDateTime } from '../dateDisplay.js';
import StatusChips from './StatusChips.jsx';

export default function JourneyHero({ trip, tab, tabLabel, now, photoSrc, onSelectTab, hasPhotos }) {
  const stage = journeyStage(trip);
  const overview = tab === 'overview';
  const action = stage === 'active' ? ['today', '오늘 일정 확인'] : stage === 'completed' && hasPhotos
    ? ['photos', '사진 모아보기'] : stage === 'completed' || stage === 'cancelled' ? ['schedule', '등록된 일정 보기'] : ['checklist', '여행 준비 확인'];
  return <header className={`journey-trip-hero${overview ? '' : ' journey-context-header'}`} data-stage={stage}>
    <div className="journey-trip-title"><p className="journey-kicker">{overview ? stage === 'completed' ? '다시 펼치는 여정' : stage === 'active' ? '지금의 여정' : '여행 개요' : tabLabel}</p>
      <div className="travel-item-heading"><h1>{trip.title}</h1><StatusChips statuses={{ 상태: trip.fields.상태 }} /></div>
      {trip.fields.여행지 && <p className="journey-feature-place">{trip.fields.여행지}</p>}
      <p className="journey-dates">{formatDateTime(trip.fields.여행기간) || '여행 기간 미등록'}</p>
      {overview && <div className="journey-trip-actions">{journeyCountdown(trip, now) && <span className="journey-countdown">{journeyCountdown(trip, now)}</span>}
        <button type="button" className="travel-primary" onClick={() => onSelectTab(action[0])}>{action[1]}</button></div>}
    </div>
    {overview && <JourneyCover key={`${trip.id}:${photoSrc}`} trip={trip} photoSrc={photoSrc} />}
  </header>;
}
