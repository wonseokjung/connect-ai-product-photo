#!/usr/bin/env node
// connect-ai-product-photo: phone photos of your products -> platform-ready images, one folder per product and per platform.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {KIT, KIT_NAME, VERSION, RUN} from '../lib/name.mjs';
import {banner, gold, dimmed} from '../lib/banner.mjs';

// sharp loads a JSON file in a way Node 20 calls experimental; that note is not for our users
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.error(w.message); });

const argv = process.argv.slice(2);
const VALUE_FLAGS = ['input', 'for', 'engine', 'themes', 'out', 'cutout', 'model', 'comfy-url', 'steps', 'retries', 'agent', 'dir', 'config'];
const flag = (n) => argv.includes('--' + n);
const opt = (n, d = null) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && VALUE_FLAGS.includes(argv[i - 1].slice(2))));
const cmd = flag('help') || argv.includes('-h') ? 'help' : flag('version') || argv.includes('-v') ? 'version' : pos[0] || 'help';
const log = (...a) => console.log(...a);
const q = (f) => (/^[\w@%+=:,./-]+$/.test(f) ? f : JSON.stringify(f)); // a path as you can paste it
const ENGINES = ['white', 'agent', 'comfy', 'gemini'];

function hello() {
  log(banner());
  log('  ' + 'Your AI product photo agent. ' + gold('Phone photos in, platform folders out.') + dimmed('  휴대폰 사진 넣으면, 플랫폼별 폴더로 나와요'));
  log('');
}

function openFile(f) {
  if (flag('no-open') || process.env.CI || !process.stdout.isTTY) return;
  const [c, a] = process.platform === 'darwin' ? ['open', [f]] : process.platform === 'win32' ? ['explorer.exe', [f]] : ['xdg-open', [f]];
  try { const p = spawn(c, a, {stdio: 'ignore', detached: true}); p.on('error', () => {}); p.unref(); } catch {}
}

async function runJob(input, out, extra = {}) {
  const {run} = await import('../lib/pipeline.mjs');
  const {productSheet, report, uploadList, gallery} = await import('../lib/outputs.mjs');
  const engine = opt('engine', extra.engine || 'white');
  if (!ENGINES.includes(engine)) throw new Error(`engine must be one of ${ENGINES.join(', ')}`);
  if (engine === 'gemini') log(`  engine gemini: ${(await import('../lib/engines/gemini.mjs')).PRICE_NOTE}. Images carry Google's SynthID watermark.`);
  const s = await run({
    input, out, engine, for: opt('for', 'all'), themes: opt('themes'), cutout: opt('cutout', 'birefnet'), model: opt('model', 'lite'),
    comfyUrl: opt('comfy-url'), lightmatch: flag('lightmatch'), upscale: !flag('no-upscale'), steps: Number(opt('steps', '16')), retries: opt('retries') != null ? Number(opt('retries')) : undefined,
    paidOk: flag('paid-ok'), configDir: opt('config'),
  });
  const sheets = [];
  for (const p of s.products) if (s.results.some((r) => r.product === p.slug)) sheets.push(await productSheet(s, p.slug));
  const rep = report(s), up = uploadList(s), gal = gallery(s);
  const bad = s.results.filter((r) => r.status !== 'ok').length;
  const kept = s.results.length - s.made.length;
  log('');
  log(`  done: ${s.made.length} new image(s) in ${s.seconds.toFixed(1)} s${!s.made.length ? '' : bad ? `, ${bad} to look at (report.md)` : ', every check passed'}`);
  if (kept) log(dimmed(`  ${kept} image(s) from earlier runs into this folder are kept in the sheet, report and upload.json`));
  log(`  folders  ${s.outDir}/<product>/<platform>/`);
  for (const f of sheets) log(`  sheet    ${f}`);
  log(`  report   ${rep}`);
  log(`  upload   ${up}   (nothing is posted; every item waits for a human OK)`);
  log(`  gallery  ${gal}`);
  if (s.pending.length) {
    log('');
    log(gold(`  ${s.pending.length} scene(s) are waiting for your agent.`) + ` List: ${s.jobsFile}`);
    log('  Not finished yet: your agent makes each scene.png with its own image tool, then you run this same command again.');
    log(dimmed('  여기서 끝이 아니에요. 에이전트가 배경 사진을 다 만들고 나면, 방금 그 명령을 한 번만 더 돌려 주세요.'));
  } else {
    log(dimmed('  다 됐어요. 폴더를 열어서 한번 보세요. 올리는 건 직접 확인하신 다음에만 해요.'));
    if (engine === 'white' && s.made.some((r) => ['instagram', 'youtube', 'tiktok'].includes(r.channel)))
      log(dimmed('  Social images in a scene instead of white: add --engine agent --themes silk (your agent\'s image tool) or --engine comfy. `themes` lists the scenes.'));
  }
  return {s, sheets, gal};
}

const HELP = `
  ${KIT_NAME} below means: ${RUN}

  ${KIT_NAME} demo                 try it on three example photos (white engine, no AI)
  ${KIT_NAME} init [folder]        make input/ plus platforms.json and themes.json you can edit
  ${KIT_NAME} run [folder]         every photo in <folder>/input -> <folder>/out
  ${KIT_NAME} install-skill        add the agent skill (Claude Code, Codex, Antigravity, Cursor)
  ${KIT_NAME} platforms            list the platform presets
  ${KIT_NAME} themes               list the scene themes
  ${KIT_NAME} doctor               what is ready on this computer

  run options
    --for coupang,instagram,...       platforms or channels (default all). See: platforms
    --engine white|agent|comfy|gemini white = no AI, 0 won (default)
                                      agent = your coding agent's own image tool (inside the agent)
                                      comfy = your ComfyUI + FLUX Klein, 0 won, no limit
                                      gemini = your own Google key, paid per image (needs --paid-ok)
    --themes stone,silk | all         scenes for the AI engines (default stone,silk)
    --input <dir> --out <dir>         other folders (default <folder>/input and <folder>/out)
    --cutout birefnet|rembg|comfy|none  how the product is cut out (default birefnet, runs on the CPU)
    --model lite|full                 BiRefNet size (lite 224 MB default, full 973 MB)
    --comfy-url http://127.0.0.1:8188 where your ComfyUI is (or env COMFY_URL)
    --lightmatch                      comfy only: one more pass that matches the light on the product edge
    --no-upscale                      comfy only: plain resize instead of RealESRGAN
    --no-open                         do not open the sheet at the end
`;

async function main() {
  switch (cmd) {
    case 'version': log(VERSION); return;
    case 'help': hello(); log(HELP); return;
    case 'demo': {
      hello();
      const dir = path.resolve(pos[1] || `${KIT_NAME}-demo`);
      const input = path.join(KIT, 'examples', 'input');
      log(`  demo: 3 phone photos -> ${dir}/out`);
      const {sheets, gal} = await runJob(input, path.join(dir, 'out'), {engine: 'white'});
      openFile(sheets[0] || gal);
      log('');
      log(`  Next: put your own photos in ${path.join(dir, 'input')} and run  ${RUN} run ${q(path.relative(process.cwd(), dir) || '.')}`);
      fs.mkdirSync(path.join(dir, 'input'), {recursive: true});
      return;
    }
    case 'init': {
      hello();
      const dir = path.resolve(pos[1] || '.');
      fs.mkdirSync(path.join(dir, 'input'), {recursive: true});
      for (const f of ['platforms.json', 'themes.json']) {
        const d = path.join(dir, f);
        if (fs.existsSync(d)) log(`  kept your ${f}`);
        else { fs.copyFileSync(path.join(KIT, f), d); log(`  ${f}  (edit sizes, add a platform, write your own scenes)`); }
      }
      log(`  input/       put your phone photos here: one file per product (orange-juice.jpg), or one folder per product with several angles`);
      log('');
      log(`  Then: ${RUN} run ${q(path.relative(process.cwd(), dir) || '.')} --for coupang,instagram`);
      return;
    }
    case 'run': {
      hello();
      const dir = path.resolve(pos[1] || '.');
      const input = path.resolve(opt('input') || (fs.existsSync(path.join(dir, 'input')) ? path.join(dir, 'input') : dir));
      const out = path.resolve(opt('out') || path.join(dir, 'out'));
      if (!opt('config') && fs.existsSync(path.join(dir, 'platforms.json'))) argv.push('--config', dir);
      const {sheets, gal} = await runJob(input, out);
      openFile(sheets.length > 1 ? gal : sheets[0] || gal);
      return;
    }
    case 'platforms': {
      const {loadConfig} = await import('../lib/config.mjs');
      const {platforms, files} = loadConfig(opt('config') || process.cwd());
      log(`  from ${files.platforms}\n`);
      for (const [k, p] of Object.entries(platforms)) log(`  ${k.padEnd(18)} ${String(p.w + 'x' + p.h).padEnd(10)} ${p.engines.join(',').padEnd(26)} ${p.upload === 'agent' ? 'agent posts after OK' : 'you upload by hand'}${p.verified ? '' : dimmed('  size: check official')}`);
      return;
    }
    case 'themes': {
      const {loadConfig} = await import('../lib/config.mjs');
      const {themes, files} = loadConfig(opt('config') || process.cwd());
      log(`  from ${files.themes}\n`);
      for (const [k, t] of Object.entries(themes)) log(`  ${k.padEnd(10)} ${t.name.padEnd(14)} ${dimmed(t.scene)}`);
      log(`  white      ${'White studio'.padEnd(14)} ${dimmed('pure white, soft shadow, no AI')}`);
      return;
    }
    case 'doctor': {
      hello();
      const {doctor} = await import('../lib/doctor.mjs');
      await doctor({comfyUrl: opt('comfy-url')});
      return;
    }
    case 'install-skill': {
      hello();
      const {installSkill} = await import('../lib/install.mjs');
      const list = installSkill({agent: opt('agent', 'all'), dir: opt('dir'), project: flag('project'), dryRun: flag('dry-run')});
      if (list.some((t) => t.done)) log(`\n  Put your phone photos in a folder, open a new chat in your agent there, and say: "${gold('make product photos for coupang and instagram from the photos in this folder')}"` + dimmed('\n  사진을 폴더에 넣고 그 폴더에서 에이전트를 열어서 "이 폴더 사진으로 쿠팡이랑 인스타용 상품 사진 만들어 줘" 라고 말해 보세요'));
      return;
    }
    case 'remove-skill': {
      const {removeSkill} = await import('../lib/install.mjs');
      removeSkill({agent: opt('agent', 'all'), dir: opt('dir'), project: flag('project'), dryRun: flag('dry-run')});
      return;
    }
    default:
      log(`  unknown command "${cmd}".`);
      log(HELP);
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`\n  ${e.message}`);
  if (process.env.DEBUG) console.error(e.stack);
  process.exitCode = 1;
});
