// Reads a resume inside the applicant's own browser. The file is never uploaded.
export const MAX_FILE_MB = 10;
export const MIN_CHARS = 200;
export const MAX_CHARS = 20_000;
const MAX_PAGES = 15;

async function readPdf(bytes) {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      pages.push(items.map(item => item.str + (item.hasEOL ? '\n' : '')).join(''));
    }
    return pages.join('\n');
  } finally {
    task.destroy();
  }
}

export async function readDocx(bytes) {
  const { unzipSync, strFromU8 } = await import('fflate');
  // The size check stops a tiny file that unpacks into something enormous.
  const files = unzipSync(bytes, {
    filter: file => file.name === 'word/document.xml' && file.originalSize < 20_000_000,
  });
  const xml = files['word/document.xml'];
  if (!xml) throw new Error('Not a Word document');
  const text = strFromU8(xml)
    .replace(/<w:(tab|br)\b[^>]*>/g, ' ')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '');
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => entities[name]);
}

/** Returns the text, or throws an Error whose message can be shown to the applicant. */
export async function readResume(file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`That file is over ${MAX_FILE_MB} MB. Try a smaller one.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const startsWith = signature => signature.every((byte, i) => bytes[i] === byte);

  let text;
  try {
    if (startsWith([0x25, 0x50, 0x44, 0x46])) text = await readPdf(bytes);
    else if (startsWith([0x50, 0x4b, 0x03, 0x04])) text = await readDocx(bytes);
  } catch (error) {
    console.error('Resume could not be read:', error);
    throw new Error('We could not open that file. Paste your resume as text instead.', { cause: error });
  }
  if (text === undefined) throw new Error('Choose a PDF or a Word .docx file.');

  text = text.trim();
  if (text.length < MIN_CHARS) {
    throw new Error('That file has no readable text; it may be a scan. Paste your resume as text instead.');
  }
  return text.slice(0, MAX_CHARS);
}
