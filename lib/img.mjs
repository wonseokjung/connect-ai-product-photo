// Images as plain RGBA buffers {w, h, data}. sharp reads, resizes and writes; the pixel maths is ours.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

sharp.cache(false);

export async function load(file, {maxSide = 0} = {}) {
  let s = sharp(file, {limitInputPixels: 2e8}).rotate();
  if (maxSide) s = s.resize({width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true});
  const {data, info} = await s.ensureAlpha().raw().toBuffer({resolveWithObject: true});
  return {w: info.width, h: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length)};
}

export const blank = (w, h, rgba = [0, 0, 0, 0]) => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return {w, h, data};
};

const toSharp = (im) => sharp(Buffer.from(im.data.buffer, im.data.byteOffset, im.data.length), {raw: {width: im.w, height: im.h, channels: 4}});

export async function resize(im, w, h, kernel = 'lanczos3') {
  if (im.w === w && im.h === h) return {w, h, data: new Uint8Array(im.data)};
  const {data} = await toSharp(im).resize(w, h, {fit: 'fill', kernel}).raw().toBuffer({resolveWithObject: true});
  return {w, h, data: new Uint8Array(data.buffer, data.byteOffset, data.length)};
}

export async function save(im, file, {quality = 93} = {}) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  let s = toSharp(im);
  if (/\.jpe?g$/i.test(file)) s = s.flatten({background: '#ffffff'}).jpeg({quality, mozjpeg: true, chromaSubsampling: '4:4:4'});
  else if (/\.webp$/i.test(file)) s = s.webp({quality});
  else s = s.png();
  await s.toFile(file);
  return file;
}

// one channel <-> image
export function alphaOf(im) {
  const a = new Uint8Array(im.w * im.h);
  for (let i = 0; i < a.length; i++) a[i] = im.data[i * 4 + 3];
  return a;
}

export async function blurMask(mask, w, h, sigma) {
  if (sigma < 0.3) return new Uint8Array(mask);
  const {data} = await sharp(Buffer.from(mask), {raw: {width: w, height: h, channels: 1}}).blur(sigma).extractChannel(0).raw().toBuffer({resolveWithObject: true});
  if (data.length !== mask.length) throw new Error('blurMask: channel count');
  return new Uint8Array(data.buffer, data.byteOffset, data.length);
}

// min filter (erode) or max filter (dilate) with a square window of radius r, separable
export function morph(mask, w, h, r, op = 'min') {
  if (r <= 0) return new Uint8Array(mask);
  const pick = op === 'min' ? Math.min : Math.max;
  const tmp = new Uint8Array(mask.length), out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = mask[row + x];
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) v = pick(v, mask[row + k]);
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = tmp[y * w + x];
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) v = pick(v, tmp[k * w + x]);
      out[y * w + x] = v;
    }
  }
  return out;
}

// bounding box of mask > thr: {x, y, w, h} or null
export function bbox(mask, w, h, thr = 24) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > thr) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1};
}

export function crop(im, {x, y, w, h}) {
  const out = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) out.set(im.data.subarray(((y + r) * im.w + x) * 4, ((y + r) * im.w + x + w) * 4), r * w * 4);
  return {w, h, data: out};
}

// put `top` over `base` at (x, y), top's own alpha times an optional mask (same size as top), in place on base
export function over(base, top, x = 0, y = 0, mask = null) {
  for (let r = 0; r < top.h; r++) {
    const by = y + r;
    if (by < 0 || by >= base.h) continue;
    for (let c = 0; c < top.w; c++) {
      const bx = x + c;
      if (bx < 0 || bx >= base.w) continue;
      const ti = (r * top.w + c) * 4, bi = (by * base.w + bx) * 4;
      let a = top.data[ti + 3] / 255;
      if (mask) a *= mask[r * top.w + c] / 255;
      if (a <= 0) continue;
      const ba = base.data[bi + 3] / 255, oa = a + ba * (1 - a);
      for (let k = 0; k < 3; k++) base.data[bi + k] = Math.round((top.data[ti + k] * a + base.data[bi + k] * ba * (1 - a)) / (oa || 1));
      base.data[bi + 3] = Math.round(oa * 255);
    }
  }
  return base;
}

export const flatten = (im, rgb = [255, 255, 255]) => over(blank(im.w, im.h, [...rgb, 255]), im);

export async function fromSvg(svg, w, h) {
  const {data, info} = await sharp(Buffer.from(svg)).resize(w, h, {fit: 'fill'}).ensureAlpha().raw().toBuffer({resolveWithObject: true});
  return {w: info.width, h: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length)};
}

export async function encode(im, fmt = 'png') {
  const s = toSharp(im);
  return (fmt === 'jpg' ? s.flatten({background: '#ffffff'}).jpeg({quality: 92}) : s.png()).toBuffer();
}

export async function decode(buf) {
  const {data, info} = await sharp(buf).rotate().ensureAlpha().raw().toBuffer({resolveWithObject: true});
  return {w: info.width, h: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length)};
}
