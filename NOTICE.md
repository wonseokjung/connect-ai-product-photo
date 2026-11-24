# NOTICE

connect-ai-product-photo is CONNECT AI LAB's code (MIT, see LICENSE). No third-party code is copied into it. The parts below are used, called or downloaded.

| Part | Source | Licence | How |
|---|---|---|---|
| Cutout model BiRefNet (lite and full, ONNX) | ZhengPeng7/BiRefNet; ONNX files from danielgatis/rembg releases | MIT | Downloaded on first use into `~/.cache/connect-ai-product-photo/models`. Never bundled |
| `onnxruntime-node` | microsoft/onnxruntime, npm | MIT | Installed dependency |
| `sharp` (and libvips) | lovell/sharp, npm | Apache-2.0 (libvips LGPL-3.0, prebuilt, dynamically linked) | Installed dependency |
| `--cutout rembg` | danielgatis/rembg | MIT | Optional. Run as a separate program through `uvx` or `pip`; never with its default BRIA model (non-commercial) |
| `--engine comfy` | Comfy-Org/ComfyUI | GPL-3.0 | Optional. Called only over its HTTP API on the user's own computer. No ComfyUI code is copied |
| FLUX Klein models | Black Forest Labs | depends on the model: FLUX.2 [klein] 4B is Apache-2.0; [dev], 9B and others are non-commercial for the model | The user downloads and runs them. Never bundled. Read the model card |
| RealESRGAN x4plus | xinntao/Real-ESRGAN | BSD-3-Clause | Optional, used inside the user's ComfyUI |
| `--engine gemini` | Google Gemini API | Google's terms | Optional, the user's own key, paid per image. Outputs carry SynthID |
| Graph recipe and pipeline order (place, generate, paste back, light ring, upscale, check) | CONNECT AI LAB's own earlier local tool | MIT | Ours |
| `examples/input/*.jpg` | Made by CONNECT AI LAB with a FLUX Klein model; the CONNECT test labels were drawn by us. Not real products | MIT | Ours |
| `docs/brand/jay.jpg` | AI Mentor Jay | All rights reserved | Brand image; do not reuse |

## Licence switch

The code is MIT today. If the owner moves to MIT with the Commons Clause, `node scripts/switch-license.mjs commons-clause` rewrites LICENSE and the `license` field in package.json in one step (`mit` switches back).
