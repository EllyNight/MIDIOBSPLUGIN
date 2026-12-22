"""Windows PrintWindow capture, circular avatar masking, and RapidOCR scanner for SYNCROOM.

Supports SYNCROOM theoretical maximum of 8 members (MAX_SYNCROOM_MEMBERS = 8).
"""

from __future__ import annotations

import base64
import ctypes
import io
import logging
import re
import threading
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

try:
    import win32gui
    import win32ui

    _WIN32_AVAILABLE = True
except ImportError:  # pragma: no cover - non-Windows fallback
    win32gui = None  # type: ignore[assignment]
    win32ui = None  # type: ignore[assignment]
    _WIN32_AVAILABLE = False

logger = logging.getLogger("midi_overlay.syncroom")

# SYNCROOM theoretical maximum members (overrides outdated 5-member notes)
MAX_SYNCROOM_MEMBERS = 8

STANDARD_SESSIONS: list[str] = [
    "Piano",
    "Vocal",
    "Drums",
    "E.Guitar",
    "A.Guitar",
    "E.Bass",
    "Synth",
    "Keyboard",
    "Strings",
    "Wind",
    "Percussion",
    "Etc",
]

_SESSION_ALIASES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(e\.?\s*guitar|electric\s*guitar|egtr|일렉\s*기타)", re.I), "E.Guitar"),
    (re.compile(r"(a\.?\s*guitar|acoustic\s*guitar|agtr|어쿠스틱\s*기타|통기타)", re.I), "A.Guitar"),
    (re.compile(r"(e\.?\s*bass|electric\s*bass|ebass|일렉\s*베이스)", re.I), "E.Bass"),
    (re.compile(r"(guitar|gtr|기타)", re.I), "E.Guitar"),
    (re.compile(r"(bass|베이스)", re.I), "E.Bass"),
    (re.compile(r"(piano|pno|pf|피아노)", re.I), "Piano"),
    (re.compile(r"(vocal|voc|vo|singer|보컬|노래)", re.I), "Vocal"),
    (re.compile(r"(drum|drums|dr|드럼)", re.I), "Drums"),
    (re.compile(r"(synth|synthesizer|신스|신디)", re.I), "Synth"),
    (re.compile(r"(keyboard|key|keys|kbd|키보드|건반)", re.I), "Keyboard"),
    (re.compile(r"(string|strings|violin|cello|viola|스트링|현악|바이올린|첼로)", re.I), "Strings"),
    (re.compile(r"(wind|sax|trumpet|flute|brass|horn|관악|색소폰|트럼펫|플루트)", re.I), "Wind"),
    (re.compile(r"(perc|percussion|cajon|퍼커션|카혼)", re.I), "Percussion"),
    (re.compile(r"^(etc|other|기타\s*세션)$", re.I), "Etc"),
]

_OCR_LOCK = threading.Lock()
_OCR_INSTANCE: Any = None


def _get_ocr() -> Any:
    global _OCR_INSTANCE
    if _OCR_INSTANCE is not None:
        return _OCR_INSTANCE
    with _OCR_LOCK:
        if _OCR_INSTANCE is None:
            from rapidocr_onnxruntime import RapidOCR

            _OCR_INSTANCE = RapidOCR()
    return _OCR_INSTANCE


def normalize_session_name(raw_text: str) -> str:
    """Normalize OCR-extracted text to a clean standard session name."""
    cleaned = re.sub(r"\s+", " ", (raw_text or "").strip())
    if not cleaned:
        return "Etc"

    for pattern, canonical in _SESSION_ALIASES:
        if pattern.search(cleaned):
            return canonical

    # Remove leading/trailing punctuation noise from OCR while preserving custom labels
    stripped = cleaned.strip(" |[](){}:;,._-•·")
    if not stripped:
        return "Etc"
    return stripped[:20]


def image_to_data_uri(img: Image.Image, fmt: str = "PNG") -> str:
    buf = io.BytesIO()
    if fmt.upper() == "JPEG":
        img.convert("RGB").save(buf, format="JPEG", quality=82, optimize=True)
        mime = "image/jpeg"
    else:
        img.save(buf, format="PNG", optimize=True)
        mime = "image/png"
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def crop_circular_avatar(image: Image.Image, output_size: int = 128) -> str:
    """Center-crop square, apply 4x supersampled circular alpha mask, and return PNG data URI."""
    rgba = image.convert("RGBA")
    w, h = rgba.size
    if w <= 0 or h <= 0:
        empty = Image.new("RGBA", (output_size, output_size), (0, 0, 0, 0))
        return image_to_data_uri(empty, "PNG")

    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    square = rgba.crop((left, top, left + side, top + side))
    resized = square.resize((output_size, output_size), Image.Resampling.LANCZOS)

    # 4x supersampled anti-aliased circular mask (removes white background cleanly)
    mask_size = output_size * 4
    mask_hi = Image.new("L", (mask_size, mask_size), 0)
    draw = ImageDraw.Draw(mask_hi)
    inset = 2
    draw.ellipse((inset, inset, mask_size - inset - 1, mask_size - inset - 1), fill=255)
    mask = mask_hi.resize((output_size, output_size), Image.Resampling.LANCZOS)

    result = Image.new("RGBA", (output_size, output_size), (0, 0, 0, 0))
    result.paste(resized, (0, 0), mask)
    return image_to_data_uri(result, "PNG")


def crop_circular_avatar_from_data_uri(data_uri: str, output_size: int = 128) -> str:
    if not data_uri or "," not in data_uri:
        raise ValueError("Invalid image data URI")
    _, b64_part = data_uri.split(",", 1)
    raw = base64.b64decode(b64_part)
    with Image.open(io.BytesIO(raw)) as img:
        return crop_circular_avatar(img, output_size=output_size)


def find_syncroom_window(keyword: str = "SYNCROOM") -> tuple[int | None, str | None, str | None]:
    """Locate a visible non-minimized SYNCROOM window handle by title keyword."""
    if not _WIN32_AVAILABLE:
        return None, None, "Windows 환경(pywin32)이 아니어서 창 캡처를 지원하지 않습니다."

    kw = (keyword or "SYNCROOM").strip().lower() or "syncroom"
    matches: list[tuple[int, str]] = []

    def _enum_cb(hwnd: int, _ctx: Any) -> bool:
        try:
            if not win32gui.IsWindowVisible(hwnd):
                return True
            title = win32gui.GetWindowText(hwnd) or ""
            if kw in title.lower():
                matches.append((hwnd, title))
        except Exception:
            pass
        return True

    win32gui.EnumWindows(_enum_cb, None)
    if not matches:
        return None, None, f"'{keyword or 'SYNCROOM'}' 창을 찾을 수 없습니다. SYNCROOM을 실행하거나 창 제목 키워드를 확인해 주세요."

    # Prefer non-minimized windows if multiple match
    for hwnd, title in matches:
        if not win32gui.IsIconic(hwnd):
            return hwnd, title, None

    _, first_title = matches[0]
    return None, first_title, "SYNCROOM 창이 최소화되어 있습니다. 창을 복원(최소화 해제)한 뒤 다시 스캔해 주세요."


def capture_window_image(hwnd: int) -> Image.Image:
    """Capture a window background bitmap via Win32 PrintWindow API (PW_RENDERFULLCONTENT)."""
    if not _WIN32_AVAILABLE:
        raise RuntimeError("pywin32 is not available")

    left, top, right, bottom = win32gui.GetWindowRect(hwnd)
    width = max(0, right - left)
    height = max(0, bottom - top)
    if width < 10 or height < 10:
        raise RuntimeError("캡처 대상 창의 크기가 너무 작습니다.")

    hwnd_dc = None
    mfc_dc = None
    save_dc = None
    bitmap = None
    try:
        hwnd_dc = win32gui.GetWindowDC(hwnd)
        mfc_dc = win32ui.CreateDCFromHandle(hwnd_dc)
        save_dc = mfc_dc.CreateCompatibleDC()
        bitmap = win32ui.CreateBitmap()
        bitmap.CreateCompatibleBitmap(mfc_dc, width, height)
        save_dc.SelectObject(bitmap)

        # PW_RENDERFULLCONTENT = 2 works cleanly for hardware-accelerated / Qt / Chromium windows
        result = ctypes.windll.user32.PrintWindow(hwnd, save_dc.GetSafeHdc(), 2)
        if result == 0:
            result = ctypes.windll.user32.PrintWindow(hwnd, save_dc.GetSafeHdc(), 0)
        if result == 0:
            raise RuntimeError("PrintWindow API 캡처에 실패했습니다. 창이 최소화되었거나 보호된 상태인지 확인해 주세요.")

        bmp_info = bitmap.GetInfo()
        bmp_bytes = bitmap.GetBitmapBits(True)
        img = Image.frombuffer(
            "RGB",
            (bmp_info["bmWidth"], bmp_info["bmHeight"]),
            bmp_bytes,
            "raw",
            "BGRX",
            0,
            1,
        )
        return img.copy()
    finally:
        if bitmap is not None:
            try:
                win32gui.DeleteObject(bitmap.GetHandle())
            except Exception:
                pass
        if save_dc is not None:
            try:
                save_dc.DeleteDC()
            except Exception:
                pass
        if mfc_dc is not None:
            try:
                mfc_dc.DeleteDC()
            except Exception:
                pass
        if hwnd_dc is not None:
            try:
                win32gui.ReleaseDC(hwnd, hwnd_dc)
            except Exception:
                pass


def _is_empty_slot(crop: Image.Image) -> bool:
    """Detect blank/uniform background member slots using RGB standard deviation."""
    arr = np.asarray(crop.convert("RGB"), dtype=np.float32)
    if arr.size == 0:
        return True
    std_val = float(arr.std())
    return std_val < 8.0


def _extract_session_text(text_strip: Image.Image) -> str:
    """Run RapidOCR on a member row's lower text strip and normalize session name."""
    if text_strip.width < 12 or text_strip.height < 8:
        return "Etc"
    try:
        ocr = _get_ocr()
        # Upscale small labels so OCR reads crisp characters reliably
        scale = 2 if text_strip.height < 64 else 1
        target = (
            text_strip.resize((text_strip.width * scale, text_strip.height * scale), Image.Resampling.BICUBIC)
            if scale > 1
            else text_strip
        )
        result, _ = ocr(np.asarray(target.convert("RGB")))
        if not result:
            return "Etc"
        texts: list[str] = []
        for item in result:
            if isinstance(item, (list, tuple)) and len(item) >= 2 and isinstance(item[1], str):
                texts.append(item[1].strip())
        combined = " ".join(t for t in texts if t)
        return normalize_session_name(combined)
    except Exception as exc:
        logger.warning("RapidOCR failed on member strip: %s", exc)
        return "Etc"


class SyncroomScanner:
    """Captures SYNCROOM window and extracts up to 8 circular member avatars + session labels."""

    def capture_preview(self, keyword: str = "SYNCROOM") -> dict[str, Any]:
        try:
            hwnd, title, err = find_syncroom_window(keyword)
            if hwnd is None:
                return {
                    "ok": False,
                    "windowTitle": title,
                    "width": 0,
                    "height": 0,
                    "imageDataUri": None,
                    "error": err or "SYNCROOM 창을 찾을 수 없습니다.",
                }

            img = capture_window_image(hwnd)
            # Limit preview data URI width for fast UI transfer while keeping original dimensions reported
            orig_w, orig_h = img.size
            preview_img = img
            if orig_w > 1280:
                ratio = 1280 / orig_w
                preview_img = img.resize((1280, max(1, int(orig_h * ratio))), Image.Resampling.LANCZOS)

            return {
                "ok": True,
                "windowTitle": title,
                "width": orig_w,
                "height": orig_h,
                "imageDataUri": image_to_data_uri(preview_img, "PNG"),
                "error": None,
            }
        except Exception as exc:
            logger.warning("SYNCROOM preview capture error: %s", exc)
            return {
                "ok": False,
                "windowTitle": None,
                "width": 0,
                "height": 0,
                "imageDataUri": None,
                "error": f"창 캡처 중 오류가 발생했습니다: {exc}",
            }

    def scan_members(self, calibration: dict[str, Any], scan_count: int = 4) -> dict[str, Any]:
        keyword = str(calibration.get("windowTitleKeyword") or "SYNCROOM")
        roi_x = max(0, int(calibration.get("roiX") or 0))
        roi_y = max(0, int(calibration.get("roiY") or 0))
        row_w = max(40, int(calibration.get("rowWidth") or 140))
        row_h = max(40, int(calibration.get("rowHeight") or 150))
        avatar_r = max(16, int(calibration.get("avatarRadius") or 42))
        try:
            limit = max(1, min(MAX_SYNCROOM_MEMBERS, int(round(float(scan_count)))))
        except (TypeError, ValueError):
            limit = 4

        try:
            hwnd, title, err = find_syncroom_window(keyword)
            if hwnd is None:
                return {
                    "ok": False,
                    "windowTitle": title,
                    "scanCount": limit,
                    "scannedCount": 0,
                    "members": [],
                    "error": err or "SYNCROOM 창을 찾을 수 없습니다.",
                }

            full_img = capture_window_image(hwnd)
            win_w, win_h = full_img.size

            members: list[dict[str, Any]] = []
            for idx in range(limit):
                top = roi_y + idx * row_h
                bottom = top + row_h
                left = roi_x
                right = left + row_w

                if left >= win_w or top >= win_h:
                    break
                clamped_right = min(win_w, right)
                clamped_bottom = min(win_h, bottom)
                if clamped_right - left < 30 or clamped_bottom - top < 30:
                    break

                row_img = full_img.crop((left, top, clamped_right, clamped_bottom))
                rw, rh = row_img.size

                # Avatar crop centered horizontally in upper 62% of row
                cx = rw // 2
                cy = min(rh - avatar_r, max(avatar_r, int(rh * 0.36)))
                r = min(avatar_r, rw // 2, rh // 2)
                av_box = (
                    max(0, cx - r),
                    max(0, cy - r),
                    min(rw, cx + r),
                    min(rh, cy + r),
                )
                avatar_crop = row_img.crop(av_box)

                if _is_empty_slot(avatar_crop):
                    continue

                avatar_uri = crop_circular_avatar(avatar_crop, output_size=128)

                # Lower text area for session label OCR
                text_top = min(rh - 10, max(0, av_box[3] - 4))
                text_strip = row_img.crop((0, text_top, rw, rh))
                session = _extract_session_text(text_strip)

                members.append(
                    {
                        "id": idx + 1,
                        "session": session,
                        "name": "",
                        "avatarDataUri": avatar_uri,
                        "isSelf": idx == 0,
                        "enabled": True,
                    }
                )

            return {
                "ok": True,
                "windowTitle": title,
                "scanCount": limit,
                "scannedCount": len(members),
                "members": members,
                "error": None,
            }
        except Exception as exc:
            logger.warning("SYNCROOM member scan error: %s", exc)
            return {
                "ok": False,
                "windowTitle": None,
                "scanCount": limit,
                "scannedCount": 0,
                "members": [],
                "error": f"멤버 스캔 중 오류가 발생했습니다: {exc}",
            }
