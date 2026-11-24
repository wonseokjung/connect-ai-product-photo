// engine "comfy": your own ComfyUI with a FLUX Klein model, over ComfyUI's HTTP API only (we copy no ComfyUI code).
//   POST /upload/image -> POST /prompt -> GET /history/<id> -> GET /view
// Only built-in ComfyUI nodes. Model files are found by name on your ComfyUI (/object_info), or set them with env vars.
import path from 'node:path';
import crypto from 'node:crypto';
import * as I from '../img.mjs';

export const DEFAULT_URL = 'http://127.0.0.1:8188';
export const comfyUrl = (url) => (url || process.env.COMFY_URL || DEFAULT_URL).replace(/\/$/, '');

async function req(url, pathname, {method = 'GET', body, headers, timeout = 60000} = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(url + pathname, {method, body, headers, signal: ac.signal});
    if (!r.ok) throw new Error(`ComfyUI ${pathname} ${r.status}: ${(await r.text()).slice(0, 1500)}`);
    return r;
  } finally { clearTimeout(t); }
}

export async function alive(url) {
  try { await req(comfyUrl(url), '/system_stats', {timeout: 3000}); return true; } catch { return false; }
}

export async function upload(url, im, name) {
  const fd = new FormData();
  fd.append('image', new Blob([await I.encode(im, 'png')], {type: 'image/png'}), name);
  fd.append('subfolder', 'connect-ai-product-photo');
  fd.append('type', 'input');
  fd.append('overwrite', 'true');
  const res = await (await req(comfyUrl(url), '/upload/image', {method: 'POST', body: fd})).json();
  return res.subfolder ? `${res.subfolder}/${res.name}` : res.name;
}

export async function run(url, graph, {timeout = 3600e3} = {}) {
  url = comfyUrl(url);
  const t0 = Date.now();
  const {prompt_id: id} = await (await req(url, '/prompt', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prompt: graph, client_id: crypto.randomUUID()})})).json();
  let h;
  for (;;) {
    const hist = await (await req(url, `/history/${id}`)).json();
    if (hist[id]) {
      h = hist[id];
      if (h.status?.status_str === 'error') throw new Error('ComfyUI error: ' + JSON.stringify(h.status.messages).slice(0, 1500));
      if (h.status?.completed) break;
    }
    if (Date.now() - t0 > timeout) throw new Error('ComfyUI timeout');
    await new Promise((r) => setTimeout(r, 500));
  }
  const files = {};
  for (const [nid, out] of Object.entries(h.outputs || {})) {
    const title = graph[nid]?._meta?.title || nid;
    const img = out.images?.[0];
    if (!img) continue;
    const q = new URLSearchParams({filename: img.filename, subfolder: img.subfolder, type: img.type});
    files[title] = await I.decode(Buffer.from(await (await req(url, '/view?' + q, {timeout: 120000})).arrayBuffer()));
  }
  return {files, seconds: (Date.now() - t0) / 1000, id};
}
const need1 = (r, title) => {
  if (!r.files[title]) throw new Error(`ComfyUI finished prompt ${r.id} but saved no "${title}" image. Open ComfyUI and check its console.`);
  return r.files[title];
};

// find model files on this ComfyUI: a FLUX Klein UNET, its text encoder, the FLUX 2 VAE, RealESRGAN, BiRefNet
export async function models(url) {
  url = comfyUrl(url);
  const info = async (node) => { try { return (await (await req(url, `/object_info/${node}`)).json())[node]?.input?.required || {}; } catch { return {}; } };
  const opts = (o, k) => (Array.isArray(o[k]?.[0]) ? o[k][0] : o[k]?.[1]?.options || o[k]?.[0] || []);
  const [unet, clip, vae, up, bg] = await Promise.all([info('UNETLoader'), info('CLIPLoader'), info('VAELoader'), info('UpscaleModelLoader'), info('LoadBackgroundRemovalModel')]);
  const pickBy = (list, ...res) => { for (const re of res) { const hit = (list || []).find((n) => re.test(n)); if (hit) return hit; } return null; };
  const unets = opts(unet, 'unet_name'), clips = opts(clip, 'clip_name'), types = opts(clip, 'type'), vaes = opts(vae, 'vae_name');
  const m = {
    unet: process.env.COMFY_UNET || pickBy(unets, /klein.*4b/i, /klein/i),
    clip: process.env.COMFY_CLIP || pickBy(clips, /qwen.*3.*4b/i, /qwen/i),
    vae: process.env.COMFY_VAE || pickBy(vaes, /flux2.*vae|flux-2.*vae/i, /flux.*vae/i),
    esrgan: process.env.COMFY_UPSCALER || pickBy(opts(up, 'model_name'), /realesrgan_x4/i, /esrgan/i, /x4/i),
    birefnet: pickBy(opts(bg, 'bg_removal_name'), /birefnet/i),
  };
  m.clipType = process.env.COMFY_CLIP_TYPE || (/flux3/i.test(m.unet || '') && types.includes('flux3') ? 'flux3' : types.includes('flux2') ? 'flux2' : types[0]);
  return m;
}

const save = (g, id, ref, title) => { g[id] = {class_type: 'SaveImage', inputs: {images: ref, filename_prefix: `connect-ai-product-photo/${title}`}, _meta: {title}}; };

function klein(g, m, prompt, W, H, refs, seed, steps = 16) {
  const alpha = Math.log(16);
  Object.assign(g, {
    k1: {class_type: 'UNETLoader', inputs: {unet_name: m.unet, weight_dtype: 'default'}},
    k2: {class_type: 'CLIPLoader', inputs: {clip_name: m.clip, type: m.clipType, device: 'default'}},
    k3: {class_type: 'VAELoader', inputs: {vae_name: m.vae}},
    k4: {class_type: 'CLIPTextEncode', inputs: {clip: ['k2', 0], text: prompt}},
    k5: {class_type: 'CLIPTextEncode', inputs: {clip: ['k2', 0], text: ''}},
    k7: {class_type: 'ModelSamplingFlux', inputs: {model: ['k1', 0], max_shift: alpha, base_shift: alpha, width: W, height: H}},
    k8: {class_type: 'EmptyFlux2LatentImage', inputs: {width: W, height: H, batch_size: 1}},
  });
  const rm = {positive: ['k4', 0], negative: ['k5', 0], vae: ['k3', 0], resolution: 'keep resolution'};
  refs.forEach((name, i) => { g[`r${i}`] = {class_type: 'LoadImage', inputs: {image: name}}; rm[`images.image${i}`] = [`r${i}`, 0]; });
  g.k6 = {class_type: 'ReferenceMultiLatent', inputs: rm};
  g.k9 = {class_type: 'KSampler', inputs: {model: ['k7', 0], positive: ['k6', 0], negative: ['k6', 1], latent_image: ['k8', 0], seed, steps, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1}};
  g.k10 = {class_type: 'VAEDecode', inputs: {samples: ['k9', 0], vae: ['k3', 0]}};
  return ['k10', 0];
}

let cachedModels = null;
async function need(url) {
  if (!cachedModels) cachedModels = await models(url);
  const miss = ['unet', 'clip', 'vae'].filter((k) => !cachedModels[k]);
  if (miss.length) throw new Error(`ComfyUI at ${comfyUrl(url)} has no ${miss.join(', ')} for FLUX Klein. Put the model files in ComfyUI/models (see docs/guide.md), or name them with COMFY_UNET, COMFY_CLIP, COMFY_VAE.`);
  return cachedModels;
}

export const name = 'comfy';

// canvas (product on grey, W x H, multiples of 16) -> scene
export async function generate({canvas, prompt, seed = 7, steps = 16, url, tag}) {
  if (!(await alive(url))) throw new Error(`ComfyUI is not answering at ${comfyUrl(url)}. Start ComfyUI, or pass --comfy-url http://127.0.0.1:<port>.`);
  const m = await need(url);
  const ref = await upload(url, canvas, `${tag}_canvas.png`);
  const g = {};
  save(g, 's1', klein(g, m, prompt, canvas.w, canvas.h, [ref], seed, steps), 'scene');
  const r = await run(url, g);
  return {scene: need1(r, 'scene'), seconds: r.seconds, model: m.unet};
}

// optional: second Klein pass "only match the light", used by the pipeline on a ring around the product edge
export async function relight({image, prompt, seed = 7, steps = 16, url, tag}) {
  const m = await need(url);
  const ref = await upload(url, image, `${tag}_pasted.png`);
  const g = {};
  save(g, 's1', klein(g, m, prompt, image.w, image.h, [ref], seed + 1000, steps), 'relit');
  const r = await run(url, g);
  return {image: need1(r, 'relit'), seconds: r.seconds};
}

// optional: RealESRGAN x4 on ComfyUI, then the pipeline resizes to the platform size
export async function upscale({image, url, tag}) {
  const m = await need(url);
  if (!m.esrgan) return null;
  const name = await upload(url, image, `${tag}_up.png`);
  const g = {
    1: {class_type: 'LoadImage', inputs: {image: name}},
    2: {class_type: 'UpscaleModelLoader', inputs: {model_name: m.esrgan}},
    3: {class_type: 'ImageUpscaleWithModel', inputs: {upscale_model: ['2', 0], image: ['1', 0]}},
  };
  save(g, '4', ['3', 0], 'up');
  const r = await run(url, g);
  return {image: need1(r, 'up'), seconds: r.seconds};
}

// --cutout comfy: ComfyUI's own BiRefNet node
export async function comfyMask(file, photo, {url} = {}) {
  const m = await models(url);
  if (!m.birefnet) throw new Error('ComfyUI has no background removal model (models/background_removal).');
  const name = await upload(url, photo, path.basename(file).replace(/\.[^.]+$/, '') + '_photo.png');
  const g = {
    1: {class_type: 'LoadImage', inputs: {image: name}},
    2: {class_type: 'LoadBackgroundRemovalModel', inputs: {bg_removal_name: m.birefnet}},
    3: {class_type: 'RemoveBackground', inputs: {bg_removal_model: ['2', 0], image: ['1', 0]}},
    4: {class_type: 'MaskToImage', inputs: {mask: ['3', 0]}},
  };
  save(g, '9', ['4', 0], 'mask');
  const r = await run(url, g);
  const mk = await I.resize(need1(r, 'mask'), photo.w, photo.h);
  const mask = new Uint8Array(photo.w * photo.h);
  for (let i = 0; i < mask.length; i++) mask[i] = mk.data[i * 4];
  return mask;
}

export const _graphForTest = (prompt, W, H) => { const g = {}; save(g, 's1', klein(g, {unet: 'u', clip: 'c', vae: 'v', clipType: 'flux2'}, prompt, W, H, ['ref.png'], 1), 'scene'); return g; };
