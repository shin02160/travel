import { useRef, useState } from 'react';
import { PhotoLightbox } from './TravelGallery.jsx';
import './ReceiptImages.css';

function ReceiptThumbnail({ image, onOpen, index, title }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (!image.src) return <li className="receipt-image-unavailable">{image.title} · 지원하지 않는 첨부파일입니다. Notion 원본에서 확인해 주세요.</li>;
  if (failed) return <li className="receipt-image-unavailable" role="status">
    <p>영수증 이미지를 불러오지 못했습니다.</p>
    <button type="button" className="travel-link-button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>다시 시도</button>
    <p>계속 표시되지 않으면 새로고침 후 여행 비밀번호를 다시 확인해 주세요.</p>
  </li>;
  return <li><button type="button" className="receipt-image-preview" onClick={onOpen}
    aria-label={`${title} 첨부 이미지 ${index + 1} 크게 보기`}>
    <img key={attempt} src={image.src} alt={`${title} 영수증 이미지 ${index + 1}`} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    <span>{image.title} · 크게 보기</span>
  </button></li>;
}

export default function ReceiptImages({ images = [], title }) {
  const [selected, setSelected] = useState(null);
  const opener = useRef(null);
  if (!images.length) return <p className="journey-readonly-note">첨부된 영수증 이미지가 없습니다.</p>;
  return <div className="receipt-images">
    <ul className="receipt-image-grid">{images.map((image, index) => <ReceiptThumbnail key={image.id} image={image} index={index} title={title}
      onOpen={event => { opener.current = event.currentTarget; setSelected(index); }} />)}</ul>
    {selected !== null && images[selected] && <PhotoLightbox photos={images} index={selected} setIndex={setSelected}
      opener={opener} onClose={() => setSelected(null)} />}
  </div>;
}
