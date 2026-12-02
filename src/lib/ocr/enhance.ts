/**
 * Prepares a Wrapped screenshot for OCR, in place, on raw RGBA pixels.
 *
 * Wrapped cards put light (lime/white) text on a dark, grainy background.
 * Tesseract reads dark-on-light best, so this converts to grayscale, inverts,
 * and stretches contrast between the 1st and 99th percentile.
 *
 * Shared by the browser (canvas ImageData) and the Node tests (sharp raw
 * buffers) so both run exactly the same pipeline.
 */
export function enhanceForOcr(pixels: Uint8ClampedArray | Uint8Array, channels = 4): void {
  const count = Math.floor(pixels.length / channels);
  if (count === 0) return;

  const values = new Uint8Array(count);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < count; i++) {
    const o = i * channels;
    const gray = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
    const inverted = 255 - Math.round(gray);
    values[i] = inverted;
    histogram[inverted]++;
  }

  const low = percentile(histogram, count, 0.01);
  const high = percentile(histogram, count, 0.99);
  const range = Math.max(1, high - low);

  for (let i = 0; i < count; i++) {
    const stretched = Math.min(255, Math.max(0, Math.round(((values[i] - low) * 255) / range)));
    const o = i * channels;
    pixels[o] = stretched;
    pixels[o + 1] = stretched;
    pixels[o + 2] = stretched;
    if (channels === 4) pixels[o + 3] = 255;
  }
}

function percentile(histogram: Uint32Array, total: number, fraction: number): number {
  const target = total * fraction;
  let seen = 0;
  for (let value = 0; value < 256; value++) {
    seen += histogram[value];
    if (seen >= target) return value;
  }
  return 255;
}

/** Upscale factor so small screenshots reach ~1000px wide, capped to keep OCR fast. */
export function ocrScale(width: number): number {
  if (width <= 0) return 1;
  return Math.min(3, Math.max(1, 1000 / width));
}
