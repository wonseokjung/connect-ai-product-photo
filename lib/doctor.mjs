// doctor: what is ready on this computer, one line each. Never prints a key, only whether one is set.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {modelPath, MODELS} from './cutout.mjs';

const has = (cmd, args = ['--version']) => { try { const r = spawnSync(cmd, args, {stdio: 'pipe', timeout: 8000}); return !r.error && r.status === 0; } catch { return false; } };

export async function doctor({comfyUrl, log = console.log} = {}) {
  const row = (ok, what, how = '') => log(`  ${ok ? 'ok  ' : '--  '} ${what}${how ? '   ' + how : ''}`);
  const [ma, mi] = process.versions.node.split('.').map(Number);
  const nodeOk = ma > 20 || (ma === 20 && mi >= 9);
  row(nodeOk, `Node ${process.versions.node}`, nodeOk ? '' : 'needs Node 20.9 or newer');
  let sharpOk = false, ortOk = false;
  try { await import('sharp'); sharpOk = true; } catch {}
  try { await import('onnxruntime-node'); ortOk = true; } catch {}
  row(sharpOk, 'sharp (image files)');
  row(ortOk, 'onnxruntime-node (cutout on the CPU)');
  const lite = fs.existsSync(modelPath('lite')), full = fs.existsSync(modelPath('full'));
  row(lite || full, `cutout model BiRefNet ${lite ? 'lite' : ''}${lite && full ? ' + ' : ''}${full ? 'full' : ''}`.trim(), lite || full ? modelPath(lite ? 'lite' : 'full') : `downloads by itself on the first run (${MODELS.lite.mb} MB, MIT)`);
  log('');
  log('  engines');
  row(true, 'white   no AI, 0 won, always ready');
  row(true, 'agent   your coding agent makes the scene with its own image tool (Antigravity, Codex...). Run it from the agent: install-skill');
  const {alive, models, comfyUrl: cu} = await import('./engines/comfy.mjs');
  const url = cu(comfyUrl);
  if (await alive(url)) {
    const m = await models(url);
    row(!!(m.unet && m.clip && m.vae), `comfy   ComfyUI at ${url}`, m.unet ? `model ${m.unet}, text ${m.clip}, vae ${m.vae}${m.esrgan ? ', upscale ' + m.esrgan : ''}` : 'no FLUX Klein model found (see docs/guide.md)');
  } else row(false, `comfy   no ComfyUI at ${url}`, 'start ComfyUI, or pass --comfy-url');
  const key = !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  row(key, `gemini  ${key ? 'your key is set (not shown)' : 'no GEMINI_API_KEY set'}`, 'paid per image, your own Google key');
  log('');
  row(has('uvx') || has('rembg'), 'rembg (optional cutout: --cutout rembg)', has('uvx') || has('rembg') ? '' : 'install uv to use it');
}
