"""Atomic JSON configuration store for MIDI-Overlay."""

from __future__ import annotations

import copy
import json
import os
import re
import tempfile
import threading
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
CONFIG_PATH = DATA_DIR / "config.json"
PRESETS_DIR = DATA_DIR / "presets"
SYNCROOM_PRESETS_PATH = PRESETS_DIR / "syncroom_presets.json"

MAX_SYNCROOM_MEMBERS = 8

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

DEFAULT_CONFIG: dict[str, Any] = {
    "midi": {
        "portName": "Ellynight_MIDI_Out",
        "delayMs": 70,
        "splitMidi": 60,
    },
    "layout": {
        "mode": "full",
        "compact": {
            "x": 0.04,
            "y": 0.62,
            "width": 0.56,
            "height": 0.34,
            "waterfallRatio": 0.65,
        },
    },
    "appearance": {
        "keyboardTheme": "midnight_glass",
        "effectTheme": "pink",
        "keyboardOpacity": 0.85,
        "whiteKeyColor": "#161E3A",
        "blackKeyColor": "#090D1D",
        "keyBorderColor": "#475A99",
        "effectColorMode": "split",
        "singleEffectColor": "#5B8CFF",
        "leftHandColor": "#2F6BFF",
        "rightHandColor": "#B388FF",
        "effectWidthRatio": 0.55,
        "effectSpeed": 1.0,
        "showWaterfall": True,
        "showSparks": True,
        "showSustainEffect": False,
    },
    "chordHud": {
        "enabled": True,
        "minNotes": 3,
        "debounceMs": 40,
        "positionMode": "auto",
        "customX": 0.04,
        "customY": 0.50,
    },
    "syncroomHud": {
        "enabled": False,
        "orientation": "vertical",
        "hideSelf": True,
        "x": 0.02,
        "y": 0.06,
        "scale": 1.0,
        "autoWatchSec": 0,
        "scanCount": 4,
        "calibration": {
            "windowTitleKeyword": "SYNCROOM",
            "roiX": 0,
            "roiY": 0,
            "rowWidth": 140,
            "rowHeight": 150,
            "avatarRadius": 42,
        },
        "members": [],
    },
}

KEYBOARD_PRESETS: dict[str, dict[str, Any]] = {
    "midnight_glass": {
        "label": "심야 글래스",
        "whiteKeyColor": "#161E3A",
        "blackKeyColor": "#090D1D",
        "keyBorderColor": "#475A99",
        "keyboardOpacity": 0.85,
    },
    "silver_white": {
        "label": "실버 화이트",
        "whiteKeyColor": "#D8E1F8",
        "blackKeyColor": "#141A30",
        "keyBorderColor": "#C8D0E4",
        "keyboardOpacity": 0.90,
    },
    "pure_dark": {
        "label": "퓨어 다크",
        "whiteKeyColor": "#0D1020",
        "blackKeyColor": "#04060E",
        "keyBorderColor": "#2C3866",
        "keyboardOpacity": 0.88,
    },
}
# Backwards-compatible alias for /api/presets
APPEARANCE_PRESETS = KEYBOARD_PRESETS

EFFECT_PRESETS: dict[str, dict[str, Any]] = {
    "pink": {
        "label": "현재 핑크",
        "singleEffectColor": "#D85FCE",
        "leftHandColor": "#EC4899",
        "rightHandColor": "#D85FCE",
    },
    "ellynight": {
        "label": "엘나잇 실버-블루",
        "singleEffectColor": "#3B82F6",
        "leftHandColor": "#6EA0FF",
        "rightHandColor": "#3B82F6",
    },
}


def _deep_merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    result = copy.deepcopy(base)
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = _deep_merge(result[key], value)
        else:
            result[key] = copy.deepcopy(value)
    return result


def _clamp_int(value: Any, low: int, high: int, fallback: int) -> int:
    try:
        num = int(round(float(value)))
    except (TypeError, ValueError):
        return fallback
    return max(low, min(high, num))


def _clamp_float(value: Any, low: float, high: float, fallback: float) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return fallback
    if num != num:  # NaN check
        return fallback
    return round(max(low, min(high, num)), 4)


def _clean_hex(value: Any, fallback: str) -> str:
    if isinstance(value, str) and HEX_COLOR_RE.match(value.strip()):
        return value.strip().upper()
    return fallback


def _sanitize_syncroom_members(raw_members: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_members, list):
        return []
    cleaned: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    for idx, item in enumerate(raw_members):
        if len(cleaned) >= MAX_SYNCROOM_MEMBERS:
            break
        if not isinstance(item, dict):
            continue
        raw_id = _clamp_int(item.get("id"), 1, MAX_SYNCROOM_MEMBERS, idx + 1)
        if raw_id in seen_ids:
            # Find first available slot id 1..8
            raw_id = next((n for n in range(1, MAX_SYNCROOM_MEMBERS + 1) if n not in seen_ids), None)
            if raw_id is None:
                break
        seen_ids.add(raw_id)

        session_raw = item.get("session")
        session = session_raw.strip()[:24] if isinstance(session_raw, str) and session_raw.strip() else "Etc"
        name_raw = item.get("name")
        name = name_raw.strip()[:24] if isinstance(name_raw, str) else ""
        avatar_raw = item.get("avatarDataUri")
        avatar_uri = (
            avatar_raw
            if isinstance(avatar_raw, str) and avatar_raw.startswith("data:image/") and len(avatar_raw) < 600_000
            else ""
        )
        cleaned.append(
            {
                "id": raw_id,
                "session": session,
                "name": name,
                "avatarDataUri": avatar_uri,
                "isSelf": bool(item.get("isSelf", False)),
                "enabled": bool(item.get("enabled", True)),
            }
        )
    cleaned.sort(key=lambda m: m["id"])
    return cleaned


def _sanitize_config(raw: dict[str, Any]) -> dict[str, Any]:
    cfg = _deep_merge(DEFAULT_CONFIG, raw if isinstance(raw, dict) else {})

    # Keep only known top-level sections matching schema
    allowed_keys = set(DEFAULT_CONFIG.keys())
    cfg = {k: cfg[k] for k in DEFAULT_CONFIG if k in allowed_keys}

    # midi
    midi = cfg["midi"]
    port_name = midi.get("portName")
    midi["portName"] = (
        port_name.strip()
        if isinstance(port_name, str) and port_name.strip()
        else DEFAULT_CONFIG["midi"]["portName"]
    )
    midi["delayMs"] = _clamp_int(midi.get("delayMs"), 0, 300, 70)
    midi["splitMidi"] = _clamp_int(midi.get("splitMidi"), 21, 108, 60)

    # layout
    layout = cfg["layout"]
    layout["mode"] = layout.get("mode") if layout.get("mode") in {"full", "compact"} else "full"
    compact = layout["compact"]
    compact["width"] = _clamp_float(compact.get("width"), 0.20, 1.0, 0.56)
    compact["height"] = _clamp_float(compact.get("height"), 0.10, 1.0, 0.34)
    compact["x"] = _clamp_float(compact.get("x"), 0.0, round(1.0 - compact["width"], 4), 0.04)
    compact["y"] = _clamp_float(compact.get("y"), 0.0, round(1.0 - compact["height"], 4), 0.62)
    compact["waterfallRatio"] = _clamp_float(compact.get("waterfallRatio"), 0.0, 0.85, 0.65)

    # appearance (Layer 1 keyboardTheme & Layer 2 effectTheme strictly decoupled)
    raw_app = raw.get("appearance") if isinstance(raw, dict) and isinstance(raw.get("appearance"), dict) else {}
    app = cfg["appearance"]
    raw_kb_theme = raw_app.get("keyboardTheme") if "keyboardTheme" in raw_app else raw_app.get("preset")
    app["keyboardTheme"] = (
        raw_kb_theme if raw_kb_theme in {*KEYBOARD_PRESETS.keys(), "custom"} else "midnight_glass"
    )
    app.pop("preset", None)

    raw_fx_theme = raw_app.get("effectTheme") if "effectTheme" in raw_app else raw_app.get("colorTheme")
    app["effectTheme"] = (
        raw_fx_theme if raw_fx_theme in {*EFFECT_PRESETS.keys(), "custom"} else "pink"
    )
    app.pop("colorTheme", None)

    app["keyboardOpacity"] = _clamp_float(app.get("keyboardOpacity"), 0.0, 1.0, 0.85)
    app["whiteKeyColor"] = _clean_hex(app.get("whiteKeyColor"), "#161E3A")
    app["blackKeyColor"] = _clean_hex(app.get("blackKeyColor"), "#090D1D")
    app["keyBorderColor"] = _clean_hex(app.get("keyBorderColor"), "#475A99")
    app["effectColorMode"] = app.get("effectColorMode") if app.get("effectColorMode") in {"split", "single"} else "split"
    app["singleEffectColor"] = _clean_hex(app.get("singleEffectColor"), "#5B8CFF")
    app["leftHandColor"] = _clean_hex(app.get("leftHandColor"), "#2F6BFF")
    app["rightHandColor"] = _clean_hex(app.get("rightHandColor"), "#B388FF")
    app["effectWidthRatio"] = _clamp_float(app.get("effectWidthRatio"), 0.20, 1.0, 0.55)
    app["effectSpeed"] = _clamp_float(app.get("effectSpeed"), 0.25, 3.0, 1.0)
    app["showWaterfall"] = bool(app.get("showWaterfall", True))
    app["showSparks"] = bool(app.get("showSparks", True))
    app["showSustainEffect"] = bool(app.get("showSustainEffect", False))

    # chordHud
    chord = cfg["chordHud"]
    chord["enabled"] = bool(chord.get("enabled", True))
    chord["minNotes"] = 2 if _clamp_int(chord.get("minNotes"), 2, 3, 3) == 2 else 3
    chord["debounceMs"] = _clamp_int(chord.get("debounceMs"), 0, 150, 40)
    chord["positionMode"] = chord.get("positionMode") if chord.get("positionMode") in {"auto", "custom"} else "auto"
    chord["customX"] = _clamp_float(chord.get("customX"), 0.0, 1.0, 0.04)
    chord["customY"] = _clamp_float(chord.get("customY"), 0.0, 1.0, 0.50)

    # syncroomHud (Phase 4: up to 8 members)
    sr = cfg["syncroomHud"]
    sr["enabled"] = bool(sr.get("enabled", False))
    sr["orientation"] = sr.get("orientation") if sr.get("orientation") in {"vertical", "horizontal"} else "vertical"
    sr["hideSelf"] = bool(sr.get("hideSelf", True))
    sr["x"] = _clamp_float(sr.get("x"), 0.0, 1.0, 0.02)
    sr["y"] = _clamp_float(sr.get("y"), 0.0, 1.0, 0.06)
    sr["scale"] = _clamp_float(sr.get("scale"), 0.5, 2.0, 1.0)
    sr["autoWatchSec"] = _clamp_int(sr.get("autoWatchSec"), 0, 300, 0)
    sr["scanCount"] = _clamp_int(sr.get("scanCount"), 1, MAX_SYNCROOM_MEMBERS, 4)

    cal = sr.get("calibration") if isinstance(sr.get("calibration"), dict) else {}
    kw = cal.get("windowTitleKeyword")
    sr["calibration"] = {
        "windowTitleKeyword": kw.strip()[:60] if isinstance(kw, str) and kw.strip() else "SYNCROOM",
        "roiX": _clamp_int(cal.get("roiX"), 0, 7680, 0),
        "roiY": _clamp_int(cal.get("roiY"), 0, 4320, 0),
        "rowWidth": _clamp_int(cal.get("rowWidth"), 40, 2000, 140),
        "rowHeight": _clamp_int(cal.get("rowHeight"), 40, 1000, 150),
        "avatarRadius": _clamp_int(cal.get("avatarRadius"), 16, 400, 42),
    }
    sr["members"] = _sanitize_syncroom_members(sr.get("members"))

    return cfg


class ConfigStore:
    """Thread-safe configuration manager with atomic os.replace writes."""

    def __init__(self, config_path: Path = CONFIG_PATH) -> None:
        self._path = config_path
        self._data_dir = config_path.parent
        self._lock = threading.RLock()
        self._config: dict[str, Any] = copy.deepcopy(DEFAULT_CONFIG)

    def load(self) -> dict[str, Any]:
        with self._lock:
            self._data_dir.mkdir(parents=True, exist_ok=True)
            PRESETS_DIR.mkdir(parents=True, exist_ok=True)

            if not self._path.exists():
                self._config = _sanitize_config(DEFAULT_CONFIG)
                self._save_atomic(self._config)
                return copy.deepcopy(self._config)

            try:
                raw_text = self._path.read_text(encoding="utf-8")
                parsed = json.loads(raw_text)
                if not isinstance(parsed, dict):
                    raise ValueError("config root must be an object")
                self._config = _sanitize_config(parsed)
            except (OSError, json.JSONDecodeError, ValueError):
                # Preserve corrupted file for inspection before falling back to defaults
                backup_path = self._path.with_suffix(".json.bak")
                try:
                    os.replace(self._path, backup_path)
                except OSError:
                    pass
                self._config = _sanitize_config(DEFAULT_CONFIG)
                self._save_atomic(self._config)

            return copy.deepcopy(self._config)

    def _save_atomic(self, data: dict[str, Any]) -> None:
        self._data_dir.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=str(self._data_dir),
                prefix="config_",
                suffix=".tmp",
                delete=False,
            ) as tmp_file:
                tmp_path = tmp_file.name
                tmp_file.write(payload)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            os.replace(tmp_path, self._path)
            tmp_path = None
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    def get(self) -> dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self._config)

    def update(self, patch: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(patch, dict):
            return self.get()
        with self._lock:
            merged = _deep_merge(self._config, patch)
            self._config = _sanitize_config(merged)
            self._save_atomic(self._config)
            return copy.deepcopy(self._config)

    def reset(self) -> dict[str, Any]:
        with self._lock:
            self._config = _sanitize_config(DEFAULT_CONFIG)
            self._save_atomic(self._config)
            return copy.deepcopy(self._config)

    # ---------------- SYNCROOM Member Presets (atomic JSON, max 8 members each) ----------------

    def _save_json_atomic(self, path: Path, data: Any) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=str(path.parent),
                prefix=f"{path.stem}_",
                suffix=".tmp",
                delete=False,
            ) as tmp_file:
                tmp_path = tmp_file.name
                tmp_file.write(payload)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            os.replace(tmp_path, path)
            tmp_path = None
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    def list_syncroom_presets(self) -> dict[str, list[dict[str, Any]]]:
        with self._lock:
            if not SYNCROOM_PRESETS_PATH.exists():
                return {}
            try:
                raw = json.loads(SYNCROOM_PRESETS_PATH.read_text(encoding="utf-8"))
                if not isinstance(raw, dict):
                    return {}
                result: dict[str, list[dict[str, Any]]] = {}
                for name, members in raw.items():
                    if isinstance(name, str) and name.strip():
                        result[name.strip()[:40]] = _sanitize_syncroom_members(members)
                return result
            except (OSError, json.JSONDecodeError):
                return {}

    def save_syncroom_preset(self, name: str, members: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
        clean_name = (name or "").strip()[:40]
        if not clean_name:
            raise ValueError("Preset name is required")
        with self._lock:
            presets = self.list_syncroom_presets()
            presets[clean_name] = _sanitize_syncroom_members(members)
            self._save_json_atomic(SYNCROOM_PRESETS_PATH, presets)
            return presets

    def delete_syncroom_preset(self, name: str) -> dict[str, list[dict[str, Any]]]:
        clean_name = (name or "").strip()
        with self._lock:
            presets = self.list_syncroom_presets()
            if clean_name in presets:
                del presets[clean_name]
                self._save_json_atomic(SYNCROOM_PRESETS_PATH, presets)
            return presets
