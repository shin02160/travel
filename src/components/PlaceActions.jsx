import { useState } from 'react';
import { safeScheduleMapUrl } from '../mapLinks.js';

export default function PlaceActions({ address, mapUrl }) {
  const [message, setMessage] = useState('');
  const map = safeScheduleMapUrl(mapUrl);
  return <>
    <div className="travel-planning-actions">
      {map && <a href={map} target="_blank" rel="noopener noreferrer">지도 열기</a>}
      {address && typeof navigator !== 'undefined' && navigator.clipboard?.writeText && <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(address); setMessage('주소를 복사했습니다.'); }
        catch { setMessage('복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.'); }
      }}>주소 복사</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </>;
}
