# 가이드

## 1. 사진 넣기

폴더를 하나 만들고 `input/`에 휴대폰 사진을 넣으시면 돼요.

```
my-shop/
  input/
    orange-juice.jpg          사진 한 장 = 상품 하나, 파일 이름이 상품 이름이 돼요
    orange-juice.txt          선택: AI 장면에 쓸 영어 설명 한 줄
    sage-mug/                 폴더 하나 = 여러 각도로 찍은 상품 하나
      front.jpg               front, main, hero, 01 이 대표 사진이에요
      side.jpg
```

`npx --allow-git=root github:wonseokjung/connect-ai-product-photo init my-shop` 하시면 이 구조랑 `platforms.json`, `themes.json`까지 만들어 줘요.

잘 나오는 사진은 이런 거예요. 상품이 프레임 안에 다 들어오고, 라벨이 정면을 보고, 빛이 부드럽고, 앞을 가리는 게 없는 사진이요. 배경은 상관없어요. 아이폰 HEIC 파일은 못 읽어요. JPG로 내보내시거나 카메라 설정을 "높은 호환성"으로 바꾸시면 돼요.

## 2. 실행

```bash
npx --allow-git=root github:wonseokjung/connect-ai-product-photo run my-shop --for coupang,instagram
```

| 옵션 | 하는 일 |
|---|---|
| `--for a,b` | 플랫폼(`coupang_main`)이나 채널 통째로(`coupang`, `instagram`). 기본은 전부 |
| `--engine` | `white`(기본), `agent`, `comfy`, `gemini` |
| `--themes a,b` 또는 `all` | AI 엔진이 쓸 장면. 기본 `stone,silk`. 목록은 `themes` |
| `--input`, `--out` | 다른 폴더를 쓸 때 |
| `--cutout` | `birefnet`(기본, CPU), `rembg`(파이썬, uvx), `comfy`(ComfyUI 노드), `none`(이미 투명한 PNG) |
| `--model lite\|full` | BiRefNet 크기. lite 224 MB(기본), full 973 MB(유리, 머리카락 가장자리가 더 깔끔하고 느려요) |
| `--comfy-url` | ComfyUI 주소 (기본 `http://127.0.0.1:8188`, 또는 환경변수 `COMFY_URL`) |
| `--lightmatch` | comfy 전용. 상품 가장자리 빛만 장면에 맞추는 한 번 더 (시간이 두 배 정도) |
| `--no-upscale` | comfy 전용. RealESRGAN 대신 그냥 크기 조정 |
| `--paid-ok` | `--engine gemini` 쓸 때 꼭 넣어야 돼요 (유료라서요) |
| `--steps 16` | comfy 전용. 샘플링 스텝 수 |
| `--retries 1` | comfy 전용. 위치나 겹침 검사에 걸리면 다른 시드로 한 번 더 만들어서 더 나은 걸 써요 (기본 1회, 0으로 두면 다시 안 만들어요). agent랑 gemini는 알아서 다시 만들지 않아요 |
| `--no-open` | 끝나고 한눈시트를 안 열어요 |

다른 명령: `demo`, `init`, `platforms`, `themes`, `doctor`, `install-skill`, `remove-skill`.

## 3. 상품 하나에 일어나는 일

1. **누끼.** BiRefNet이 상품을 찾아요. 멀리 떨어진 작은 조각(공책 모서리 같은 거)은 지워요.
2. **흰 배경 버전.** `out/_work/<상품>/clean_white.jpg`
3. **배치.** 진짜 상품을 플랫폼 모양 캔버스에 놓아요.
4. **장면.** 엔진이 배경을 만들어요 (`white`는 건너뛰어요).
5. **다시 덮기.** 진짜 상품 픽셀을 그 위에 다시 덮어요. 그래서 라벨은 그림이 아니라 내 사진이에요.
6. **빛 맞추기** (선택, comfy). 가장자리 얇은 띠에만 써요.
7. **크기.** 플랫폼 크기에 딱 맞게.
8. **검사.** 라벨 오차, 위치 IoU, 겹침, 마켓 대표 이미지는 흰 배경 규칙까지. 문제 있는 건 `report.md`에 다 나와요.
9. **한눈시트.** `out/<상품>/sheet.jpg`

장면, 모양, 상품 크기가 같은 플랫폼은 장면 하나를 같이 써요. 그리고 만든 장면은 `out/_work`에 남아 있어서, 같은 사진과 장면으로 다시 돌리면 장면을 새로 안 만들어요(사진이나 설명, 장면을 바꾸면 새로 만들어요).

## 4. 결과

```
out/
  orange-juice/
    coupang_main/orange-juice_coupang_main_white.jpg
    instagram_feed/orange-juice_instagram_feed_silk.jpg
    sheet.jpg
  report.md         검사 결과, 시간, 플랫폼 메모
  upload.json       올리는 AI 에이전트한테 넘기는 목록, 전부 "needs human OK"
  index.html        사진 전체를 한 페이지에
```

| 검사 | 통과 | 실패면 |
|---|---|---|
| 라벨 오차 | 3 이하 (0~255) | 뭔가가 라벨 위에 그려졌다는 뜻이에요 |
| 위치 IoU | 0.85 이상 | AI가 상품을 옮겼거나, 앞에 뭘 그렸거나, 하나 더 그렸어요 |
| 겹침 | 0.5 % 이하 | 진짜 상품 뒤로 테두리나 손잡이가 하나 더 삐져나왔어요 |
| 흰 가장자리 | 가장자리가 전부 흰색 | 대표 이미지 배경에 색이 있어요 |
| 상품 전체 | 프레임에 안 닿음 | 상품이 잘렸어요 |
| 가운데 | 3 % 안 | 한쪽으로 치우쳤어요 |

## 5. 엔진

**white** AI 없이, 0원, 무제한이에요. 흰 배경에 자연스러운 그림자. `coupang_main`은 이것만 돼요.

**agent** Antigravity, Codex처럼 이미지 도구가 들어 있는 에이전트를, 이미 내고 계신 구독 안에서 쓰는 거예요.
1. `run my-shop --engine agent --themes silk` 하면 `out/_agent/<상품>/<장면>/`에 `canvas.png`랑 `prompt.txt`, 그리고 목록 `out/_agent/jobs.json`이 생겨요.
2. 에이전트가 자기 이미지 도구로 캔버스마다 `scene.png`를 만들어요 (스킬에 방법이 다 들어 있어요).
3. 같은 명령을 한 번 더 돌리면 다시 덮기, 검사, 크기까지 끝나요.

Claude Code는 이미지 도구가 없어서 `white`나 `comfy`를 쓰시면 돼요.

**comfy** 내 컴퓨터 ComfyUI + FLUX Klein 모델이에요. ComfyUI HTTP API로만 불러요. 모델 파일은 ComfyUI `models` 폴더에 넣으시면 돼요. FLUX Klein 모델(예: FLUX.2 [klein] 4B, Apache-2.0, VRAM 13 GB 정도), Qwen 텍스트 인코더, FLUX.2 VAE, 그리고 선택으로 `RealESRGAN_x4plus`요. 이름으로 찾아서 쓰고, 이름이 다르면 `COMFY_UNET`, `COMFY_CLIP`, `COMFY_CLIP_TYPE`, `COMFY_VAE`, `COMFY_UPSCALER`로 알려 주시면 돼요. `doctor --comfy-url <주소>` 하면 뭘 찾았는지 보여 줘요.

직접 잰 시간이에요. 맥 스튜디오(M5 Max), FLUX.2 [klein] 4B, 16스텝 기준으로 장면 하나에 정사각형 88~125초, 피드(4:5) 120~130초, 세로(9:16) 105~130초 걸렸어요. 진짜 상품 다시 덮기, 검사, 크기 조정은 사진 한 장에 1초 정도예요. 더 작은 맥에서는 더 걸리고, `--steps 8` 하면 시간이 반으로 줄어드는 대신 디테일이 조금 부드러워져요.

**gemini** 내 API 키로 구글 이미지 모델을 써요. `export GEMINI_API_KEY=...` 하고 `--engine gemini --paid-ok`. 장당 유료예요(구글 가격 페이지, 2026-11-24에 읽은 기준 1K 이미지 한 장에 약 0.034~0.067달러, 돌리기 전에 꼭 확인하세요). Gemini 사진에는 눈에 안 보이는 SynthID 워터마크가 들어가요. 키는 구글로만 가고 화면에도 파일에도 안 남아요.

## 6. 플랫폼, 장면 바꾸기

`platforms.json`이랑 `themes.json`은 고쳐 쓰시라고 있는 거예요. `input/` 옆에 두시면 그걸 써요. 크기 출처: 쿠팡 대표 이미지 규칙은 쿠팡 판매자 공지 재게시본(2026-07-07 시행) 기준이고, 거기에 픽셀 크기는 없어요. 스마트스토어랑 인스타그램 크기는 외부 가이드에서 온 숫자예요. 그래서 전부 `verified: false`로 해 뒀어요. 판매 전에 공식 도움말을 한 번 꼭 보세요.

## 7. 올리기

`upload.json`을 저희 마케팅 AI 에이전트 connect-ai-marketer(ELDO · Ego Lite)한테 넘기시면 인스타그램, 유튜브, 틱톡에 올리는데, 매번 올리기 전에 물어봐요. 쿠팡이랑 스마트스토어는 "by hand"라고 적혀 있어요. 상품 등록은 절대 자동으로 안 해요.

## 8. 라이선스

저희 코드는 MIT예요. BiRefNet(MIT)은 처음 쓸 때 받고, 패키지에는 안 들어 있어요. ComfyUI(GPL-3.0)는 HTTP로만 부르고 코드는 하나도 안 가져왔어요. FLUX 모델은 모델마다 라이선스가 달라요. FLUX.2 [klein] 4B는 Apache-2.0이고, [dev]나 9B 같은 건 모델 자체가 비상업용이에요. 설치하시는 모델 카드를 꼭 읽어 보세요. 상품 사진이랑 라벨은 내 것이어야 돼요.
