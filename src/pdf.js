import { linesToText, toLines } from './pdf-text.js';

const VENDOR = new URL('../vendor/pdfjs/', import.meta.url).href;
const CHUNK = 256 * 1024;

export async function isPdf(file) {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  return new TextDecoder('latin1').decode(head).includes('%PDF-');
}

// 사용자에게 그대로 보여줄 수 있는 실패
export class NoTextError extends Error {}

// 스캔한 책은 수백 MB라 통째로 읽으면 폰이 버티지 못한다. pdf.js가 달라는 부분만 읽는다.
function rangeReader(pdfjs, file, onError) {
  const transport = new pdfjs.PDFDataRangeTransport(file.size, null);
  transport.requestDataRange = (begin, end) => {
    file.slice(begin, end).arrayBuffer()
      .then((buffer) => transport.onDataRange(begin, new Uint8Array(buffer)), onError);
  };
  return transport;
}

export async function readPdfText(file, onProgress) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs'); // PDF를 열 때만 내려받는다.
  pdfjs.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker.min.mjs`;
  let failRead;
  const readFailure = new Promise((_, reject) => { failRead = reject; });
  const task = pdfjs.getDocument({
    range: rangeReader(pdfjs, file, failRead),
    rangeChunkSize: CHUNK,
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    cMapUrl: `${VENDOR}cmaps/`,
    cMapPacked: true,
  });
  const read = async () => {
    const pdf = await task.promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      pages.push(toLines((await page.getTextContent()).items));
      page.cleanup();
      onProgress(number, pdf.numPages);
    }
    return linesToText(pages);
  };
  try {
    const text = await Promise.race([read(), readFailure]);
    if (!text) throw new NoTextError('이 PDF에는 글자가 들어 있지 않아요. 스캔한 책이면 글자 인식(OCR)을 먼저 해야 해요.');
    return text;
  } finally {
    task.destroy();
  }
}
