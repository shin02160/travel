import { useState } from 'react';
import { canExportTravel, renderOfflineTravel, travelSummaryFilename } from '../offlineTravel.js';
import './TravelPlanning.css';

export default function OfflineSummaryExport({ data, lastRead }) {
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState('');
  const download = () => {
    const savedAt = Date.now();
    if (!accepted || !canExportTravel(data, savedAt)) {
      setMessage('조회 권한이 만료되었습니다. 여행 목록에서 PIN으로 다시 진입해 주세요.');
      return;
    }
    const url = URL.createObjectURL(new Blob([renderOfflineTravel(data, { savedAt, lastRead })], { type: 'text/html;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = travelSummaryFilename(data.trip.title);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('오프라인 요약 파일의 다운로드를 요청했습니다.');
  };
  return <details className="travel-reader-card travel-offline-export">
    <summary>오프라인 여행 요약 저장</summary>
    <p>일정·활동·이동 기록·후보·예약·숙소 주소와 메모를 HTML 파일로 저장합니다. 지도·사진·실시간 날씨는 포함하지 않으며 Notion 변경은 자동 반영되지 않습니다.</p>
    <label><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /> 저장 파일에는 PIN 보호가 없으며, 파일을 가진 사람이 내용을 볼 수 있음을 확인했습니다.</label>
    <button type="button" disabled={!accepted} onClick={download}>요약 파일 다운로드</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
