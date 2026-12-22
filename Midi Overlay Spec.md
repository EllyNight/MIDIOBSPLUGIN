# Ellynight OBS MIDI & SYNCROOM 오버레이 설계 명세서

로컬 환경(Google Antigravity)에서 바로 구현을 시작할 수 있도록 정리한 **88건반 전용 MIDI 피아노 오버레이 + SYNCROOM 세션 멤버 HUD** 통합 설계 문서입니다.

## 1. 프로젝트 개요 및 타깃 환경

### 목표
- **Yamaha P-115** 실시간 연주 입력을 `ellynight_vts` 캐릭터 및 심야 방 배경과 조화를 이루는 **Midnight Glass & Starlight** 스타일의 OBS 브라우저 소스 오버레이로 시각화합니다.
- `P-115 → Cakewalk (VST) → SYNCROOM → OBS` 경로에서 발생하는 오디오 지연(40~100ms)을 **지연 버퍼(Sync Delay)**로 정밀하게 보정합니다.
- 합주 방송 시 **SYNCROOM 방 멤버의 원형 프사와 세션명**을 테마에 맞는 다크 글래스 HUD로 자동·수동 표시합니다.

### 타깃 환경 및 제약 사항

| 항목 | 사양 / 조건 |
| :--- | :--- |
| 운영체제 및 하드웨어 | Windows 11, Intel Core i5-13600K, NVIDIA RTX 3070 (8GB), DDR5 32GB |
| 마스터 건반 | Yamaha P-115 (**88건반 전용**, MIDI 노트 `21 (A0)` ~ `108 (C8)`) |
| 오디오/DAW 체인 | `P-115 / AT2020 → Topping E2x2 OTG → Cakewalk (VST) → SYNCROOM → OBS` |
| MIDI 라우팅 전제 | **Cakewalk 상시 실행 전제** (`P-115 → Cakewalk → loopMIDI → Python` 단일 경로) |
| 방송 소프트웨어 | OBS Studio (브라우저 소스 `1920×1080`, 60fps, 하드웨어 가속 사용) |
| **명시적 제외 범위** | **32건반 모드 미포함**, **`MIDI-OX` 및 Cakewalk 미실행 시 단독 직결 폴백 미포함**, 원격 서버/클라우드 백엔드 없음 (100% 로컬 실행) |

## 2. 시스템 아키텍처 및 MIDI 라우팅

### Windows MIDI 단일 라우팅 구성 (선행 세팅)
방송 및 연주 중 **Cakewalk이 항상 실행되어 있는 환경**을 전제로 하므로 별도의 MIDI 분배기(`MIDI-OX`) 없이 **`loopMIDI` 1개만** 사용합니다.
1. `loopMIDI`에서 가상 포트 1개(`Ellynight_MIDI_Out`)를 생성합니다.
2. Cakewalk에서 P-115 입력을 받는 MIDI 트랙의 출력을 `Ellynight_MIDI_Out`으로 동시 송출(MIDI Thru / Output)하도록 설정합니다.
3. Python MIDI 리스너는 `Ellynight_MIDI_Out` 가상 포트만 수신합니다.

### 전체 데이터 흐름
1. **Local Backend (`Python 3.11+` / `FastAPI` + `uvicorn`)**
   - `mido` + `python-rtmidi`로 `Ellynight_MIDI_Out` 가상 포트 실시간 수신 (Note On/Off, CC64 Sustain Pedal)
   - Windows API(`pywin32` `PrintWindow`)로 SYNCROOM 창 캡처 및 멤버 슬롯 크롭/OCR 수행
   - `data/config.json`에 모든 사용자 설정(색상, 투명도, 카드 좌표/크기, 딜레이, 프리셋)을 임시 파일 기록 후 `os.replace`로 원자적 저장
   - 단일 로컬 포트(`http://127.0.0.1:8765`)에서 **OBS 오버레이 페이지(`/overlay`)**, **로컬 컨트롤 패널(`/control`)**, **WebSocket(`/ws`)** 동시 제공
2. **OBS Browser Source (`/overlay`)**
   - 순수 HTML5 `<canvas>` + 경량 Vanilla JS 기반 60fps 렌더링 (무거운 프론트엔드 프레임워크/번들러 미사용)
   - 투명 배경(`background: transparent`), URL 쿼리 파라미터로 씬별 오버라이드 지원
3. **로컬 컨트롤 패널 (`/control`)**
   - 일반 브라우저 창 또는 OBS 커스텀 독(Custom Browser Dock)으로 띄워 방송 중 실시간 설정 변경
   - 변경 즉시 WebSocket으로 `/overlay`에 브로드캐스트 (OBS 소스 새로고침 불필요)

## 3. 핵심 모듈별 상세 설계

### 3.1 오디오-MIDI 싱크 보정 엔진 (`Sync Delay`)
- **원리**: MIDI 입력은 1~2ms 만에 도착하지만, 실제 방송 오디오는 Cakewalk VST 버퍼와 SYNCROOM 루프백을 거쳐 40~100ms 늦게 OBS에 도달합니다.
- **구현 방식**:
  - 이벤트 파이프라인에 **단일 타임스탬프 지연 큐(`performance.now() + delay_ms`)**를 배치합니다.
  - 지연 대상: `note_on`, `note_off`, `cc64 (sustain)`, `chord_update` **전체 일괄 지연** (건반 불빛, 노트 바, 코드 텍스트가 어긋나지 않도록 단일 큐 통과).
  - 설정 범위: `0ms ~ 300ms` (1ms 단위 슬라이더 + `±5ms` 미세 조정 버튼, 기본값 `70ms`).
- **초기 캘리브레이션 방법**: OBS에서 짧은 스타카토 연주를 5초 녹화한 뒤, 플레이어나 편집기에서 프레임 단위(`1프레임 ≈ 16.7ms`)로 소리 파형과 건반 점등 시점을 비교해 `delay_ms`를 1회 확정합니다.

### 3.2 88건반 피아노 & 워터폴 렌더링 (Midnight Glass & Starlight)
- **88건반 고정 기하 구조**: 흰 건반 52개(`A0`~`C8`)와 검은 건반 36개의 실제 피아노 비율을 고정 계산합니다.
- **레이어 분리 렌더링 (건반 투명도 독립 제어 핵심)**:
  - **Layer 1 (건반 베이스)**: 흰 건반 면, 검은 건반 면, 건반 구분선, 카드 유리 배경. **`keyboardOpacity` (`0.0 ~ 1.0`)는 오직 이 레이어에만 적용**합니다.
  - **Layer 2 (워터폴 노트 바)**: 눌린 건반 위에서 위로 상승하는 네온 바. 캔버스 상단 30~35% 구간에서 알파 `0`으로 자연스럽게 녹아드는 세로 그라데이션(`rollY → kbY`)을 적용해 긴 서스테인 노트도 상단이 직각으로 잘리지 않게 합니다.
  - **Layer 3 (눌림 하이라이트 & 별빛 스파크)**: 활성 건반 발광과 타건 시 피어오르는 미세 입자. `keyboardOpacity`를 낮춰 배경이 비치게 해도 **항상 선명한 시인성을 유지**합니다.
- **색상 커스터마이징**:
  - **건반 베이스**: 흰 건반 색, 검은 건반 색, 테두리 색 개별 컬러 피커 + 원클릭 프리셋(`심야 글래스`, `실버 화이트`, `퓨어 다크`).
  - **이펙트 색상 모드**:
    - `split` (기본, 오드아이 배색): 기준음(`splitMidi`, 기본 `60 = C4`) 미만 왼손 `#2F6BFF` (로열 블루), 이상 오른손 `#B388FF` (실버-라벤더).
    - `single`: 전 음역 단일 컬러 적용.
  - **자동 톤 파생**: 사용자가 메인 Hex 컬러만 선택하면 HSL 밝기/채도를 계산해 노트 바 그라데이션, 건반 내부 하이라이트, 스파크 글로우 색상을 자동 생성합니다.

### 3.3 레이아웃 모드 및 컴팩트 카드 자율 위치·크기 조정
- **풀바 모드 (`full`)**: `1920×1080` 화면 하단 전체 폭을 쓰는 88건반 바.
- **컴팩트 카드 모드 (`compact`) — 두 가지 조정 방식 동시 지원**:
  1. **컨트롤 패널 드래그 & 리사이즈 (기본 권장)**:
     - OBS 브라우저 소스는 `1920×1080` 고정으로 유지합니다.
     - `/control`의 16:9 미니 프리뷰에서 컴팩트 카드 박스를 **드래그로 위치(`x`, `y`) 이동**, **모서리 핸들 및 수치 슬라이더로 크기(`width`, `height`) 조절**합니다.
     - `waterfallRatio` 슬라이더로 카드 내 건반 높이 대비 노트 상승 영역 높이를 독립 조절할 수 있습니다.
     - 좌표와 크기는 `0.0 ~ 1.0` 정규화 비율로 저장되어 해상도가 달라져도 동일한 위치를 유지합니다.
  2. **OBS 직접 드래그 대응 (`?mode=compact&fit=1`)**:
     - URL에 `fit=1`을 붙이면 컴팩트 카드 자체가 브라우저 소스 뷰포트 100%를 채우도록 렌더링합니다.
     - `ResizeObserver`와 `window.devicePixelRatio`를 연동해 OBS 화면 안에서 마우스로 직접 크기를 늘리거나 줄여도 88건반 선과 텍스트가 흐려지지 않습니다.
- **경계 클램핑 & 코드 HUD 자동 정렬**:
  - 컴팩트 카드가 화면 가장자리로 이동할 때 코드 HUD가 잘리지 않도록 카드의 상/하/좌/우 여유 공간을 계산해 화면 안쪽으로 자동 스냅(`auto`)하거나, 원하면 코드 HUD만 별도 좌표로 분리 배치할 수 있습니다.

### 3.4 실시간 코드 HUD (Short-Circuit ON/OFF)
- **연산 효율**: MIDI 노트 배열을 12비트 피치 클래스 비트마스크(`1 << (midi % 12)`)로 변환해 사전 정의된 코드 템플릿(Major, Minor, 7, maj7, m7, dim, aug, sus2/4, add9, 9, 11, 13, 슬래시 베이스 코드)과 대조합니다. 1회 판별 시간 **0.05ms 미만**으로 CPU 부하가 사실상 0입니다.
- **연산 완전 차단 (Short-Circuit)**:
  - `chordHud.enabled === false`이면 UI를 숨길 뿐 아니라, MIDI 이벤트 수신 시 **코드 판별 함수 호출 및 히스토리 배열 업데이트 자체를 실행하지 않습니다**.
- **제어 및 깜빡임 방지**:
  - 씬별 기본값: URL 파라미터 `?chord=1` / `?chord=0` 지원.
  - 실시간 제어: 컨트롤 패널 토글 버튼(또는 WebSocket API 호출)으로 페이드 인/아웃 전환.
  - **깜빡임 방지 필터**: `minNotes` (기본 3음 이상일 때만 코드 갱신, 2음 파워코드 허용 옵션) + `debounceMs` (`30~50ms` 이내 짧은 경과음 무시)로 빠른 아르페지오/속주 시 코드가 난잡하게 튀는 현상을 억제합니다.
  - 표시 요소: 현재 코드명(예: `Fmaj9/G`), 최근 코드 진행 히스토리(최대 4개), `PEDAL` 서스테인 활성 램프.

### 3.5 SYNCROOM 세션 멤버 HUD (하이브리드 자동 스캔 + 수동 슬롯)
합주 시 SYNCROOM 방 참여자의 원형 프사와 세션명(`Piano`, `Drums`, `E.Guitar`, `E.Bass` 등)을 Midnight Glass 스타일의 통일된 UI로 표시합니다.

- **모드 A: 자동 창 캡처 & 스캔 (메인)**
  - **캡처 방식**: `win32gui.FindWindow`로 SYNCROOM 창 핸들을 찾고, `PrintWindow(..., PW_RENDERFULLCONTENT)`로 캡처합니다. 창이 다른 창 뒤에 가려져 있거나 서브 모니터에 있어도 동작합니다(단, 창 최소화 금지).
  - **1회 캘리브레이션**: `/control`에서 현재 캡처된 SYNCROOM 창 이미지를 띄우고, 마우스로 **첫 번째 멤버 행 영역(ROI)**과 **행 간격(`rowHeight`)**을 한 번만 지정해 `config.json`에 저장합니다.
  - **행 분할 & 원형 마스킹**:
    - **[멤버 스캔]** 클릭(또는 주기 자동 감시 ON) 시 최대 5개 행을 순회하며, 빈 슬롯(단색 배경)은 자동 제외합니다.
    - 각 행의 프사 중심 좌표에서 원형 알파 마스크를 씌워 투명 PNG(Base64)로 추출하여 SYNCROOM의 흰색 배경을 완전히 제거합니다.
  - **세션명 추출 및 재렌더링**:
    - 프사 하단 텍스트 영역을 경량 OCR(`rapidocr-onnxruntime`)로 읽어 `Piano`, `Drums`, `E.Guitar`, `E.Bass`, `Vocal` 등 표준 세션명과 매칭합니다.
    - 추출된 텍스트는 이미지 그대로 붙이지 않고, **Midnight Glass 테마의 웹 폰트 + 네온 테두리 뱃지**로 선명하게 렌더링합니다.
- **모드 B: 수동/반자동 슬롯 백업 (안정장치)**
  - `/control`에 최대 5개 멤버 슬롯 UI를 제공합니다.
  - `Win + Shift + S`로 캡처한 이미지를 슬롯에 **`Ctrl + V` 붙여넣기**하면 즉시 원형 투명 크롭이 적용됩니다.
  - 세션명은 드롭다운(`Piano`, `Vocal`, `Drums`, `E.Guitar`, `A.Guitar`, `E.Bass`, `Synth`, `Etc`) 또는 직접 입력으로 즉시 수정 가능합니다.
  - **고정 합주 멤버 프리셋**: 자주 합주하는 멤버 조합을 이름별로 저장하고 원클릭으로 불러올 수 있습니다.
- **표시 및 배치 옵션**:
  - **본인 제외 토글 (`hideSelf`)**: 본인 캐릭터가 이미 화면에 있으므로 `Piano`(또는 지정된 1번 슬롯)를 숨기고 게스트 멤버만 띄울 수 있습니다.
  - **배치 방향**: 가로형(상단/하단 일렬) / 세로형(좌·우측 사이드) 전환 및 자유 위치(`x`, `y`)·크기(`scale`) 조절.
  - **확장 옵션**: 각 멤버 행의 SYNCROOM 초록색 볼륨 미터 영역 픽셀 밝기를 주기적으로 읽어, 연주/발언 중인 멤버의 아바타 테두리가 은은하게 빛나는 Active Glow 효과 추가 가능.

## 4. 설정 파일(`data/config.json`) 및 WebSocket 프로토콜

### `data/config.json` 스키마

```json
{
  "midi": {
    "portName": "Ellynight_MIDI_Out",
    "delayMs": 70,
    "splitMidi": 60
  },
  "layout": {
    "mode": "full",
    "compact": {
      "x": 0.04,
      "y": 0.62,
      "width": 0.56,
      "height": 0.34,
      "waterfallRatio": 0.65
    }
  },
  "appearance": {
    "preset": "midnight_glass",
    "keyboardOpacity": 0.85,
    "whiteKeyColor": "#161E3A",
    "blackKeyColor": "#090D1D",
    "keyBorderColor": "#475A99",
    "effectColorMode": "split",
    "singleEffectColor": "#5B8CFF",
    "leftHandColor": "#2F6BFF",
    "rightHandColor": "#B388FF",
    "showWaterfall": true,
    "showSparks": true
  },
  "chordHud": {
    "enabled": true,
    "minNotes": 3,
    "debounceMs": 40,
    "positionMode": "auto",
    "customX": 0.04,
    "customY": 0.50
  },
  "syncroomHud": {
    "enabled": false,
    "orientation": "vertical",
    "hideSelf": true,
    "x": 0.02,
    "y": 0.06,
    "scale": 1.0,
    "autoWatchSec": 0,
    "calibration": {
      "windowTitleKeyword": "SYNCROOM",
      "roiX": 0,
      "roiY": 0,
      "rowWidth": 140,
      "rowHeight": 150,
      "avatarRadius": 42
    },
    "members": []
  }
}
```

### WebSocket 메시지 규격 (`/ws`)

| 방향 | `type` | 페이로드 예시 및 용도 |
| :--- | :--- | :--- |
| Server → Client | `midi_event` | `{"event": "note_on", "midi": 64, "velocity": 96, "ts": 1734851200.123}` |
| Server → Client | `config_sync` | 전체 `config.json` 객체 (초기 접속 및 실시간 설정 변경 브로드캐스트) |
| Server → Client | `syncroom_members` | `{"members": [{"id": 1, "session": "Drums", "avatarDataUri": "data:image/png;base64,...", "isSelf": false}]}` |
| Client → Server | `update_config` | 부분 패치 JSON (예: `{"chordHud": {"enabled": false}}`) → 원자적 저장 후 전체 브로드캐스트 |
| Client → Server | `trigger_syncroom_scan` | 즉시 SYNCROOM 창 캡처 → 크롭/OCR 실행 후 `syncroom_members` 송출 |

### URL 쿼리 오버라이드 (`/overlay`)

| 파라미터 | 값 | 설명 |
| :--- | :--- | :--- |
| `mode` | `full` / `compact` | 씬별 레이아웃 모드 강제 지정 |
| `fit` | `0` / `1` | `compact` 모드에서 뷰포트 100% 맞춤 (OBS 직접 리사이즈용) |
| `chord` | `0` / `1` | 씬별 코드 HUD 기본 활성/비활성 오버라이드 |
| `syncroom` | `0` / `1` | 씬별 SYNCROOM 멤버 HUD 표시 여부 오버라이드 |

## 5. 권장 프로젝트 구조 및 기술 스택

### 디렉터리 구조

```text
ellynight-midi-overlay/
├── AGENTS.md                  # Antigravity 워크스페이스 상시 규칙 파일
├── midi_overlay_spec.md       # 본 설계 명세서
├── backend/
│   ├── main.py                # FastAPI 앱, 정적 파일 서빙, WebSocket 허브
│   ├── midi_listener.py       # mido/rtmidi 비동기 리스너 (loopMIDI 수신)
│   ├── config_store.py        # config.json 로드/병합/원자적 저장 (os.replace)
│   └── syncroom_scanner.py    # Win32 PrintWindow 캡처, 원형 크롭, RapidOCR
├── frontend/
│   ├── overlay.html           # OBS 브라우저 소스 진입점
│   ├── control.html           # 로컬 컨트롤 패널 (프리뷰 드래그/리사이즈, 수동 슬롯)
│   └── js/
│       ├── piano_renderer.js  # 88건반, 레이어 분리 투명도, 워터폴, 스파크
│       ├── sync_queue.js      # delay_ms 단일 타임스탬프 지연 큐
│       ├── chord_engine.js    # 12비트 비트마스크 코드 판별 + Short-circuit/디바운스
│       ├── syncroom_hud.js    # 멤버 아바타 + 네온 세션 뱃지 렌더러
│       └── control_app.js     # 컨트롤 UI, 프리뷰 드래그/리사이즈, Ctrl+V 슬롯
├── data/
│   ├── config.json            # 자동 생성되는 사용자 설정 파일
│   └── presets/               # 저장된 컬러/멤버 프리셋
└── requirements.txt
```

### Python 의존성 (`requirements.txt`, `.venv` 가상환경 설치)
- `fastapi`, `uvicorn[standard]`, `websockets`
- `mido`, `python-rtmidi`
- `pywin32`, `pillow`, `numpy`
- `rapidocr-onnxruntime` (SYNCROOM 세션 텍스트 경량 OCR용)

## 6. 단계별 개발 로드맵

| 단계 | 핵심 구현 목표 | 완료 검증 기준 |
| :--- | :--- | :--- |
| **Phase 1** | FastAPI + WebSocket 서버, `loopMIDI` 수신, `sync_queue` 지연 보정, 88건반 풀바 + 워터폴 렌더링 | OBS 브라우저 소스에서 P-115 타건 시 `delay_ms`에 맞춰 지연 없이 60fps 점등 |
| **Phase 2** | 코드 판별 엔진(Short-circuit ON/OFF + 디바운스), 색상/투명도 독립 레이어 커스터마이징, `config.json` 원자적 영속화 | 코드 OFF 시 판별 미실행 확인, 투명도 30%에서도 눌린 건반·노트 선명도 유지 |
| **Phase 3** | 컴팩트 카드 자유 드래그·리사이즈(`/control` 프리뷰 + `?fit=1` OBS 직접 리사이즈), 코드 HUD 경계 클램핑 | 화면 어느 모서리에 두어도 88건반 선명도 유지 및 코드 HUD 잘림 없음 |
| **Phase 4** | SYNCROOM `PrintWindow` 캡처 + ROI 캘리브레이션 + 원형 크롭/OCR + `Ctrl+V` 수동 슬롯 및 고정 멤버 프리셋 | 합주 방 멤버 4명 스캔 시 흰 배경 없이 Midnight Glass 아바타 뱃지로 표시 |

## 7. Antigravity 단계별 실행 프롬프트

로컬 PC 프로젝트 루트에 `AGENTS.md`와 `midi_overlay_spec.md`를 함께 두고, 아래 프롬프트를 순서대로 복사해 실행하세요.

### 1단계 (Phase 1~2)
```text
프로젝트 루트의 `AGENTS.md`와 `midi_overlay_spec.md`를 먼저 읽고, 이 규칙에 맞춰 `ellynight-midi-overlay`의 Phase 1과 Phase 2를 구현해 줘.

전제 조건:
- Yamaha P-115 88건반(A0~C8) 전용이며 32건반 모드는 구현하지 마.
- Cakewalk은 항상 켜져 있으므로 `MIDI-OX`나 단독 직결 폴백은 제외하고, `P-115 → Cakewalk → loopMIDI(Ellynight_MIDI_Out) → Python` 단일 경로만 지원해.
- 모든 패키지는 프로젝트 루트 `.venv` 가상환경에만 설치해.

구현 범위:
1. `backend/`: FastAPI + WebSocket(`/ws`) 서버, `mido`(`python-rtmidi`) 비동기 MIDI 리스너, `data/config.json` 원자적 저장(`os.replace`) 모듈. MIDI 장치가 없어도 테스트할 수 있게 가상 데모 연주 송출 API를 포함해 줘.
2. `frontend/overlay.html`: 60fps 순수 HTML5 `<canvas>` 기반 Midnight Glass & Starlight 88건반 풀바 렌더러, 단일 `delay_ms` 타임스탬프 지연 큐, 건반 베이스에만 적용되는 독립 투명도 레이어, 건반/이펙트 색상 커스터마이징(단일 및 왼손/오른손 분할), 워터폴 상단 페이드, Short-circuit ON/OFF + 디바운스 지원 실시간 코드 HUD.
3. `frontend/control.html`: MIDI 포트 선택, 가상 데모 토글, 싱크 딜레이 슬라이더(0~300ms), 색상 피커·프리셋, 건반 투명도 슬라이더, 코드 HUD ON/OFF 및 필터 설정 UI를 만들고 WebSocket으로 `/overlay`에 실시간 반영해 줘.

완료 후 로컬 서버를 직접 띄워 `/overlay`와 `/control`에 콘솔 에러가 없는지 검증하고, 실행 명령어와 확인 방법을 알려 줘.
```

### 2단계 (Phase 3)
```text
Phase 1~2 동작을 확인했어. 이제 `midi_overlay_spec.md`와 `AGENTS.md` 기준으로 Phase 3(컴팩트 카드 자율 배치·리사이즈)을 구현해 줘.

구현 범위:
1. `/overlay`에 `full` / `compact` 모드 전환을 추가하고, `compact` 모드에서는 정규화 좌표(`x`, `y`, `width`, `height`, `waterfallRatio`)로 88건반 카드의 위치와 크기를 자유롭게 렌더링해 줘.
2. `/overlay?mode=compact&fit=1` 접속 시 카드가 브라우저 소스 뷰포트 100%를 채우도록 하고, `ResizeObserver`와 `devicePixelRatio`를 연동해 OBS에서 직접 크기를 늘리거나 줄여도 선명하게 유지해 줘.
3. `/control`에 16:9 미니 프리뷰를 추가해서 마우스 드래그로 카드 위치 이동, 모서리 핸들 및 슬라이더로 크기·워터폴 비율을 실시간 조절하고 `data/config.json`에 저장되게 해 줘.
4. 컴팩트 카드가 화면 가장자리로 이동할 때 코드 HUD가 잘리지 않도록 자동 경계 클램핑·스냅(또는 독립 좌표 이동)을 적용해 줘.

구현 후 브라우저에서 드래그·리사이즈와 `?mode=compact&fit=1` 동작, 콘솔 에러 0건을 검증해 줘.
```

### 3단계 (Phase 4)
```text
이제 `midi_overlay_spec.md`와 `AGENTS.md` 기준으로 Phase 4(SYNCROOM 세션 멤버 HUD)를 구현해 줘.

구현 범위:
1. `backend/syncroom_scanner.py`: Windows `PrintWindow` API로 SYNCROOM 창을 백그라운드 캡처하고, 저장된 ROI·행 간격 기준으로 최대 5개 멤버 행을 분할해 원형 투명 PNG 아바타를 추출해 줘. 세션명(`Piano`, `Drums`, `E.Guitar`, `E.Bass` 등)은 `rapidocr-onnxruntime`으로 텍스트만 읽어와.
2. `/control`에 SYNCROOM 1회 ROI 캘리브레이션 화면, [멤버 스캔] 버튼, 자동 감시 주기 설정, 그리고 자동 스캔이 어긋날 때를 대비한 최대 5명 수동 슬롯(`Ctrl+V` 클립보드 붙여넣기 시 자동 원형 크롭 + 세션명 드롭다운/직접 입력 + 고정 멤버 프리셋 저장)을 만들어 줘.
3. `/overlay`에 추출된 원형 아바타와 Midnight Glass 네온 세션 뱃지를 렌더링하고, 가로/세로 방향 전환, 위치·크기 자율 조정, 본인 제외(`hideSelf`) 토글, URL 쿼리(`?syncroom=0|1`) 오버라이드를 연동해 줘.

SYNCROOM 창이 켜져 있지 않을 때도 예외 처리가 깔끔하게 되는지, 수동 슬롯 `Ctrl+V`와 프리셋 저장이 정상 동작하는지 검증해 줘.
```
