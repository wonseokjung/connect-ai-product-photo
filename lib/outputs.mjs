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
      who_posts: manual ? 'you, by hand, in the seller center (never automated)' : 'your posting agent (for example connect-ai-marketer in ELDO or Ego Lite), after a human OK',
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

// out/index.html: every image on one page, grouped by product, each card opens the full image
const CHANNEL = {coupang: 'Coupang', smartstore: 'Naver SmartStore', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok'};
export function gallery(summary) {
  const out = summary.outDir;
  const R = summary.results;
  const by = new Map();
  for (const r of R) { if (!by.has(r.product)) by.set(r.product, []); by.get(r.product).push(r); }
  const n = (st) => R.filter((r) => r.status === st).length;
  const rel = (f) => path.relative(out, f).split(path.sep).map(encodeURIComponent).join('/');
  const css = `:root{--bg:${BG};--bg2:#15120F;--ink:${INK};--dim:rgba(235,226,210,.6);--line:rgba(235,226,210,.13);--gold:${GOLD};--goldhi:#F2B45A;--ok:${TEAL};--check:${GOLD};--fail:${CORAL}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 ${FONT};font-weight:300;-webkit-font-smoothing:antialiased}
.wrap{max-width:1280px;margin:0 auto;padding:28px 24px 48px}a{color:var(--goldhi)}
.kick{font-size:12px;letter-spacing:.28em;text-transform:uppercase;color:var(--goldhi)}
h1{font-weight:200;font-size:clamp(30px,4vw,48px);letter-spacing:-.01em;margin:10px 0 6px}
.sub{color:var(--dim);margin:0 0 18px}.ko{display:block;font-size:13px}
.stats{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 8px}.stats span{border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:13px}
i.d{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;vertical-align:1px}.ok i.d,i.d.ok{background:var(--ok)}.check i.d,i.d.check{background:var(--check)}.fail i.d,i.d.fail{background:var(--fail)}
section{margin-top:38px}.ph{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:16px}
h2{font-weight:300;font-size:24px;margin:0}.ph nav{display:flex;gap:16px;font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}
.card{display:block;text-decoration:none;color:var(--ink);background:var(--bg2);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.card:hover{border-color:var(--gold)}.card.check{border-color:rgba(214,137,42,.7)}.card.fail{border-color:var(--fail)}
.pic{aspect-ratio:1/1;background:#0f0d0b;display:flex;align-items:center;justify-content:center}.pic img{max-width:100%;max-height:100%;display:block}
.meta{padding:9px 11px 11px;font-size:12.5px}.meta b{font-weight:400;display:block}.meta small{color:var(--dim);display:block}.why{color:var(--goldhi);font-size:12px;margin-top:4px}
.next{margin-top:48px;border:1px solid var(--line);border-radius:14px;padding:18px 20px;background:var(--bg2)}.next h3{margin:0 0 8px;font-weight:400;font-size:15px;color:var(--goldhi);letter-spacing:.12em;text-transform:uppercase}
.next ol{margin:0;padding-left:20px}.next li{margin:4px 0}code{font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;color:var(--goldhi)}
footer{margin-top:28px;color:var(--dim);font-size:12.5px}
@media (max-width:600px){.wrap{padding:20px 16px 40px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}}`;
  let h = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product photos</title><style>${css}</style><body><div class="wrap">
<div class="kick">CONNECT AI LAB · ${KIT_NAME}</div>
<h1>Your product photos</h1>
<p class="sub">${R.length} image(s) · ${by.size} product(s) · nothing is posted until you say OK<span class="ko">사진 ${R.length}장이 준비됐어요. 직접 확인하시기 전에는 아무것도 안 올라가요.</span></p>
<div class="stats"><span><i class="d ok"></i>${n('ok')} passed</span>${n('check') ? `<span><i class="d check"></i>${n('check')} look again</span>` : ''}${n('fail') ? `<span><i class="d fail"></i>${n('fail')} failed</span>` : ''}</div>`;
  for (const [slug, rs] of by) {
    const prod = summary.products.find((p) => p.slug === slug);
    const photo = prod?.photoPaths?.[0];
    const sheet = path.join(out, slug, 'sheet.jpg');
    h += `<section><div class="ph"><h2>${esc(rs[0].name)}</h2><nav>${fs.existsSync(sheet) ? `<a href="${rel(sheet)}" target="_blank">contact sheet</a>` : ''}${photo && fs.existsSync(photo) ? `<a href="${rel(photo)}" target="_blank">phone photo</a>` : ''}</nav></div><div class="grid">`;
    for (const r of rs) {
      const where = r.channel === 'coupang' || r.channel === 'smartstore' ? 'you upload by hand' : 'posting agent, after your OK';
      h += `<a class="card ${r.status}" href="${esc(r.file.split(path.sep).map(encodeURIComponent).join('/'))}" target="_blank"><div class="pic"><img loading="lazy" src="${esc(r.file.split(path.sep).map(encodeURIComponent).join('/'))}" alt="${esc(r.name + ' for ' + r.platform)}"></div>`
        + `<div class="meta"><b><i class="d ${r.status}"></i>${esc(r.platform)}${r.angle > 1 ? ' #' + r.angle : ''}</b><small>${esc(CHANNEL[r.channel] || r.channel)} · ${esc(r.theme)} · ${r.w}x${r.h}</small><small>${esc(where)}</small>`
        + `${r.status !== 'ok' ? `<div class="why">${esc((r.why || []).join('; '))}</div>` : ''}</div></a>`;
    }
    h += '</div></section>';
  }
  h += `<div class="next"><h3>Next</h3><ol>
<li>Click each image and look at it at full size. Gold or red means look again (the reason is on the card and in <code>report.md</code>).</li>
<li>Coupang and SmartStore: you upload these yourself in the seller center. Nothing registers products for you.</li>
<li>Instagram, YouTube, TikTok: <code>upload.json</code> lists them with a caption draft. A posting agent such as connect-ai-marketer asks you before every post.</li>
<li>Sizes come from <code>platforms.json</code> and are not checked against official pages yet. Check before you sell.</li></ol></div>
<footer>${KIT_NAME} ${VERSION} · CONNECT AI LAB · by AI Mentor Jay</footer></div></body></html>`;
  const file = path.join(out, 'index.html');
  fs.writeFileSync(file, h);
  return file;
}
