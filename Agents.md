# AGENTS.md — Ellynight OBS MIDI & SYNCROOM Overlay

이 파일은 `ellynight-midi-overlay` 워크스페이스에서 Antigravity 에이전트가 모든 작업에 상시 준수해야 하는 프로젝트 규칙입니다. 상세 기능과 스키마는 프로젝트 루트의 `ellynight_midi_overlay_spec.md`를 최우선 기준으로 따릅니다.

## 1. 핵심 전제 및 제외 범위 (불변 규칙)
- **88건반 전용 고정**: Yamaha P-115 (`MIDI 21 A0` ~ `MIDI 108 C8`) 88건반만 구현합니다. **32건반 모드나 건반 수 전환 기능은 절대 추가하지 마세요.**
- **Cakewalk 상시 실행 전제**: 방송·연주 중 Cakewalk은 항상 켜져 있습니다. `MIDI-OX`나 Cakewalk 미실행 시 단독 직결 폴백은 구현하지 말고, **`P-115 → Cakewalk (MIDI Output) → loopMIDI (Ellynight_MIDI_Out) → Python MIDI 리스너`** 단일 경로만 기준으로 설계·구현하세요.
- **100% 로컬 아키텍처**: 외부 클라우드, DB, 원격 API 의존성을 넣지 마세요. 모든 통신은 `http://127.0.0.1:8765` 로컬 FastAPI + WebSocket(`/ws`)과 `data/config.json`으로 처리합니다.

## 2. 렌더링·성능·동기화 규칙
- **단일 지연 큐(Sync Delay)**: `note_on`, `note_off`, `cc64`, `chord_update` 이벤트는 반드시 동일한 `delay_ms` 타임스탬프 지연 큐를 통과시켜 `Cakewalk (VST) → SYNCROOM → OBS` 오디오 지연과 정확히 맞춥니다.
- **OBS 60fps 경량 프론트엔드**: `/overlay` 페이지는 순수 HTML5 `<canvas>`와 경량 Vanilla JS로 작성합니다. 무거운 프론트엔드 프레임워크나 빌드 도구(Webpack/Vite 등)를 도입하지 마세요.
- **레이어 분리 투명도**: `keyboardOpacity`는 건반 베이스(흰/검은 건반 면, 테두리, 카드 배경)에만 적용합니다. 눌린 건반 발광, 올라오는 워터폴 노트 바, 별빛 스파크의 시인성은 투명도 설정과 무관하게 선명하게 유지합니다.
- **워터폴 상단 페이드**: 올라오는 노트 바는 상단 경계에서 직각으로 잘리지 않도록 캔버스 상단 30~35% 구간에서 알파 `0`으로 자연스럽게 페이드아웃합니다.
- **코드 HUD Short-Circuit**: `chordHud.enabled === false`일 때는 UI만 숨기지 말고 MIDI 수신 시 코드 판별 연산과 히스토리 갱신 자체를 건너뛰세요.
- **컴팩트 카드 자율 배치**: 컨트롤 패널 16:9 프리뷰 드래그·리사이즈(정규화 좌표 저장)와 `?mode=compact&fit=1` OBS 직접 리사이즈(`ResizeObserver` + `devicePixelRatio`)를 모두 지원하고, 코드 HUD가 화면 밖으로 잘리지 않게 경계 클램핑을 적용합니다.

## 3. SYNCROOM 멤버 HUD 규칙
- Windows `PrintWindow` API 기반 백그라운드 창 캡처와 1회 ROI 캘리브레이션을 사용하고, 원형 투명 마스킹으로 SYNCROOM 흰 배경을 완전히 제거합니다.
- 세션명(`Piano`, `Drums`, `E.Guitar`, `E.Bass` 등)은 `rapidocr-onnxruntime`으로 텍스트만 추출한 뒤 Midnight Glass 웹 폰트·네온 뱃지로 재렌더링합니다.
- 자동 스캔 실패 시를 대비한 `Ctrl+V` 클립보드 붙여넣기 수동 슬롯(최대 5명)과 본인 제외(`hideSelf`) 토글을 항상 함께 유지합니다.

## 4. 개발 환경 및 작업 절차
- **가상환경 격리**: Python 3.11+ 기준, 모든 패키지는 프로젝트 루트의 `.venv` 가상환경에만 설치합니다. 전역 Python 환경을 수정하지 마세요.
- **안전한 설정 저장**: `data/config.json` 저장 시 임시 파일에 쓴 뒤 원자적 교체(`os.replace`)를 사용해 강제 종료 시 설정 파일이 손상되지 않게 합니다.
- **단계적 구현**: `ellynight_midi_overlay_spec.md`의 Phase 1 → 4 순서대로 한 단계씩 구현하고 검증합니다. 구조가 크게 바뀌는 작업은 코드를 수정하기 전에 짧은 변경 계획을 먼저 제시하세요.
- **검증 필수**: 코드 변경 후에는 로컬 서버를 직접 실행해 백엔드 오류 여부와 `/overlay`, `/control` 페이지의 브라우저 콘솔 에러(0건)를 확인합니다. MIDI 장치가 연결되지 않은 상태에서도 테스트할 수 있도록 가상 데모 송출 기능을 유지합니다.
