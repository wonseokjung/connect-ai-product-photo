// Steps 2-5 and 8: clean white version, place on a canvas, paste the real pixels back, check the label.
import * as I from './img.mjs';

export const GREY = [190, 190, 190];

// where the product goes on a W x H canvas, as fractions (so the same box works at any size of the same shape)
export function layout(cut, W, H, {fill = 0.62, cx = 0.5, cy = null} = {}) {
  const s = Math.min((fill * W) / cut.w, (fill * H) / cut.h);
  const w = (cut.w * s) / W, h = (cut.h * s) / H;
  // stand a little below the middle when there is room (looks like it is standing on something)
  if (cy == null) cy = Math.min(0.5 + (1 - h) * 0.12, 1 - h / 2 - 0.02);
  return {cx: Math.min(Math.max(cx, w / 2), 1 - w / 2), cy: Math.min(Math.max(cy, h / 2), 1 - h / 2), w, h};
}

export function boxPx(box, W, H) {
  const pw = Math.max(1, Math.round(box.w * W)), ph = Math.max(1, Math.round(box.h * H));
  return {x: Math.round(box.cx * W - pw / 2), y: Math.round(box.cy * H - ph / 2), w: pw, h: ph};
}

// the real product, resized, on a transparent W x H layer
export async function placed(cut, box, W, H) {
  const b = boxPx(box, W, H);
  const prod = await I.resize(cut, b.w, b.h);
  return I.over(I.blank(W, H), prod, b.x, b.y);
}

// the canvas an AI engine starts from: product on plain grey
export const canvasFor = (layer) => I.over(I.blank(layer.w, layer.h, [...GREY, 255]), layer);

// soft contact shadow under the product (an ellipse, blurred), drawn on the background before the product
async function contactShadow(base, b, strength = 0.22) {
  const W = base.w, H = base.h;
  const ew = b.w * 0.92, eh = Math.max(6, b.h * 0.045), cx = b.x + b.w / 2, cy = b.y + b.h - eh * 0.25;
  const blur = Math.max(4, eh * 0.9);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur.toFixed(1)}"/></filter></defs>`
    + `<ellipse cx="${cx}" cy="${cy}" rx="${ew / 2}" ry="${eh / 2}" fill="rgb(40,36,32)" fill-opacity="${strength}" filter="url(#f)"/>`
    + `<ellipse cx="${cx}" cy="${cy - eh * 0.1}" rx="${ew * 0.36}" ry="${eh * 0.28}" fill="rgb(30,26,22)" fill-opacity="${strength * 1.3}" filter="url(#f)"/></svg>`;
  return I.over(base, await I.fromSvg(svg, W, H));
}

// the white engine: real product on pure white, soft natural shadow, nothing else
export async function whiteStudio(cut, W, H, {fill = 0.84, shadow = 'soft'} = {}) {
  const box = layout(cut, W, H, {fill, cy: 0.5});
  const layer = await placed(cut, box, W, H);
  let base = I.blank(W, H, [255, 255, 255, 255]);
  if (shadow !== 'none') base = await contactShadow(base, boxPx(box, W, H), shadow === 'strong' ? 0.36 : 0.26);
  // background stays pure white near the edges no matter what
  return {image: I.over(base, layer), box, layer};
}

// step 5: put the real product pixels back on top of a generated scene (edge eroded 1 px and feathered, like a mask brush)
export async function pasteBack(scene, layer, {erode = 1, feather = 1.2} = {}) {
  const a = I.alphaOf(layer);
  let m = I.morph(a, layer.w, layer.h, erode, 'min');
  m = await I.blurMask(m, layer.w, layer.h, feather);
  const out = {w: scene.w, h: scene.h, data: new Uint8Array(scene.data)};
  for (let i = 0; i < out.data.length; i += 4) out.data[i + 3] = 255;
  return I.over(out, layer, 0, 0, m);
}

// step 8a: is the label the photo's own pixels? mean error inside the product (4 px in from the edge), 0-255
export function labelError(finalIm, layer) {
  const a = I.alphaOf(layer);
  const inner = I.morph(a, layer.w, layer.h, 4, 'min');
  let sum = 0, n = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] < 250) continue;
    const k = i * 4;
    sum += Math.abs(finalIm.data[k] - layer.data[k]) + Math.abs(finalIm.data[k + 1] - layer.data[k + 1]) + Math.abs(finalIm.data[k + 2] - layer.data[k + 2]);
    n += 3;
  }
  return n ? sum / n : null;
}

// step 8c: ghost outline. Share of the product's area that the scene shows as product OUTSIDE our placement
// (grown by 2 % of the product height, so soft edges do not count). A second rim, handle or copy peeking out
// from behind the pasted product shows up here even when IoU still looks fine.
export function ghostArea(sceneMask, placeAlpha, W, H) {
  const bb = I.bbox(placeAlpha, W, H);
  if (!bb) return null;
  const grown = I.morph(placeAlpha, W, H, Math.max(2, Math.round(bb.h * 0.02)), 'max');
  let area = 0, extra = 0;
  for (let i = 0; i < placeAlpha.length; i++) {
    if (placeAlpha[i] > 127) area++;
    if (sceneMask[i] > 127 && grown[i] <= 127) extra++;
  }
  return area ? extra / area : null;
}

// step 8b: did the AI keep the product where we put it? IoU of the product found in the generated scene vs our placement
export function iou(maskA, maskB) {
  let inter = 0, uni = 0;
  for (let i = 0; i < maskA.length; i++) {
    const p = maskA[i] > 127, q = maskB[i] > 127;
    if (p && q) inter++;
    if (p || q) uni++;
  }
  return uni ? inter / uni : 0;
}

// marketplace main image rules we can measure: white edges, product whole and centred, no other objects on the edges
export function mainImageCheck(im, layer) {
  const W = im.w, H = im.h, band = Math.max(4, Math.round(Math.min(W, H) * 0.02));
  let notWhite = 0, edge = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x >= band && x < W - band && y >= band && y < H - band) continue;
    edge++;
    const k = (y * W + x) * 4;
    if (im.data[k] < 250 || im.data[k + 1] < 250 || im.data[k + 2] < 250) notWhite++;
  }
  const b = I.bbox(I.alphaOf(layer), W, H, 24);
  const whole = !!b && b.x >= 1 && b.y >= 1 && b.x + b.w <= W - 1 && b.y + b.h <= H - 1;
  const off = b ? Math.max(Math.abs(b.x + b.w / 2 - W / 2) / W, Math.abs(b.y + b.h / 2 - H / 2) / H) : 1;
  const fillShare = b ? Math.max(b.w / W, b.h / H) : 0;
  return {white_edges: notWhite / edge < 0.001, whole_product: whole, centred: off < 0.03, fill: Number(fillShare.toFixed(2))};
}
