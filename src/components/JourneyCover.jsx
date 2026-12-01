import { useState } from 'react';
import { Icon } from '../icons.jsx';

// Existing destination assets, identified as representative imagery, not personal photos.
const COVERS = {
  '41d6d8c5-8de1-81ca-a669-c3b27d75a996': 'destination-mokpo.svg',
  '4176d8c5-8de1-81e2-8644-f3b66935e8e4': 'destination-busan.png',
  '4136d8c5-8de1-81ce-a4c8-dbda8e993076': 'destination-shanghai.jpg',
  '4136d8c5-8de1-81f4-a070-e07878964af0': 'destination-guangzhou.jpg',
};
export default function JourneyCover({ trip, photoSrc, className = '' }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [assetFailed, setAssetFailed] = useState(false);
  const asset = !assetFailed && COVERS[trip.id];
  return <figure className={`journey-cover ${className}`} data-source={photoLoaded ? 'photo' : asset ? 'destination' : photoSrc && !photoFailed ? 'pending' : 'none'}>
    <div className="journey-cover-placeholder" aria-hidden="true"><Icon name="map" size={36} /><span>여정을 담을 한 장</span></div>
    {asset && <img src={`${import.meta.env.BASE_URL}${asset}`} alt={`${trip.fields.여행지 || trip.title} 대표 이미지`} loading="lazy" decoding="async" onError={() => setAssetFailed(true)} />}
    {photoSrc && !photoFailed && <img src={photoSrc} alt={`${trip.title}에 등록된 대표 사진`} loading="lazy" decoding="async"
      onLoad={() => setPhotoLoaded(true)} onError={() => { setPhotoFailed(true); setPhotoLoaded(false); }} />}
    <figcaption>{photoLoaded ? '등록된 여행 사진' : asset ? '여행지 대표 이미지' : '대표 사진 미등록'}</figcaption>
  </figure>;
}
