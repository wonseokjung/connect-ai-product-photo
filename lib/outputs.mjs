// Step 9 and the hand-off: contact sheet per product, report.md, upload.json for the posting agent.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {KIT_NAME, VERSION} from './name.mjs';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const GOLD = '#D6892A', INK = '#EBE2D2', BG = '#0B0A09', CORAL = '#E0605A', TEAL = '#3FB7A6';
const FONT = "Helvetica Neue, Helvetica, Arial, sans-serif";

async function tile(file, h, {checker = false} = {}) {
  const s = sharp(file).rotate().resize({height: h});
  if (checker) {
    const meta = await sharp(file).metadata();
    const w = Math.round((meta.width * h) / meta.height), c = 16;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><pattern id="p" width="${c * 2}" height="${c * 2}" patternUnits="userSpaceOnUse"><rect width="${c * 2}" height="${c * 2}" fill="#2a2724"/><rect width="${c}" height="${c}" fill="#3a3632"/><rect x="${c}" y="${c}" width="${c}" height="${c}" fill="#3a3632"/></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>`;
    const fg = await sharp(file).resize({height: h}).png().toBuffer();
    return {buf: await sharp(Buffer.from(svg)).composite([{input: fg}]).png().toBuffer(), w, h};
  }
  const buf = await s.png().toBuffer();
  const m = await sharp(buf).metadata();
  return {buf, w: m.width, h: m.height};
}

// one picture per product: the phone photo, the cutout, the clean white version, then every platform image
export async function productSheet(summary, slug) {
  const out = summary.outDir;
  const prod = summary.products.find((p) => p.slug === slug);
  const rows = summary.results.filter((r) => r.product === slug && r.angle === 1);
  const H = 300, gap = 22, lab = 46, pad = 48, maxW = 2400;
  const items = [];
  const photo = prod?.photoPaths?.[0];
  if (photo && fs.existsSync(photo)) items.push({file: photo, a: '1 phone photo', b: prod.photos[0]});
  const work = path.join(out, '_work', slug);
  if (fs.existsSync(path.join(work, 'cutout.png'))) items.push({file: path.join(work, 'cutout.png'), a: '2 cutout', b: 'BiRefNet', checker: true});
  for (const r of rows) items.push({file: path.join(out, r.file), a: `${r.platform}`, b: `${r.theme} · ${r.w}x${r.h}`, status: r.status});
  const tiles = [];
  for (const it of items) tiles.push({...it, ...(await tile(it.file, H, {checker: it.checker}))});
  // flow into rows
  const lines = [[]];
  let x = pad;
  for (const t of tiles) {
    if (x + t.w > maxW - pad && lines.at(-1).length) { lines.push([]); x = pad; }
    lines.at(-1).push({...t, x});
    x += t.w + gap;
  }
  const W = Math.min(maxW, Math.max(...lines.map((l) => l.at(-1).x + l.at(-1).w + pad)));
  const top = 150, rowH = H + lab + gap;
  const Ht = top + lines.length * rowH + pad;
  const comp = [];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Ht}"><rect width="100%" height="100%" fill="${BG}"/>`
    + `<text x="${pad}" y="70" font-family="${FONT}" font-weight="300" font-size="46" fill="${INK}">${esc(prod?.name || slug)}</text>`
    + `<text x="${pad}" y="112" font-family="${FONT}" font-weight="400" font-size="22" fill="${GOLD}">${esc(`${rows.length} images · ${[...new Set(rows.map((r) => r.engine))].join(' + ')} · ${KIT_NAME} · CONNECT AI LAB`)}</text>`;
  lines.forEach((l, li) => l.forEach((t) => {
    const y = top + li * rowH;
    comp.push({input: t.buf, left: t.x, top: y});
    const c = t.status === 'fail' ? CORAL : t.status === 'check' ? GOLD : t.status === 'ok' ? TEAL : '#8a8178';
    svg += `<circle cx="${t.x + 7}" cy="${y + H + 22}" r="5" fill="${c}"/>`
      + `<text x="${t.x + 20}" y="${y + H + 28}" font-family="${FONT}" font-size="18" fill="${INK}">${esc(t.a)}</text>`
      + `<text x="${t.x + 20}" y="${y + H + 48}" font-family="${FONT}" font-size="15" fill="#9a9086">${esc(t.b)}${t.status && t.status !== 'ok' ? ' · ' + t.status.toUpperCase() : ''}</text>`;
  }));
  svg += '</svg>';
  const file = path.join(out, slug, 'sheet.jpg');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  await sharp(Buffer.from(svg)).composite(comp).jpeg({quality: 88}).toFile(file);
  return file;
}

const fmt = (v) => (v == null ? '' : String(v));

export function report(summary) {
  const R = summary.results;
  const fails = R.filter((r) => r.status !== 'ok');
  const by = {};
  for (const r of R) (by[r.engine] ||= []).push(r.seconds + (r.scene_seconds || 0));
  const L = [];
  L.push(`# Report · ${KIT_NAME} ${VERSION}`, '');
  L.push(`${new Date().toLocaleString('sv-SE').slice(0, 16)} · this run: engine **${summary.engine}**, ${(summary.made || R).length} new image(s), ${summary.seconds.toFixed(1)} s · ${summary.products.length} product(s) · ${R.length} image(s) in this folder`, '');
  L.push(fails.length ? `**${fails.length} image(s) need a look:**` : '**Every image passed the checks.**', '');
  for (const r of fails) L.push(`- ${r.status.toUpperCase()} \`${r.file}\`: ${(r.why || []).join('; ')}`);
  if (summary.pending.length) L.push('', `**${summary.pending.length} scene(s) are waiting for your agent.** The list is in \`_agent/jobs.json\`. When the scene.png files are there, run the same command again.`);
  if (summary.skipped.length) L.push('', ...summary.skipped.map((s) => `- skipped: ${s}`));
  L.push('', '## What the checks mean', '');
  L.push('- **label error**: average difference (0-255) between the final image and the real product pixels, 4 px inside the product edge. Near 0 means the label is the photo\'s own pixels. Over 3 fails.');
  L.push('- **IoU**: how well the product the AI drew lines up with where we placed the real one (1 = exactly). Under 0.85 means look again: a ghost copy, or something drawn in front of the product.');
  L.push('- **ghost**: how much of a second outline (an extra rim, handle or copy) shows around the real product, as a share of the product. Over 0.5 % means look again.');
  L.push('- **main image check** (marketplace main images): white edges, product whole (not cut off), centred.', '');
  L.push('## Images', '', '| status | product | platform | theme | size | label error | IoU | ghost | main check | seconds |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const r of R) {
    const mc = r.main_check ? Object.entries(r.main_check).filter(([k]) => k !== 'fill').map(([k, v]) => (v ? '' : 'NOT ') + k.replace(/_/g, ' ')).join(', ') + `, fill ${r.main_check.fill}` : '';
    L.push(`| ${r.status} | ${r.product}${r.angle > 1 ? ' #' + r.angle : ''} | ${r.platform} | ${r.theme} | ${r.w}x${r.h} | ${fmt(r.label_error)} | ${fmt(r.iou)} | ${r.ghost == null ? '-' : (100 * r.ghost).toFixed(1) + ' %'} | ${mc} | ${(r.seconds + (r.scene_seconds || 0)).toFixed(1)} |`);
  }
  if (summary.genTimes.length) {
    const s = summary.genTimes.map((g) => g.seconds);
    L.push('', `Scenes made: ${s.length}, ${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1)} s each on average (one scene is reused by every platform with the same shape).`);
  }
  L.push('', '## Platform notes', '');
  for (const k of summary.platforms) {
    const p = summary.config.platforms[k];
    L.push(`- **${k}** ${p.w}x${p.h}${p.verified ? '' : ' (size not from an official page: check)'}${p.note ? ': ' + p.note : ''}`);
  }
  L.push('', 'Nothing was uploaded. Marketplace product registration is always done by you, by hand. Social posts go through upload.json and a human OK.');
  const file = path.join(summary.outDir, 'report.md');
  fs.writeFileSync(file, L.join('\n') + '\n');
  return file;
}

const tagOf = (name) => '#' + name.replace(/\s+/g, '').toLowerCase();

// upload.json: what connect-ai-marketer (or any posting agent) reads. Every item waits for a human OK.
export function uploadList(summary) {
  const groups = new Map();
  for (const r of summary.results) {
    if (r.status === 'fail') continue;
    const k = `${r.product}|${r.platform}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const items = [];
  for (const [k, rs] of groups) {
    const [product, platform] = k.split('|');
    const P = summary.config.platforms[platform];
    const name = rs[0].name;
    const manual = P.upload !== 'agent';
    items.push({
      product, platform, channel: P.channel,
      files: rs.map((r) => r.file),
      caption_draft: manual ? null : (P.caption || '{Product}').replace('{Product}', name).replace('{tags}', tagOf(name)),
      status: 'needs human OK',
      who_posts: manual ? 'you, by hand, in the seller center (never automated)' : 'your posting agent (for example connect-ai-marketer in Ego Lite), after a human OK',
      checks: rs.some((r) => r.status === 'check') ? 'look again (see report.md)' : 'passed',
    });
  }
  const doc = {
    tool: `${KIT_NAME} ${VERSION}`,
    created: new Date().toISOString(),
    rule: 'Nothing here is posted yet. Every item needs a human OK before it is posted. Marketplace product registration (Coupang, SmartStore) is never automated.',
    base: '.',
    items,
  };
  const file = path.join(summary.outDir, 'upload.json');
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  return file;
}

// out/index.html: every image on one page, grouped by product, opens with a double click
export function gallery(summary) {
  const by = new Map();
  for (const r of summary.results) { if (!by.has(r.product)) by.set(r.product, []); by.get(r.product).push(r); }
  let h = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product photos</title>
<style>body{margin:0;background:${BG};color:${INK};font:15px/1.5 ${FONT};padding:24px}h1{font-weight:300;font-size:30px;margin:0 0 4px}h2{font-weight:300;font-size:22px;margin:36px 0 12px}.s{color:${GOLD};font-size:13px;margin-bottom:12px}.g{display:flex;flex-wrap:wrap;gap:14px}.g a{color:${INK};text-decoration:none;font-size:12px}.g img{height:220px;display:block;border:1px solid #2a2622}.fail img{border-color:${CORAL}}.check img{border-color:${GOLD}}footer{margin-top:40px;color:#8a8178;font-size:12px}</style>
<h1>Product photos</h1><div class="s">${esc(summary.results.length)} images · nothing is posted until you say OK</div>`;
  for (const [slug, rs] of by) {
    h += `<h2>${esc(rs[0].name)}</h2><div class="g">`;
    for (const r of rs) h += `<a class="${r.status}" href="${esc(r.file)}"><img loading="lazy" src="${esc(r.file)}" alt="${esc(r.platform)}">${esc(r.platform)} · ${esc(r.theme)}${r.status !== 'ok' ? ' · ' + r.status.toUpperCase() : ''}</a>`;
    h += '</div>';
  }
  h += `<footer>${KIT_NAME} · CONNECT AI LAB · by AI Mentor Jay</footer>`;
  const file = path.join(summary.outDir, 'index.html');
  fs.writeFileSync(file, h);
  return file;
}
