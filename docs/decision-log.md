# 판단 기록 형식 (SlopKO/4)

검사기의 **기록 저장**이 내보내는 JSON입니다. 표시된 대목마다 작가가 무엇을, 왜, 어디까지 정했는지와 나중에 되돌렸는지를 담습니다.

- 스키마: [`schema/decision-log.schema.json`](../schema/decision-log.schema.json) (JSON Schema 2020-12)
- 예시: [`examples/decision-log.sample.json`](../examples/decision-log.sample.json) (합성 예문)

## 전체 모양

| 자리 | 내용 |
|---|---|
| `engine` | 표시를 만든 엔진 이름과 버전 |
| `document` | 원고 번호. 원고를 고쳐 다시 검사해도 그대로 |
| `revisions` | 검사한 판본 목록. 판마다 원고 전체의 SHA-256 해시, 언어, 글자 수, 검사 시각 |
| `records` | 판단하거나 이유를 남긴 대목. 보기만 한 대목은 넣지 않음 |

## 기록 하나

| 자리 | 뜻 |
|---|---|
| `id` | 표시 종류 + 대목 해시 앞 16자리 + 같은 대목 중 순번. 대목이 다른 자리로 옮겨 가도 같음 |
| `revision` | 판본. 이 대목이 마지막으로 표시된 판 (`r1`, `r2` …) |
| `target` | 대상 구절. 원문, 해시, 문장 번호, 위치 |
| `basis` | 근거. 걸린 규칙과 걸린 말 |
| `scope` | 적용 범위. `scene` 이 장면만(기본값) · `character` 인물 말버릇(이름 포함) · `work` 작품 전체 |
| `tags` | 이유 태그 (아래 표) |
| `note` | 메모 |
| `decision` | 지금의 판단. `verdict`는 수용/기각, `action`은 누른 버튼 |
| `reversal` | 나중에 되돌렸는지, 몇 번, 마지막은 어떻게 |
| `compared` | 가린 판 비교로 마지막에 가려 본 문장 번호와 그때의 판본. 열지 않았으면 `null` |
| `history` | 판단한 순서 그대로의 이력 |

### 버튼과 수용/기각

| 버튼 | `action` | `verdict` |
|---|---|---|
| 유지 | `keep` | `rejected` 지적 기각 |
| 다듬기 | `revise` | `accepted` 지적 수용 |
| 덜어내기 | `cut` | `accepted` 지적 수용 |
| 보류 | `defer` | `deferred` 미정 |

### 이유 태그

| 남긴다면 | 고친다면 |
|---|---|
| `intended-repetition` 의도한 반복 | `flag-reason-right` 표시한 이유가 맞음 |
| `pace` 속도 | `other-reason` 다른 이유로 고침 |
| `character-voice` 인물 목소리 | |
| `pays-off-later` 나중에 회수 | |
| `just-good` 그냥 좋음 | |

‘고친다면’의 두 태그는 규칙이 자리를 맞힌 것과 이유까지 맞힌 것을 나눠 세기 위한 것입니다.

### 되돌림으로 세는 것

`reversal`은 `history`에서 계산합니다.

- `verdict-changed`: 수용이 기각으로, 또는 기각이 수용으로 바뀜. 다듬기에서 덜어내기로 바꾼 것은 세지 않습니다. 보류를 거쳐도 앞뒤가 다르면 셉니다.
- `withdrawn`: 판단을 취소하고 다시 정하지 않음.
- `text-returned`: 지적을 받아들여 대목이 원고에서 사라졌는데, 다음 판에서 같은 문장이 돌아옴. 이때 `decision`은 비워지고 다시 정하게 됩니다.

**되돌리기**로 무른 판단은 잘못 누른 것으로 보고 이력에 남기지 않습니다.

## 원고를 고쳐 다시 검사할 때

짧은 쪽 원고의 문장 3분의 1 이상이 그대로 남아 있으면 같은 원고의 다음 판으로 봅니다.

- 그대로인 대목은 판단이 이어집니다.
- 달라졌거나 사라진 대목은 앞 판의 기록으로 남고, 내보낼 때 함께 들어갑니다.
- 남은 문장이 그보다 적으면 다른 원고로 보고 기록을 새로 시작합니다.

## SlopKO/3에서 바뀐 것

`entries`는 `records`로, `decision`(버튼 이름)은 `decision.action`으로, `decidedAt`은 `decision.at`으로, `text`·`from`·`to`·`sentences`는 `target` 안으로 옮겼습니다. 옛 파일을 새 형식으로 바꾸는 기능은 없습니다.
