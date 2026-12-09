import { useEffect, useState } from 'react';
export default function QuickLogOriginals({ row, vault }) {
  const [files, setFiles] = useState([]);
  useEffect(() => {
    const urls = [], controller = new AbortController();
    const items = row.files || row.attachments || [];
    Promise.all(items.map(async item => {
      try {
        let blob;
        if (row.original) blob = await vault.blob(row.captureId, item);
        else {
          if (item.uploadState !== 'complete') throw Error();
          const response = await fetch(`/api/travel-log/uploads/${item.attachmentId}`, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
          if (!response.ok) throw Error(); blob = new Blob([await response.arrayBuffer()], { type: item.mimeType });
        }
        if (controller.signal.aborted) return null;
        const url = URL.createObjectURL(blob); urls.push(url); return { ...item, url };
      } catch { return { ...item, unavailable: true }; }
    })).then(values => { if (!controller.signal.aborted) setFiles(values.filter(Boolean)); });
    return () => { controller.abort(); for (const url of urls) URL.revokeObjectURL(url); };
  }, [row, vault]);
  return <section aria-label="원본 자료"><h4>원본 자료 · 자동 분석 안 함</h4>{files.map(file => <figure key={file.attachmentId}>
    {file.url && file.mimeType.startsWith('image/') && <img src={file.url} alt={file.originalName || '기록 원본'} loading="lazy" />}
    {file.url && file.mimeType.startsWith('audio/') && <audio src={file.url} controls preload="metadata" />}
    <figcaption>{file.originalName || '원본 파일'} · {file.uploadState === 'complete' ? '서버 첨부 확인' : '기기 보관·전송 대기'}</figcaption>
    {file.url ? <a href={file.url} download={file.originalName || 'travel-original'}>원본 내려받기</a> : <p>원본을 읽지 못했습니다. 첨부 완료로 표시하지 않습니다.</p>}
  </figure>)}</section>;
}
