# SlopKO v0.1.0 — 로컬 문체 검사기

저장소: https://github.com/sanhalove424-ai/slopko

소설 원고에서 반복, 상투 표현, 틀에 박힌 대조와 덧붙인 해설 같은 **문체 표면의 패턴**을 정규식 규칙으로 찾아 원문 위에 표시합니다. 표시한 문장을 잠시 가려 읽고, 유지·다듬기·덜어내기·보류 중 무엇을 할지는 작가가 정합니다.

## 이 도구가 하지 않는 일

- 글을 AI가 썼는지 판별하지 않습니다.
- 글이 좋은지, 장면이 설정과 맞는지 판정하지 않습니다.
- 표시는 고칠 후보일 뿐이며, 표시가 없다고 문제가 없다는 뜻도 아닙니다.

문장 부호와 줄바꿈으로 문장을 나누므로 대사, 약어, 여러 언어가 섞인 글에서는 잘못 나눌 수 있습니다.

## 쓰는 법

1. `checker/index.html`을 브라우저로 엽니다. 설치나 서버가 필요 없습니다.
2. **내 원고**에 글을 붙여 넣거나 `.txt`·`.md` 파일을 열고 **원고 검사하기**를 누릅니다.
3. 망설여지는 곳에서는 **가린 판 비교**를 눌러 문장 하나를 뺀 판과 원래 판을 나란히 읽어 봅니다.
4. 표시한 곳마다 판단을 고르고, 필요하면 이유 태그·적용 범위·메모를 남깁니다.
5. **기록 저장**으로 판단 기록을 JSON 파일로 내려받습니다.

원고와 판단은 이 브라우저 탭의 메모리에만 있습니다. 페이지는 네트워크 요청을 보내지 않으며, 새로고침하면 모두 사라집니다.

**주의:** 내려받은 JSON에는 판단한 대목의 원문과 메모가 들어갑니다. 파일을 공유하면 그 원문도 함께 전달됩니다.

- **원고 지우기**는 원고와 그 원고의 판단 기록을 함께 지웁니다. 판단이 있으면 먼저 확인하고, ‘이전 원고 복원’으로 한 번 되돌릴 수 있습니다.
- **판단 기록 지우기**는 원고는 두고 판단과 메모만 지웁니다. 되돌릴 수 없습니다.

### 가린 판 비교

- 두 문장이 묶인 대목이면 둘째 문장을 가린 판이 먼저 열립니다. 첫째 문장이나 대목 전체로 바꿀 수 있습니다.
- 원래 판에서 아무 문장이나 누르면 그 문장을 가립니다. 표시가 없는 문장도 됩니다.
- 앞뒤 여섯 문장씩 보여 주고, **앞뒤 더 보기**로 넓힙니다. Esc로 닫습니다.
- AI를 부르지 않으며 원고는 바뀌지 않습니다.

### 판단 기록

기록에는 판본, 대상 구절, 근거, 적용 범위, 이유 태그, 지적을 받아들였는지, 나중에 되돌렸는지가 들어갑니다. 원고를 고쳐 다시 검사하면 그대로인 대목의 판단은 이어집니다. 적용 범위는 기록만 하며 다른 대목에 자동으로 적용하지 않습니다. 형식은 [`docs/decision-log.md`](docs/decision-log.md)에 있습니다.

## 규칙

| 코드 | 언어 | 찾는 것 |
|---|---|---|
| P | 한·영 | 목록에 등록한 상투 표현 |
| O | 한·영 | 이웃한 문장의 같은 첫머리 |
| E | 한 | 이웃한 문장의 같은 끝 세 글자 |
| R | 한·영 | 한 문장 안의 구절 반복 |
| D | 한 | 여덟 문장 안에 몰린 ‘없다’·부정·‘그리고/다만’ |
| X, T | 한·영 | 틀에 박힌 대조, 의미를 풀어 쓴 해설 (실험 규칙) |
| V, G | 한 | 없었던 반응의 나열, 시선이 훑는 동작 (실험 규칙) |

규칙의 정확도는 아직 검증하지 않았습니다. 자세한 조건은 페이지의 **검사 규칙과 한계**와 `checker/engine.js`에 있습니다.

## 폴더

```
checker/    검사기 페이지 (engine.js 규칙, records.js 판단 기록, compare.js 가린 판, studio.js 화면)
docs/       판단 기록 형식 설명
examples/   시험용 합성 예문과 예시 기록 (실제 원고 아님)
schema/     판단 기록 JSON 스키마
tests/      엔진·판단 기록·가린 판 테스트, 스키마 테스트, 브라우저 흐름 테스트
```

## 테스트

```
npm test                                    # 엔진·판단 기록·가린 판. Node 18 이상, 의존성 없음
npm install && npx playwright install chromium
npm run test:schema                         # 내보낸 기록이 스키마에 맞는지
npm run test:ui                             # 입력 → 샘플 전환 → 지우기 → 내보내기 → 가린 판 비교 → 고친 원고
```

설치된 Chrome을 쓰려면 `CHROME_PATH=/경로/chrome node tests/ui.e2e.cjs`로 실행합니다.

---

SlopKO flags surface patterns in fiction drafts (stock phrases, repetition, stock contrasts, explanatory add-ons) with regex rules. It does not detect AI authorship or judge quality. The masked comparison shows the text side by side with one sentence hidden, without any AI call. Open `checker/index.html` in a browser; nothing leaves the tab. Exported JSON contains the excerpts you reviewed.

© 2026 Cheonra Labs · MIT License (`LICENSE`)
