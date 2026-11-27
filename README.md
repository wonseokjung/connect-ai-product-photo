<p align="center"><img src="docs/brand/banner.jpg" width="100%" alt="connect-ai-product-photo by AI Mentor Jay, CONNECT AI LAB"></p>

<p align="center">
  <b>CONNECT AI LAB</b> · AI education for everyone · 모두를 위한 AI 교육<br>
  <a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube: CONNECT AI LAB</a> · <a href="https://www.aicitybuilders.com/vibecoding">Course: Visual Vibe Coding</a> · <a href="README.ko.md">한국어</a>
</p>

# connect-ai-product-photo

**Your AI product photo employee. Drop in phone photos of your products, pick your platforms, and get a folder of ready images for each one. The label stays sharp, because it is your real photo.**

[![Phone photos in, platform folders out](docs/hero.webp)](docs/index.html)

## Start

```bash
npx connect-ai-product-photo demo
```

Three example phone photos become 30 platform images, and the sheet opens by itself. No AI and no account needed. You need Node.js 20.9 or newer. The first time, npx asks to install the package (press y) and the cutout model downloads once (224 MB), so give it a minute.

With your agent (Claude Code, Codex, Antigravity, Cursor):

```bash
npx connect-ai-product-photo install-skill
```

Put your phone photos in a folder, open your agent in that folder, and say "make product photos for coupang and instagram from the photos in this folder".

## What you get

<table>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/tree.png" width="100%" alt="One folder per product, one per platform"><br><b>One folder per product, one per platform</b><br><sub>Each file is named after its product, platform and scene.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/before_after.jpg" width="100%" alt="Phone photo, then the scene"><br><b>Phone photo, then the scene</b><br><sub>Your ComfyUI, 0 won, no limit.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/label_zoom.jpg" width="100%" alt="AI alone vs. pasted back"><br><b>The label stays yours</b><br><sub>Left: the AI redrew it. Right: your real pixels, pasted back and checked.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/sheet.jpg" width="100%" alt="Contact sheet"><br><b>A sheet per product</b><br><sub>Green passed the checks. Gold or red means look again.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/ghost_pair.jpg" width="100%" alt="A ghost copy caught, then fixed with another seed"><br><b>A second copy? Caught, then made again</b><br><sub>The ghost check flags it, and comfy tries another seed on its own.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/agent_codex.jpg" width="100%" alt="Scene made by Codex's image tool"><br><b>Or use your agent's image tool</b><br><sub>This scene came from Codex inside a ChatGPT subscription.</sub></td>
</tr>
</table>

## Four engines

| Engine | What makes the picture | Cost | Time per image (measured) |
|---|---|---|---|
| `white` (default) | No AI. Your product on pure white with a soft shadow | 0 won | <!--t-white-->0.2 s, plus about 3 s per photo for the cutout<!--/t--> |
| `agent` | The image tool inside your coding agent (Antigravity, Codex and others) | your subscription | <!--t-agent-->about 45 s per scene with Codex, then about 12 s to finish<!--/t--> |
| `comfy` | Your own ComfyUI with a FLUX Klein model | 0 won, no limit | <!--t-comfy-->about 90 to 130 s per scene on an M5 Max (16 steps)<!--/t--> |
| `gemini` | Google's image model with your own API key | paid per image (about US$0.03 to 0.07) | depends on Google |

```bash
npx connect-ai-product-photo init my-shop        # then put your photos in my-shop/input
npx connect-ai-product-photo run my-shop --for coupang,instagram
npx connect-ai-product-photo run my-shop --for instagram,tiktok --engine comfy --themes silk,stone
```

## Platforms

`coupang_main` (white only), `coupang_extra`, `smartstore_main`, `smartstore_detail`, `instagram_feed`, `instagram_square`, `instagram_story`, `youtube_thumb`, `youtube_community`, `tiktok`. They live in [platforms.json](platforms.json). Change a size or add your own shop there. Sizes marked "check official" did not come from an official page, so check them before you sell.

## Posting

`out/upload.json` lists every image with a caption draft and the status "needs human OK". Hand it to [connect-ai-marketer](https://github.com/wonseokjung/connect-ai-marketer), our marketing agent in Ego Lite. It is built to post to Instagram, YouTube and TikTok and to ask you before every post. Coupang and SmartStore you upload yourself; this tool only gets the folder ready.

---

Every command and option is in [docs/guide.md](docs/guide.md). From a clone: `npm install`, then `npm test`.

This project is MIT with the Commons Clause. Use it, change it, share it, and use it for your own shop's photos. Do not sell it, sell access to it, or sell a paid service built mainly on it. See [LICENSE](LICENSE). The cutout model BiRefNet is MIT; it is downloaded on first use, never bundled. FLUX models have their own licences, and Gemini images carry Google's SynthID watermark. The details are in [NOTICE.md](NOTICE.md).

If you want to build tools like this with your own AI agent, I show you how in [Visual Vibe Coding](https://www.aicitybuilders.com/vibecoding).

<table><tr>
<td width="140" valign="top"><img src="docs/brand/jay.jpg" width="128" alt="AI Mentor Jay"></td>
<td valign="top"><b>Made by AI Mentor Jay</b> · CONNECT AI LAB<br>
I build AI employees like this one in the open, one by one, and show how on YouTube and in my course.<br>
<a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube</a> · <a href="https://www.aicitybuilders.com/vibecoding">Visual Vibe Coding</a> · <a href="https://github.com/wonseokjung">More open source</a></td>
</tr></table>

<!-- team:start -->
## CONNECT AI LAB's AI employees

I'm building AI employees one by one, in the open. Grab the one you need first.

<table>
<tr><td width="34%" valign="top"><b>AI business analyst</b><br><a href="https://github.com/wonseokjung/reversebusiness"><code>reversebusiness</code></a></td><td valign="top">Give it a website, and it breaks down how that business makes money.</td></tr>
<tr><td width="34%" valign="top"><b>AI video editor</b><br><a href="https://github.com/wonseokjung/connect-ai-video-motion"><code>connect-ai-video-motion</code></a></td><td valign="top">Give it your video, and it puts motion graphics in the empty space around you.</td></tr>
<tr><td width="34%" valign="top"><b>AI motion designer</b><br><a href="https://github.com/wonseokjung/connect-ai-motion"><code>connect-ai-motion</code></a></td><td valign="top">Give it a few lines of text, and it makes a motion graphics video. No footage needed.</td></tr>
<tr><td width="34%" valign="top"><b>AI marketing team</b><br><a href="https://github.com/wonseokjung/connect-ai-marketer"><code>connect-ai-marketer</code></a></td><td valign="top">Replies, social listening and uploads, 24/7 in your own browser.</td></tr>
<tr><td width="34%" valign="top"><b>AI product photographer</b> · <b>this one</b><br><a href="https://github.com/wonseokjung/connect-ai-product-photo"><code>connect-ai-product-photo</code></a></td><td valign="top">Give it phone photos of your products, and it makes a ready folder for every platform.</td></tr>
</table>
<!-- team:end -->
