"""Asynchronous MIDI listener for Cakewalk -> loopMIDI (Ellynight_MIDI_Out) -> Python."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Awaitable, Callable

import mido

logger = logging.getLogger("midi_overlay.midi")

# Fixed Yamaha P-115 88-key range (A0 = 21 .. C8 = 108)
MIDI_MIN = 21
MIDI_MAX = 108

try:
    mido.set_backend("mido.backends.rtmidi")
except Exception as exc:  # pragma: no cover - environment specific
    logger.warning("Failed to set mido rtmidi backend: %s", exc)

MidiEventCallback = Callable[[dict[str, Any]], Awaitable[None]]
StatusCallback = Callable[[dict[str, Any]], Awaitable[None]]

# Expressive 88-key Midnight Nocturne / City-Pop demo progression
# (chord_name, bass_lh_notes, rh_arp_notes, melody_notes)
_DEMO_BARS: list[tuple[str, list[int], list[int], list[int]]] = [
    ("Fmaj9", [41, 48, 53], [60, 64, 67, 69], [72, 76, 74]),
    ("Em7", [40, 47, 52], [59, 62, 67, 71], [74, 71, 69]),
    ("Dm9", [38, 45, 50], [60, 64, 65, 69], [72, 69, 67]),
    ("G13", [43, 50, 53], [59, 64, 69, 71], [76, 74, 71]),
    ("Cmaj9", [36, 43, 48], [59, 62, 64, 67], [76, 79, 74]),
    ("Am9", [33, 40, 45], [55, 59, 60, 64], [72, 71, 67]),
    ("Fmaj9/G", [43, 53, 57], [60, 64, 67, 69], [74, 72, 69]),
    ("Cmaj9", [36, 43, 48], [59, 62, 64, 67], [71, 74, 76]),
]


class MidiListener:
    """Single-route loopMIDI listener with FIFO asyncio queue and virtual demo mode."""

    def __init__(
        self,
        loop: asyncio.AbstractEventLoop,
        on_midi_event: MidiEventCallback,
        on_status_change: StatusCallback,
        port_name: str = "Ellynight_MIDI_Out",
    ) -> None:
        self._loop = loop
        self._on_midi_event = on_midi_event
        self._on_status_change = on_status_change
        self._target_port_name = port_name.strip() or "Ellynight_MIDI_Out"

        self._port: Any = None
        self._connected_port_name: str | None = None
        self._available_ports: list[str] = []
        self._last_error: str | None = None

        self._queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=2048)
        self._drain_task: asyncio.Task[None] | None = None
        self._monitor_task: asyncio.Task[None] | None = None
        self._demo_task: asyncio.Task[None] | None = None
        self._demo_active = False
        self._demo_notes: set[int] = set()
        self._demo_pedal = False
        self._running = False
        self._last_status_snapshot: tuple[Any, ...] | None = None

    @staticmethod
    def list_ports() -> list[str]:
        try:
            return list(mido.get_input_names())
        except Exception as exc:
            logger.warning("Unable to enumerate MIDI input ports: %s", exc)
            return []

    @staticmethod
    def _match_port(target: str, available: list[str]) -> str | None:
        if not target:
            return None
        for name in available:
            if name == target:
                return name
        for name in available:
            if name.startswith(target):
                return name
        return None

    def get_status(self) -> dict[str, Any]:
        return {
            "targetPort": self._target_port_name,
            "connectedPort": self._connected_port_name,
            "connected": self._connected_port_name is not None,
            "availablePorts": list(self._available_ports),
            "demoActive": self._demo_active,
            "lastError": self._last_error,
        }

    async def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._drain_task = asyncio.create_task(self._drain_loop(), name="midi-drain")
        self._monitor_task = asyncio.create_task(self._monitor_loop(), name="midi-monitor")

    async def stop(self) -> None:
        self._running = False
        await self.stop_demo(emit_status=False)
        self._close_port()

        for task in (self._monitor_task, self._drain_task):
            if task and not task.done():
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
        self._monitor_task = None
        self._drain_task = None

    async def set_port(self, port_name: str) -> dict[str, Any]:
        cleaned = (port_name or "").strip() or "Ellynight_MIDI_Out"
        if cleaned != self._target_port_name:
            self._target_port_name = cleaned
            self._close_port()
        await self._scan_and_sync_connection()
        await self._emit_status_if_changed(force=True)
        return self.get_status()

    async def refresh_ports(self) -> dict[str, Any]:
        await self._scan_and_sync_connection()
        await self._emit_status_if_changed(force=True)
        return self.get_status()

    def _enqueue_from_thread(self, event: dict[str, Any]) -> None:
        def _put() -> None:
            if self._queue.full():
                try:
                    self._queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                self._queue.put_nowait(event)
            except asyncio.QueueFull:
                pass

        try:
            self._loop.call_soon_threadsafe(_put)
        except RuntimeError:
            pass

    def _handle_mido_message(self, msg: Any) -> None:
        now = time.time()
        msg_type = msg.type

        if msg_type == "note_on":
            note = int(msg.note)
            if not (MIDI_MIN <= note <= MIDI_MAX):
                return
            velocity = int(msg.velocity)
            if velocity > 0:
                self._enqueue_from_thread(
                    {"event": "note_on", "midi": note, "velocity": velocity, "ts": now}
                )
            else:
                self._enqueue_from_thread(
                    {"event": "note_off", "midi": note, "velocity": 0, "ts": now}
                )
        elif msg_type == "note_off":
            note = int(msg.note)
            if not (MIDI_MIN <= note <= MIDI_MAX):
                return
            self._enqueue_from_thread(
                {"event": "note_off", "midi": note, "velocity": 0, "ts": now}
            )
        elif msg_type == "control_change" and int(msg.control) == 64:
            value = int(msg.value)
            self._enqueue_from_thread(
                {"event": "cc64", "value": value, "pressed": value >= 64, "ts": now}
            )

    def _open_port(self, port_name: str) -> None:
        self._close_port()
        try:
            self._port = mido.open_input(port_name, callback=self._handle_mido_message)
            self._connected_port_name = port_name
            self._last_error = None
            logger.info("Connected to MIDI input port: %s", port_name)
        except Exception as exc:
            self._port = None
            self._connected_port_name = None
            self._last_error = str(exc)
            logger.warning("Failed to open MIDI port '%s': %s", port_name, exc)

    def _close_port(self) -> None:
        if self._port is not None:
            try:
                self._port.close()
            except Exception:
                pass
            self._port = None
        if self._connected_port_name is not None:
            logger.info("Disconnected MIDI input port: %s", self._connected_port_name)
            self._connected_port_name = None

    async def _scan_and_sync_connection(self) -> None:
        available = self.list_ports()
        self._available_ports = available

        if self._connected_port_name is not None and self._connected_port_name not in available:
            self._close_port()

        matched = self._match_port(self._target_port_name, available)
        if matched is None:
            if self._connected_port_name is not None:
                self._close_port()
            self._last_error = None
        elif self._connected_port_name != matched:
            self._open_port(matched)

    async def _emit_status_if_changed(self, force: bool = False) -> None:
        status = self.get_status()
        snapshot = (
            status["targetPort"],
            status["connectedPort"],
            tuple(status["availablePorts"]),
            status["demoActive"],
            status["lastError"],
        )
        if force or snapshot != self._last_status_snapshot:
            self._last_status_snapshot = snapshot
            await self._on_status_change(status)

    async def _drain_loop(self) -> None:
        while True:
            event = await self._queue.get()
            try:
                await self._on_midi_event(event)
            except Exception as exc:
                logger.exception("Error dispatching MIDI event: %s", exc)

    async def _monitor_loop(self) -> None:
        while self._running:
            await self._scan_and_sync_connection()
            await self._emit_status_if_changed()
            await asyncio.sleep(2.0)

    # ---------------- Virtual Demo Mode ----------------

    async def _emit_demo_note_on(self, note: int, velocity: int) -> None:
        if not (MIDI_MIN <= note <= MIDI_MAX):
            return
        self._demo_notes.add(note)
        await self._on_midi_event(
            {"event": "note_on", "midi": note, "velocity": max(1, min(127, velocity)), "ts": time.time()}
        )

    async def _emit_demo_note_off(self, note: int) -> None:
        self._demo_notes.discard(note)
        await self._on_midi_event(
            {"event": "note_off", "midi": note, "velocity": 0, "ts": time.time()}
        )

    async def _emit_demo_pedal(self, pressed: bool) -> None:
        self._demo_pedal = pressed
        await self._on_midi_event(
            {"event": "cc64", "value": 127 if pressed else 0, "pressed": pressed, "ts": time.time()}
        )

    async def _release_demo_state(self) -> None:
        notes_to_release = sorted(self._demo_notes)
        self._demo_notes.clear()
        for note in notes_to_release:
            await self._on_midi_event(
                {"event": "note_off", "midi": note, "velocity": 0, "ts": time.time()}
            )
        if self._demo_pedal:
            await self._emit_demo_pedal(False)

    async def _demo_loop(self) -> None:
        bar_idx = 0
        try:
            while self._demo_active:
                _, lh_notes, rh_arp, melody = _DEMO_BARS[bar_idx % len(_DEMO_BARS)]
                bar_idx += 1

                # Re-pedal cleanly on bar change
                await self._emit_demo_pedal(True)

                # Left-hand root + gentle fifth/octave roll
                await self._emit_demo_note_on(lh_notes[0], 78)
                await asyncio.sleep(0.08)
                await self._emit_demo_note_on(lh_notes[1], 68)
                await asyncio.sleep(0.07)
                await self._emit_demo_note_on(lh_notes[2], 72)

                # Right-hand arpeggio voices
                for i, note in enumerate(rh_arp):
                    await asyncio.sleep(0.11)
                    await self._emit_demo_note_on(note, 76 + (i * 6))

                # Singing top melody phrases
                await asyncio.sleep(0.24)
                await self._emit_demo_note_on(melody[0], 102)
                await asyncio.sleep(0.42)
                await self._emit_demo_note_off(melody[0])
                await self._emit_demo_note_on(melody[1], 92)
                await asyncio.sleep(0.36)
                await self._emit_demo_note_off(melody[1])
                await self._emit_demo_note_on(melody[2], 84)
                await asyncio.sleep(0.42)

                # Soft release before next bar
                await self._emit_demo_note_off(melody[2])
                for note in rh_arp:
                    await self._emit_demo_note_off(note)
                for note in lh_notes:
                    await self._emit_demo_note_off(note)
                await self._emit_demo_pedal(False)
                await asyncio.sleep(0.16)
        except asyncio.CancelledError:
            pass
        finally:
            await self._release_demo_state()

    async def start_demo(self) -> dict[str, Any]:
        if self._demo_active:
            return self.get_status()
        self._demo_active = True
        self._demo_task = asyncio.create_task(self._demo_loop(), name="midi-demo")
        await self._emit_status_if_changed(force=True)
        return self.get_status()

    async def stop_demo(self, emit_status: bool = True) -> dict[str, Any]:
        self._demo_active = False
        task = self._demo_task
        self._demo_task = None
        if task and not task.done():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        else:
            await self._release_demo_state()
        if emit_status:
            await self._emit_status_if_changed(force=True)
        return self.get_status()

    async def toggle_demo(self) -> dict[str, Any]:
        if self._demo_active:
            return await self.stop_demo()
        return await self.start_demo()
