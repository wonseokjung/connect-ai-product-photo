// Step 1: cut the product out of the phone photo.
// Default: BiRefNet (MIT) as an ONNX file, run on the CPU with onnxruntime-node. No Python, no GPU needed.
// The model file is downloaded once (about 224 MB) into the models folder. We never ship model weights.
// Other ways: --cutout rembg (Python rembg through uvx), --cutout comfy (ComfyUI's own BiRefNet node), --cutout none (PNG that is already transparent).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import * as I from './img.mjs';

export const MODELS = {
  lite: {file: 'BiRefNet-general-lite.onnx', url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx', mb: 224, rembg: 'birefnet-general-lite'},
  full: {file: 'BiRefNet-general.onnx', url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx', mb: 973, rembg: 'birefnet-general'},
};
export const modelDir = (env = process.env) => env.CONNECT_AI_PHOTO_MODELS || path.join(os.homedir(), '.cache', 'connect-ai-product-photo', 'models');
export const modelPath = (which = 'lite', env = process.env) => path.join(modelDir(env), MODELS[which].file);

export async function ensureModel(which = 'lite', log = console.log) {
  const p = modelPath(which);
  if (fs.existsSync(p) && fs.statSync(p).size > 1e6) return p;
  const m = MODELS[which];
  fs.mkdirSync(path.dirname(p), {recursive: true});
  log(`  cutout model: downloading BiRefNet ${which} (${m.mb} MB, MIT) once, to ${p}`);
  const res = await fetch(m.url, {redirect: 'follow'});
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status}). Download it yourself from ${m.url} and put it at ${p}`);
  const part = p + '.part', out = fs.createWriteStream(part);
  const total = Number(res.headers.get('content-length')) || m.mb * 1e6;
  let got = 0, shown = 0;
  for await (const chunk of res.body) {
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
    got += chunk.length;
    const pct = Math.floor((got / total) * 10);
    if (pct > shown) { shown = pct; process.stdout.write(`    ${pct * 10}%`); }
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  process.stdout.write('\n');
  fs.renameSync(part, p);
  return p;
}

let session = null, sessionFile = null, ort = null;
async function getSession(file) {
  if (session && sessionFile === file) return session;
  ort = ort || (await import('onnxruntime-node')).default;
  session = await ort.InferenceSession.create(file, {executionProviders: ['cpu'], graphOptimizationLevel: 'all'});
  sessionFile = file;
  return session;
}

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], S = 1024;

// BiRefNet ONNX: 1024x1024 RGB, ImageNet normalisation, one logit map out -> sigmoid -> mask at the photo size
export async function maskOnnx(photo, which = 'lite', log) {
  const file = await ensureModel(which, log);
  const s = await getSession(file);
  const small = await I.resize(photo, S, S, 'cubic');
  const f = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) for (let c = 0; c < 3; c++) f[c * S * S + i] = (small.data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const out = await s.run({[s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S])});
  const o = out[s.outputNames[0]].data;
  const m = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { const v = Math.round(255 / (1 + Math.exp(-o[i]))); m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = v; m[i * 4 + 3] = 255; }
  const big = await I.resize({w: S, h: S, data: m}, photo.w, photo.h, 'cubic');
  const mask = new Uint8Array(photo.w * photo.h);
  for (let i = 0; i < mask.length; i++) mask[i] = big.data[i * 4];
  return mask;
}

function maskRembg(file, which, tmpDir) {
  const out = path.join(tmpDir, 'rembg_mask.png');
  const args = ['i', '-om', '-m', MODELS[which].rembg, file, out];
  const direct = spawnSync('rembg', args, {stdio: 'pipe'});
  if (direct.error || direct.status !== 0) {
    const r = spawnSync('uvx', ['--from', 'rembg[cpu,cli]', 'rembg', ...args], {stdio: 'pipe'});
    if (r.error || r.status !== 0) throw new Error('rembg did not run. Install uv (https://docs.astral.sh/uv/) or `pip install "rembg[cpu,cli]"`, or use the default --cutout birefnet.');
  }
  return out;
}

// keep the product, drop small specks that are far from it (a notebook corner, dust)
export function keepMain(mask, w, h, minShare = 0.12) {
  const lab = new Int32Array(w * h).fill(-1), sizes = [];
  const stack = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 128 || lab[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    stack.push(i); lab[i] = id;
    while (stack.length) {
      const p = stack.pop(); n++;
      const x = p % w, y = (p - x) / w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && lab[q] < 0 && mask[q] >= 128) { lab[q] = id; stack.push(q); }
      }
    }
    sizes.push(n);
  }
  if (sizes.length <= 1) return mask;
  let big = 0;
  for (const s of sizes) if (s > big) big = s;
  const keep = sizes.map((n) => n >= big * minShare);
  // soft edge pixels (<128) belong to whatever solid part is near; drop them if the nearest solid part is dropped
  const drop = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) if (lab[i] >= 0 && !keep[lab[i]]) drop[i] = 1;
  const grown = I.morph(drop, w, h, 3, 'max');
  const out = new Uint8Array(mask);
  for (let i = 0; i < out.length; i++) if (grown[i] && !(lab[i] >= 0 && keep[lab[i]])) out[i] = 0;
  return out;
}

// photo + mask -> transparent product, trimmed to its box (4 px margin)
export function applyMask(photo, mask) {
  const rgba = {w: photo.w, h: photo.h, data: new Uint8Array(photo.data)};
  for (let i = 0; i < mask.length; i++) rgba.data[i * 4 + 3] = mask[i] < 6 ? 0 : Math.min(mask[i], photo.data[i * 4 + 3]);
  const b = I.bbox(I.alphaOf(rgba), rgba.w, rgba.h, 24);
  if (!b) return null;
  const pad = 4, x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return I.crop(rgba, {x, y, w: Math.min(rgba.w, b.x + b.w + pad) - x, h: Math.min(rgba.h, b.y + b.h + pad) - y});
}

// a PNG that is already cut out: more than 0.1 % of its pixels are not fully opaque
function hasRealAlpha(im) {
  let clear = 0;
  for (let i = 3; i < im.data.length; i += 4) if (im.data[i] < 250) clear++;
  return clear > im.w * im.h * 0.001;
}

// does the product run off the photo? (solid product pixels on the outer 0.5 % of the frame, excluding the bottom edge where it stands)
export function touchesEdge(mask, w, h) {
  const b = Math.max(1, Math.round(Math.min(w, h) * 0.005));
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!(x < b || x >= w - b || y < b)) continue;
    if (mask[y * w + x] > 200) n++;
  }
  return n > b * 20;
}

// main entry: file -> {cut, how, seconds}
export async function cutout(file, {method = 'birefnet', model = 'lite', tmpDir = os.tmpdir(), comfyUrl, log = () => {}} = {}) {
  const t = Date.now();
  const photo = await I.load(file, {maxSide: 3000});
  let mask, how = method;
  if (method === 'none' || (method === 'auto-alpha' || method === 'birefnet') && hasRealAlpha(photo)) {
    mask = I.alphaOf(photo); how = 'photo alpha';
  } else if (method === 'rembg') {
    const m = await I.load(maskRembg(file, model, tmpDir));
    mask = new Uint8Array(m.w * m.h);
    for (let i = 0; i < mask.length; i++) mask[i] = m.data[i * 4];
    how = `rembg ${MODELS[model].rembg}`;
  } else if (method === 'comfy') {
    const {comfyMask} = await import('./engines/comfy.mjs');
    mask = await comfyMask(file, photo, {url: comfyUrl, tmpDir});
    how = 'ComfyUI BiRefNet';
  } else {
    mask = await maskOnnx(photo, model, log);
    how = `BiRefNet ${model} (onnx, cpu)`;
  }
  if (how !== 'photo alpha') mask = keepMain(mask, photo.w, photo.h);
  const cut = applyMask(photo, mask);
  if (!cut) throw new Error(`no product found in ${path.basename(file)}. Try a photo where the product fills more of the frame.`);
  return {cut, photo, how, edge: how !== 'photo alpha' && touchesEdge(mask, photo.w, photo.h), seconds: (Date.now() - t) / 1000};
}
