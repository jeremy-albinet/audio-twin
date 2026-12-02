// Browser-only OCR. Runs tesseract.js in a Web Worker; screenshots never leave the device.
// The language model (e.g. "ita") is downloaded once from the tesseract.js CDN and cached by the browser.
import { enhanceForOcr, ocrScale } from "./enhance";
import { detectCardKind, type CardKind, type OcrWord } from "./parse";

export interface OcrResult {
  text: string;
  words: OcrWord[];
  kinds: CardKind[];
}

async function toEnhancedCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = ocrScale(bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not supported in this browser.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  enhanceForOcr(image.data);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export async function readTwinCards(
  files: File[],
  language: string,
  onProgress: (fraction: number) => void,
): Promise<OcrResult> {
  const { createWorker } = await import("tesseract.js");
  let current = 0;
  const worker = await createWorker(language, 1, {
    logger: (m) => {
      if (m.status === "recognizing text") onProgress((current + m.progress) / files.length);
    },
  });

  try {
    const texts: string[] = [];
    const words: OcrWord[] = [];
    for (const [index, file] of files.entries()) {
      current = index;
      const canvas = await toEnhancedCanvas(file);
      const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
      texts.push(data.text);
      for (const block of data.blocks ?? []) {
        for (const paragraph of block.paragraphs) {
          for (const line of paragraph.lines) {
            for (const word of line.words) words.push({ text: word.text, confidence: word.confidence });
          }
        }
      }
    }
    onProgress(1);
    return { text: texts.join("\n"), words, kinds: texts.map(detectCardKind) };
  } finally {
    await worker.terminate();
  }
}
