"""FastAPI + WebSocket local server for MIDI-Overlay."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from backend.config_store import APPEARANCE_PRESETS, MAX_SYNCROOM_MEMBERS, ConfigStore
from backend.midi_listener import MidiListener
from backend.syncroom_scanner import STANDARD_SESSIONS, SyncroomScanner

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("midi_overlay.server")

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"
JS_DIR = FRONTEND_DIR / "js"


class ConnectionManager:
    """Broadcasts JSON messages to all connected /ws clients."""

    def __init__(self) -> None:
        self._clients: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._clients.add(ws)

    async def disconnect(self, ws: WebSocket) -> None:
        async with self._lock:
            self._clients.discard(ws)

    async def send_personal(self, ws: WebSocket, msg_type: str, payload: Any) -> None:
        try:
            await ws.send_text(json.dumps({"type": msg_type, "payload": payload}, ensure_ascii=False))
        except Exception:
            await self.disconnect(ws)

    async def broadcast(self, msg_type: str, payload: Any) -> None:
        async with self._lock:
            targets = list(self._clients)
        if not targets:
            return

        encoded = json.dumps({"type": msg_type, "payload": payload}, ensure_ascii=False)
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(encoded)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._clients.discard(ws)


config_store = ConfigStore()
manager = ConnectionManager()
midi_listener: MidiListener | None = None
syncroom_scanner = SyncroomScanner()
_syncroom_watch_task: asyncio.Task[None] | None = None


async def _on_midi_event(event: dict[str, Any]) -> None:
    await manager.broadcast("midi_event", event)


async def _on_midi_status(status: dict[str, Any]) -> None:
    await manager.broadcast("midi_status", status)


def _syncroom_members_payload(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    data = cfg if cfg is not None else config_store.get()
    sr = data.get("syncroomHud", {})
    return {
        "members": sr.get("members", []),
        "hideSelf": bool(sr.get("hideSelf", True)),
        "enabled": bool(sr.get("enabled", False)),
        "scanCount": int(sr.get("scanCount", 4)),
        "maxMembers": MAX_SYNCROOM_MEMBERS,
    }


async def _apply_config_patch(patch: dict[str, Any]) -> dict[str, Any]:
    prev_port = config_store.get()["midi"]["portName"]
    updated = config_store.update(patch)
    new_port = updated["midi"]["portName"]

    if midi_listener is not None and new_port != prev_port:
        await midi_listener.set_port(new_port)

    await manager.broadcast("config_sync", updated)
    if "syncroomHud" in patch:
        await manager.broadcast("syncroom_members", _syncroom_members_payload(updated))
    return updated


def _clamp_scan_count(value: Any, fallback: int = 4) -> int:
    try:
        n = int(round(float(value)))
    except (TypeError, ValueError):
        return max(1, min(MAX_SYNCROOM_MEMBERS, fallback))
    return max(1, min(MAX_SYNCROOM_MEMBERS, n))


async def _run_syncroom_scan(
    calibration_override: dict[str, Any] | None = None,
    scan_count_override: Any = None,
) -> dict[str, Any]:
    cfg = config_store.get()
    cal = dict(cfg["syncroomHud"]["calibration"])
    if isinstance(calibration_override, dict):
        cal.update(calibration_override)

    saved_count = _clamp_scan_count(cfg["syncroomHud"].get("scanCount", 4), 4)
    effective_count = (
        _clamp_scan_count(scan_count_override, saved_count)
        if scan_count_override is not None
        else saved_count
    )

    result = await asyncio.to_thread(syncroom_scanner.scan_members, cal, effective_count)
    if result.get("ok"):
        # Replace members completely (strictly within 1..effective_count) so stale excess slots are cleared
        scanned_members = [
            m
            for m in result.get("members", [])
            if isinstance(m, dict) and 1 <= int(m.get("id", 0)) <= effective_count
        ]
        updated = config_store.update(
            {
                "syncroomHud": {
                    "members": scanned_members,
                    "calibration": cal,
                    "scanCount": effective_count,
                }
            }
        )
        await manager.broadcast("config_sync", updated)
        await manager.broadcast("syncroom_members", _syncroom_members_payload(updated))
        await manager.broadcast(
            "syncroom_status",
            {
                "ok": True,
                "windowTitle": result.get("windowTitle"),
                "scanCount": effective_count,
                "scannedCount": len(scanned_members),
                "message": f"'{result.get('windowTitle')}'에서 {effective_count}행 스캔, 멤버 {len(scanned_members)}명을 감지했습니다.",
            },
        )
    else:
        await manager.broadcast(
            "syncroom_status",
            {
                "ok": False,
                "windowTitle": result.get("windowTitle"),
                "scanCount": effective_count,
                "scannedCount": 0,
                "error": result.get("error"),
            },
        )
    return result


async def _syncroom_watch_loop() -> None:
    try:
        while True:
            cfg = config_store.get()
            sr = cfg.get("syncroomHud", {})
            interval = int(sr.get("autoWatchSec") or 0)
            if sr.get("enabled") and interval >= 5:
                await asyncio.sleep(interval)
                cfg_now = config_store.get().get("syncroomHud", {})
                if cfg_now.get("enabled") and int(cfg_now.get("autoWatchSec") or 0) >= 5:
                    await _run_syncroom_scan()
            else:
                await asyncio.sleep(2.0)
    except asyncio.CancelledError:
        pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    global midi_listener, _syncroom_watch_task
    cfg = config_store.load()
    loop = asyncio.get_running_loop()
    midi_listener = MidiListener(
        loop=loop,
        on_midi_event=_on_midi_event,
        on_status_change=_on_midi_status,
        port_name=cfg["midi"]["portName"],
    )
    await midi_listener.start()
    _syncroom_watch_task = asyncio.create_task(_syncroom_watch_loop(), name="syncroom-watch")
    logger.info("MIDI-Overlay server started on http://127.0.0.1:8765")
    try:
        yield
    finally:
        if _syncroom_watch_task and not _syncroom_watch_task.done():
            _syncroom_watch_task.cancel()
            try:
                await _syncroom_watch_task
            except asyncio.CancelledError:
                pass
            _syncroom_watch_task = None
        if midi_listener is not None:
            await midi_listener.stop()
            midi_listener = None
        logger.info("MIDI-Overlay server stopped")


app = FastAPI(title="MIDI-Overlay", version="0.5.0", lifespan=lifespan)

NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}

_SCRIPT_SRC_RE = re.compile(r'(<script\s+[^>]*src=")(/js/[^"?]+\.js)(")')


class NoCacheStaticFiles(StaticFiles):
    """StaticFiles subclass that disables browser/CEF disk caching for local assets."""

    async def get_response(self, path: str, scope: Any) -> Any:
        resp = await super().get_response(path, scope)
        for key, value in NO_CACHE_HEADERS.items():
            resp.headers[key] = value
        return resp


def _compute_asset_version() -> str:
    latest_ns = 0
    for pattern in ("*.html", "js/*.js"):
        for fp in FRONTEND_DIR.glob(pattern):
            try:
                mtime_ns = fp.stat().st_mtime_ns
                if mtime_ns > latest_ns:
                    latest_ns = mtime_ns
            except OSError:
                pass
    return str(latest_ns // 1_000_000)


def _render_versioned_html(filename: str) -> HTMLResponse:
    ver = _compute_asset_version()
    html = (FRONTEND_DIR / filename).read_text(encoding="utf-8")
    html = _SCRIPT_SRC_RE.sub(rf"\1\2?v={ver}\3", html)
    return HTMLResponse(content=html, headers=NO_CACHE_HEADERS)


JS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/js", NoCacheStaticFiles(directory=str(JS_DIR)), name="js")


def _require_listener() -> MidiListener:
    if midi_listener is None:
        raise HTTPException(status_code=503, detail="MIDI listener not initialized")
    return midi_listener


@app.get("/")
async def root() -> RedirectResponse:
    return RedirectResponse(url="/control")


@app.get("/overlay")
async def serve_overlay() -> HTMLResponse:
    return _render_versioned_html("overlay.html")


@app.get("/control")
async def serve_control() -> HTMLResponse:
    return _render_versioned_html("control.html")


@app.get("/api/health")
async def api_health() -> dict[str, Any]:
    return {
        "status": "ok",
        "midi": midi_listener.get_status() if midi_listener else None,
        "presets": list(APPEARANCE_PRESETS.keys()),
        "maxSyncroomMembers": MAX_SYNCROOM_MEMBERS,
    }


@app.get("/api/config")
async def api_get_config() -> dict[str, Any]:
    return config_store.get()


@app.patch("/api/config")
async def api_patch_config(patch: dict[str, Any]) -> dict[str, Any]:
    return await _apply_config_patch(patch)


@app.put("/api/config")
async def api_put_config(patch: dict[str, Any]) -> dict[str, Any]:
    return await _apply_config_patch(patch)


@app.post("/api/config/reset")
async def api_reset_config() -> dict[str, Any]:
    updated = config_store.reset()
    if midi_listener is not None:
        await midi_listener.set_port(updated["midi"]["portName"])
    await manager.broadcast("config_sync", updated)
    await manager.broadcast("syncroom_members", _syncroom_members_payload(updated))
    return updated


@app.get("/api/presets")
async def api_get_presets() -> dict[str, Any]:
    return APPEARANCE_PRESETS


@app.get("/api/midi/ports")
async def api_get_midi_ports() -> dict[str, Any]:
    listener = _require_listener()
    return await listener.refresh_ports()


@app.post("/api/midi/port")
async def api_set_midi_port(body: dict[str, Any]) -> dict[str, Any]:
    port_name = body.get("portName")
    if not isinstance(port_name, str) or not port_name.strip():
        raise HTTPException(status_code=400, detail="portName is required")
    updated = await _apply_config_patch({"midi": {"portName": port_name.strip()}})
    listener = _require_listener()
    return {"config": updated, "midi": listener.get_status()}


@app.post("/api/demo/start")
async def api_demo_start() -> dict[str, Any]:
    return await _require_listener().start_demo()


@app.post("/api/demo/stop")
async def api_demo_stop() -> dict[str, Any]:
    return await _require_listener().stop_demo()


@app.post("/api/demo/toggle")
async def api_demo_toggle() -> dict[str, Any]:
    return await _require_listener().toggle_demo()


@app.post("/api/midi/panic")
async def api_midi_panic() -> dict[str, Any]:
    if midi_listener is not None and midi_listener.get_status()["demoActive"]:
        await midi_listener.stop_demo()
    await manager.broadcast("midi_event", {"event": "panic", "ts": time.time()})
    return {"status": "ok"}


# ---------------- SYNCROOM Capture, Scan & Member Presets (max 8) ----------------


@app.get("/api/syncroom/sessions")
async def api_syncroom_sessions() -> dict[str, Any]:
    return {"sessions": STANDARD_SESSIONS, "maxMembers": MAX_SYNCROOM_MEMBERS}


@app.get("/api/syncroom/capture")
async def api_syncroom_capture(keyword: str | None = None) -> dict[str, Any]:
    cfg = config_store.get()
    kw = keyword.strip() if keyword and keyword.strip() else cfg["syncroomHud"]["calibration"]["windowTitleKeyword"]
    return await asyncio.to_thread(syncroom_scanner.capture_preview, kw)


@app.post("/api/syncroom/scan")
async def api_syncroom_scan(body: dict[str, Any] | None = None) -> dict[str, Any]:
    cal_override: dict[str, Any] | None = None
    scan_count_override: Any = None
    if isinstance(body, dict):
        scan_count_override = body.get("scanCount")
        if isinstance(body.get("calibration"), dict):
            cal_override = body["calibration"]
        else:
            cal_override = {k: v for k, v in body.items() if k != "scanCount"}
            if not cal_override:
                cal_override = None
    return await _run_syncroom_scan(cal_override, scan_count_override)


@app.get("/api/syncroom/presets")
async def api_list_syncroom_presets() -> dict[str, Any]:
    return {"presets": config_store.list_syncroom_presets(), "maxMembers": MAX_SYNCROOM_MEMBERS}


@app.post("/api/syncroom/presets")
async def api_save_syncroom_preset(body: dict[str, Any]) -> dict[str, Any]:
    name = body.get("name")
    members = body.get("members")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="Preset name is required")
    if not isinstance(members, list):
        members = config_store.get()["syncroomHud"]["members"]
    presets = config_store.save_syncroom_preset(name, members)
    return {"presets": presets, "maxMembers": MAX_SYNCROOM_MEMBERS}


@app.delete("/api/syncroom/presets/{preset_name}")
async def api_delete_syncroom_preset(preset_name: str) -> dict[str, Any]:
    presets = config_store.delete_syncroom_preset(preset_name)
    return {"presets": presets, "maxMembers": MAX_SYNCROOM_MEMBERS}


@app.post("/api/syncroom/presets/{preset_name}/apply")
async def api_apply_syncroom_preset(preset_name: str) -> dict[str, Any]:
    presets = config_store.list_syncroom_presets()
    if preset_name not in presets:
        raise HTTPException(status_code=404, detail="Preset not found")
    updated = await _apply_config_patch({"syncroomHud": {"members": presets[preset_name]}})
    return {"config": updated, "members": updated["syncroomHud"]["members"]}


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await manager.connect(ws)
    try:
        cfg_now = config_store.get()
        await manager.send_personal(ws, "server_hello", {"assetVersion": _compute_asset_version()})
        await manager.send_personal(ws, "config_sync", cfg_now)
        await manager.send_personal(ws, "syncroom_members", _syncroom_members_payload(cfg_now))
        if midi_listener is not None:
            await manager.send_personal(ws, "midi_status", midi_listener.get_status())

        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(msg, dict):
                continue

            msg_type = msg.get("type")
            payload = msg.get("payload")
            if payload is None and "data" in msg:
                payload = msg.get("data")

            if msg_type == "update_config" and isinstance(payload, dict):
                await _apply_config_patch(payload)
            elif msg_type == "demo_start" and midi_listener is not None:
                await midi_listener.start_demo()
            elif msg_type == "demo_stop" and midi_listener is not None:
                await midi_listener.stop_demo()
            elif msg_type == "demo_toggle" and midi_listener is not None:
                await midi_listener.toggle_demo()
            elif msg_type == "refresh_ports" and midi_listener is not None:
                await midi_listener.refresh_ports()
            elif msg_type == "midi_panic":
                if midi_listener is not None and midi_listener.get_status()["demoActive"]:
                    await midi_listener.stop_demo()
                await manager.broadcast("midi_event", {"event": "panic", "ts": time.time()})
            elif msg_type == "ping":
                await manager.send_personal(ws, "pong", {"ts": time.time()})
            elif msg_type == "trigger_syncroom_scan":
                cal = payload.get("calibration") if isinstance(payload, dict) else None
                scan_count = payload.get("scanCount") if isinstance(payload, dict) else None
                await _run_syncroom_scan(cal if isinstance(cal, dict) else None, scan_count)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("WebSocket error: %s", exc)
    finally:
        await manager.disconnect(ws)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="127.0.0.1", port=8765, reload=False)
