<p align="center"><img src="docs/brand/banner.jpg" width="100%" alt="connect-ai-product-photo, AI 멘토 제이, CONNECT AI LAB"></p>

<p align="center">
  <b>CONNECT AI LAB</b> · 모두를 위한 AI 교육 · AI education for everyone<br>
  <a href="https://wonseokjung.github.io/connect-ai-product-photo/"><b>라이브 페이지</b></a> · <a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube: CONNECT AI LAB</a> · <a href="https://www.aicitybuilders.com/vibecoding">강의: 비주얼 바이브코딩</a> · <a href="README.md">English</a>
</p>

# connect-ai-product-photo

**상품사진 AI 자동화 에이전트예요. 휴대폰으로 찍은 상품 사진을 폴더에 넣고 플랫폼만 고르시면, 플랫폼마다 바로 올릴 수 있는 사진이 폴더로 나오는 거예요. 라벨은 내 사진을 그대로 쓰거든요. 그래서 글자가 안 뭉개져요.**

[![휴대폰 사진을 넣으면 플랫폼별 폴더로 나와요](docs/hero.webp)](https://wonseokjung.github.io/connect-ai-product-photo/)

## 시작

```bash
npx --allow-git=root github:wonseokjung/connect-ai-product-photo demo
```

예제 휴대폰 사진 세 장으로 돌려 보시면 플랫폼용 사진 30장이 나오고, 한눈시트가 저절로 열려요. AI도 계정도 필요 없거든요. Node.js 20.9 이상이랑 [Git](https://git-scm.com)만 있으면 돼요. 처음에 설치할지 물어보면 y 누르시면 되고, 처음 한 번은 누끼 모델(224 MB)을 내려받느라 1분 정도 걸려요.

에이전트(Claude Code, Codex, Antigravity, Cursor)에서 쓰시려면 이렇게 하시면 돼요.

```bash
npx --allow-git=root github:wonseokjung/connect-ai-product-photo install-skill
```

그다음에 휴대폰 사진을 폴더 하나에 넣고, 그 폴더에서 에이전트를 열어서 "이 폴더 사진으로 쿠팡이랑 인스타용 상품 사진 만들어 줘" 이렇게 한번 말해 보세요.

## 이렇게 나와요

<table>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/tree.png" width="100%" alt="상품마다, 플랫폼마다 폴더 하나"><br><b>상품마다, 플랫폼마다 폴더 하나</b><br><sub>파일 이름에 상품, 플랫폼, 장면 이름이 들어가요.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/before_after.jpg" width="100%" alt="휴대폰 사진, 그리고 장면"><br><b>휴대폰 사진, 그리고 장면</b><br><sub>내 ComfyUI로, 0원에 무제한이에요.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/label_zoom.jpg" width="100%" alt="AI가 그린 라벨과 원래 라벨"><br><b>라벨은 내 것 그대로</b><br><sub>왼쪽은 AI가 다시 그린 거고, 오른쪽은 진짜 픽셀을 다시 덮고 검사까지 한 거예요.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/sheet.jpg" width="100%" alt="한눈시트"><br><b>상품마다 한눈시트</b><br><sub>초록은 검사 통과, 금색이나 빨간색은 한 번 더 보시면 돼요.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/showcase/ghost_pair.jpg" width="100%" alt="뒤에 하나 더 그려진 컵을 잡아내고 다시 만든 모습"><br><b>상품이 하나 더 그려지면 잡아내고 다시 만들어요</b><br><sub>겹침 검사에 걸리면 comfy가 알아서 다른 시드로 한 번 더 만들어요.</sub></td>
<td width="50%" valign="top"><img src="docs/showcase/agent_codex.jpg" width="100%" alt="Codex 이미지 도구로 만든 장면"><br><b>평소 쓰시는 AI 에이전트의 이미지 도구로도 돼요</b><br><sub>이 장면은 ChatGPT 구독에 들어 있는 Codex로 만든 거예요.</sub></td>
</tr>
</table>

## 엔진 네 가지

| 엔진 | 그림은 누가 | 비용 | 장당 시간 (직접 잰 값) |
|---|---|---|---|
| `white` (기본) | AI 없이, 흰 배경에 자연스러운 그림자 | 0원 | <!--t-white-->0.2초, 누끼는 사진 한 장에 3초 정도<!--/t--> |
| `agent` | 쓰시는 코딩 에이전트 안에 있는 이미지 도구 (Antigravity, Codex 같은 거요) | 쓰시는 구독 안에서 | <!--t-agent-->Codex로 장면 하나에 45초 정도, 마무리 12초 정도<!--/t--> |
| `comfy` | 내 컴퓨터의 ComfyUI + FLUX Klein 모델 | 0원, 무제한 | <!--t-comfy-->M5 Max에서 장면 하나에 90~130초 (16스텝)<!--/t--> |
| `gemini` | 내 API 키로 쓰는 구글 이미지 모델 | 장당 유료 (약 0.03~0.07달러) | 구글 쪽 속도에 따라 달라요 |

```bash
npx --allow-git=root github:wonseokjung/connect-ai-product-photo init my-shop        # 그다음 my-shop/input 에 사진을 넣으세요
npx --allow-git=root github:wonseokjung/connect-ai-product-photo run my-shop --for coupang,instagram
npx --allow-git=root github:wonseokjung/connect-ai-product-photo run my-shop --for instagram,tiktok --engine comfy --themes silk,stone
```

## 플랫폼

`coupang_main`(흰 배경만), `coupang_extra`, `smartstore_main`, `smartstore_detail`, `instagram_feed`, `instagram_square`, `instagram_story`, `youtube_thumb`, `youtube_community`, `tiktok`. 전부 [platforms.json](platforms.json)에 있어요. 크기를 바꾸시거나 내 쇼핑몰을 추가하시면 돼요. "check official" 표시가 있는 크기는 공식 페이지에서 확인한 숫자가 아니거든요. 판매하시기 전에 한 번 꼭 보셔야 돼요.

## 올리기

`out/upload.json`에 사진마다 캡션 초안이랑 "needs human OK" 상태가 같이 들어가요. 이걸 저희 마케팅 AI 에이전트 [connect-ai-marketer](https://github.com/wonseokjung/connect-ai-marketer)한테 넘기시면 돼요. 이 친구가 [ELDO 브라우저](https://eldobrowser.com)(또는 Ego Lite)에서 인스타그램, 유튜브, 틱톡에 올리는데, 올리기 전에 매번 물어보게 만들어 뒀어요. 쿠팡이랑 스마트스토어는 직접 올리셔야 돼요. 여기서는 바로 올리실 수 있게 폴더까지만 준비해 드리는 거예요.

---

명령이랑 옵션은 [docs/guide.ko.md](docs/guide.ko.md)에 다 정리해 뒀어요. 저장소를 받으셨으면 `npm install` 하고 `npm test` 해 보시면 돼요.

라이선스는 MIT + Commons Clause예요. 쓰고, 고치고, 나눠도 되고, 내 가게 상품 사진에 써도 돼요. 이 코드를 팔거나, 이 코드로 유료 서비스를 파는 건 안 돼요. 자세한 건 [LICENSE](LICENSE)에 있어요. 누끼 모델 BiRefNet도 MIT인데, 패키지에 들어 있지 않고 처음 쓰실 때 받는 거예요. FLUX 모델은 라이선스가 따로 있고, Gemini로 만든 사진에는 구글 SynthID 워터마크가 들어가요. 자세한 건 [NOTICE.md](NOTICE.md)에 있어요.

이런 도구를 내 AI 에이전트로 직접 만드는 법은 [비주얼 바이브코딩](https://www.aicitybuilders.com/vibecoding)에서 알려 드려요.

<table><tr>
<td width="140" valign="top"><img src="docs/brand/jay.jpg" width="128" alt="AI 멘토 제이"></td>
<td valign="top"><b>만든 사람: AI 멘토 제이</b> · CONNECT AI LAB<br>
제가 이런 AI 에이전트를 하나씩 만들어서 다 공개하고 있거든요. 만드는 법은 유튜브랑 강의에서 보여 드려요.<br>
<a href="https://www.youtube.com/@CONNECT-AI-LAB">YouTube</a> · <a href="https://www.aicitybuilders.com/vibecoding">비주얼 바이브코딩</a> · <a href="https://github.com/wonseokjung">다른 오픈소스</a></td>
</tr></table>

<!-- team:start -->
## CONNECT AI LAB의 AI 에이전트 팀 (14) · ELDO 브라우저

AI 에이전트를 오픈소스로 하나씩 만들고 있어요. 필요한 에이전트부터 데려가 쓰거나, [ELDO 브라우저](https://eldobrowser.com)와 [`wonseokjung/eldo`](https://github.com/wonseokjung/eldo)로 14종 전체를 한 번에 설치할 수 있어요 (`npx --allow-git=root github:wonseokjung/eldo`).

<table>
<tr><td width="34%" valign="top"><b>ELDO 브라우저 · 통합 허브</b><br><a href="https://eldobrowser.com"><code>eldobrowser.com</code></a> · <a href="https://github.com/wonseokjung/eldo"><code>eldo</code></a></td><td valign="top">AI 에이전트가 일하는 무료 브라우저(macOS 공증 · Windows). 로그인은 한 번, 실행은 AI 에이전트가 맡고 결제와 인증은 대표님께 넘겨요.</td></tr>
<tr><td width="34%" valign="top"><b>AI 자율 회사 본사</b><br><a href="https://github.com/wonseokjung/connect-ai-autonomous-company"><code>connect-ai-autonomous-company</code></a></td><td valign="top">삶과 AI 에이전트, 오토메이션, ELDO 브라우저를 하나로 연결하는 로컬 AI 자율 회사 OS예요.</td></tr>
<tr><td width="34%" valign="top"><b>개발 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-developer"><code>connect-ai-developer</code></a></td><td valign="top">한 문장 주면 가입, DB, 테스트 결제까지 붙은 서비스를 만들고 GitHub와 배포까지 연결해요.</td></tr>
<tr><td width="34%" valign="top"><b>세무회계 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-accountant"><code>connect-ai-accountant</code></a></td><td valign="top">홈택스, 카드, 통장, 메일 영수증을 모아 월 비용표와 세무사님께 드릴 폴더를 만들어요.</td></tr>
<tr><td width="34%" valign="top"><b>마케팅 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-marketer"><code>connect-ai-marketer</code></a></td><td valign="top">내 브라우저에서 24시간 댓글, 리스닝, 유튜브 업로드 마무리를 맡는 마케팅 AI 에이전트예요.</td></tr>
<tr><td width="34%" valign="top"><b>글쓰기 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-writer"><code>connect-ai-writer</code></a></td><td valign="top">영상이나 주제 하나로 리서치하고 플랫폼마다 내 말투로 글과 그림 초안을 써 줘요.</td></tr>
<tr><td width="34%" valign="top"><b>사업 분석 AI 에이전트</b><br><a href="https://github.com/wonseokjung/reversebusiness"><code>reversebusiness</code></a></td><td valign="top">사업 웹사이트 주소 하나 주면 수익 구조를 6칸으로 해부하고 내 버전을 기획해요.</td></tr>
<tr><td width="34%" valign="top"><b>이미지 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-image"><code>connect-ai-image</code></a></td><td valign="top">로컬 ComfyUI + FLUX 무료 우선, 브라우저 Gemini/ChatGPT로 플랫폼별 이미지 시리즈를 그려요.</td></tr>
<tr><td width="34%" valign="top"><b>발표 자료 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-slides-web"><code>connect-ai-slides-web</code></a></td><td valign="top">몇 줄 메모나 기존 PPT를 3D 모션 웹 슬라이드와 실제 파워포인트(.pptx) 파일로 만들어요.</td></tr>
<tr><td width="34%" valign="top"><b>Web 3D AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-three"><code>connect-ai-three</code></a></td><td valign="top">말 한마디로 Three.js 인터랙티브 3D 웹페이지와 프레임 정확한 영상까지 같이 만들어요.</td></tr>
<tr><td width="34%" valign="top"><b>모션그래픽 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-motion"><code>connect-ai-motion</code></a></td><td valign="top">글 몇 줄 주면 촬영 없이 83종 씬으로 16:9와 9:16 모션그래픽 영상을 만들어 줘요.</td></tr>
<tr><td width="34%" valign="top"><b>영상 편집 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-video-motion"><code>connect-ai-video-motion</code></a></td><td valign="top">내 영상을 주면 얼굴과 손을 피해서 빈자리에 80종 모션그래픽을 알아서 넣어 줘요.</td></tr>
<tr><td width="34%" valign="top"><b>XR AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-xr"><code>connect-ai-xr</code></a></td><td valign="top">한 문장 주면 메타 퀘스트에서 패스스루 AR과 VR로 열리는 WebXR 앱을 만들어 줘요.</td></tr>
<tr><td width="34%" valign="top"><b>상품 사진 AI 에이전트</b> · <b>지금 보는 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-product-photo"><code>connect-ai-product-photo</code></a></td><td valign="top">폰 상품 사진 폴더를 넣으면 원본 라벨은 선명하게 살린 플랫폼별 상품컷이 나와요.</td></tr>
<tr><td width="34%" valign="top"><b>번역 AI 에이전트</b><br><a href="https://github.com/wonseokjung/connect-ai-localizer"><code>connect-ai-localizer</code></a></td><td valign="top">한국어 글과 영상 자막을 내 말투 그대로 영어, 일본어, 스페인어 네이티브 글로 다시 써요.</td></tr>
</table>
<!-- team:end -->
