// node tests/run.mjs : presets, naming, manifest, paste-back, label check, engines (no network, no model download, no GPU)
process.removeAllListeners('warning');
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caipp-test-'));
process.env.CONNECT_AI_PHOTO_MODELS = path.join(tmp, 'no-models'); // nothing may download in the tests

const I = await import(path.join(KIT, 'lib/img.mjs'));
const C = await import(path.join(KIT, 'lib/compose.mjs'));
const CFG = await import(path.join(KIT, 'lib/config.mjs'));
const P = await import(path.join(KIT, 'lib/pipeline.mjs'));
const O = await import(path.join(KIT, 'lib/outputs.mjs'));
const G = await import(path.join(KIT, 'lib/engines/gemini.mjs'));
const Y = await import(path.join(KIT, 'lib/engines/comfy.mjs'));
const {installSkill, removeSkill} = await import(path.join(KIT, 'lib/install.mjs'));

let n = 0;
const ok = (msg) => { n++; console.log(`  ok ${String(n).padStart(2)}  ${msg}`); };
const quiet = () => {};

// a fake product: a box with a sharp, noisy "label" inside, on a transparent layer
function product(w = 220, h = 360, seed = 1) {
  const im = I.blank(w, h);
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 4;
    const inLabel = y > h * 0.4 && y < h * 0.75 && x > w * 0.15 && x < w * 0.85;
    const v = inLabel ? Math.floor(rnd() * 255) : 230;
    im.data.set([inLabel ? v : 240, inLabel ? 255 - v : 140, inLabel ? (v * 7) % 255 : 30, 255], k);
  }
  return im;
}
async function photoFile(dir, name, opts) {
  const f = path.join(dir, name);
  const p = product(...(opts || []));
  const big = I.blank(p.w + 80, p.h + 80);
  I.over(big, p, 40, 40);
  await I.save(big, f);
  return f;
}

// ---------- presets ----------
{
  const {platforms, themes} = CFG.loadConfig(null);
  const keys = Object.keys(platforms);
  for (const k of ['coupang_main', 'coupang_extra', 'smartstore_main', 'smartstore_detail', 'instagram_feed', 'instagram_square', 'instagram_story', 'youtube_thumb', 'youtube_community', 'tiktok']) assert.ok(keys.includes(k), k);
  for (const [k, p] of Object.entries(platforms)) {
    assert.ok(p.w > 0 && p.h > 0 && Array.isArray(p.engines) && Array.isArray(p.themes) && ['agent', 'manual'].includes(p.upload) && p.channel, k);
  }
  assert.deepEqual([platforms.instagram_feed.w, platforms.instagram_feed.h], [1080, 1350]);
  assert.deepEqual([platforms.instagram_story.w, platforms.instagram_story.h], [1080, 1920]);
  assert.deepEqual([platforms.youtube_thumb.w, platforms.youtube_thumb.h], [1280, 720]);
  assert.equal(platforms.smartstore_detail.w, 860);
  assert.deepEqual(platforms.coupang_main.engines, ['white']);
  assert.equal(platforms.coupang_main.verified, false);
  assert.ok(/check official/i.test(platforms.coupang_main.note));
  assert.ok(Object.keys(themes).length >= 12);
  for (const t of Object.values(themes)) assert.ok(t.name && t.scene && t.light);
  ok('platform presets: all ten, sizes, coupang main is white only and marked "check official"; 12 themes');

  assert.deepEqual(CFG.pickPlatforms('coupang', platforms), ['coupang_main', 'coupang_extra']);
  assert.deepEqual(CFG.pickPlatforms('instagram,tiktok', platforms), ['instagram_feed', 'instagram_square', 'instagram_story', 'tiktok']);
  assert.equal(CFG.pickPlatforms('all', platforms).length, keys.length);
  assert.throws(() => CFG.pickPlatforms('amazon', platforms), /unknown platform: amazon/);
  assert.throws(() => CFG.pickThemes('stone,lava', themes), /unknown theme: lava/);
  ok('--for picks platforms by key or channel; unknown names are refused with the list');

  assert.deepEqual(CFG.plan(platforms.coupang_main, 'comfy', ['stone', 'silk']), [{theme: 'white', engine: 'white'}]);
  assert.deepEqual(CFG.plan(platforms.instagram_feed, 'comfy', ['stone', 'silk']).map((x) => x.theme + ':' + x.engine), ['stone:comfy', 'silk:comfy']);
  assert.deepEqual(CFG.plan(platforms.instagram_feed, 'white', ['stone']), [{theme: 'white', engine: 'white'}]);
  assert.deepEqual(CFG.plan({engines: ['white', 'comfy'], themes: ['silk']}, 'comfy', ['stone', 'silk']).map((x) => x.theme), ['silk']);
  ok('each platform only gets the engines and themes it allows (coupang main never gets an AI scene)');

  // a user's own platforms.json in the project folder wins
  const own = path.join(tmp, 'own');
  fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'platforms.json'), JSON.stringify({my_shop: {label: 'My shop', channel: 'myshop', w: 800, h: 800, engines: ['white'], themes: ['white'], upload: 'manual'}}));
  assert.deepEqual(Object.keys(CFG.loadConfig(own).platforms), ['my_shop']);
  ok('your own platforms.json next to input/ is used instead of the built-in one');
}

// ---------- naming ----------
{
  assert.equal(CFG.slugify('Orange Juice.JPG'), 'orange-juice');
  assert.equal(CFG.slugify('오렌지 주스.jpg'), '오렌지-주스');
  assert.equal(CFG.slugify('  ??  '), 'product');
  assert.equal(CFG.displayName('sage-mug'), 'Sage Mug');
  assert.equal(P.fileName('sage-mug', 'instagram_feed', 'stone'), 'sage-mug_instagram_feed_stone.jpg');
  assert.equal(P.fileName('sage-mug', 'coupang_main', 'white', 2), 'sage-mug_coupang_main_white_2.jpg');
  const dir = path.join(tmp, 'in1');
  fs.mkdirSync(path.join(dir, 'Cedar Candle'), {recursive: true});
  await photoFile(dir, 'orange-juice.png');
  fs.writeFileSync(path.join(dir, 'orange-juice.txt'), 'a glass carafe of orange juice\n');
  await photoFile(path.join(dir, 'Cedar Candle'), 'side.png');
  await photoFile(path.join(dir, 'Cedar Candle'), 'front.png');
  fs.writeFileSync(path.join(dir, 'phone.HEIC'), 'x');
  fs.writeFileSync(path.join(dir, 'notes.md'), 'x');
  const found = P.findProducts(dir);
  const cedar = found.find((p) => p.slug === 'cedar-candle');
  assert.ok(cedar && path.basename(cedar.photos[0]) === 'front.png' && cedar.photos.length === 2, 'front is the hero shot');
  assert.equal(found.find((p) => p.slug === 'orange-juice').note, 'a glass carafe of orange juice');
  assert.ok(found.find((p) => p.skip && /HEIC/.test(p.skip)));
  assert.equal(found.filter((p) => !p.skip).length, 2);
  ok('product names from file names (Korean kept), folders = several angles with front first, .txt note, HEIC explained');
  const dup = path.join(tmp, 'dup');
  fs.mkdirSync(dup);
  for (const f of ['mug.jpg', 'mug.png', 'mug-2.jpg']) await photoFile(dup, f);
  const slugs = P.findProducts(dup).map((p) => p.slug);
  assert.equal(new Set(slugs).size, 3, slugs.join());
  const heic = path.join(tmp, 'heic');
  fs.mkdirSync(heic);
  fs.writeFileSync(path.join(heic, 'a.heic'), 'x');
  await assert.rejects(P.run({input: heic, out: path.join(tmp, 'heic-out'), cutout: 'none', log: quiet}), /HEIC/);
  ok('same names never overwrite each other (mug, mug-2, mug-3); a folder of only HEIC files says what to do');
  for (const [w, h] of [[1080, 1350], [1080, 1920], [1280, 720], [1000, 1000], [860, 1075]]) {
    const [a, b] = P.workSize(w, h);
    assert.ok(a % 16 === 0 && b % 16 === 0 && Math.abs(a * b / 1048576 - 1) < 0.08 && Math.abs(a / b - w / h) < 0.03, `${w}x${h}`);
  }
  ok('AI work sizes are about 1 megapixel, multiples of 16, same shape as the platform');
}

// ---------- paste-back and label check ----------
{
  const cut = product();
  const W = 800, H = 1000;
  const box = C.layout(cut, W, H, {fill: 0.6});
  const layer = await C.placed(cut, box, W, H);
  const scene = I.blank(W, H, [20, 90, 160, 255]);
  // an AI that "redrew" the label: blur the product into the scene
  const drawn = I.over(I.blank(W, H, [20, 90, 160, 255]), await I.resize(await I.resize(layer, 100, 125), W, H));
  assert.ok(C.labelError(drawn, layer) > 10, 'a redrawn label is caught');
  const fixed = await C.pasteBack(drawn, layer);
  assert.ok(C.labelError(fixed, layer) < 0.5, 'after paste-back the label is the real pixels ' + C.labelError(fixed, layer));
  const onPlain = await C.pasteBack(scene, layer);
  for (let i = 3; i < onPlain.data.length; i += 4) assert.equal(onPlain.data[i], 255);
  ok(`paste-back: redrawn label error ${C.labelError(drawn, layer).toFixed(1)} -> ${C.labelError(fixed, layer).toFixed(2)} after the real pixels go back; result is opaque`);

  const a = I.alphaOf(layer);
  assert.equal(C.iou(a, a), 1);
  const shifted = new Uint8Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 60; x < W; x++) shifted[y * W + x] = a[y * W + x - 60];
  const v = C.iou(shifted, a);
  assert.ok(v < P.LIMITS.iouWarn, `shifted iou ${v}`);
  assert.equal(P.statusOf({label_error: 0.4, iou: v}), 'check');
  assert.equal(P.statusOf({label_error: 5, iou: 0.99}), 'fail');
  assert.equal(P.statusOf({label_error: 0.4, iou: 0.97}), 'ok');
  ok('label check: IoU 1 for the same place, under 0.85 when the AI moved it (status check), label error over 3 fails');

  // ghost outline: the same product plus a copy peeking out 8 % to the right and up
  assert.equal(C.ghostArea(a, a, W, H), 0);
  const ghosted = new Uint8Array(a);
  const bb = I.bbox(a, W, H), dx = Math.round(bb.w * 0.08), dy = Math.round(bb.h * 0.05);
  for (let y = dy; y < H; y++) for (let x = 0; x < W - dx; x++) if (a[y * W + x] > 127) ghosted[(y - dy) * W + x + dx] = 255;
  const gh = C.ghostArea(ghosted, a, W, H), gi = C.iou(ghosted, a);
  assert.ok(gh > P.LIMITS.ghost, `ghost ${gh}`);
  const soft = I.morph(a, W, H, 2, 'max');
  assert.equal(C.ghostArea(soft, a, W, H), 0, 'a slightly soft edge is not a ghost');
  assert.equal(P.statusOf({label_error: 0.2, iou: 0.95, ghost: gh}), 'check');
  ok(`ghost check: a copy peeking out behind is caught (ghost ${(100 * gh).toFixed(1)} %, IoU ${gi.toFixed(2)}); a soft edge is not`);

  const white = await C.whiteStudio(cut, 1000, 1000, {fill: 0.84});
  const mc = C.mainImageCheck(white.image, white.layer);
  assert.deepEqual([mc.white_edges, mc.whole_product, mc.centred], [true, true, true]);
  assert.equal(C.labelError(white.image, white.layer), 0);
  const greyBg = I.over(I.blank(1000, 1000, [235, 235, 235, 255]), white.layer);
  assert.equal(C.mainImageCheck(greyBg, white.layer).white_edges, false);
  const edgeLayer = await C.placed(cut, {cx: 0.1, cy: 0.5, w: 0.3, h: 0.5}, 1000, 1000);
  const edge = C.mainImageCheck(I.over(I.blank(1000, 1000, [255, 255, 255, 255]), edgeLayer), edgeLayer);
  assert.equal(edge.whole_product, false);
  assert.equal(edge.centred, false);
  const {keepMain, touchesEdge} = await import(path.join(KIT, 'lib/cutout.mjs'));
  const speck = new Uint8Array(200 * 200);
  for (let y = 40; y < 160; y++) speck.fill(255, y * 200 + 50, y * 200 + 150);
  for (let y = 5; y < 12; y++) speck.fill(255, y * 200 + 180, y * 200 + 188);
  const kept = keepMain(speck, 200, 200);
  assert.equal(kept[8 * 200 + 184], 0, 'speck dropped');
  assert.equal(kept[100 * 200 + 100], 255, 'product kept');
  const noisy = Uint8Array.from({length: 512 * 512}, (_, i) => ((i + Math.floor(i / 512)) % 2 ? 255 : 0));
  keepMain(noisy, 512, 512);
  assert.equal(touchesEdge(speck, 200, 200), false);
  const cutoff = new Uint8Array(200 * 200);
  for (let y = 0; y < 150; y++) cutoff.fill(255, y * 200 + 50, y * 200 + 150);
  assert.equal(touchesEdge(cutoff, 200, 200), true);
  assert.equal(P.statusOf({label_error: 0, edge: true}), 'check');
  assert.equal(P.statusOf({label_error: null}), 'check');
  ok('cutout cleanup drops far specks (also on a very noisy mask); a product running off the photo is marked check');
  ok('white studio: pure white edges, product whole and centred, label error 0; grey background and a cut-off product are caught');
}

// ---------- whole run: folders, manifest, report, sheet ----------
{
  const dir = path.join(tmp, 'job');
  fs.mkdirSync(path.join(dir, 'input'), {recursive: true});
  await photoFile(path.join(dir, 'input'), 'sage-mug.png');
  await photoFile(path.join(dir, 'input'), 'cedar-candle.png', [300, 300, 3]);
  const s = await P.run({input: path.join(dir, 'input'), out: path.join(dir, 'out'), engine: 'white', cutout: 'none', for: 'coupang,instagram', log: quiet});
  assert.equal(s.results.length, 2 * 5);
  for (const r of s.results) assert.ok(fs.existsSync(path.join(s.outDir, r.file)) && r.file === `${r.product}/${r.platform}/${r.product}_${r.platform}_white.jpg`, r.file);
  const meta = await (await import('sharp')).default(path.join(s.outDir, 'sage-mug/instagram_story/sage-mug_instagram_story_white.jpg')).metadata();
  assert.deepEqual([meta.width, meta.height], [1080, 1920]);
  assert.ok(s.results.every((r) => r.status === 'ok'));
  const up = JSON.parse(fs.readFileSync(O.uploadList(s), 'utf8'));
  assert.equal(up.items.length, 10);
  assert.ok(up.items.every((i) => i.status === 'needs human OK'));
  assert.ok(up.items.filter((i) => i.channel === 'coupang').every((i) => /by hand/.test(i.who_posts) && i.caption_draft === null));
  const ig = up.items.find((i) => i.platform === 'instagram_feed' && i.product === 'sage-mug');
  assert.ok(/Sage Mug/.test(ig.caption_draft) && /#sagemug/.test(ig.caption_draft) && /connect-ai-marketer/.test(ig.who_posts));
  assert.ok(/never automated/.test(up.rule));
  const rep = fs.readFileSync(O.report(s), 'utf8');
  assert.ok(/Every image passed/.test(rep) && /coupang_main/.test(rep) && /check/.test(rep));
  const sheet = await O.productSheet(s, 'sage-mug');
  assert.ok(fs.statSync(sheet).size > 10000);
  assert.ok(fs.readFileSync(O.gallery(s), 'utf8').includes('sage-mug/instagram_feed/'));
  ok('a run makes out/<product>/<platform>/<product>_<platform>_<theme>.jpg at the right sizes, sheet, report, gallery');
  ok('upload.json: every item "needs human OK", marketplaces are by hand with no caption, social items have a caption draft for connect-ai-marketer');

  // a second run into the same folder (say, TikTok later) keeps the first run's images in the hand-off
  const s2 = await P.run({input: path.join(dir, 'input'), out: path.join(dir, 'out'), engine: 'white', cutout: 'none', for: 'tiktok', log: quiet});
  assert.equal(s2.made.length, 2);
  assert.equal(s2.results.length, 12);
  assert.equal(s2.results.filter((r) => r.earlier).length, 10);
  const up2 = JSON.parse(fs.readFileSync(O.uploadList(s2), 'utf8'));
  assert.ok(up2.items.some((i) => i.platform === 'coupang_main') && up2.items.some((i) => i.platform === 'tiktok'));
  fs.rmSync(path.join(dir, 'out', 'sage-mug', 'coupang_main'), {recursive: true});
  const s3 = await P.run({input: path.join(dir, 'input'), out: path.join(dir, 'out'), engine: 'white', cutout: 'none', for: 'tiktok', log: quiet});
  assert.ok(!s3.results.some((r) => r.product === 'sage-mug' && r.platform === 'coupang_main'), 'a deleted image leaves the list');
  ok('a second run into the same folder keeps earlier images in the sheet, report and upload.json; deleted files drop out');
}

// ---------- agent engine: two passes ----------
{
  const dir = path.join(tmp, 'agent');
  fs.mkdirSync(path.join(dir, 'input'), {recursive: true});
  await photoFile(path.join(dir, 'input'), 'sage-mug.png');
  const args = {input: path.join(dir, 'input'), out: path.join(dir, 'out'), engine: 'agent', cutout: 'none', for: 'instagram_square,youtube_community,coupang_main', themes: 'stone', log: quiet};
  const s1 = await P.run(args);
  assert.equal(s1.pending.length, 1, 'two square platforms share one scene');
  assert.equal(s1.results.length, 1, 'coupang main (white) is made right away');
  const job = s1.pending[0];
  const jobs = JSON.parse(fs.readFileSync(path.join(s1.outDir, '_agent', 'jobs.json'), 'utf8'));
  assert.equal(jobs.jobs.length, 1);
  assert.ok(fs.existsSync(path.join(s1.outDir, job.canvas)) && /Keep the product/.test(fs.readFileSync(path.join(s1.outDir, job.prompt), 'utf8')));
  // the "agent": paint the grey background, but also smear the label, and return a different size
  const canvas = await I.load(path.join(s1.outDir, job.canvas));
  for (let i = 0; i < canvas.data.length; i += 4) if (canvas.data[i] === 190 && canvas.data[i + 1] === 190) canvas.data.set([200, 170, 120], i);
  await I.save(await I.resize(await I.resize(canvas, 200, 200), 1536, 1536), path.join(s1.outDir, job.save_as));
  const s2 = await P.run(args);
  assert.equal(s2.pending.length, 0);
  assert.equal(s2.results.length, 3);
  for (const r of s2.results.filter((x) => x.engine === 'agent')) assert.ok(r.label_error < 1.5 && r.status === 'ok', JSON.stringify(r));
  ok('engine agent: pass 1 writes canvas + prompt + jobs.json; pass 2 takes scene.png (any size), pastes the real label back, label error under 1.5');
}

// ---------- engines without network ----------
{
  assert.equal(G.nearestRatio(1080, 1350), '4:5');
  assert.equal(G.nearestRatio(1280, 720), '16:9');
  assert.equal(G.nearestRatio(860, 1075), '4:5');
  const saved = {g: process.env.GEMINI_API_KEY, o: process.env.GOOGLE_API_KEY};
  delete process.env.GEMINI_API_KEY; delete process.env.GOOGLE_API_KEY;
  await assert.rejects(G.generate({canvas: I.blank(64, 64), prompt: 'x'}), /GEMINI_API_KEY/);
  if (saved.g) process.env.GEMINI_API_KEY = saved.g;
  if (saved.o) process.env.GOOGLE_API_KEY = saved.o;
  const dir = path.join(tmp, 'gem');
  fs.mkdirSync(path.join(dir, 'input'), {recursive: true});
  await photoFile(path.join(dir, 'input'), 'a.png');
  await assert.rejects(P.run({input: path.join(dir, 'input'), out: path.join(dir, 'out'), engine: 'gemini', cutout: 'none', log: quiet}), /paid per image.*--paid-ok/);
  ok('engine gemini: needs your own key and --paid-ok (paid per image); aspect ratios map to the nearest one Gemini takes');
  const g = Y._graphForTest('hello', 1024, 1280);
  const types = Object.values(g).map((x) => x.class_type);
  for (const t of ['UNETLoader', 'CLIPLoader', 'VAELoader', 'ReferenceMultiLatent', 'EmptyFlux2LatentImage', 'KSampler', 'VAEDecode', 'SaveImage']) assert.ok(types.includes(t), t);
  assert.equal(g.k9.inputs.cfg, 1);
  assert.equal(g.k8.inputs.width, 1024);
  assert.ok(!(await Y.alive('http://127.0.0.1:9')));
  ok('engine comfy: built-in ComfyUI nodes only (FLUX Klein reference edit, cfg 1); a missing ComfyUI is reported, not crashed');
}

// ---------- skill install ----------
{
  const home = fs.mkdtempSync(path.join(tmp, 'home-'));
  for (const d of ['.claude', '.codex', '.gemini/config', '.cursor']) fs.mkdirSync(path.join(home, d), {recursive: true});
  installSkill({agent: 'all', home, env: {}, log: quiet});
  for (const d of ['.claude/skills', '.agents/skills', '.gemini/config/skills', '.cursor/skills']) assert.ok(fs.existsSync(path.join(home, d, 'connect-ai-product-photo', 'SKILL.md')), d);
  removeSkill({agent: 'all', home, env: {}, log: quiet});
  for (const d of ['.claude/skills', '.agents/skills', '.gemini/config/skills', '.cursor/skills']) assert.ok(!fs.existsSync(path.join(home, d, 'connect-ai-product-photo')), d);
  ok('install-skill / remove-skill for Claude Code, Codex, Antigravity, Cursor (only our own folder is removed)');
}

// ---------- nothing personal or borrowed in the package ----------
{
  const files = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {cwd: KIT, encoding: 'utf8'}))[0].files.map((f) => f.path);
  const bad = [];
  let bytes = 0;
  for (const f of files) {
    const full = path.join(KIT, f);
    bytes += fs.statSync(full).size;
    if (/\.(onnx|safetensors|ckpt|pth|bin|mp3|wav|mov|mp4)$/i.test(f)) bad.push(f + ' (model or media)');
    if (!/\.(mjs|js|json|md|txt)$/i.test(f) || f === 'tests/run.mjs') continue;
    const t = fs.readFileSync(full, 'utf8');
    if (/\/Users\/[a-z]|\/home\/[a-z]+\/|@gmail\.com|noreply@anthropic|AIza[0-9A-Za-z_-]{20}|sk-[A-Za-z0-9]{20}|Co-Authored-By|Generated with|pebblely|photoroom/i.test(t)) bad.push(f);
    if (/[「」—]/.test(t)) bad.push(f + ' (corner brackets or em dash)');
  }
  assert.deepEqual(bad, []);
  assert.ok(files.includes('skill/SKILL.md') && files.includes('platforms.json') && files.includes('examples/input/orange-juice.jpg'));
  assert.ok(bytes < 3e6, `package ${bytes} bytes`);
  ok(`package: ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB, no home paths, emails, keys, model weights, co-author lines or other company names`);
}

{ // the next command we print works in a folder whose name has a space
  const out = execFileSync(process.execPath, [path.join(KIT, 'bin', 'cli.mjs'), 'init', '내 가게'], {encoding: 'utf8', cwd: tmp});
  assert.ok(out.includes('run "내 가게" --for'), out);
  ok('init: a folder name with a space is quoted in the next command');
}

{ // Google shut the preview image models down on 2026-06-25: the default must be a stable one, and the guide must say the same
  const {DEFAULT_MODEL} = await import(path.join(KIT, 'lib/engines/gemini.mjs'));
  assert.ok(!/preview/.test(DEFAULT_MODEL), DEFAULT_MODEL);
  assert.ok(fs.readFileSync(path.join(KIT, 'docs/guide.md'), 'utf8').includes('`' + DEFAULT_MODEL + '`'));
  ok('gemini: the default model is one Google still serves');
}

{ // every command we print can be typed: GitHub, open to npm 12, never the npm name nobody published
  const read = (d) => fs.readdirSync(path.join(KIT, d), {recursive: true}).filter((f) => /\.(md|mjs|html)$/.test(f)).map((f) => path.join(d, f));
  for (const f of ['README.md', 'README.ko.md', ...['bin', 'lib', 'skill', 'docs'].flatMap(read)]) if (fs.existsSync(path.join(KIT, f)))
    assert.ok(!/npx (connect-ai-product-photo|\$\{KIT_NAME\}|github:)/.test(fs.readFileSync(path.join(KIT, f), 'utf8')), f);
  assert.match(execFileSync(process.execPath, [path.join(KIT, 'bin', 'cli.mjs'), 'help'], {encoding: 'utf8'}), /means: npx --allow-git=root github:wonseokjung\/connect-ai-product-photo/);
  ok('every printed command is the GitHub one, open to npm 12');
}

fs.rmSync(tmp, {recursive: true, force: true});
console.log(`\n  ${n} passed`);
