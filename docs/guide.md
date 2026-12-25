# Guide

## 1. Your photos

Make a folder and put your phone photos in `input/`:

```
my-shop/
  input/
    orange-juice.jpg          one photo = one product, named after the file
    orange-juice.txt          optional: one line in English for the AI scenes
    sage-mug/                 a folder = one product with several angles
      front.jpg               front, main, hero or 01 is the main photo
      side.jpg
```

`npx --allow-git=root github:wonseokjung/connect-ai-product-photo init my-shop` makes this for you, plus `platforms.json` and `themes.json` you can edit.

Photos that work best: the whole product in the frame, the label facing the camera, soft light, nothing standing in front of it. The background does not matter. iPhone HEIC files are not read: export as JPG, or set the camera to Most Compatible.

## 2. Run

```bash
npx --allow-git=root github:wonseokjung/connect-ai-product-photo run my-shop --for coupang,instagram
```

| Option | What it does |
|---|---|
| `--for a,b` | platforms (`coupang_main`) or whole channels (`coupang`, `instagram`). Default all |
| `--engine` | `white` (default), `agent`, `comfy`, `gemini` |
| `--themes a,b` or `all` | scenes for the AI engines. Default `stone,silk`. `themes` lists them |
| `--input`, `--out` | other folders (default `my-shop/input`, `my-shop/out`) |
| `--cutout` | `birefnet` (default, CPU), `rembg` (Python, through uvx), `comfy` (ComfyUI's node), `none` (transparent PNGs) |
| `--model lite\|full` | BiRefNet size: lite 224 MB (default), full 973 MB (finer hair and glass edges, slower) |
| `--comfy-url` | where ComfyUI is (default `http://127.0.0.1:8188`, or env `COMFY_URL`) |
| `--lightmatch` | comfy only: one more pass that matches the light on the product edge (about doubles the time) |
| `--no-upscale` | comfy only: plain resize instead of RealESRGAN |
| `--paid-ok` | needed for `--engine gemini` |
| `--steps 16` | comfy only: sampling steps |
| `--retries 1` | comfy: when the placement or ghost check fails, make the scene again with another seed and keep the better one (default 1; 0 turns it off). Agent and gemini never retry on their own |
| `--no-open` | do not open the sheet at the end |

Other commands: `demo`, `init`, `platforms`, `themes`, `doctor`, `install-skill`, `remove-skill`.

## 3. What happens to each product

1. **Cutout.** BiRefNet finds the product. Small far-away bits (a notebook corner) are dropped.
2. **Clean.** A white studio version goes to `out/_work/<product>/clean_white.jpg`.
3. **Place.** The real product goes on a canvas the shape of each platform.
4. **Scene.** The engine makes the background (`white` skips this).
5. **Paste back.** Your real product pixels go back on top, edge feathered by about 1 px. The label is your photo, not a drawing.
6. **Light match** (optional, comfy). A second pass, used only on a thin ring around the edge.
7. **Size.** RealESRGAN (comfy) or a clean resize to the exact platform size.
8. **Check.** Label error, placement IoU and ghost outline, plus the main image rules for marketplace main images. Anything off is in `report.md`.
9. **Sheet.** `out/<product>/sheet.jpg`.

Platforms share a scene when the theme, the shape and the product size match, so `instagram_square` and `youtube_community` cost one scene. Scenes are kept in `out/_work`: running again with the same photo, theme and size makes no new scene (a new photo, note or theme does).

## 4. Output

```
out/
  orange-juice/
    coupang_main/orange-juice_coupang_main_white.jpg
    instagram_feed/orange-juice_instagram_feed_silk.jpg
    ...
    sheet.jpg
  report.md         checks, timings, platform notes
  upload.json       for your posting agent; every item "needs human OK"
  index.html        every image on one page
```

### The checks

| Check | Pass | What a failure means |
|---|---|---|
| label error | 3 or less (0-255 scale) | the product pixels are not your photo's pixels: something drew over the label |
| placement IoU | 0.85 or more | the AI moved the product or drew something in front of it, or added a second copy |
| ghost | 0.5 % or less | a second rim, handle or copy peeks out from behind your real product |
| white edges | all edge pixels pure white | marketplace main image has a coloured background |
| whole product | not touching the frame | the product is cut off |
| centred | within 3 % | the product is off centre |

## 5. Engines

### white
No AI, 0 won, no limit. Pure white background with a soft contact shadow. This is the only engine allowed for `coupang_main`.

### agent
For Antigravity, Codex and other agents that have their own image tool, inside the subscription you already pay for.
1. `run my-shop --engine agent --themes silk` writes `out/_agent/<product>/<scene>/canvas.png` and `prompt.txt` and the list `out/_agent/jobs.json`.
2. Your agent makes `scene.png` next to each canvas with its own image tool (the skill tells it how).
3. Run the same command again: we paste back, check and size everything.

Claude Code has no image tool of its own; use `white` or `comfy` there.

### comfy
Your own [ComfyUI](https://github.com/comfyanonymous/ComfyUI) with a FLUX Klein model, called only through ComfyUI's HTTP API.
Model files go in ComfyUI's `models` folders: a FLUX Klein diffusion model (for example FLUX.2 [klein] 4B, Apache-2.0, about 13 GB of VRAM), its Qwen text encoder, the FLUX.2 VAE, and optionally `RealESRGAN_x4plus` for upscaling. We find them by name; set `COMFY_UNET`, `COMFY_CLIP`, `COMFY_CLIP_TYPE`, `COMFY_VAE`, `COMFY_UPSCALER` if your names differ. `doctor --comfy-url <url>` shows what it found.

<!--timing-->
Measured on one Mac Studio (M5 Max) with ComfyUI on the GPU, FLUX.2 [klein] 4B, 16 steps, one reference image, 3 products:

| Shape | Work size | One scene |
|---|---|---|
| square (1:1) | 1024x1024 | 88 to 125 s |
| feed (4:5) | 912x1152 | 120 to 130 s |
| story, TikTok (9:16) | 768x1360 | 105 to 130 s |

Paste back, check and resize add about 1 s per platform image. One scene is shared by every platform with the same shape, theme and product size. On a smaller Mac, expect slower; `--steps 8` halves the time with softer detail.
<!--/timing-->

### gemini
Google's image model with your own key: `export GEMINI_API_KEY=...`, then `--engine gemini --paid-ok`. It is paid per image (Google's pricing page, read 2026-11-24: about US$0.034 to 0.067 per 1K image depending on the model; check the page before you run). Model: `gemini-3.1-flash-image-preview`, or set `GEMINI_IMAGE_MODEL`. Gemini images carry an invisible SynthID watermark. Your key goes only to Google and is never printed or saved. Read Google's terms before sending product photos.

## 6. Platforms

`platforms.json` is yours to edit. Copy it next to `input/` (or run `init`) and change it.

```json
"my_shop": {
  "label": "My own shop", "channel": "myshop",
  "w": 1200, "h": 1200,
  "engines": ["white", "comfy"], "themes": ["*"],
  "fill": 0.7, "upload": "manual", "verified": false
}
```

`engines`: which engines may make this image. `themes`: `["white"]`, a list, or `["*"]`. `fill`: how much of the frame the product takes. `rules: ["white_background", ...]` turns on the main image checks. `upload`: `agent` (a posting agent may post it after a human OK) or `manual`.

Where the sizes come from: Coupang's main image rules come from a reprint of Coupang's seller notice (effective 2026-07-07), which gives no pixel size. Naver SmartStore and Instagram sizes come from third-party guides. All are marked `verified: false`: check the official help pages before you sell.

## 7. Themes

`themes.json`: a name, the scene and the light, in plain words. Write your own:

```json
"hanok": {"name": "Hanok", "scene": "a low wooden tray on a hanok floor, paper doors softly lit behind", "light": "soft daylight through hanji paper"}
```

## 8. Posting with connect-ai-marketer

`upload.json` has one item per product and platform: files, a caption draft with a slot for your own line, `status: "needs human OK"`, and who posts. Our marketing agent connect-ai-marketer (ELDO / Ego Lite) can read it and post to Instagram, YouTube and TikTok, and asks you before every post. Coupang and SmartStore items say "by hand": product registration is never automated.

## 9. Licences

- Our code: MIT (LICENSE).
- BiRefNet (cutout): MIT. The ONNX file is downloaded on first use from the rembg project's releases into `~/.cache/connect-ai-product-photo/models` (set `CONNECT_AI_PHOTO_MODELS` to move it). Never bundled.
- ComfyUI is GPL-3.0. We only talk to it over HTTP and copy none of its code.
- FLUX models have their own licences. FLUX.2 [klein] 4B is Apache-2.0. Other FLUX models (for example the [dev] or 9B ones) are non-commercial for the model, even where outputs may be used. Read the model card of the model you install.
- Gemini outputs carry SynthID.
- Your product photos and labels must be your own.

## 10. Problems

| You see | Do this |
|---|---|
| `no product found` | the product is too small or blends into the background: crop closer, or try `--model full` |
| a hole in a glass bottle | glass is hard to cut out: `--model full`, or a photo on a plain background |
| FAIL label error | something drew over the product; send us the photo, it is a bug |
| CHECK IoU | the scene moved the product, put something in front or drew a second copy. comfy already tried one more seed. Run the same command again: only the flagged scenes get new seeds, the good ones are reused. Or try another theme, or have the agent make that scene again |
| ComfyUI is not answering | start ComfyUI, then `doctor --comfy-url http://127.0.0.1:<port>` |
| HEIC skipped | export as JPG |
