// engine "gemini": Google's image model with YOUR OWN API key (env GEMINI_API_KEY). Paid per image, not free.
// Prices we read on Google's pricing page on 2026-11-24 (check before you run): about US$0.034-0.07 per 1K image
// depending on the model. Gemini images carry an invisible SynthID watermark.
// The key is read from the environment and sent only to Google's API. It is never printed or written to a file.
import * as I from '../img.mjs';

export const name = 'gemini';
export const DEFAULT_MODEL = 'gemini-3.1-flash-image-preview';
export const PRICE_NOTE = 'paid per image on your Google account (about US$0.03-0.07 per 1K image, read 2026-11-24; check ai.google.dev pricing)';
const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

export const hasKey = (env = process.env) => !!(env.GEMINI_API_KEY || env.GOOGLE_API_KEY);

export function nearestRatio(w, h) {
  const r = w / h;
  return RATIOS.reduce((best, s) => {
    const [a, b] = s.split(':').map(Number);
    return Math.abs(Math.log(a / b / r)) < Math.abs(Math.log(best[0] / best[1] / r)) ? [a, b, s] : best;
  }, [1, 1, '1:1'])[2];
}

export async function generate({canvas, prompt, model = process.env.GEMINI_IMAGE_MODEL || DEFAULT_MODEL}) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) throw new Error('engine gemini needs your own key in the GEMINI_API_KEY environment variable. It is paid per image.');
  const t = Date.now();
  const body = {
    contents: [{role: 'user', parts: [{text: prompt}, {inline_data: {mime_type: 'image/png', data: (await I.encode(canvas, 'png')).toString('base64')}}]}],
    generationConfig: {responseModalities: ['IMAGE'], imageConfig: {aspectRatio: nearestRatio(canvas.w, canvas.h)}},
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': key}, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(j.error && j.error.message) || 'request failed'}`);
  const part = (j.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
  if (!part) throw new Error('Gemini returned no image (it may have refused the request). Try another theme.');
  const img = await I.decode(Buffer.from((part.inlineData || part.inline_data).data, 'base64'));
  const scene = await I.resize(img, canvas.w, canvas.h);
  return {scene, seconds: (Date.now() - t) / 1000, model};
}
