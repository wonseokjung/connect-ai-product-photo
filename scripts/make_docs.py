#!/usr/bin/env python3
"""README and docs pictures from a real run (not part of the npm package).

  python3 scripts/make_docs.py <showcase_dir> <demo_out_dir>

showcase_dir holds one folder per product, each with input/ and out/ from `run --engine comfy`.
Writes docs/hero.webp, docs/hero.mp4, docs/showcase/{before_after,label_zoom,tree,sheet}.jpg|png and docs/showcase/gallery/*.jpg.
"""
import glob, os, shutil, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOW, DEMO = sys.argv[1], sys.argv[2]
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(DOCS, "showcase")
os.makedirs(os.path.join(OUT, "gallery"), exist_ok=True)
BG, BG2, INK, DIM, GOLD, GOLDHI, TEAL = (11, 10, 9), (20, 17, 14), (235, 226, 210), (150, 142, 132), (214, 137, 42), (242, 180, 90), (63, 183, 166)


def font(names, size):
    for n, i in names:
        try:
            return ImageFont.truetype(n, size, index=i)
        except OSError:
            continue
    return ImageFont.load_default()


SANS = lambda s: font([("/System/Library/Fonts/HelveticaNeue.ttc", 7), ("/System/Library/Fonts/HelveticaNeue.ttc", 0), ("/System/Library/Fonts/Helvetica.ttc", 0)], s)
SANSR = lambda s: font([("/System/Library/Fonts/HelveticaNeue.ttc", 0), ("/System/Library/Fonts/Helvetica.ttc", 0)], s)
MONO = lambda s: font([("/System/Library/Fonts/SFNSMono.ttf", 0), ("/System/Library/Fonts/Menlo.ttc", 0)], s)
SERIF = lambda s: font([("/System/Library/Fonts/Supplemental/Didot.ttc", 0)], s)


def out_file(prod, platform, theme=None):
    pat = os.path.join(SHOW, prod, "out", prod, platform, f"{prod}_{platform}_{theme or '*'}.jpg")
    hits = sorted(glob.glob(pat))
    st = statuses()
    good = [h for h in hits if st.get(os.path.basename(h), ("ok",))[0] == "ok"]
    return (good or hits or [None])[0]


def photo(prod):
    return glob.glob(os.path.join(SHOW, prod, "input", prod + ".jpg"))[0]


def fit_h(im, h):
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)


def rounded(im, r=14):
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], r, fill=255)
    out = im.convert("RGBA")
    out.putalpha(m)
    return out


def grain(im, amount=5, seed=0):
    rng = np.random.default_rng(seed)
    a = np.asarray(im).astype(np.int16)
    a = a + rng.integers(-amount, amount + 1, a.shape[:2])[..., None]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


# ---------- before / after ----------
def before_after():
    rows = [("orange-juice", "instagram_feed", "silk"), ("sage-mug", "instagram_feed", "window"), ("cedar-candle", "instagram_feed", "marble")]
    H, gap, pad = 560, 18, 40
    tiles = []
    for prod, plat, theme in rows:
        f = out_file(prod, plat, theme)
        if not f:
            continue
        tiles.append((fit_h(Image.open(photo(prod)).convert("RGB"), H), fit_h(Image.open(f).convert("RGB"), H)))
    W = pad * 2 + sum(a.width + b.width + gap * 2 for a, b in tiles) + 40 * (len(tiles) - 1)
    c = Image.new("RGB", (W, H + pad * 2 + 46), BG)
    d = ImageDraw.Draw(c)
    x = pad
    for a, b in tiles:
        c.paste(rounded(a), (x, pad), rounded(a))
        d.text((x + 10, pad + H + 10), "phone photo", font=SANSR(20), fill=DIM)
        x += a.width + gap
        c.paste(rounded(b), (x, pad), rounded(b))
        d.text((x + 10, pad + H + 10), "instagram_feed", font=SANSR(20), fill=GOLDHI)
        x += b.width + gap + 40
    grain(c, 3).save(os.path.join(OUT, "before_after.jpg"), quality=90)


# ---------- label zoom: what the AI drew vs the real pixels pasted back ----------
def label_box(im):
    """the cream label on the orange bottle: inside the orange product, rows that are mostly cream"""
    a = np.asarray(im.convert("RGB")).astype(int)
    orange = (a[..., 0] > 100) & (a[..., 0] - a[..., 2] > 100) & (a[..., 1] < 140)
    cols = np.where(orange.sum(0) > 20)[0]
    rows = np.where(orange.sum(1) > 10)[0]
    x0, x1, y0, y1 = cols.min(), cols.max(), rows.min(), rows.max()
    sub = a[y0:y1, x0:x1]
    cream = (sub.min(2) > 95) & (sub[..., 0] - sub[..., 2] < 70)
    lr = np.where(cream.mean(1) > 0.45)[0]
    runs = np.split(lr, np.where(np.diff(lr) > 3)[0] + 1)
    lr = max(runs, key=lambda r: (len(r) > 20, r.max()))  # the lowest solid run is the label (the glass neck is above it)
    lc = np.where(cream[lr.min():lr.max()].mean(0) > 0.5)[0]
    return (x0 + lc.min(), y0 + lr.min(), x0 + lc.max(), y0 + lr.max())


def label_zoom():
    prod = "orange-juice"
    final = out_file(prod, "instagram_feed", "silk")
    scenes = sorted(glob.glob(os.path.join(SHOW, prod, "out", "_work", prod, "scene_comfy_silk_912x1152_*.png")))
    if not final or not scenes:
        print("label zoom: missing files")
        return
    fin = Image.open(final).convert("RGB")
    raw = Image.open(scenes[0]).convert("RGB").resize(fin.size, Image.LANCZOS)
    x0, y0, x1, y1 = label_box(fin)
    p = 6
    box = (x0 - p, y0 - p, x1 + p, y1 + p)
    A, B = raw.crop(box), fin.crop(box)
    k = 520 / A.height
    if A.width * k > 560:
        k = 560 / A.width
    A, B = A.resize((round(A.width * k), 520), Image.LANCZOS), B.resize((round(B.width * k), 520), Image.LANCZOS)
    W = A.width + B.width + 140
    c = Image.new("RGB", (W, A.height + 130), BG)
    d = ImageDraw.Draw(c)
    c.paste(rounded(A), (50, 40), rounded(A))
    c.paste(rounded(B), (90 + A.width, 40), rounded(B))
    d.text((50, A.height + 60), "the AI redrew the label", font=SANSR(24), fill=DIM)
    d.text((90 + A.width, A.height + 60), "your real pixels, pasted back", font=SANSR(24), fill=GOLDHI)
    grain(c, 2).save(os.path.join(OUT, "label_zoom.jpg"), quality=92)


# ---------- folder tree ----------
def tree():
    prod = "orange-juice"
    base = os.path.join(SHOW, prod, "out", prod)
    plats = [p for p in ["coupang_main", "instagram_feed", "instagram_square", "tiktok", "youtube_thumb"] if os.path.isdir(os.path.join(base, p))]
    rowh, thumb = 118, 100
    W, H = 1200, 150 + rowh * len(plats) + 120
    c = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(c)
    d.rounded_rectangle([20, 20, W - 20, H - 20], 18, fill=BG2, outline=(48, 42, 36))
    for i, col in enumerate([(224, 96, 90), (214, 137, 42), (63, 183, 166)]):
        d.ellipse([48 + i * 26, 46, 62 + i * 26, 60], fill=col)
    d.text((140, 42), "out/", font=MONO(24), fill=INK)
    d.text((70, 96), f"{prod}/", font=MONO(26), fill=GOLDHI)
    y = 150
    for p in plats:
        files = sorted(glob.glob(os.path.join(base, p, "*.jpg")))
        d.text((110, y + 8), f"{p}/", font=MONO(22), fill=INK)
        x = 420
        for f in files[:2]:
            t = Image.open(f).convert("RGB")
            t.thumbnail((thumb * 1.8, thumb))
            c.paste(rounded(t, 8), (x, y), rounded(t, 8))
            d.text((x, y + t.height + 2), os.path.basename(f), font=MONO(13), fill=DIM)
            x += max(t.width, 330) + 20
        y += rowh
    d.text((110, y + 6), "sheet.jpg", font=MONO(22), fill=INK)
    d.text((110, y + 44), "report.md   upload.json   index.html", font=MONO(22), fill=DIM)
    c.save(os.path.join(OUT, "tree.png"))


# ---------- hero animation: phone photos in, platform folders out ----------
def ease(t):
    t = min(1, max(0, t))
    return 1 - (1 - t) ** 3


def hero():
    W, H, FPS, SEC = 1280, 720, 25, 8
    prods = ["orange-juice", "sage-mug", "cedar-candle"]
    phones = [rounded(fit_h(Image.open(photo(p)).convert("RGB"), 168), 12) for p in prods]
    cut = Image.open(glob.glob(os.path.join(SHOW, "orange-juice", "out", "_work", "orange-juice", "cutout.png"))[0]).convert("RGBA")
    cut = fit_h(cut, 168)
    tiles = []
    for prod, plat, theme in [("orange-juice", "coupang_main", "white"), ("orange-juice", "instagram_feed", "silk"), ("orange-juice", "tiktok", "splash"),
                              ("orange-juice", "youtube_thumb", "silk"), ("sage-mug", "instagram_feed", "window"), ("cedar-candle", "instagram_feed", "marble"),
                              ("cedar-candle", "tiktok", "stone"), ("sage-mug", "youtube_thumb", "wood")]:
        f = out_file(prod, plat, theme)
        if f:
            tiles.append((prod, plat, Image.open(f).convert("RGB")))
    # layout tiles on the right: two rows
    rows = [tiles[:4], tiles[4:]]
    place = []
    y = 104
    for r, row in enumerate(rows):
        h = 236 if r == 0 else 236
        ims = [fit_h(t[2], h) for t in row]
        total = sum(i.width for i in ims) + 16 * (len(ims) - 1)
        k = min(1, 730 / total)
        x = 500
        for (prod, plat, _), im in zip(row, ims):
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
            place.append((prod, plat, rounded(im, 10), x, y))
            x += im.width + 16
        y += round(h * k) + 52
    tmp = tempfile.mkdtemp()
    check = Image.new("RGB", (cut.width, cut.height), (40, 37, 34))
    cd = ImageDraw.Draw(check)
    for yy in range(0, cut.height, 14):
        for xx in range(0, cut.width, 14):
            if (xx // 14 + yy // 14) % 2:
                cd.rectangle([xx, yy, xx + 13, yy + 13], fill=(54, 50, 46))
    # the first phone photo turns into its cutout on a checkerboard (same card size, product centred)
    ph0 = phones[0]
    card0 = check.resize(ph0.size)
    cc = cut.copy()
    cc.thumbnail((int(ph0.width * 0.92), int(ph0.height * 0.92)), Image.LANCZOS)
    card0.paste(cc, ((ph0.width - cc.width) // 2, (ph0.height - cc.height) // 2), cc)
    steps = ["cutout", "scene", "paste back", "check"]
    for fi in range(FPS * SEC):
        t = fi / FPS
        c = Image.new("RGB", (W, H), BG)
        d = ImageDraw.Draw(c)
        d.text((56, 40), "input/", font=MONO(20), fill=DIM)
        d.text((W - 300, 40), "CONNECT AI LAB", font=SANSR(15), fill=GOLD)
        d.text((500, 40), "out/<product>/<platform>/", font=MONO(20), fill=DIM)
        # phone photos fan in
        for i, ph in enumerate(phones):
            e = ease((t - i * 0.18) / 0.6)
            if e <= 0:
                continue
            x = int(56 - (1 - e) * 120)
            yy = 88 + i * 186
            im = ph
            if i == 0 and t > 1.0:
                k = ease((t - 1.0) / 0.8)
                im = rounded(Image.blend(ph.convert("RGB"), card0, k), 12)
            alpha = im.getchannel("A").point(lambda v, e=e: int(v * e))
            c.paste(im, (x, yy), alpha)
        # step line
        if t > 1.6:
            e = ease((t - 1.6) / 0.7)
            d.line([(220, 360), (220 + int(250 * e), 360)], fill=GOLD, width=2)
            for j, s in enumerate(steps):
                if t > 1.7 + j * 0.18:
                    d.text((236, 250 + j * 34 + (0 if j < 2 else 92)), s, font=SANSR(19), fill=GOLDHI if j % 2 == 0 else INK)
        # tiles pop in
        for j, (prod, plat, im, x, yy) in enumerate(place):
            e = ease((t - 2.4 - j * 0.32) / 0.5)
            if e <= 0:
                continue
            s = 0.9 + 0.1 * e
            sim = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
            ox, oy = x + (im.width - sim.width) // 2, yy + (im.height - sim.height) // 2
            a = sim.getchannel("A").point(lambda v, e=e: int(v * e))
            c.paste(sim, (ox, oy), a)
            d.text((x, yy + im.height + 8), f"{plat}/", font=MONO(15), fill=tuple(int(v * e + BG[k] * (1 - e)) for k, v in enumerate(GOLDHI)))
        if t > 5.6:
            e = ease((t - 5.6) / 0.7)
            col = tuple(int(v * e + BG[k] * (1 - e)) for k, v in enumerate(INK))
            d.text((56, 650), "Phone photos in. Platform folders out.", font=SANSR(30), fill=col)
            d.text((W - 360, 660), "connect-ai-product-photo", font=MONO(18), fill=tuple(int(v * e + BG[k] * (1 - e)) for k, v in enumerate(GOLD)))
        grain(c, 3, fi).save(os.path.join(tmp, f"f{fi:04d}.png"))
    ff = shutil.which("ffmpeg") or os.path.expanduser("~/영상편집/tools/mamba/envs/ffmpeg/bin/ffmpeg")
    subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(tmp, "f%04d.png"), "-vf", "scale=960:-2:flags=lanczos", "-c:v", "libwebp", "-q:v", "72", "-loop", "0", "-an", os.path.join(DOCS, "hero.webp")], check=True)
    subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(tmp, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", os.path.join(DOCS, "hero.mp4")], check=True)
    Image.open(os.path.join(tmp, f"f{FPS * SEC - 1:04d}.png")).convert("RGB").save(os.path.join(DOCS, "hero_poster.jpg"), quality=88)
    shutil.rmtree(tmp)


def statuses():
    import re
    st = {}
    for f in sorted(glob.glob(os.path.join(SHOW, "*.log")), key=lambda f: not os.path.basename(f).startswith("run1_")):  # latest run wins
        for line in open(f):
            m = re.match(r"\s*(ok|CHECK|FAIL)\s+(\S+\.jpg).*?(?:IoU ([\d.]+))?\s*$", line)
            if m:
                st[os.path.basename(m.group(2))] = (m.group(1), m.group(3))
    return st


def caught():
    """Before/after of the self-check: docs/showcase/ghost_before.jpg is a frozen frame from the first showcase run
    (a ghost mug the check flagged); ghost_after.jpg is the same scene after the tool tried another seed."""
    st = statuses()
    name = "sage-mug_tiktok_wood.jpg"
    hits = glob.glob(os.path.join(SHOW, "*", "out", "*", "*", name))
    if not hits or not os.path.exists(os.path.join(OUT, "ghost_before.jpg")):
        return None
    im = Image.open(hits[0]).convert("RGB")
    im.thumbnail((1000, 1000))
    d = ImageDraw.Draw(im)
    f = MONO(26)
    txt = f"ok  IoU {st.get(name, ('', '?'))[1]}"
    w = d.textlength(txt, font=f)
    d.rounded_rectangle([18, 18, 18 + w + 28, 18 + 46], 10, fill=(11, 10, 9))
    d.text((32, 27), txt, font=f, fill=(120, 214, 170))
    im.save(os.path.join(OUT, "ghost_after.jpg"), quality=88)
    b = Image.open(os.path.join(OUT, "ghost_before.jpg")).convert("RGB")
    a = im.resize(b.size)
    pair = Image.new("RGB", (b.width * 2 + 12, b.height), (11, 10, 9))
    pair.paste(b, (0, 0)); pair.paste(a, (b.width + 12, 0))
    pair.save(os.path.join(OUT, "ghost_pair.jpg"), quality=86)
    flagged = sum(1 for f in glob.glob(os.path.join(SHOW, "[!r]*.log")) for line in open(f) if "trying another seed" in line and " 0.0 s " in line)
    left = sum(1 for v in st.values() if v[0] != "ok")
    return flagged, left


def gallery():
    st = statuses()
    shutil.rmtree(os.path.join(OUT, "gallery"), ignore_errors=True)
    os.makedirs(os.path.join(OUT, "gallery"))
    for f in glob.glob(os.path.join(SHOW, "*", "out", "*", "*", "*.jpg")):
        if "/_work/" in f or "/_agent/" in f or st.get(os.path.basename(f), ("ok",))[0] != "ok":
            continue
        im = Image.open(f).convert("RGB")
        im.thumbnail((720, 720))
        im.save(os.path.join(OUT, "gallery", os.path.basename(f)), quality=84)
    for p in ["orange-juice", "sage-mug", "cedar-candle"]:
        s = os.path.join(SHOW, p, "out", p, "sheet.jpg")
        if os.path.exists(s):
            im = Image.open(s).convert("RGB")
            im.thumbnail((1800, 1800))
            im.save(os.path.join(OUT, f"sheet_{p}.jpg"), quality=84)
    shutil.copy(os.path.join(OUT, "sheet_orange-juice.jpg"), os.path.join(OUT, "sheet.jpg"))
    ag = glob.glob(os.path.join(SHOW, "agent_codex", "out", "orange-juice", "instagram_square", "*.jpg"))
    if ag:
        im = Image.open(ag[0]).convert("RGB")
        im.thumbnail((720, 720))
        im.save(os.path.join(OUT, "agent_codex.jpg"), quality=86)
    for p in ["orange-juice", "sage-mug", "cedar-candle"]:
        im = Image.open(photo(p)).convert("RGB")
        im.thumbnail((720, 720))
        im.save(os.path.join(OUT, "gallery", f"{p}_phone.jpg"), quality=84)


if __name__ == "__main__":
    before_after(); print("before_after")
    label_zoom(); print("label_zoom")
    tree(); print("tree")
    gallery(); print("gallery")
    hero(); print("hero")


# ---------- docs/index.html ----------
PAGE_CSS = """
:root{--bg:#0B0A09;--bg2:#14110E;--ink:#EBE2D2;--dim:rgba(235,226,210,.62);--faint:rgba(235,226,210,.14);--gold:#D6892A;--goldhi:#F2B45A;--teal:#3FB7A6}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,"Pretendard","Apple SD Gothic Neo","Noto Sans KR",system-ui,-apple-system,"Segoe UI",sans-serif;font-weight:300;line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:var(--goldhi);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:1240px;margin:0 auto;padding:0 24px}
header{padding:30px 0 0;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.brand{font-size:13px;letter-spacing:.3em;text-transform:uppercase;font-weight:400}.brand b{color:var(--goldhi);font-weight:400}
nav{display:flex;gap:20px;font-size:14px;flex-wrap:wrap}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:44px;align-items:center;padding:56px 0 36px}
.kicker{font-size:12.5px;letter-spacing:.28em;text-transform:uppercase;color:var(--goldhi);font-weight:400;display:flex;align-items:center;gap:14px}
.kicker:before{content:"";width:40px;height:1.5px;background:var(--gold)}
h1{font-size:clamp(36px,5vw,68px);font-weight:200;letter-spacing:-.02em;line-height:1.05;margin:18px 0}
h1 em{font-style:normal;color:var(--goldhi)}
.lead{font-size:clamp(16px,1.35vw,19px);color:var(--dim);max-width:33em;margin:0 0 24px}
.ko{display:block;font-size:.88em;margin-top:6px}
.cmd{display:flex;align-items:center;gap:10px;background:var(--bg2);border:1px solid var(--faint);border-radius:12px;padding:11px 11px 11px 16px;font-family:"SF Mono",Menlo,Consolas,monospace;font-size:clamp(12.5px,1.15vw,15px);max-width:560px;margin-bottom:10px}
.cmd span{flex:1;overflow-x:auto;white-space:nowrap}.cmd i{color:var(--gold);font-style:normal}
button[data-copy]{background:rgba(214,137,42,.14);border:1px solid rgba(214,137,42,.5);color:var(--goldhi);border-radius:8px;padding:6px 12px;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
button[data-copy].done{border-color:var(--teal);color:var(--teal)}
.film{border-radius:16px;overflow:hidden;border:1px solid var(--faint);background:#000;aspect-ratio:16/9;box-shadow:0 40px 120px rgba(0,0,0,.6)}
.film video{width:100%;height:100%;display:block;object-fit:cover}
.facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--faint);border:1px solid var(--faint);border-radius:14px;overflow:hidden;margin:8px 0 48px}
.facts div{background:var(--bg);padding:18px 20px}.facts b{display:block;font-size:32px;font-weight:200;line-height:1.1}.facts span{font-size:13px;color:var(--dim)}
h2{font-size:13.5px;letter-spacing:.28em;text-transform:uppercase;font-weight:400;color:var(--goldhi);margin:44px 0 16px}
.how{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.how div{border:1px solid var(--faint);border-radius:14px;padding:20px;background:var(--bg2)}
.how b{font-size:38px;font-weight:200;color:var(--gold);display:block;line-height:1}.how h4{margin:10px 0 6px;font-size:18px;font-weight:400}.how p{margin:0;color:var(--dim);font-size:14.5px}
code{font-family:"SF Mono",Menlo,Consolas,monospace;font-size:.92em;color:var(--goldhi)}
.pairs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.pair{border:1px solid var(--faint);border-radius:14px;overflow:hidden;background:var(--bg2)}
.pair .ims{display:grid;grid-template-columns:1fr 1.25fr;gap:2px;background:#000}.pair img{width:100%;height:100%;object-fit:cover;display:block;aspect-ratio:4/5}
.pair p{margin:0;padding:10px 14px;font-size:13px;color:var(--dim)}
.grid{columns:4 220px;column-gap:14px}.grid figure{margin:0 0 14px;break-inside:avoid}.grid img{width:100%;display:block;border-radius:10px;border:1px solid var(--faint)}
.grid figcaption{font-family:"SF Mono",Menlo,Consolas,monospace;font-size:11.5px;color:var(--dim);margin-top:5px;word-break:break-all}
.wide{width:100%;display:block;border-radius:14px;border:1px solid var(--faint)}
table{width:100%;border-collapse:collapse;font-size:14.5px}td,th{border-bottom:1px solid var(--faint);padding:10px 8px;text-align:left;vertical-align:top}th{font-weight:400;color:var(--goldhi);font-size:12.5px;letter-spacing:.12em;text-transform:uppercase}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.agent{border:1px solid var(--faint);border-radius:14px;padding:20px;background:var(--bg2);display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.agent q{font-size:18px;quotes:none}
footer{margin:64px 0 40px;padding-top:26px;border-top:1px solid var(--faint);display:flex;gap:20px;align-items:center;flex-wrap:wrap}
footer img{width:84px;height:84px;border-radius:50%;object-fit:cover;border:1px solid var(--faint)}footer p{margin:0;color:var(--dim);font-size:14px}footer b{color:var(--ink);font-weight:400}
@media (max-width:860px){.hero,.two{grid-template-columns:minmax(0,1fr)}.facts{grid-template-columns:repeat(2,minmax(0,1fr))}.how,.pairs{grid-template-columns:minmax(0,1fr)}.wrap{padding:0 16px}.cmd{max-width:100%}}
.cmd span{min-width:0}body{overflow-x:hidden}
"""


def page(timing):
    pairs = [("orange-juice", "instagram_feed", "silk"), ("sage-mug", "instagram_feed", "window"), ("cedar-candle", "instagram_feed", "marble")]
    gal = sorted(f for f in os.listdir(os.path.join(OUT, "gallery")) if not f.endswith("_phone.jpg"))
    pair_html = "".join(
        f'<div class="pair"><div class="ims"><img loading="lazy" src="showcase/gallery/{p}_phone.jpg" alt="{p} phone photo"><img loading="lazy" src="showcase/gallery/{p}_{pl}_{t}.jpg" alt="{p} {pl}"></div><p>{p}: phone photo, then <code>{pl}</code> with the {t} scene</p></div>'
        for p, pl, t in pairs if os.path.exists(os.path.join(OUT, "gallery", f"{p}_{pl}_{t}.jpg")))
    cg = caught()
    caught_sec = ""
    if cg:
        flagged, left = cg
        caught_sec = (f'<h2>The check caught this, then fixed it</h2><div class="two"><div class="duo"><img class="wide" loading="lazy" src="showcase/ghost_before.jpg" alt="a second mug drawn behind the real one, flagged CHECK"><img class="wide" loading="lazy" src="showcase/ghost_after.jpg" alt="the same scene after another seed, ok"></div><div>'
                      f'<p>Image models sometimes draw a second copy of your product behind the real one. The label check alone would pass it, because the front product is your real pixels. So every scene is also checked for a moved product (placement IoU) and for a second outline peeking out (ghost).</p>'
                      f'<p>In the showcase, {flagged} of 24 scenes came back with a ghost or a moved product. With comfy the tool tries new seeds on its own and keeps the best scene: {flagged - left} came back clean. The last {left} stay CHECK in <code>report.md</code> and out of the gallery below. You look, then keep, drop, or run again.</p></div></div>')
    agent_sec = ('<h2>Engine agent: the image tool you already pay for</h2><div class="two"><img class="wide" loading="lazy" src="showcase/agent_codex.jpg" alt="scene made by Codex image tool"><div><p>The same juice, with the scene made by Codex\'s own image tool inside a ChatGPT subscription. Our tool wrote the canvas and the prompt, Codex made <code>scene.png</code>, and the second run pasted the real label back and checked it: label error 0, placement IoU 0.99. About 45 s for the agent, 12 s for the finish.</p></div></div>' if os.path.exists(os.path.join(OUT, "agent_codex.jpg")) else "")
    grid = "".join(f'<figure><img loading="lazy" src="showcase/gallery/{f}" alt="{f}"><figcaption>{f}</figcaption></figure>' for f in gal)
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>connect-ai-product-photo</title>
<meta name="description" content="Your AI product photo agent. Phone photos in, platform folders out. Open source by CONNECT AI LAB.">
<style>{PAGE_CSS}</style></head><body><div class="wrap">
<header><div class="brand"><b>CONNECT AI LAB</b> · open source</div>
<nav><a href="https://github.com/wonseokjung/connect-ai-product-photo">GitHub</a><a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube</a><a href="https://www.aicitybuilders.com/vibecoding">Course</a></nav></header>
<section class="hero"><div>
<div class="kicker">Open source by CONNECT AI LAB</div>
<h1>Phone photos in.<br><em>Platform folders out.</em></h1>
<p class="lead">Your AI product photo agent. Drop in phone photos of your products, pick your platforms, and get a folder of ready images for each one. The label stays sharp, because it is your real photo.<span class="ko">휴대폰 사진 넣고 플랫폼만 고르시면, 플랫폼마다 폴더로 나와요.</span></p>
<div class="cmd"><span><i>$</i> npx --allow-git=root github:wonseokjung/connect-ai-product-photo demo</span><button data-copy="npx --allow-git=root github:wonseokjung/connect-ai-product-photo demo">Copy</button></div>
<div class="cmd"><span><i>$</i> npx --allow-git=root github:wonseokjung/connect-ai-product-photo install-skill</span><button data-copy="npx --allow-git=root github:wonseokjung/connect-ai-product-photo install-skill">Copy</button></div>
</div><div class="film"><video src="hero.mp4" poster="hero_poster.jpg" autoplay muted loop playsinline></video></div></section>
<div class="facts"><div><b>10</b><span>platform presets, editable</span></div><div><b>4</b><span>engines: white, agent, comfy, gemini</span></div><div><b>0 won</b><span>white and your own ComfyUI, no limit</span></div><div><b>every image</b><span>label, placement and ghost checks</span></div></div>
<h2>How it works</h2>
<div class="how"><div><b>1</b><h4>Drop photos</h4><p>Any number of phone photos in <code>input/</code>. The file name is the product name.</p></div>
<div><b>2</b><h4>Pick platforms</h4><p><code>--for coupang,instagram,tiktok</code>. Coupang main images stay pure white.</p></div>
<div><b>3</b><h4>Get folders</h4><p><code>out/&lt;product&gt;/&lt;platform&gt;/</code>, a sheet, a report and <code>upload.json</code> for your posting agent.</p></div></div>
<h2>Phone photo, then the scene</h2><div class="pairs">{pair_html}</div>
<h2>The label stays yours</h2>
<div class="two"><img class="wide" src="showcase/label_zoom.jpg" alt="AI-drawn label vs real pixels"><div>
<p>Image models redraw small text, so a label comes back blurred or misspelled. Here the AI only makes the background. Your real product pixels go back on top, and every image is checked: the average pixel difference inside the product, and how well the product lines up with where it was placed.</p>
<table><tr><th>Engine</th><th>Cost</th><th>Time per image</th></tr>
<tr><td><code>white</code></td><td>0 won</td><td>{timing['white']}</td></tr>
<tr><td><code>agent</code></td><td>your subscription</td><td>{timing['agent']}</td></tr>
<tr><td><code>comfy</code></td><td>0 won, no limit</td><td>{timing['comfy']}</td></tr>
<tr><td><code>gemini</code></td><td>paid per image, your key</td><td>Google's speed</td></tr></table></div></div>
{caught_sec}{agent_sec}
<h2>What you get</h2>
<div class="two"><img class="wide" src="showcase/tree.png" alt="folder tree"><img class="wide" src="showcase/sheet.jpg" alt="contact sheet"></div>
<h2>Every image from the showcase run</h2><div class="grid">{grid}</div>
<h2>Ask your agent</h2>
<div class="agent"><q>make product photos for coupang and instagram from the photos in this folder</q><button data-copy="make product photos for coupang and instagram from the photos in this folder">Copy prompt</button></div>
<footer><img src="brand/jay.jpg" alt="AI Mentor Jay"><p><b>Made by AI Mentor Jay</b> · CONNECT AI LAB<br>I build AI agents like this one in the open, one by one.<br><a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube</a> · <a href="https://www.aicitybuilders.com/vibecoding">Visual Vibe Coding</a> · <a href="https://github.com/wonseokjung">More open source</a> · MIT</p></footer>
</div>
<script>document.querySelectorAll('button[data-copy]').forEach(b=>b.onclick=async()=>{{try{{await navigator.clipboard.writeText(b.dataset.copy);b.textContent='Copied';b.classList.add('done');setTimeout(()=>{{b.textContent=b.dataset.copy.startsWith('npx')?'Copy':'Copy prompt';b.classList.remove('done')}},1600)}}catch(e){{}}}})</script>
</body></html>"""
    open(os.path.join(DOCS, "index.html"), "w").write(html)


def timing_from_logs():
    """One clean generation per number: first-run logs only, and not the summed line after a retry."""
    import re
    scenes = []
    for f in glob.glob(os.path.join(SHOW, "run1_*.log")):
        prev = ""
        for line in open(f):
            m = re.search(r"4 scene\s+\S+ (\d+)x(\d+)\s+([\d.]+) s", line)
            if m and "trying another seed" not in prev:
                scenes.append(float(m.group(3)))
            prev = line
    comfy = f"{min(scenes):.0f} to {max(scenes):.0f} s per scene (average {sum(scenes)/len(scenes):.0f} s, {len(scenes)} scenes), on one M5 Max Mac" if scenes else "see guide"
    return {"white": "about 0.2 s per image, plus about 3 s per photo for the cutout (CPU)", "comfy": comfy,
            "agent": "about 45 s per scene with Codex, then about 12 s to finish"}


if __name__ == "__main__":
    page(timing_from_logs()); print("page")
