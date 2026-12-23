// Reads a photo, a screenshot or a PDF on this device. All files come from this site, and the picture is never sent.
import t from '/text/en.js';

const MAX_PAGES = 5;
const MAX_SIDE = 2600; // larger pictures only take longer

let engine = null;
async function recognise(picture, path, tell) {
  engine ??= import(`${path}/tesseract.js`).then(({ default: { createWorker } }) => createWorker(['eng', 'ara'], 1, {
    workerPath: `${path}/worker.js`, corePath: path, langPath: path,
    workerBlobURL: false, // the worker runs under this site's own security rules
    logger: (m) => { if (m.status === 'recognizing text') recognise.tell?.(t.start.reading(Math.round(m.progress * 100)), m.progress * 100); },
  })).catch((error) => { engine = null; throw error; });
  recognise.tell = tell;
  const worker = await engine;
  return (await worker.recognize(picture)).data.text;
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // a see-through screenshot would otherwise turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function readPicture(file, path, tell) {
  const picture = await createImageBitmap(file); // also turns a phone photo the right way up
  const long = Math.max(picture.width, picture.height);
  // Small screenshots read better when enlarged; huge photos are reduced.
  const scale = Math.min(MAX_SIDE / long, long < 1400 ? 2 : 1);
  const { canvas, context } = canvasOf(picture.width * scale, picture.height * scale);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return recognise(canvas, path, tell);
}

// Puts the pieces of a PDF line back together.
const lines = (items) => items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('');

async function readPdf(file, path, tell) {
  const pdfjs = await import(`${path}/pdf.js`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${path}/pdf.worker.js`;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), wasmUrl: `${path}/wasm/`, isEvalSupported: false }).promise;
  const pages = Math.min(pdf.numPages, MAX_PAGES);
  const parts = [];
  for (let n = 1; n <= pages; n++) {
    tell(t.start.readPage(n, pages), ((n - 1) / pages) * 100);
    const page = await pdf.getPage(n);
    let text = lines((await page.getTextContent()).items);
    if (text.replace(/\s/g, '').length < 20) { // a scan: a picture inside a PDF
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.5, MAX_SIDE / Math.max(size.width, size.height)) });
      const { canvas, context } = canvasOf(viewport.width, viewport.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      text = await recognise(canvas, path, tell);
    }
    parts.push(text);
  }
  await pdf.loadingTask.destroy();
  return parts.join('\n');
}

export async function readDocument(file, path, tell) {
  const text = await (file.type === 'application/pdf' ? readPdf : readPicture)(file, path, tell);
  return text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
