// The whole job: a folder of phone photos -> out/<product>/<platform>/<product>_<platform>_<theme>.jpg + sheet, report, upload list.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as I from './img.mjs';
import * as C from './compose.mjs';
import {cutout, maskOnnx} from './cutout.mjs';
import {loadConfig, pickPlatforms, pickThemes, plan, displayName, slugify} from './config.mjs';
import {scenePrompt, lightPrompt, productPhrase} from './prompts.mjs';

export const IMAGE = /\.(jpe?g|png|webp|avif|tiff?)$/i;
export const LIMITS = {labelError: 3.0, iouWarn: 0.85, ghost: 0.005};
const HERO = /^(main|front|hero|0?1)([._-]|$)/i;

// input/ -> products. A photo = one product (name from the file). A subfolder = one product, several angles.
export function findProducts(inputDir) {
  if (!fs.existsSync(inputDir)) throw new Error(`no folder ${inputDir}. Make it and put your product photos in it.`);
  const out = [];
  const entries = fs.readdirSync(inputDir, {withFileTypes: true}).filter((e) => !e.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name));
  const note = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n')[0].trim() || null : null);
  for (const e of entries) {
    const p = path.join(inputDir, e.name);
    if (e.isFile() && IMAGE.test(e.name)) {
      const slug = slugify(e.name);
      out.push({slug, name: displayName(slug), photos: [p], note: note(p.replace(IMAGE, '.txt'))});
    } else if (e.isDirectory()) {
      const photos = fs.readdirSync(p).filter((f) => IMAGE.test(f) && !f.startsWith('.')).sort();
      if (!photos.length) continue;
      const hero = photos.find((f) => HERO.test(f)) || photos[0];
      const ordered = [hero, ...photos.filter((f) => f !== hero)].map((f) => path.join(p, f));
      const slug = slugify(e.name);
      out.push({slug, name: displayName(slug), photos: ordered, note: note(path.join(p, 'note.txt'))});
    } else if (e.isFile() && /\.heic$/i.test(e.name)) {
      out.push({slug: slugify(e.name), skip: `${e.name}: HEIC is not read here. Export it as JPG (or set the camera to Most Compatible).`});
    }
  }
  const taken = new Set();
  for (const p of out) {
    let s = p.slug;
    for (let n = 2; taken.has(s); n++) s = `${p.slug}-${n}`;
    p.slug = s; taken.add(s);
  }
  return out;
}

// AI engines work near 1 megapixel in multiples of 16 (what FLUX likes), then we scale to the platform size
export function workSize(W, H, mp = 1.0) {
  const k = Math.sqrt((mp * 1048576) / (W * H));
  return [Math.max(256, Math.round((W * k) / 16) * 16), Math.max(256, Math.round((H * k) / 16) * 16)];
}

export const fileName = (product, platform, theme, angle = 1) => `${product}_${platform}_${theme}${angle > 1 ? '_' + angle : ''}.jpg`;
const seedOf = (s) => crypto.createHash('md5').update(s).digest().readUInt32BE(0) % 1e6;

async function cachedCutout(photo, workDir, opts, log) {
  const st = fs.statSync(photo);
  const key = crypto.createHash('md5').update(`${path.resolve(photo)}|${st.size}|${st.mtimeMs}|${opts.cutout}|${opts.model}`).digest('hex').slice(0, 10);
  const f = path.join(workDir, `cutout_${path.basename(photo).replace(IMAGE, '')}_${key}.png`);
  if (fs.existsSync(f)) return {cut: await I.load(f), how: 'cached', seconds: 0, file: f, edge: fs.existsSync(f + '.edge')};
  const r = await cutout(photo, {method: opts.cutout, model: opts.model, comfyUrl: opts.comfyUrl, tmpDir: workDir, log});
  await I.save(r.cut, f);
  if (r.edge) fs.writeFileSync(f + '.edge', 'the product touches the photo edge\n');
  return {...r, file: f};
}

// find the product in a generated scene with the same cutout method (none = no check)
async function sceneMask(scene, o, workDir, key) {
  if (o.cutout === 'none') return null;
  if (o.cutout === 'comfy') {
    const {comfyMask} = await import('./engines/comfy.mjs');
    return comfyMask(`scene_${key}.png`, scene, {url: o.comfyUrl});
  }
  return maskOnnx(scene, o.model, () => {});
}

async function engineFor(name) {
  if (name === 'comfy') return import('./engines/comfy.mjs');
  if (name === 'agent') return import('./engines/agent.mjs');
  if (name === 'gemini') return import('./engines/gemini.mjs');
  return null;
}

// light match (comfy only): relight pass used only on a soft ring around the product edge; the label inside is untouched
async function lightRing(stage, relit, layer) {
  const a = I.alphaOf(layer);
  const outer = I.morph(a, layer.w, layer.h, Math.round(layer.w * 0.022), 'max'), inner = I.morph(a, layer.w, layer.h, 4, 'min');
  const ring = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) ring[i] = Math.max(0, outer[i] - inner[i]);
  const soft = await I.blurMask(ring, layer.w, layer.h, 5);
  const top = {w: relit.w, h: relit.h, data: new Uint8Array(relit.data)};
  for (let i = 3; i < top.data.length; i += 4) top.data[i] = 255;
  return I.over({w: stage.w, h: stage.h, data: new Uint8Array(stage.data)}, top, 0, 0, soft);
}

export async function run(opts) {
  const o = {engine: 'white', cutout: 'birefnet', model: 'lite', for: 'all', themes: null, out: 'out', lightmatch: false, upscale: true, steps: 16, log: console.log, ...opts};
  if (o.retries == null || Number.isNaN(o.retries)) o.retries = o.engine === 'comfy' ? 1 : 0; // paid and agent engines never re-roll on their own
  const log = o.log;
  const cfg = loadConfig(o.configDir || o.input);
  const platforms = pickPlatforms(o.for, cfg.platforms);
  const defaultThemes = o.engine === 'white' ? [] : ['stone', 'silk'];
  const themeList = o.themes ? pickThemes(o.themes, cfg.themes) : defaultThemes;
  const outDir = path.resolve(o.out);
  const products = findProducts(o.input);
  if (!products.some((p) => !p.skip)) throw new Error(`no photos in ${o.input} that I can read. Put .jpg / .png photos there (one file per product, or one folder per product).${products.length ? ' ' + products.map((p) => p.skip).join(' ') : ''}`);
  const engine = await engineFor(o.engine);
  if (o.engine === 'gemini' && !o.paidOk) throw new Error('engine gemini is paid per image on your own Google key. Add --paid-ok if you want that.');
  const t0 = Date.now();
  const results = [], pending = [], skipped = [], genTimes = [];
  log(`  ${products.length} product(s) · ${platforms.length} platform(s) · engine ${o.engine}${themeList.length ? ' · themes ' + themeList.join(',') : ''}`);

  for (const prod of products) {
    if (prod.skip) { skipped.push(prod.skip); log(`  skip  ${prod.skip}`); continue; }
    const pdir = path.join(outDir, prod.slug), workDir = path.join(outDir, '_work', prod.slug);
    fs.mkdirSync(workDir, {recursive: true});
    log(`\n  ${prod.name}  (${prod.photos.length} photo${prod.photos.length > 1 ? 's' : ''})`);
    const phrase = productPhrase(prod.name, prod.note);
    const gens = new Map();
    for (let ai = 0; ai < prod.photos.length; ai++) {
      const angle = ai + 1, photo = prod.photos[ai];
      const c = await cachedCutout(photo, workDir, o, log);
      log(`    1 cutout   ${path.basename(photo)}  ${c.how}  ${c.seconds.toFixed(1)} s`);
      if (angle === 1) {
        const clean = await C.whiteStudio(c.cut, 1200, 1200, {fill: 0.8});
        await I.save(clean.image, path.join(workDir, 'clean_white.jpg'));
        await I.save(c.cut, path.join(workDir, 'cutout.png'));
      }
      for (const pk of platforms) {
        const P = cfg.platforms[pk];
        const items = angle === 1 ? plan(P, o.engine, themeList) : (['coupang', 'smartstore'].includes(P.channel) ? [{theme: 'white', engine: 'white'}] : []);
        for (const it of items) {
          const ti = Date.now();
          const file = path.join(pdir, pk, fileName(prod.slug, pk, it.theme, angle));
          const row = {product: prod.slug, name: prod.name, platform: pk, channel: P.channel, theme: it.theme, engine: it.engine, angle, w: P.w, h: P.h, file: path.relative(outDir, file), photo: path.basename(photo)};
          let finalIm, layer;
          if (it.engine === 'white') {
            const r = await C.whiteStudio(c.cut, P.w, P.h, {fill: P.fill ?? 0.84, shadow: P.shadow || 'soft'});
            finalIm = r.image; layer = r.layer;
          } else {
            const [ww, wh] = workSize(P.w, P.h);
            const fill = P.fill ?? 0.62;
            const key = `${it.theme}_${ww}x${wh}_f${Math.round(fill * 100)}`;
            const box = C.layout(c.cut, ww, wh, {fill});
            let g = gens.get(key);
            if (!g) {
              const layerW = await C.placed(c.cut, box, ww, wh);
              const canvas = C.canvasFor(layerW);
              const prompt = scenePrompt(cfg.themes[it.theme], phrase);
              const tg = Date.now();
              // a scene already made for exactly this product, place, prompt and engine is reused (re-runs are free)
              const sceneFile = path.join(workDir, `scene_${o.engine}_${key}_${crypto.createHash('md5').update(prompt + c.file + o.steps).digest('hex').slice(0, 8)}.png`);
              const r = fs.existsSync(sceneFile) && o.engine !== 'agent' ? {scene: await I.load(sceneFile), seconds: 0, cached: true} : await engine.generate({canvas, prompt, seed: seedOf(prod.slug + it.theme), steps: o.steps, url: o.comfyUrl, tag: `${prod.slug}_${key}`, outDir, product: prod.slug, key, sourceKey: c.file});
              if (r.pending) { pending.push(r.pending); gens.set(key, {pending: true}); log(`    … ${pk} ${it.theme}: waiting for your agent (${r.pending.save_as})`); continue; }
              let genS = r.seconds || (Date.now() - tg) / 1000;
              // drift check: where is the product in the generated scene?
              const drift = async (scene) => {
                try {
                  const sm = await sceneMask(scene, o, workDir, key);
                  if (!sm) return {iou: null, ghost: null};
                  const pa = I.alphaOf(layerW);
                  return {iou: C.iou(sm, pa), ghost: C.ghostArea(sm, pa, ww, wh)};
                } catch { return {iou: null, ghost: null}; }
              };
              const bad = (d) => d.iou != null && (d.iou < LIMITS.iouWarn || (d.ghost ?? 0) > LIMITS.ghost);
              const better = (a, b) => (bad(a) !== bad(b) ? !bad(a) : (a.ghost ?? 0) !== (b.ghost ?? 0) ? (a.ghost ?? 0) < (b.ghost ?? 0) : (a.iou ?? 0) > (b.iou ?? 0));
              let d = await drift(r.scene);
              // a ghost copy or a moved product: free engines try another seed and keep the better scene.
              // A flagged scene from an earlier run is tried again too, with seeds it has not used (counted in .tries).
              const triesFile = sceneFile + '.tries';
              let base = 0;
              try { base = Number(fs.readFileSync(triesFile, 'utf8')) || 0; } catch {}
              let replaced = false, made = 0;
              for (let a = 1; bad(d) && a <= o.retries && o.engine === 'comfy'; a++) {
                log(`    4 scene    ${it.theme} ${ww}x${wh}  ${genS.toFixed(1)} s  placement IoU ${d.iou.toFixed(2)}, ghost ${(100 * (d.ghost ?? 0)).toFixed(1)} %, trying another seed`);
                const t2 = Date.now();
                const r2 = await engine.generate({canvas, prompt, seed: seedOf(prod.slug + it.theme) + 1000 * (base + a), steps: o.steps, url: o.comfyUrl, tag: `${prod.slug}_${key}_r${a}`, outDir, product: prod.slug, key, sourceKey: c.file});
                const s2 = r2.seconds || (Date.now() - t2) / 1000;
                genS = (r.cached ? 0 : genS) + s2; made++;
                if (r.cached) r.cached = false, r.reroll = true;
                const d2 = await drift(r2.scene);
                if (better(d2, d)) { r.scene = r2.scene; d = d2; replaced = true; }
              }
              if (made) fs.writeFileSync(triesFile, String(base + made));
              const {iou, ghost} = d;
              let stage = await C.pasteBack(r.scene, layerW);
              let lightS = 0;
              if (o.lightmatch && o.engine === 'comfy') {
                const lr = await engine.relight({image: stage, prompt: lightPrompt(phrase), seed: seedOf(prod.slug + it.theme), steps: o.steps, url: o.comfyUrl, tag: `${prod.slug}_${key}`});
                stage = await lightRing(stage, lr.image, layerW); lightS = lr.seconds;
              }
              if ((!r.cached && !r.reroll) || replaced) await I.save(r.scene, sceneFile);
              g = {stage, genS, lightS, iou, ghost, upscaled: null};
              gens.set(key, g);
              if (r.note) log(`    note       ${r.note}`);
              if (!r.cached) genTimes.push({engine: o.engine, seconds: genS, key});
              log(`    4 scene    ${it.theme} ${ww}x${wh}  ${r.cached ? 'made before, reused' : genS.toFixed(1) + ' s'}${iou != null ? `  placement IoU ${iou.toFixed(2)}` : ''}${ghost ? `  ghost ${(100 * ghost).toFixed(1)} %` : ''}`);
            }
            if (g.pending) { continue; }
            let src = g.stage;
            if (o.engine === 'comfy' && o.upscale && Math.max(P.w, P.h) > Math.max(ww, wh) * 1.15) {
              if (!g.upscaled) { const u = await engine.upscale({image: g.stage, url: o.comfyUrl, tag: `${prod.slug}_${key}`}); g.upscaled = u ? u.image : g.stage; }
              src = g.upscaled;
            }
            const big = await I.resize(src, P.w, P.h);
            layer = await C.placed(c.cut, box, P.w, P.h);
            finalIm = await C.pasteBack(big, layer, {erode: 1, feather: 1.4});
            row.scene_seconds = Number(g.genS.toFixed(1));
            if (g.lightS) row.lightmatch_seconds = Number(g.lightS.toFixed(1));
            row.iou = g.iou == null ? null : Number(g.iou.toFixed(3));
            row.ghost = g.ghost == null ? null : Number(g.ghost.toFixed(4));
          }
          const le = C.labelError(finalIm, layer);
          row.label_error = le == null ? null : Number(le.toFixed(2));
          if (c.edge) row.edge = true;
          if ((P.rules || []).includes('white_background')) row.main_check = C.mainImageCheck(finalIm, layer);
          row.status = statusOf(row);
          await I.save(finalIm, file);
          row.seconds = Number(((Date.now() - ti) / 1000).toFixed(2));
          results.push(row);
          log(`    ${row.status === 'ok' ? 'ok  ' : row.status.toUpperCase().padEnd(4)} ${row.file}  label error ${row.label_error}/255${row.iou != null ? `  IoU ${row.iou}` : ''}`);
        }
      }
    }
  }
  // Earlier runs into the same out folder are kept: white Coupang images from the first run stay in the sheet,
  // report and upload list when a second run adds Instagram scenes. A ledger in _work remembers every image made.
  const live = products.filter((p) => !p.skip);
  const all = mergeLedger(outDir, results, new Set(live.map((p) => p.slug)), Object.keys(cfg.platforms));
  const summary = {outDir, inputDir: path.resolve(o.input), engine: o.engine, platforms, themes: themeList, products: live.map((p) => ({slug: p.slug, name: p.name, photos: p.photos.map((f) => path.basename(f)), photoPaths: p.photos})), results: all, made: results, pending, skipped, genTimes, seconds: (Date.now() - t0) / 1000, config: cfg};
  if (pending.length && engine?.writeJobs) summary.jobsFile = engine.writeJobs(outDir, pending);
  return summary;
}

export function mergeLedger(outDir, results, slugs, platformOrder) {
  const file = path.join(outDir, '_work', 'results.json');
  let before = [];
  try { before = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const now = new Set(results.map((r) => r.file));
  const kept = (Array.isArray(before) ? before : []).filter((r) => r && r.file && !now.has(r.file) && slugs.has(r.product) && fs.existsSync(path.join(outDir, r.file)));
  const rank = (r) => [r.product, String(platformOrder.indexOf(r.platform)).padStart(3, '0'), r.theme === 'white' ? '' : r.theme, String(r.angle).padStart(2, '0')].join('|');
  const all = [...kept.map((r) => ({...r, earlier: true})), ...results.map((r) => ({...r, earlier: false}))].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(all.map(({earlier, ...r}) => r), null, 1) + '\n');
  return all;
}

export function statusOf(r) {
  const why = [];
  if (r.label_error == null) why.push('label check could not run (the product is very thin or see-through)');
  if (r.edge) why.push('the product touches the edge of the photo, so it may be cut off; take the photo a bit further away');
  if (r.label_error > LIMITS.labelError) why.push(`label error ${r.label_error} > ${LIMITS.labelError}`);
  if (r.main_check) for (const [k, v] of Object.entries(r.main_check)) if (v === false) why.push(k.replace(/_/g, ' ') + ' failed');
  if (why.length && (r.label_error > LIMITS.labelError || why.some((w) => / failed$/.test(w)))) { r.why = why; return 'fail'; }
  if (why.length) { r.why = why; return 'check'; }
  if (r.iou != null && r.iou < LIMITS.iouWarn) { r.why = [`the AI moved or redrew the product (IoU ${r.iou}); look for a ghost copy or something covering it`]; return 'check'; }
  if (r.ghost != null && r.ghost > LIMITS.ghost) { r.why = [`a second outline of the product shows around it (ghost ${(100 * r.ghost).toFixed(1)} % of the product); look at the rim and handle`]; return 'check'; }
  return 'ok';
}
