import { formatRecordDateTime } from '../dateDisplay.js';
import { Icon } from '../icons.jsx';
import PlaceActions from './PlaceActions.jsx';

export default function BookingSummary({ row, tripZone }) {
  const type = row.fields.예약유형;
  const useDate = row.fields.이용일;
  const location = row.briefing?.location || row.location;
  const address = row.briefing?.address || row.address;
  return <div className="journey-booking-summary" data-kind={type === '항공' ? 'flight' : type === '숙소' ? 'stay' : 'transport'}>
    <div className="journey-booking-kind"><Icon name={type === '항공' ? 'plane' : type === '숙소' ? 'hotel' : 'train'} size={23} /><span>{type || '유형 미등록'}</span></div>
    <div className="journey-booking-use"><span>{type === '숙소' ? '체크인 · 체크아웃 / 이용일' : '이용일 · 현지 시각'}</span>
      <strong className="travel-number">{useDate ? formatRecordDateTime(useDate, row, tripZone, row.date ? '일시' : '이용일') : '이용일 미등록'}</strong>
      {location && <p>{location}</p>}
      {address && <div className="journey-booking-address"><span>현지 주소</span><p>{address}</p><PlaceActions address={address} /></div>}
    </div>
  </div>;
}
