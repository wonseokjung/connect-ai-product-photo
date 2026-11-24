// platforms.json and themes.json: the kit's copy, or the user's own copy in the project folder (theirs wins).
import fs from 'node:fs';
import path from 'node:path';
import {KIT} from './name.mjs';

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));

export function loadConfig(projectDir = null) {
  const pick = (name) => {
    const own = projectDir && path.join(projectDir, name);
    return own && fs.existsSync(own) ? own : path.join(KIT, name);
  };
  const pf = pick('platforms.json'), tf = pick('themes.json');
  return {platforms: strip(read(pf)), themes: strip(read(tf)), files: {platforms: pf, themes: tf}};
}

// --for coupang,instagram  -> every platform whose key or channel matches; "all" -> every platform
export function pickPlatforms(spec, platforms) {
  const keys = Object.keys(platforms);
  if (!spec || spec === 'all') return keys;
  const out = [];
  const unknown = [];
  for (const raw of String(spec).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    const hits = keys.filter((k) => k === raw || platforms[k].channel === raw || k.startsWith(raw + '_'));
    if (!hits.length) unknown.push(raw);
    for (const h of hits) if (!out.includes(h)) out.push(h);
  }
  if (unknown.length) {
    const e = new Error(`unknown platform: ${unknown.join(', ')}. Choose from: ${keys.join(', ')} (or a channel: ${[...new Set(keys.map((k) => platforms[k].channel))].join(', ')}, or all)`);
    e.code = 'PLATFORM';
    throw e;
  }
  return out;
}

export function pickThemes(spec, themes) {
  if (!spec) return [];
  if (spec === 'all') return Object.keys(themes);
  const list = String(spec).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = list.filter((t) => t !== 'white' && !themes[t]);
  if (bad.length) {
    const e = new Error(`unknown theme: ${bad.join(', ')}. Choose from: ${Object.keys(themes).join(', ')}, white (or all)`);
    e.code = 'THEME';
    throw e;
  }
  return list;
}

// what this platform gets from this run: [{theme, engine}]
export function plan(platform, engine, themeList) {
  const allowed = platform.engines || ['white'];
  if (engine === 'white' || !allowed.includes(engine)) return [{theme: 'white', engine: 'white'}];
  const ok = (t) => (platform.themes || ['*']).includes('*') || platform.themes.includes(t);
  const list = themeList.filter((t) => t === 'white' || ok(t));
  return (list.length ? list : ['white']).map((t) => ({theme: t, engine: t === 'white' ? 'white' : engine}));
}

// "Orange Juice" from "orange-juice" / "orange_juice"
export const displayName = (slug) => slug.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/(^|\s)([a-z])/g, (m, s, c) => s + c.toUpperCase());

// a safe folder / file name that keeps letters of any language (Korean names stay Korean)
export const slugify = (name) => name.normalize('NFC').trim().replace(/\.[^.]+$/, '').replace(/[\s]+/g, '-').replace(/[^\p{L}\p{N}_-]+/gu, '').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'product';
