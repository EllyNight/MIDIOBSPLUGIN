# MIDI-Overlay

Yamaha P-115 (**88건반 전용**, `A0~C8`) 실시간 연주 시각화와 **SYNCROOM 세션 멤버 HUD(최대 8명)** 를 결합한 **100% 로컬 OBS 브라우저 소스 오버레이**입니다.

---

## 주요 기능 (Phase 1–4 완료)

- **88건반 전용 Midnight Glass & Starlight 렌더러 (`A0~C8`, MIDI 21~108)**
  - 순수 HTML5 `<canvas>` + 경량 Vanilla JS 기반 60fps 렌더링 (프레임워크/번들러 없음, 외부 CDN 없음).
  - **레이어 분리 투명도**: `keyboardOpacity`는 건반 베이스·카드 배경(Layer 1)에만 적용되며, 워터폴 노트 바(Layer 2)와 발광 건반·별빛 스파크(Layer 3)는 항상 선명하게 유지됩니다.
  - **워터폴 상단 35% 알파 페이드**: 긴 서스테인 노트도 상단 경계에서 직각으로 잘리지 않고 자연스럽게 사라집니다.
  - **색상 커스터마이징**: 테마 프리셋(`심야 글래스`, `실버 화이트`, `퓨어 다크`), 건반/테두리 컬러 피커, 왼손/오른손 분할(`#2F6BFF` / `#B388FF`) 또는 단일 컬러 모드, HSL 자동 톤 파생.
  - **이펙트 두께 조절 (`effectWidthRatio`, `0.20~1.00`, 기본 `0.55`)**: 워터폴 노트 바와 건반 눌림 네온 코어 하이라이트의 폭을 건반 정중앙 기준으로 동시 조절(`100%` 시 건반 전체 폭).
- **오디오-MIDI 싱크 지연 보정 (`Sync Delay`)**
  - `note_on`, `note_off`, `cc64`, `chord_update` 전체가 **단일 타임스탬프 지연 큐 (`0~300ms`)** 를 통과합니다.
- **실시간 코드 HUD (Short-Circuit ON/OFF)**
  - 12비트 피치 클래스 비트마스크 판별(트라이어드, 6/add9, 7th, 9/11/13, 슬래시 코드), 최근 코드 진행 히스토리(최대 4개), `PEDAL` 활성 램프.
  - `chordHud.enabled === false` 시 UI를 숨길 뿐 아니라 **코드 판별 연산과 히스토리 갱신을 완전히 건너뜁니다**.
  - 깜빡임 방지 필터(`minNotes` 2음/3음, `debounceMs` 0~150ms).
- **컴팩트 카드 자율 배치·리사이즈 (`full` / `compact` / `?fit=1`)**
  - `/control`의 16:9 실시간 프리뷰에서 드래그 이동, 4개 모서리 리사이즈 핸들, `waterfallRatio` 슬라이더로 정규화 좌표(`0.0~1.0`) 조절 및 원자적 저장.
  - `/overlay?mode=compact&fit=1` 접속 시 `ResizeObserver` + `devicePixelRatio` 연동으로 OBS에서 직접 크기를 늘리거나 줄여도 선명하게 유지.
  - 화면 가장자리 이동 시 코드 HUD 자동 스냅(`above → below → right/left → inside`) 및 하드 경계 클램핑(독립 좌표 모드 `custom` 지원).
- **SYNCROOM 세션 멤버 HUD (이론상 최대 8명 지원)**
  - Windows `PrintWindow` API(`PW_RENDERFULLCONTENT`) 백그라운드 창 캡처 + 1회 ROI 캘리브레이션(최대 8행 가이드).
  - 4× 슈퍼샘플링 원형 알파 마스킹으로 SYNCROOM 흰 배경 완전 제거 (`128×128` 투명 PNG).
  - `rapidocr-onnxruntime`으로 세션명(`Piano`, `Vocal`, `Drums`, `E.Guitar`, `A.Guitar`, `E.Bass`, `Synth` 등)을 읽어 Midnight Glass 네온 뱃지로 재렌더링.
  - **수동/반자동 8슬롯 백업**: 슬롯 클릭 후 `Win+Shift+S` → `Ctrl+V` 붙여넣기(또는 파일 업로드) 시 즉시 원형 투명 크롭, 세션명 드롭다운/직접 입력, 고정 합주 멤버 프리셋 저장/불러오기/삭제.
  - 가로/세로 방향 전환(세로 5~8명 표시 시 자동 2열 컴팩트 그리드), 자율 위치(`x`, `y`)·배율(`scale`), 본인 제외(`hideSelf`), `?syncroom=0|1` 씬별 오버라이드.

---

## 전제 조건 및 MIDI 단일 경로

이 프로젝트는 **Cakewalk 상시 실행 환경**과 **88건반 고정**을 전제로 합니다.

```text
Yamaha P-115 → Cakewalk (MIDI Output) → loopMIDI (Ellynight_MIDI_Out) → Python (FastAPI + WebSocket)
```

- **32건반 모드** 및 **`MIDI-OX` / Cakewalk 미실행 직결 폴백**은 포함하지 않습니다.
- MIDI 장치가 연결되지 않아도 `/control`의 **가상 데모 시작** 버튼으로 모든 기능을 즉시 테스트할 수 있습니다.

---

## 디렉터리 구조

```text
obsplugins/
├── AGENTS.md                  # Antigravity 상시 프로젝트 규칙
├── Midi Overlay Spec.md       # 설계 명세서
├── README.md                  # 본 사용 설명서
├── start_overlay.bat          # 원클릭 로컬 서버 실행 배치 파일 (UTF-8, 중복 실행 방지)
├── requirements.txt           # Python 의존성 목록
├── backend/
│   ├── main.py                # FastAPI 서버, REST API, WebSocket 허브, 자동 감시 루프
│   ├── midi_listener.py       # mido/python-rtmidi 비동기 리스너 + 가상 데모 송출
│   ├── config_store.py        # data/config.json 및 멤버 프리셋 원자적 저장 (os.replace)
│   └── syncroom_scanner.py    # Win32 PrintWindow 캡처, 원형 크롭, RapidOCR (최대 8명)
├── frontend/
│   ├── overlay.html           # OBS 브라우저 소스 진입점 (/overlay)
│   ├── control.html           # 로컬 컨트롤 패널 진입점 (/control)
│   └── js/
│       ├── sync_queue.js      # delay_ms 단일 타임스탬프 지연 큐
│       ├── chord_engine.js    # 12비트 비트마스크 코드 판별 + Short-Circuit/디바운스
│       ├── piano_renderer.js  # 88건반, 레이어 분리 투명도, 워터폴, 스파크, compact/fit=1
│       ├── syncroom_hud.js    # 최대 8명 원형 아바타 + 네온 세션 뱃지 렌더러
│       └── control_app.js     # 컨트롤 UI, 16:9 드래그/리사이즈, ROI 보정, Ctrl+V 8슬롯
└── data/
    ├── config.json            # 자동 생성되는 사용자 설정 파일 (원자적 저장)
    └── presets/
        └── syncroom_presets.json  # 저장된 고정 합주 멤버 프리셋 (최대 8명/프리셋)
```

---

## 설치 및 실행 방법 (Windows 11, Python 3.11+)

모든 Python 패키지는 프로젝트 루트의 `.venv` 가상환경에만 설치합니다.

### 1. 가상환경 생성 및 패키지 설치
`uv` 사용 시 (권장):
```powershell
uv venv .venv --python 3.12 --seed
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
```

또는 표준 `venv` + `pip` 사용 시:
```powershell
py -3.12 -m venv .venv
.venv\Scripts\pip.exe install -r requirements.txt
```

### 2. `loopMIDI` 및 Cakewalk 설정
1. `loopMIDI` 실행 후 가상 포트 `Ellynight_MIDI_Out`을 생성합니다.
2. Cakewalk에서 P-115 입력을 받는 MIDI 트랙의 출력을 `Ellynight_MIDI_Out`으로 설정합니다.

### 3. 로컬 서버 실행
프로젝트 루트의 **`start_overlay.bat`** 를 더블 클릭하면 됩니다(UTF-8 한글 안내, 8765 포트 중복 실행 방지, 오류 시 로그 확인용 `pause` 포함).

또는 터미널에서 직접 실행할 수도 있습니다:
```powershell
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
```
- 컨트롤 패널(브라우저 또는 OBS 커스텀 독): `http://127.0.0.1:8765/control`
- OBS 오버레이: `http://127.0.0.1:8765/overlay`

---

## OBS 브라우저 소스 설정 및 URL 쿼리 오버라이드

권장 소스 설정: `1920 × 1080`, `60 FPS`, 하드웨어 가속 사용.

| 쿼리 파라미터 | 값 | 설명 |
| :--- | :--- | :--- |
| `mode` | `full` / `compact` | 씬별 레이아웃 모드 강제 지정 |
| `fit` | `0` / `1` | `compact` 모드에서 뷰포트 100% 맞춤 (OBS에서 마우스로 직접 리사이즈용) |
| `chord` | `0` / `1` | 씬별 코드 HUD 초기 활성/비활성 오버라이드 |
| `syncroom` | `0` / `1` | 씬별 SYNCROOM 멤버 HUD 초기 표시 여부 오버라이드 |

예시 URL:
- 풀바 기본: `http://127.0.0.1:8765/overlay`
- 코드 HUD 숨김 씬: `http://127.0.0.1:8765/overlay?chord=0`
- OBS 직접 리사이즈 컴팩트 카드: `http://127.0.0.1:8765/overlay?mode=compact&fit=1`
- 합주 멤버 HUD 숨김 씬: `http://127.0.0.1:8765/overlay?syncroom=0`

---

## 주요 설정 팁

### Sync Delay 캘리브레이션
1. OBS에서 짧은 스타카토 연주를 5초 정도 녹화합니다.
2. 편집기/플레이어에서 소리 파형 시작 시점과 건반 점등 프레임을 비교합니다(`1프레임 ≈ 16.7ms`).
3. `/control`의 **Sync Delay** 슬라이더(`0~300ms`) 또는 `±5ms` 버튼으로 보정값을 확정합니다.

### SYNCROOM 멤버 HUD 사용법 (최대 8명)
- **자동 스캔 (모드 A)**:
  1. SYNCROOM 창을 최소화하지 않은 상태로 둡니다(다른 창 뒤에 가려져 있어도 캡처 가능).
  2. `/control`에서 **[창 캡처 · ROI 보정]** 클릭 → 첫 번째 멤버 행 영역을 마우스로 드래그하면 최대 8개 행 가이드가 자동 표시됩니다.
  3. **[ROI 저장]** 후 **[멤버 스캔]** 클릭 (또는 `autoWatchSec`으로 5~60초 주기 자동 감시 활성화).
- **수동 8슬롯 백업 (모드 B)**:
  1. `Slot 1 ~ Slot 8` 중 원하는 슬롯을 클릭해 선택합니다.
  2. `Win + Shift + S`로 아바타를 캡처한 뒤 `/control`에서 **`Ctrl + V`** 를 누르면 즉시 원형 투명 크롭(`128×128 PNG`)이 적용됩니다. (또는 **[파일]** 버튼으로 로컬 이미지 선택 가능)
  3. 자주 합주하는 멤버 조합은 **고정 합주 멤버 프리셋**으로 저장해 원클릭으로 불러올 수 있습니다.

---

## 로컬 API / WebSocket 규격

### REST API
- `GET /api/health` — 서버 상태 및 MIDI 연결 요약
- `GET /api/config`, `PATCH /api/config`, `PUT /api/config`, `POST /api/config/reset` — 설정 조회/수정/초기화
- `GET /api/midi/ports`, `POST /api/midi/port` — loopMIDI 포트 조회/선택
- `POST /api/demo/start`, `POST /api/demo/stop`, `POST /api/demo/toggle`, `POST /api/midi/panic` — 가상 데모 제어 및 All Notes Off
- `GET /api/syncroom/capture?keyword=SYNCROOM` — SYNCROOM 창 미리보기 캡처
- `POST /api/syncroom/scan` — 최대 8행 자동 스캔 및 멤버 추출
- `GET /api/syncroom/presets`, `POST /api/syncroom/presets`, `DELETE /api/syncroom/presets/{name}`, `POST /api/syncroom/presets/{name}/apply` — 멤버 프리셋 관리

### WebSocket (`/ws`)
- Server → Client: `midi_event`, `config_sync`, `midi_status`, `syncroom_members`, `syncroom_status`, `pong`
- Client → Server: `update_config`, `demo_start`, `demo_stop`, `demo_toggle`, `refresh_ports`, `midi_panic`, `trigger_syncroom_scan`, `ping`
