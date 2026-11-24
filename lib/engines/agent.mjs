// engine "agent": the coding agent you already pay for (Antigravity, Codex, ...) makes the scene with its own image tool.
// Pass 1: we write canvas.png (the real product on grey) + prompt.txt for every scene, and a list in out/_agent/jobs.json.
// The agent: for each job, edit canvas.png with prompt.txt using its image tool, save the result as scene.png in the same folder.
// Pass 2: run the same command again. We pick up every scene.png, paste the real product back, check it and make the sizes.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as I from '../img.mjs';

export const name = 'agent';
const SCENE = ['scene.png', 'scene.jpg', 'scene.jpeg', 'scene.webp'];

export function jobDir(outDir, product, key) {
  return path.join(outDir, '_agent', product, key);
}

export async function generate({canvas, prompt, outDir, product, key}) {
  const dir = jobDir(outDir, product, key);
  fs.mkdirSync(dir, {recursive: true});
  const done = SCENE.map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (done) {
    // the agent's tool may return another size or shape: fill our canvas shape, centred (the label check will catch a moved product)
    const {data, info} = await sharp(done).rotate().resize(canvas.w, canvas.h, {fit: 'cover', position: 'centre'}).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    return {scene: {w: info.width, h: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length)}, seconds: 0, source: path.relative(outDir, done)};
  }
  const cf = path.join(dir, 'canvas.png');
  if (!fs.existsSync(cf)) await I.save(canvas, cf);
  fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt + '\n');
  return {pending: {product, key, canvas: path.relative(outDir, cf), prompt: path.relative(outDir, path.join(dir, 'prompt.txt')), save_as: path.relative(outDir, path.join(dir, 'scene.png')), size: `${canvas.w}x${canvas.h}`}};
}

export function writeJobs(outDir, jobs) {
  const f = path.join(outDir, '_agent', 'jobs.json');
  fs.mkdirSync(path.dirname(f), {recursive: true});
  fs.writeFileSync(f, JSON.stringify({
    how: 'For each job: open canvas, make a new image with your own image tool from canvas + the text in prompt, keep the product exactly where it is, save it as save_as (PNG). Then run the same command again.',
    jobs,
  }, null, 2) + '\n');
  return f;
}
