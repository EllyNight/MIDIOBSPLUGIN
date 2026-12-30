# MIDI_Overlay

**88건반 MIDI 키보드(`A0~C8`, MIDI `21~108`)** 실시간 연주 시각화와 **SYNCROOM 세션 멤버 HUD(최대 8명)** 를 제공하는 **100% 로컬 OBS 브라우저 소스 오버레이**입니다.

순수 HTML5 `<canvas>`와 경량 Vanilla JS로 60fps 투명 오버레이를 렌더링하며, 로컬 FastAPI + WebSocket(`127.0.0.1:8765`) 서버로 설정과 MIDI 이벤트를 실시간 동기화합니다. 외부 클라우드나 CDN 의존성은 없습니다.

---

## 핵심 기능 요약

- **88건반 실시간 오버레이 (`full` / `compact` / `?fit=1`)**
  - 고정 88건반(흰 건반 52개 + 검은 건반 36개) 비율 렌더링.
  - **풀바 모드(`full`)**: 화면 하단 전체 폭을 사용하는 88건반 바.
  - **컴팩트 카드 모드(`compact`)**: `/control`의 16:9 실시간 프리뷰에서 마우스 드래그 이동, 4개 모서리 리사이즈 핸들, `waterfallRatio` 슬라이더로 정규화 좌표(`0.0~1.0`)를 자유롭게 배치하고 `data/config.json`에 저장.
  - **OBS 직접 리사이즈(`?mode=compact&fit=1`)**: `ResizeObserver`와 `devicePixelRatio` 연동으로 OBS 안에서 소스 크기를 직접 늘리거나 줄여도 88건반 선명도 유지.
- **오디오-MIDI 싱크 딜레이 보정 (`delayMs`)**
  - `note_on`, `note_off`, `cc64`(서스테인 페달), `chord_update` 전체를 단일 타임스탬프 지연 큐(`0~300ms`, `±5ms` 미세 조정)에 통과시켜 DAW·VST·오디오 루프백 지연을 일괄 보정.
- **건반 눌림·노트 바 서스테인(`CC 64`) 분리 및 잔광 이펙트 ON/OFF**
  - 워터폴 노트 바와 물리적 눌림(`pressedNotes`)은 항상 `Note Off` / `Note On (velocity = 0)` 시점에 즉시 해제됩니다(글리산도·아르페지오 잔상 방지).
  - `/control`의 **서스테인 잔광 이펙트(`showSustainEffect`, 기본 `OFF`)** 스위치를 켜면 페달(`CC 64`)을 밟고 손을 뗀 건반에만 은은한 잔광이 유지되며, 끄면 물리 타건 건반만 점등됩니다.
- **건반 베이스 독립 투명도 & 색상·이펙트 두께 커스터마이징**
  - **레이어 분리 투명도(`keyboardOpacity`)**: 건반 베이스·테두리·카드 배경(Layer 1)에만 적용. 워터폴 노트 바(Layer 2)와 발광 건반·별빛 스파크(Layer 3)는 투명도와 무관하게 선명하게 유지.
  - **워터폴 상단 페이드**: 올라오는 노트 바가 상단 35% 구간에서 알파 `0`으로 자연스럽게 사라짐.
  - **색상 커스터마이징**: 테마 프리셋(`심야 글래스`, `실버 화이트`, `퓨어 다크`), 건반/테두리 컬러 피커, 이펙트 색상 모드(`split` 왼손/오른손 분할 · `single` 단일), HSL 자동 톤 파생.
  - **실버-화이트 × 로열 블루 디테일**: 외곽 프레임(`#2A314A`), 상단 포인트 라인(`rgba(59, 130, 246, 0.45)`), 흰건반 구분선(`#C8D0E4`), 검은건반 테두리(`#3A4366`), 로열 블루(`#3B82F6`) 활성 시 흰건반 `#DCE6FF → #6EA0FF` / 검은건반 `#EEF5FF → #3B82F6` 그라데이션, 절제된 외곽 글로우(`10~14px`), `#DCE6FF` 테두리 워터폴 바, `#EEF5FF`/`#3B82F6` 히트 스파크.
  - **이펙트 두께(`effectWidthRatio`, `0.20~1.00`, 기본 `0.55`)**: 워터폴 노트 바와 건반 눌림 네온 코어 하이라이트의 폭을 건반 정중앙 기준으로 동시 조절(`1.00` 설정 시 건반 전체 폭).
  - **이펙트 상승 속도(`effectSpeed`, `0.25~3.00`, 기본 `1.00`)**: 워터폴 노트 바와 별빛 스파크가 위로 올라가는 속도를 배율로 실시간 조절.
- **실시간 코드 HUD (Short-Circuit ON/OFF)**
  - 12비트 피치 클래스 비트마스크 판별(트라이어드, 6/add9, 7th, 9/11/13, 슬래시 코드), 최근 코드 진행 히스토리(최대 4개), `PEDAL` 활성 램프.
  - **Short-Circuit**: `chordHud.enabled === false`일 때 UI 숨김뿐 아니라 코드 판별 연산과 히스토리 갱신 자체를 건너뜀.
  - 깜빡임 방지 필터(`minNotes`: 2음/3음, `debounceMs`: `0~150ms`), 컴팩트 카드 경계 자동 스냅·클램핑(`auto`) 및 독립 좌표 배치(`custom`).
- **SYNCROOM 세션 멤버 HUD (최대 8명)**
  - Windows `PrintWindow` API(`PW_RENDERFULLCONTENT`) 백그라운드 창 캡처 + 1회 ROI 캘리브레이션(최대 8행 가이드) + `rapidocr-onnxruntime` 세션명 추출 + 4× 슈퍼샘플링 원형 투명 마스킹(`128×128 PNG`).
  - **스캔 인원수 선택(`scanCount`, `1~8명`, 기본 `4명`)**: 드롭다운으로 자동 스캔·OCR·ROI 가이드 박스 행 수를 지정하며, 인원수를 줄여 재스캔하면 초과 잔상 슬롯이 자동으로 비워집니다.
  - **수동/반자동 8슬롯 백업(`Slot 1 ~ Slot 8`)**: `scanCount`와 무관하게 최대 8개 수동 슬롯을 유지합니다. 슬롯 클릭 후 `Win+Shift+S` → `Ctrl+V` 붙여넣기(또는 파일 업로드) 시 즉시 원형 투명 크롭, 세션명 드롭다운/직접 입력, 고정 합주 멤버 프리셋 저장·불러오기·삭제.
  - 가로/세로 방향 전환(세로 5~8명 표시 시 자동 2열 그리드), 위치(`x`, `y`)·배율(`scale`), 본인 제외(`hideSelf`), `?syncroom=0|1` 오버라이드.
- **원클릭 실행 & 가상 데모 연주**
  - `start_overlay.bat` 더블 클릭만으로 서버 실행(UTF-8 한글 안내, `8765` 포트 중복 실행 방지, 비정상 종료 시 `pause`).
  - MIDI 장치가 없어도 `/control`의 **가상 데모 시작** 버튼으로 전체 시각화 및 코드 HUD를 즉시 테스트 가능.

---

## 프로젝트 구조

```text
obsplugins/
├── README.md                        # 본 사용 설명서
├── requirements.txt                 # Python 의존성 목록
├── start_overlay.bat                # 원클릭 로컬 서버 실행 배치 파일
├── backend/
│   ├── __init__.py
│   ├── main.py                      # FastAPI 서버, REST API, WebSocket(/ws), 자동 감시 루프
│   ├── midi_listener.py             # mido/python-rtmidi 비동기 리스너 + 가상 데모 송출
│   ├── config_store.py              # data/config.json 및 멤버 프리셋 원자적 저장 (os.replace)
│   └── syncroom_scanner.py          # Win32 PrintWindow 캡처, 원형 크롭, RapidOCR (최대 8명)
├── frontend/
│   ├── overlay.html                 # OBS 브라우저 소스 진입점 (/overlay)
│   ├── control.html                 # 로컬 컨트롤 패널 진입점 (/control)
│   └── js/
│       ├── sync_queue.js            # delayMs 단일 타임스탬프 지연 큐
│       ├── chord_engine.js          # 12비트 비트마스크 코드 판별 + Short-Circuit/디바운스
│       ├── piano_renderer.js        # 88건반, 레이어 분리 투명도, 워터폴, 스파크, 두께·속도·서스테인 잔광
│       ├── syncroom_hud.js          # 최대 8명 원형 아바타 + 네온 세션 뱃지 렌더러
│       └── control_app.js           # 컨트롤 UI, 16:9 드래그/리사이즈, ROI 보정, Ctrl+V 8슬롯
└── data/
    ├── config.json                  # 사용자 설정 파일 (자동 생성·원자적 저장)
    └── presets/
        └── syncroom_presets.json    # 저장된 고정 합주 멤버 프리셋 (최대 8명/프리셋)
```

---

## 설치 및 실행 가이드 (Windows 11, Python 3.11+)

모든 패키지는 프로젝트 루트의 `.venv` 가상환경에만 설치합니다.

### 1. `.venv` 가상환경 생성 및 의존성 설치
`uv` 사용 시 (권장):
```powershell
uv venv .venv --python 3.12 --seed
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
```

표준 `venv` + `pip` 사용 시:
```powershell
py -3.12 -m venv .venv
.venv\Scripts\pip.exe install -r requirements.txt
```

### 2. 서버 실행 (`start_overlay.bat`)
프로젝트 루트의 **`start_overlay.bat`** 을 더블 클릭하면 `127.0.0.1:8765` 로컬 서버가 실행됩니다.
- 이미 `8765` 포트가 사용 중이면 중복 실행을 방지하고 안내 후 안전하게 종료됩니다.
- 종료하려면 콘솔 창에서 `Ctrl + C`를 누르거나 창을 닫으세요.

터미널에서 직접 실행할 수도 있습니다:
```powershell
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
```

---

## MIDI 연결 가이드

### 방법 A. DAW와 동시 사용 (권장: `loopMIDI` 가상 포트 경유)
Cakewalk, Cubase, FL Studio, Ableton Live, Studio One, Reaper 등 표준 MIDI 출력을 지원하는 DAW와 함께 사용할 때는 `loopMIDI`로 가상 포트를 하나 만들어 MIDI 신호를 분기합니다.

```text
88건반 MIDI 키보드 → DAW (MIDI Output) → loopMIDI 가상 포트 → MIDI_Overlay (/ws)
```

1. `loopMIDI`를 실행하고 가상 포트(예: `MIDI_Overlay_Out`)를 생성합니다.
2. DAW의 MIDI 트랙 출력(MIDI Output / Thru)을 방금 만든 `loopMIDI` 가상 포트로 지정합니다.
3. **중요 (MIDI 루프백 방지)**: DAW의 MIDI 장치 설정에서 이 가상 포트는 **Output만 활성화하고, Input은 반드시 해제**하세요. Input과 Output을 모두 켜면 신호가 무한 순환합니다.
4. `http://127.0.0.1:8765/control`의 **loopMIDI 입력 포트** 드롭다운에서 해당 가상 포트를 선택합니다.

### 방법 B. DAW 미사용 시 (USB MIDI 직결)
DAW를 켜지 않고 오버레이만 사용할 때는 88건반 USB MIDI 키보드를 PC에 연결한 뒤 `/control`의 포트 드롭다운에서 해당 키보드 입력 포트를 직접 선택하면 됩니다.

### 방법 C. 장치 없이 테스트
`/control` 상단의 **가상 데모 시작** 버튼을 누르면 88건반 연주·서스테인 페달·코드 변화가 즉시 송출됩니다.

---

## OBS Studio 연동 가이드

### 1. 브라우저 소스 등록 (`/overlay`)
1. OBS **소스 목록 → `+` → 브라우저**를 추가합니다.
2. 아래 권장 설정을 입력합니다:
   - **URL**: `http://127.0.0.1:8765/overlay`
   - **너비 / 높이**: `1920` × `1080` (`fit=1` 사용 시 원하는 크기로 직접 조정)
   - **사용자 지정 FPS 사용**: `60`
   - 필요 시 **장면이 활성화되지 않을 때 소스 끄기** 해제 권장(실시간 재연결 유지)
   - 정적 JS/HTML 리소스는 `Cache-Control: no-store` 및 자동 `?v=` 버전 쿼리로 제공되며, 백엔드 서버 재시작 시 WebSocket `server_hello` 신호를 받아 `/overlay`와 `/control`이 자동으로 새로고침되므로 OBS 캐시를 수동으로 비우지 않아도 변경 사항이 반영됩니다.

### 2. 사용자 지정 브라우저 독 등록 (`/control`)
1. OBS 상단 메뉴 **독(Docks) → 사용자 지정 브라우저 독**을 엽니다.
2. 독 이름(예: `MIDI_Overlay Control`)과 URL **`http://127.0.0.1:8765/control`** 을 입력하고 적용합니다.
3. 방송 중 OBS 안에서 딜레이·색상·이펙트 두께·코드 HUD·컴팩트 카드 위치·SYNCROOM 멤버를 새로고침 없이 즉시 제어할 수 있습니다.

### 3. URL 쿼리 파라미터 (`/overlay`)

| 파라미터 | 허용 값 | 설명 |
| :--- | :--- | :--- |
| `mode` | `full` / `compact` | 씬별 레이아웃 모드(풀바 / 컴팩트 카드) 강제 지정 |
| `fit` | `0` / `1` | `compact` 모드에서 뷰포트 100% 맞춤 (OBS에서 마우스로 직접 리사이즈) |
| `chord` | `0` / `1` | 씬별 코드 HUD 초기 활성/비활성 오버라이드 |
| `syncroom` | `0` / `1` | 씬별 SYNCROOM 멤버 HUD 초기 표시 여부 오버라이드 |
| `theme` | `pink` / `ellynight` | 씬별 컬러 프리셋 강제 지정 (`pink` 현재 핑크 / `ellynight` 실버-블루, 기본 건반 배경색 유지) |

예시 URL:
- 기본 풀바: `http://127.0.0.1:8765/overlay`
- OBS 직접 리사이즈 컴팩트 카드: `http://127.0.0.1:8765/overlay?mode=compact&fit=1`
- 코드 HUD 숨김 씬: `http://127.0.0.1:8765/overlay?chord=0`
- SYNCROOM HUD 숨김 씬: `http://127.0.0.1:8765/overlay?syncroom=0`
- 씬별 컬러 프리셋: `http://127.0.0.1:8765/overlay?theme=pink` / `http://127.0.0.1:8765/overlay?theme=ellynight`

---

## 설정 파일 (`data/config.json`) 구조 요약

모든 설정은 임시 파일 기록 후 `os.replace`로 원자적 저장됩니다.

| 섹션 | 주요 키 | 설명 |
| :--- | :--- | :--- |
| `midi` | `portName`, `delayMs`, `splitMidi` | 수신 MIDI 포트명, 싱크 딜레이(`0~300`), 왼손/오른손 분할음(`21~108`) |
| `layout` | `mode`, `compact.{x, y, width, height, waterfallRatio}` | `full`/`compact` 모드 및 정규화 카드 좌표·크기·워터폴 비율 |
| `appearance` | `keyboardTheme`, `effectTheme`, `keyboardOpacity`, `whiteKeyColor`, `blackKeyColor`, `keyBorderColor`, `effectColorMode`, `singleEffectColor`, `leftHandColor`, `rightHandColor`, `effectWidthRatio`, `effectSpeed`, `showWaterfall`, `showSparks`, `showSustainEffect` | 독립 분리된 건반 베이스 테마(Layer 1: `keyboardTheme`) 및 이펙트 컬러 프리셋(Layer 2: `effectTheme` `pink`/`ellynight`/`custom`), 건반 베이스 독립 투명도(`0.0~1.0`), 색상, 이펙트 두께(`0.20~1.00`), 상승 속도(`0.25~3.00`), 워터폴·스파크·서스테인 잔광 토글 |
| `chordHud` | `enabled`, `minNotes`, `debounceMs`, `positionMode`, `customX`, `customY` | Short-Circuit ON/OFF, 최소 인식 음수(`2`/`3`), 디바운스(`0~150`), 자동/독립 위치 |
| `syncroomHud` | `enabled`, `orientation`, `hideSelf`, `x`, `y`, `scale`, `autoWatchSec`, `scanCount`, `calibration.{windowTitleKeyword, roiX, roiY, rowWidth, rowHeight, avatarRadius}`, `members[]` | 멤버 HUD 표시·배치·자동 감시 주기, 자동 스캔 인원수(`1~8`), ROI 보정값, 멤버 목록(최대 8명) |

---

## 트러블슈팅

- **MIDI 포트가 인식되지 않거나 신호가 안 들어올 때**
  - `/control`에서 **새로고침**을 눌러 포트 목록을 다시 불러오고, `loopMIDI`가 실행 중인지 확인하세요.
  - Windows에서는 포트 이름 뒤에 숫자 접미사(예: `MIDI_Overlay_Out 0`)가 자동으로 붙을 수 있으며, 서버는 앞부분이 일치하는 포트를 자동 매칭합니다.
  - DAW를 함께 쓰는 경우 가상 포트의 **Input이 꺼져 있고 Output만 켜져 있는지** 다시 확인하세요(루프백·신호 충돌 방지).
- **소리보다 건반이 먼저(또는 늦게) 점등될 때**
  - OBS에서 짧은 스타카토 연주를 5초 녹화한 뒤, 편집기/플레이어에서 소리 파형과 건반 점등 시점의 프레임 차이(`1프레임 ≈ 16.7ms`)를 확인해 `delayMs`(`0~300ms`)를 조정하세요.
- **SYNCROOM 창 캡처/스캔이 실패하거나 엉뚱한 창을 잡을 때**
  - `PrintWindow`는 **최소화된 창**을 캡처할 수 없습니다. 다른 창 뒤에 가려져 있어도 되지만 최소화는 해제해 두세요.
  - DAW의 `syncroom_vst_bridge` 등 제목에 `SYNCROOM`이 포함된 다른 창이 먼저 매칭되면, `windowTitleKeyword`를 실제 SYNCROOM 본체 창 제목에 맞게 더 구체적으로 입력하세요.
  - 자동 스캔이 어긋날 때는 수동 `Slot 1 ~ Slot 8`에 `Win+Shift+S` → `Ctrl+V`로 이미지를 붙여넣고 **고정 합주 멤버 프리셋**으로 저장해 두면 안정적으로 사용할 수 있습니다.

---

## 로컬 API / WebSocket 참고

- **REST API**
  - `GET /api/health` — 서버 상태 및 MIDI 요약
  - `GET /api/config`, `PATCH /api/config`, `PUT /api/config`, `POST /api/config/reset` — 설정 조회·수정·초기화
  - `GET /api/midi/ports`, `POST /api/midi/port` — MIDI 입력 포트 조회·선택
  - `POST /api/demo/start`, `POST /api/demo/stop`, `POST /api/demo/toggle`, `POST /api/midi/panic` — 가상 데모 제어 및 All Notes Off
  - `GET /api/syncroom/capture`, `POST /api/syncroom/scan`(선택적 `calibration`, `scanCount` 지원), `GET /api/syncroom/sessions` — SYNCROOM 창 캡처·스캔·표준 세션 목록
  - `GET /api/syncroom/presets`, `POST /api/syncroom/presets`, `DELETE /api/syncroom/presets/{name}`, `POST /api/syncroom/presets/{name}/apply` — 멤버 프리셋 관리
- **WebSocket (`/ws`)**
  - Server → Client: `server_hello`, `midi_event`, `config_sync`, `midi_status`, `syncroom_members`, `syncroom_status`, `pong`
  - Client → Server: `update_config`, `demo_start`, `demo_stop`, `demo_toggle`, `refresh_ports`, `midi_panic`, `trigger_syncroom_scan`(선택적 `calibration`, `scanCount` 페이로드 지원), `ping`
