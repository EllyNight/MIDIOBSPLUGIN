/**
 * Midnight Glass & Starlight 88-key Piano & Waterfall Renderer.
 * Fixed Yamaha P-115 88-key range: MIDI 21 (A0) .. MIDI 108 (C8).
 * Strictly separates Layer 1 (keyboardOpacity applied ONLY here) from
 * Layer 2 (waterfall with top 35% fade-out) and Layer 3 (always-vivid highlights & sparks).
 */
(function (global) {
  "use strict";

  const MIDI_MIN = 21; // A0
  const MIDI_MAX = 108; // C8
  const BLACK_PC = new Set([1, 3, 6, 8, 10]);
  const BLACK_OFFSET_FACTOR = {
    1: -0.34, // C#
    3: -0.26, // D#
    6: -0.36, // F#
    8: -0.30, // G#
    10: -0.24, // A#
  };
  const MAX_SPARKS = 180;
  const FELT_BAR_HEIGHT = 4;

  // Layer 2 effect presets (inactive white/black key base fills belong ONLY to Layer 1)
  const ROYAL_BLUE_HEX = "#3B82F6";
  const PINK_FALLBACK_HEX = "#D85FCE";
  const PINK_EFFECT_COLORS = {
    single: "#D85FCE",
    left: "#EC4899",
    right: "#D85FCE",
  };
  const ELLYNIGHT_EFFECT_COLORS = {
    single: "#3B82F6",
    left: "#6EA0FF",
    right: "#3B82F6",
  };
  const ELLYNIGHT_THEME = {
    frameBorder: "#2A314A",
    feltBar: "#1E2438",
    topAccent: "rgba(59, 130, 246, 0.50)",
    whiteDivider: "#C8D0E4",
    blackBorder: "#3A4366",
    whitePressTop: "#DCE6FF",
    whitePressBottom: "#6EA0FF",
    blackPressTop: "#EEF5FF",
    blackPressBottom: "#3B82F6",
    glowColor: "rgba(59, 130, 246, 0.72)",
    sparkCore: "#EEF5FF",
    barBody: "rgba(59, 130, 246, 0.85)",
    barBorder: "#DCE6FF",
    barShadow: "rgba(15, 23, 42, 0.45)",
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function hexToRgb(hex) {
    const clean = (hex || "#5B8CFF").replace("#", "");
    const num = parseInt(clean.length === 6 ? clean : "5B8CFF", 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255,
    };
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToRgb(h, s, l) {
    const hh = (((h % 360) + 360) % 360) / 360;
    const ss = clamp(s, 0, 100) / 100;
    const ll = clamp(l, 0, 100) / 100;
    if (ss === 0) {
      const v = Math.round(ll * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
    const p = 2 * ll - q;
    return {
      r: Math.round(hue2rgb(p, q, hh + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, hh) * 255),
      b: Math.round(hue2rgb(p, q, hh - 1 / 3) * 255),
    };
  }

  function hslStr(h, s, l, a = 1) {
    const hh = ((h % 360) + 360) % 360;
    const ss = clamp(s, 0, 100);
    const ll = clamp(l, 0, 100);
    return a >= 1 ? `hsl(${hh.toFixed(1)}, ${ss.toFixed(1)}%, ${ll.toFixed(1)}%)` : `hsla(${hh.toFixed(1)}, ${ss.toFixed(1)}%, ${ll.toFixed(1)}%, ${a})`;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  class PianoRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");

      // Offscreen canvas dedicated to Layer 2 waterfall so destination-in fade mask never touches Layer 1
      this.wfCanvas = document.createElement("canvas");
      this.wfCtx = this.wfCanvas.getContext("2d");

      this.dpr = 1;
      this.width = 1920;
      this.height = 1080;

      // Layout state (full bottom bar vs compact positioned/fit card)
      this.layout = {
        mode: "full",
        compact: {
          x: 0.04,
          y: 0.62,
          width: 0.56,
          height: 0.34,
          waterfallRatio: 0.65,
        },
      };
      this.modeOverride = null; // "full" | "compact" | null
      this.themeOverride = null; // "pink" | "ellynight" | null
      this.fitViewport = false;
      this._lastWfW = 0;
      this._lastWfH = 0;

      // Layout geometry (88-key fixed inside either full bar or compact card)
      this.geo = {
        mode: "full",
        fit: false,
        cardX: 0,
        cardY: 0,
        cardW: 0,
        cardH: 0,
        kbX: 0,
        kbY: 0,
        kbW: 0,
        kbH: 0,
        rollTopY: 0,
        rollH: 0,
        whiteW: 0,
        blackW: 0,
        blackH: 0,
        keys: [],
        whiteKeys: [],
        blackKeys: [],
      };

      this.appearance = {
        keyboardTheme: "midnight_glass",
        effectTheme: "pink",
        keyboardOpacity: 0.85,
        whiteKeyColor: "#161E3A",
        blackKeyColor: "#090D1D",
        keyBorderColor: "#475A99",
        effectColorMode: "split",
        singleEffectColor: "#5B8CFF",
        leftHandColor: "#2F6BFF",
        rightHandColor: "#B388FF",
        effectWidthRatio: 0.55,
        effectSpeed: 1.0,
        showWaterfall: true,
        showSparks: true,
        showSustainEffect: false,
      };
      this.splitMidi = 60;

      this._paletteCache = new Map();
      // Physically pressed keys only; sustainedNotes is used ONLY when appearance.showSustainEffect === true
      this.pressedNotes = new Map(); // midi -> { velocity, pressedAt, colorHex }
      this.sustainedNotes = new Map(); // midi -> { velocity, colorHex }
      this.heldNotes = this.pressedNotes; // backwards-compatible alias
      this.pedalDown = false;
      this.pedalGlow = 0;

      this.bars = []; // { midi, startAt, endAt, velocity, colorHex }
      this.activeBars = new Map(); // midi -> bar object
      this.sparks = []; // { x, y, vx, vy, size, life, maxLife, colorHex, phase }

      this.lastFrameAt = performance.now();
      this.scrollSpeedPxPerSec = 260;

      this.resize(window.innerWidth, window.innerHeight);
    }

    derivePalette(hex) {
      const key = (hex || "#5B8CFF").toUpperCase();
      if (this._paletteCache.has(key)) return this._paletteCache.get(key);
      const { r, g, b } = hexToRgb(key);
      const { h, s, l } = rgbToHsl(r, g, b);
      // Compute a bright spark halo color (lightness >= 68%) so additive sparks never read as dark specks
      const sparkL = clamp(l + 24, 68, 86);
      const sparkS = clamp(s * 1.02, 55, 100);
      const sparkRgb = hslToRgb(h, sparkS, sparkL);
      const palette = {
        hex: key,
        rgb: `${r}, ${g}, ${b}`,
        sparkRgb: `${sparkRgb.r}, ${sparkRgb.g}, ${sparkRgb.b}`,
        base: key,
        deep: hslStr(h, clamp(s * 0.92, 35, 100), clamp(l * 0.52, 18, 48)),
        glow: hslStr(h, clamp(s * 1.08, 65, 100), clamp(l + 10, 56, 78)),
        core: hslStr(h, clamp(s * 0.65, 25, 95), clamp(l + 30, 82, 96)),
        spark: hslStr(h, clamp(s * 0.72, 35, 100), clamp(l + 28, 84, 97)),
        sustain: hslStr(h, clamp(s * 0.85, 45, 100), clamp(l + 2, 42, 68)),
      };
      this._paletteCache.set(key, palette);
      return palette;
    }

    setThemeOverride(theme) {
      this.themeOverride = theme === "pink" || theme === "ellynight" ? theme : null;
    }

    getEffectiveEffectTheme() {
      if (this.themeOverride === "pink" || this.themeOverride === "ellynight") {
        return this.themeOverride;
      }
      if (this.appearance.effectTheme === "ellynight") return "ellynight";
      if (this.appearance.effectTheme === "custom") return "custom";
      return "pink";
    }

    getEffectiveColorTheme() {
      return this.getEffectiveEffectTheme();
    }

    _resolveEffectHexForMidi(midi, fallbackHex) {
      const fx = this.getEffectiveEffectTheme();
      if (fx === "ellynight") {
        return ELLYNIGHT_EFFECT_COLORS.single;
      }
      if (fx === "pink") {
        if (this.themeOverride === "pink") {
          if (this.appearance.effectColorMode === "single") {
            return PINK_EFFECT_COLORS.single;
          }
          return midi < this.splitMidi ? PINK_EFFECT_COLORS.left : PINK_EFFECT_COLORS.right;
        }
        const cfgHex = this.appearance.effectColorMode === "single"
          ? (this.appearance.singleEffectColor || PINK_EFFECT_COLORS.single)
          : (midi < this.splitMidi
            ? (this.appearance.leftHandColor || PINK_EFFECT_COLORS.left)
            : (this.appearance.rightHandColor || PINK_EFFECT_COLORS.right));
        // Guard against stale Royal Blue hex while active theme is pink
        return (cfgHex || "").toUpperCase() === ROYAL_BLUE_HEX ? PINK_EFFECT_COLORS.single : cfgHex;
      }
      // custom mode: strictly follow current user picker values or event snapshot
      if (fallbackHex && typeof fallbackHex === "string") return fallbackHex;
      return this.appearance.effectColorMode === "single"
        ? (this.appearance.singleEffectColor || PINK_EFFECT_COLORS.single)
        : (midi < this.splitMidi
          ? (this.appearance.leftHandColor || "#2F6BFF")
          : (this.appearance.rightHandColor || "#B388FF"));
    }

    _getTopAccentRgb() {
      const fx = this.getEffectiveEffectTheme();
      if (fx === "ellynight") {
        return "59, 130, 246";
      }
      if (fx === "pink") {
        const hex = this._resolveEffectHexForMidi(60, PINK_EFFECT_COLORS.single);
        return this.derivePalette(hex).rgb;
      }
      const raw = this.appearance.effectColorMode === "single"
        ? this.appearance.singleEffectColor
        : (this.appearance.rightHandColor || this.appearance.leftHandColor);
      return this.derivePalette(raw || PINK_EFFECT_COLORS.single).rgb;
    }

    getEffectColorForMidi(midi) {
      return this._resolveEffectHexForMidi(midi);
    }

    setLayoutOverride({ mode = null, fit = false } = {}) {
      this.modeOverride = mode === "full" || mode === "compact" ? mode : null;
      this.fitViewport = Boolean(fit);
      this._recomputeGeometry();
    }

    setConfig(config) {
      if (config.appearance) {
        this.appearance = { ...this.appearance, ...config.appearance };
        const op = Number(this.appearance.keyboardOpacity);
        this.appearance.keyboardOpacity = Number.isFinite(op) ? clamp(op, 0, 1) : 0.85;
        const wr = Number(this.appearance.effectWidthRatio);
        this.appearance.effectWidthRatio = Number.isFinite(wr) ? clamp(wr, 0.20, 1.0) : 0.55;
        const sp = Number(this.appearance.effectSpeed);
        this.appearance.effectSpeed = Number.isFinite(sp) ? clamp(sp, 0.25, 3.0) : 1.0;
        const incomingKb = config.appearance.keyboardTheme ?? config.appearance.preset;
        if (incomingKb !== undefined) {
          this.appearance.keyboardTheme = incomingKb;
        }
        const incomingFx = config.appearance.effectTheme ?? config.appearance.colorTheme;
        if (incomingFx !== undefined) {
          this.appearance.effectTheme = incomingFx === "ellynight" || incomingFx === "custom" ? incomingFx : "pink";
        }
        this.appearance.showSustainEffect = Boolean(this.appearance.showSustainEffect);
        if (!this.appearance.showSustainEffect) {
          this.sustainedNotes.clear();
        }
      }
      if (config.midi && config.midi.splitMidi !== undefined) {
        this.splitMidi = clamp(Math.round(Number(config.midi.splitMidi)), MIDI_MIN, MIDI_MAX);
      }
      if (config.layout) {
        const nextMode = config.layout.mode === "compact" ? "compact" : "full";
        const nextCompact = config.layout.compact
          ? { ...this.layout.compact, ...config.layout.compact }
          : { ...this.layout.compact };
        this.layout = {
          mode: nextMode,
          compact: nextCompact,
        };
      }
      this._recomputeGeometry();
    }

    resize(cssWidth, cssHeight) {
      const w = Math.max(200, Math.round(cssWidth));
      const h = Math.max(90, Math.round(cssHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 3);

      this.dpr = dpr;
      this.width = w;
      this.height = h;

      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;

      this._recomputeGeometry();
    }

    _getEffectiveMode() {
      if (this.modeOverride === "full" || this.modeOverride === "compact") {
        return this.modeOverride;
      }
      return this.layout.mode === "compact" ? "compact" : "full";
    }

    _recomputeGeometry() {
      const mode = this._getEffectiveMode();
      if (mode === "compact") {
        this._computeCompactGeometry();
      } else {
        this._computeFullBarGeometry();
      }

      // Match offscreen waterfall canvas to roll area above the felt bar only when dimensions change
      const effRollH = Math.max(0, this.geo.kbY - FELT_BAR_HEIGHT - this.geo.rollTopY);
      const wfW = Math.max(1, Math.round(this.geo.kbW * this.dpr));
      const wfH = Math.max(1, Math.round(Math.max(1, effRollH) * this.dpr));
      if (wfW !== this._lastWfW || wfH !== this._lastWfH) {
        this.wfCanvas.width = wfW;
        this.wfCanvas.height = wfH;
        this._lastWfW = wfW;
        this._lastWfH = wfH;
      }

      // Scale scroll speed smoothly to roll height and user-configured effectSpeed multiplier
      const baseSpeed = effRollH > 0 ? Math.max(75, effRollH * 0.82) : 140;
      const speedMult = clamp(Number(this.appearance.effectSpeed ?? 1.0), 0.25, 3.0);
      this.scrollSpeedPxPerSec = baseSpeed * speedMult;
    }

    _build88Keys(kbX, kbY, kbW, kbH) {
      const whiteW = kbW / 52;
      const blackW = whiteW * 0.62;
      const blackH = kbH * 0.62;

      const keys = new Array(MIDI_MAX + 1);
      const whiteKeys = [];
      const blackKeys = [];

      let whiteIdx = 0;
      for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi++) {
        const pc = midi % 12;
        if (!BLACK_PC.has(pc)) {
          const x = kbX + whiteIdx * whiteW;
          const k = { midi, pc, isBlack: false, x, y: kbY, w: whiteW, h: kbH, cx: x + whiteW * 0.5, whiteIdx };
          keys[midi] = k;
          whiteKeys.push(k);
          whiteIdx++;
        }
      }

      for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi++) {
        const pc = midi % 12;
        if (BLACK_PC.has(pc)) {
          const prevWhite = keys[midi - 1];
          const anchorX = prevWhite ? prevWhite.x + whiteW : kbX;
          const offset = (BLACK_OFFSET_FACTOR[pc] || -0.3) * blackW;
          const x = anchorX + offset - blackW * 0.2;
          const k = { midi, pc, isBlack: true, x, y: kbY, w: blackW, h: blackH, cx: x + blackW * 0.5 };
          keys[midi] = k;
          blackKeys.push(k);
        }
      }

      return { whiteW, blackW, blackH, keys, whiteKeys, blackKeys };
    }

    _computeFullBarGeometry() {
      const padX = Math.max(12, Math.round(this.width * 0.014));
      const padBottom = Math.max(10, Math.round(this.height * 0.016));
      const kbW = Math.max(180, this.width - padX * 2);
      const kbH = clamp(Math.round(this.height * 0.145), 68, 178);
      const kbX = padX;
      const kbY = Math.max(0, this.height - padBottom - kbH);
      const rollH = clamp(Math.round(this.height * 0.34), 100, Math.max(100, kbY - 12));
      const rollTopY = Math.max(0, kbY - rollH);

      const cardX = Math.max(0, kbX - 5);
      const cardY = rollTopY;
      const cardW = Math.min(this.width - cardX, kbW + 10);
      const cardH = Math.min(this.height - cardY, kbY + kbH + 5 - rollTopY);

      const built = this._build88Keys(kbX, kbY, kbW, kbH);
      this.geo = {
        mode: "full",
        fit: false,
        cardX,
        cardY,
        cardW,
        cardH,
        kbX,
        kbY,
        kbW,
        kbH,
        rollTopY,
        rollH,
        ...built,
      };
    }

    _computeCompactGeometry() {
      const c = this.layout.compact;
      const fit = this.fitViewport;

      let cardX;
      let cardY;
      let cardW;
      let cardH;

      if (fit) {
        const pad = 4;
        cardX = pad;
        cardY = pad;
        cardW = Math.max(180, this.width - pad * 2);
        cardH = Math.max(76, this.height - pad * 2);
      } else {
        cardW = clamp(Math.round(clamp(Number(c.width), 0.20, 1.0) * this.width), 220, this.width);
        cardH = clamp(Math.round(clamp(Number(c.height), 0.10, 1.0) * this.height), 76, this.height);
        cardX = clamp(Math.round(clamp(Number(c.x), 0.0, 1.0) * this.width), 0, Math.max(0, this.width - cardW));
        cardY = clamp(Math.round(clamp(Number(c.y), 0.0, 1.0) * this.height), 0, Math.max(0, this.height - cardH));
      }

      const innerPad = clamp(Math.round(Math.min(cardW, cardH) * 0.03), 6, 14);
      const innerX = cardX + innerPad;
      const innerW = Math.max(160, cardW - innerPad * 2);
      const innerTop = cardY + innerPad;
      const innerH = Math.max(56, cardH - innerPad * 2);

      const wfRatio = clamp(Number(c.waterfallRatio), 0.0, 0.85);
      const minKbH = Math.min(innerH, Math.max(28, Math.round(innerH * 0.20)));
      const rollH = wfRatio <= 0.005 ? 0 : Math.max(0, Math.min(innerH - minKbH, Math.round(innerH * wfRatio)));
      const kbH = Math.max(24, innerH - rollH);
      const rollTopY = innerTop;
      const kbY = innerTop + rollH;
      const kbX = innerX;
      const kbW = innerW;

      const built = this._build88Keys(kbX, kbY, kbW, kbH);
      this.geo = {
        mode: "compact",
        fit,
        cardX,
        cardY,
        cardW,
        cardH,
        kbX,
        kbY,
        kbW,
        kbH,
        rollTopY,
        rollH,
        ...built,
      };
    }

    _releaseNote(midi, now = performance.now()) {
      const prev = this.pressedNotes.get(midi);
      this.pressedNotes.delete(midi);
      if (this.appearance.showSustainEffect && this.pedalDown && prev) {
        this.sustainedNotes.set(midi, { velocity: prev.velocity, colorHex: prev.colorHex });
      } else {
        this.sustainedNotes.delete(midi);
      }
      // Waterfall note bar ALWAYS closes immediately on Note Off regardless of CC 64 or showSustainEffect
      const bar = this.activeBars.get(midi);
      if (bar && bar.endAt === null) {
        bar.endAt = now;
      }
      this.activeBars.delete(midi);
    }

    onMidiEvent(evt, now = performance.now()) {
      const type = evt.event;
      if (type === "panic") {
        this.panic();
        return;
      }

      if (type === "note_on") {
        const midi = evt.midi | 0;
        if (midi < MIDI_MIN || midi > MIDI_MAX) return;
        const rawVelocity = evt.velocity !== undefined ? Number(evt.velocity) : 80;
        // MIDI Note On with velocity === 0 is equivalent to Note Off (release immediately even if CC 64 is down)
        if (!Number.isFinite(rawVelocity) || rawVelocity <= 0) {
          this._releaseNote(midi, now);
          return;
        }
        const velocity = clamp(rawVelocity, 1, 127);
        const colorHex = this.getEffectColorForMidi(midi);

        // Close any previous open bar for the same key cleanly
        const prevBar = this.activeBars.get(midi);
        if (prevBar && prevBar.endAt === null) {
          prevBar.endAt = now;
        }

        this.pressedNotes.set(midi, { velocity, pressedAt: now, colorHex });
        this.sustainedNotes.delete(midi);

        const bar = { midi, startAt: now, endAt: null, velocity, colorHex };
        this.bars.push(bar);
        this.activeBars.set(midi, bar);

        if (this.appearance.showSparks) {
          this._spawnSparks(midi, velocity, colorHex);
        }
      } else if (type === "note_off") {
        const midi = evt.midi | 0;
        // Always release key highlight and end waterfall bar immediately regardless of CC 64 pedal state
        this._releaseNote(midi, now);
      } else if (type === "cc64") {
        // CC 64 drives the bottom pedal strip, and clears/tracks sustainedNotes only when showSustainEffect is ON
        this.pedalDown = Boolean(evt.pressed !== undefined ? evt.pressed : evt.value >= 64);
        if (!this.pedalDown) {
          this.sustainedNotes.clear();
        }
      }
    }

    panic() {
      this.pressedNotes.clear();
      this.sustainedNotes.clear();
      this.pedalDown = false;
      this.activeBars.clear();
      this.bars.length = 0;
      this.sparks.length = 0;
    }

    _spawnSparks(midi, velocity, colorHex) {
      const key = this.geo.keys[midi];
      if (!key) return;
      const count = 3 + Math.round((velocity / 127) * 4);
      const spawnY = this.geo.kbY - FELT_BAR_HEIGHT - 2;
      for (let i = 0; i < count; i++) {
        while (this.sparks.length >= MAX_SPARKS) {
          this.sparks.shift();
        }
        const speedMult = clamp(Number(this.appearance.effectSpeed ?? 1.0), 0.25, 3.0);
        const sparkSpeedScale = Math.pow(speedMult, 0.7);
        const spread = (Math.random() - 0.5) * key.w * 0.90;
        const speed = (62 + Math.random() * 135 + (velocity / 127) * 45) * sparkSpeedScale;
        this.sparks.push({
          midi,
          x: key.cx + spread,
          y: spawnY - Math.random() * 4,
          vx: (Math.random() - 0.5) * 46,
          vy: -speed,
          size: 1.4 + Math.random() * 2.6,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          colorHex,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    _updateSimulation(now, dt) {
      // Smooth pedal indicator glow
      const targetPedal = this.pedalDown ? 1 : 0;
      this.pedalGlow += (targetPedal - this.pedalGlow) * Math.min(1, dt * 14);

      // Prune waterfall bars completely past the top edge
      const maxAgeMs = ((this.geo.rollH + 80) / this.scrollSpeedPxPerSec) * 1000;
      if (this.bars.length > 0) {
        let keep = 0;
        for (let i = 0; i < this.bars.length; i++) {
          const b = this.bars[i];
          if (b.endAt === null || now - b.endAt < maxAgeMs) {
            this.bars[keep++] = b;
          }
        }
        this.bars.length = keep;
      }

      // Update starlight sparks
      if (this.sparks.length > 0) {
        let keep = 0;
        for (let i = 0; i < this.sparks.length; i++) {
          const s = this.sparks[i];
          s.life += dt;
          if (s.life < s.maxLife) {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vx *= Math.pow(0.45, dt);
            s.vy *= Math.pow(0.75, dt);
            this.sparks[keep++] = s;
          }
        }
        this.sparks.length = keep;
      }
    }

    render(now = performance.now()) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      this._updateSimulation(now, dt);

      const ctx = this.ctx;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      // ================================================================
      // LAYER 1A: Chassis / Compact Card Housing (keyboardOpacity applies ONLY here)
      // ================================================================
      this._renderChassisBase(ctx);

      // ================================================================
      // LAYER 2: Waterfall Note Bars (globalAlpha = 1.0, top 35% fade out, ends at felt bar)
      // ================================================================
      if (this.appearance.showWaterfall && this.bars.length > 0) {
        this._renderWaterfallLayer(ctx, now);
      }

      // ================================================================
      // STRICT 4-STAGE KEYBOARD Z-ORDER SEPARATION
      //   1) All white key bases (Layer 1 opacity)
      //   2) Active white key fills & glow (clipped to white key minus adjacent black keys)
      //   3) All black key bases (Layer 1 opacity)
      //   4) Active black key fills & glow
      // ================================================================
      this._renderWhiteKeysBase(ctx);
      this._renderActiveWhiteKeys(ctx);
      this._renderBlackKeysBase(ctx);
      this._renderActiveBlackKeys(ctx);

      // ================================================================
      // TOP FELT BAR & 1px THEME ACCENT LINE (clean launch boundary above keys)
      // ================================================================
      this._renderTopFeltBar(ctx);

      // ================================================================
      // LAYER 3B: Luminous Additive Sparks (no dark strokes, cap = 180)
      // ================================================================
      if (this.appearance.showSparks && this.sparks.length > 0) {
        this._renderSparksLayer(ctx, now);
      }

      ctx.restore();
    }

    _renderChassisBase(ctx) {
      const { mode, cardX, cardY, cardW, cardH, kbX, kbY, kbW, kbH } = this.geo;
      const opacity = clamp(Number(this.appearance.keyboardOpacity), 0, 1);
      if (opacity <= 0.002) return;

      const frameStroke = ELLYNIGHT_THEME.frameBorder;

      ctx.save();
      ctx.globalAlpha = opacity;

      if (mode === "compact") {
        // Midnight Glass card housing enclosing waterfall + 88 keys
        const radius = clamp(Math.round(Math.min(cardW, cardH) * 0.045), 10, 16);
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, radius);
        const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
        cardGrad.addColorStop(0, "rgba(12, 18, 42, 0.80)");
        cardGrad.addColorStop(0.58, "rgba(9, 13, 32, 0.88)");
        cardGrad.addColorStop(1, "rgba(6, 9, 24, 0.94)");
        ctx.fillStyle = cardGrad;
        ctx.fill();

        // Top glass specular accent inside card
        ctx.save();
        ctx.clip();
        ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
        ctx.fillRect(cardX, cardY, cardW, 2);
        ctx.restore();

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = frameStroke;
        ctx.stroke();
      } else {
        // Full-bar Midnight Glass chassis behind the 88 keys
        const framePad = 5;
        drawRoundedRect(ctx, kbX - framePad, kbY - FELT_BAR_HEIGHT - 1, kbW + framePad * 2, kbH + FELT_BAR_HEIGHT + 6, 10);
        const frameGrad = ctx.createLinearGradient(0, kbY - FELT_BAR_HEIGHT - 1, 0, kbY + kbH + 5);
        frameGrad.addColorStop(0, "rgba(10, 15, 34, 0.92)");
        frameGrad.addColorStop(1, "rgba(6, 9, 22, 0.96)");
        ctx.fillStyle = frameGrad;
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = frameStroke;
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderWhiteKeysBase(ctx) {
      const { kbY, kbH, whiteKeys } = this.geo;
      const app = this.appearance;
      const opacity = clamp(Number(app.keyboardOpacity), 0, 1);
      if (opacity <= 0.002) return;

      const borderRgb = hexToRgb(app.keyBorderColor);
      const whiteRgb = hexToRgb(app.whiteKeyColor);
      const whiteLuminance = whiteRgb.r * 0.299 + whiteRgb.g * 0.587 + whiteRgb.b * 0.114;

      ctx.save();
      ctx.globalAlpha = opacity;

      // White keys (52 keys, A0..C8) — inactive base fill strictly owned by Layer 1 keyboardTheme
      const whiteGrad = ctx.createLinearGradient(0, kbY, 0, kbY + kbH);
      whiteGrad.addColorStop(0, `rgb(${Math.max(0, whiteRgb.r - 12)}, ${Math.max(0, whiteRgb.g - 12)}, ${Math.max(0, whiteRgb.b - 10)})`);
      whiteGrad.addColorStop(0.22, app.whiteKeyColor);
      whiteGrad.addColorStop(1, `rgb(${Math.min(255, whiteRgb.r + 16)}, ${Math.min(255, whiteRgb.g + 16)}, ${Math.min(255, whiteRgb.b + 20)})`);

      const ww = whiteKeys[0] ? whiteKeys[0].w : 10;
      const keyGap = ww > 12 ? 1.0 : ww > 6 ? 0.6 : 0.35;
      const keyRadius = ww > 10 ? 2.5 : 1.5;
      const borderStroke = app.keyBorderColor || ELLYNIGHT_THEME.whiteDivider;
      const strokeW = ww < 7 ? 0.75 : 1.0;

      for (let i = 0; i < whiteKeys.length; i++) {
        const k = whiteKeys[i];
        const x = k.x + keyGap * 0.5;
        const w = Math.max(1, k.w - keyGap);
        drawRoundedRect(ctx, x, k.y + 1, w, k.h - 2, keyRadius);
        ctx.fillStyle = whiteGrad;
        ctx.fill();
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = borderStroke;
        ctx.stroke();
      }

      // Subtle octave C labels (C1..C8) on white keys — readable contrast independent of effectTheme
      const labelFontSize = Math.max(8, Math.min(11, Math.floor(ww * 0.44)));
      if (labelFontSize >= 8 && ww >= 13 && kbH >= 48) {
        ctx.font = `600 ${labelFontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = whiteLuminance > 140
          ? "rgba(74, 88, 128, 0.72)"
          : `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, 0.72)`;
        for (let i = 0; i < whiteKeys.length; i++) {
          const k = whiteKeys[i];
          if (k.pc === 0) {
            const octave = Math.floor(k.midi / 12) - 1;
            ctx.fillText(`C${octave}`, k.cx, k.y + k.h - 6);
          }
        }
      }

      ctx.restore();
    }

    _renderBlackKeysBase(ctx) {
      const { kbY, whiteKeys, blackKeys } = this.geo;
      const app = this.appearance;
      const opacity = clamp(Number(app.keyboardOpacity), 0, 1);
      if (opacity <= 0.002) return;

      const blackRgb = hexToRgb(app.blackKeyColor);
      const ww = whiteKeys[0] ? whiteKeys[0].w : 10;

      ctx.save();
      ctx.globalAlpha = opacity;

      // Black keys (36 keys) — inactive base fill strictly owned by Layer 1 keyboardTheme
      const blackGrad = ctx.createLinearGradient(0, kbY, 0, kbY + this.geo.blackH);
      blackGrad.addColorStop(0, `rgb(${Math.min(255, blackRgb.r + 18)}, ${Math.min(255, blackRgb.g + 22)}, ${Math.min(255, blackRgb.b + 36)})`);
      blackGrad.addColorStop(0.75, app.blackKeyColor);
      blackGrad.addColorStop(1, `rgb(${Math.min(255, blackRgb.r + 10)}, ${Math.min(255, blackRgb.g + 14)}, ${Math.min(255, blackRgb.b + 24)})`);

      const blackRadius = ww > 10 ? 2.5 : 1.4;
      const blackStrokeW = ww < 7 ? 0.75 : 1.0;
      const blackStroke = ELLYNIGHT_THEME.blackBorder;

      for (let i = 0; i < blackKeys.length; i++) {
        const k = blackKeys[i];
        drawRoundedRect(ctx, k.x, k.y, k.w, k.h, blackRadius);
        ctx.fillStyle = blackGrad;
        ctx.fill();
        ctx.lineWidth = blackStrokeW;
        ctx.strokeStyle = blackStroke;
        ctx.stroke();

        // Top glass bevel highlight
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fillRect(k.x + 1, k.y + 1, Math.max(1, k.w - 2), Math.max(1.5, k.h * 0.14));
      }

      ctx.restore();
    }

    _renderTopFeltBar(ctx) {
      const { kbX, kbY, kbW, kbH } = this.geo;
      const opacity = clamp(Number(this.appearance.keyboardOpacity), 0, 1);
      const isEllynight = this.getEffectiveEffectTheme() === "ellynight";
      const accentRgb = this._getTopAccentRgb();
      const feltTop = kbY - FELT_BAR_HEIGHT;

      ctx.save();

      // Dark 4px felt rail along the top boundary of the 88 keys
      if (opacity > 0.002) {
        ctx.globalAlpha = opacity;
        ctx.fillStyle = ELLYNIGHT_THEME.feltBar;
        ctx.fillRect(kbX, feltTop, kbW, FELT_BAR_HEIGHT);

        // Subtle 1px drop shadow cast onto key tops
        ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
        ctx.fillRect(kbX, kbY, kbW, 1);
      }

      // 1px theme accent line (~50% opacity at rest, slightly brighter on active notes/pedal)
      ctx.globalAlpha = 1.0;
      const activeBoost = this.pressedNotes.size > 0 || this.pedalGlow > 0.02
        ? Math.min(0.28, this.pedalGlow * 0.18 + (this.pressedNotes.size > 0 ? 0.12 : 0))
        : 0;
      const accentAlpha = (0.50 + activeBoost).toFixed(2);
      ctx.fillStyle = `rgba(${accentRgb}, ${accentAlpha})`;
      ctx.fillRect(kbX, feltTop, kbW, 1);

      // Split point subtle divider notch when in split mode
      if (opacity > 0.002 && !isEllynight && this.appearance.effectColorMode === "split") {
        const splitKey = this.geo.keys[this.splitMidi];
        if (splitKey) {
          const sx = splitKey.isBlack ? splitKey.cx : splitKey.x;
          ctx.globalAlpha = opacity;
          ctx.strokeStyle = "rgba(179, 136, 255, 0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx, feltTop);
          ctx.lineTo(sx, kbY + Math.min(12, kbH * 0.25));
          ctx.stroke();
        }
      }

      // Subtle bottom sustain pedal ambient bar
      if (this.pedalGlow > 0.02) {
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = `rgba(${accentRgb}, ${(this.pedalGlow * 0.55).toFixed(2)})`;
        ctx.fillRect(kbX, kbY + kbH + 1, kbW, 2);
      }

      ctx.restore();
    }

    _renderWaterfallLayer(ctx, now) {
      const { kbX, kbY, rollTopY, kbW, keys } = this.geo;
      const effRollH = Math.max(0, kbY - FELT_BAR_HEIGHT - rollTopY);
      if (effRollH < 8) return;
      const isEllynight = this.getEffectiveEffectTheme() === "ellynight";

      const wCtx = this.wfCtx;
      wCtx.save();
      wCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      wCtx.clearRect(0, 0, kbW, effRollH);

      const speed = this.scrollSpeedPxPerSec / 1000; // px per ms
      const widthRatio = clamp(Number(this.appearance.effectWidthRatio ?? 0.55), 0.20, 1.0);

      for (let i = 0; i < this.bars.length; i++) {
        const b = this.bars[i];
        const k = keys[b.midi];
        if (!k) continue;

        const barBottom = b.endAt === null ? effRollH : effRollH - (now - b.endAt) * speed;
        const barTop = effRollH - (now - b.startAt) * speed;
        if (barBottom <= 0 || barTop >= effRollH) continue;

        const drawTop = Math.max(-8, barTop);
        const drawBottom = Math.min(effRollH, barBottom);
        const drawH = Math.max(4, drawBottom - drawTop);

        const w = Math.max(2, k.w * widthRatio);
        const x = (k.cx - kbX) - w * 0.5;
        const effectiveHex = this._resolveEffectHexForMidi(b.midi, b.colorHex);
        const pal = this.derivePalette(effectiveHex);
        const velFactor = 0.55 + (b.velocity / 127) * 0.45;
        const barRadius = Math.min(5, w * 0.45);

        wCtx.save();
        if (isEllynight) {
          // Subtle legibility drop shadow so Royal Blue bars stand out over bright backgrounds
          wCtx.shadowColor = ELLYNIGHT_THEME.barShadow;
          wCtx.shadowBlur = 6;
          wCtx.shadowOffsetY = 1;
          wCtx.fillStyle = ELLYNIGHT_THEME.barBody;
          drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
          wCtx.fill();

          // Crisp 1px border (#DCE6FF)
          wCtx.shadowBlur = 0;
          wCtx.shadowOffsetY = 0;
          wCtx.lineWidth = 1;
          wCtx.strokeStyle = ELLYNIGHT_THEME.barBorder;
          drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
          wCtx.stroke();

          // Subtle luminous inner core stripe
          const coreW = Math.max(1, w * 0.34);
          wCtx.fillStyle = `rgba(238, 245, 255, ${(0.18 + velFactor * 0.16).toFixed(2)})`;
          drawRoundedRect(wCtx, x + (w - coreW) * 0.5, drawTop + 1.5, coreW, Math.max(2, drawH - 3), coreW * 0.5);
          wCtx.fill();
        } else {
          // Preserve vibrant pink/magenta bar appearance
          wCtx.shadowColor = `rgba(${pal.rgb}, 0.72)`;
          wCtx.shadowBlur = 10 + velFactor * 3;
          wCtx.fillStyle = `rgba(${pal.rgb}, 0.85)`;
          drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
          wCtx.fill();

          wCtx.shadowBlur = 0;
          wCtx.lineWidth = 1;
          wCtx.strokeStyle = pal.core;
          drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
          wCtx.stroke();

          const coreW = Math.max(1, w * 0.34);
          wCtx.fillStyle = `rgba(255, 255, 255, ${(0.18 + velFactor * 0.20).toFixed(2)})`;
          drawRoundedRect(wCtx, x + (w - coreW) * 0.5, drawTop + 1.5, coreW, Math.max(2, drawH - 3), coreW * 0.5);
          wCtx.fill();
        }
        wCtx.restore();
      }

      // Top 35% fade-out mask (prevents hard rectangular clipping at top edge)
      wCtx.globalCompositeOperation = "destination-in";
      const fadeGrad = wCtx.createLinearGradient(0, 0, 0, effRollH);
      fadeGrad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
      fadeGrad.addColorStop(0.35, "rgba(0, 0, 0, 1)");
      fadeGrad.addColorStop(1.0, "rgba(0, 0, 0, 1)");
      wCtx.fillStyle = fadeGrad;
      wCtx.fillRect(0, 0, kbW, effRollH);
      wCtx.globalCompositeOperation = "source-over";
      wCtx.restore();

      // Composite waterfall at FULL opacity (independent of keyboardOpacity)
      ctx.save();
      ctx.globalAlpha = 1.0;
      ctx.drawImage(this.wfCanvas, 0, 0, this.wfCanvas.width, this.wfCanvas.height, kbX, rollTopY, kbW, effRollH);
      ctx.restore();
    }

    _renderActiveWhiteKeys(ctx) {
      const { whiteKeys, keys } = this.geo;
      const isEllynight = this.getEffectiveEffectTheme() === "ellynight";
      const widthRatio = clamp(Number(this.appearance.effectWidthRatio ?? 0.55), 0.20, 1.0);
      const ww = whiteKeys[0] ? whiteKeys[0].w : 10;
      const keyGap = ww > 12 ? 1.0 : ww > 6 ? 0.6 : 0.35;
      const clipRadius = ww > 10 ? 2.5 : 1.5;

      ctx.save();
      ctx.globalAlpha = 1.0;

      // Stage 2: Pressed/sustained white keys clipped strictly to their own rect MINUS neighboring black keys
      for (let i = 0; i < whiteKeys.length; i++) {
        const k = whiteKeys[i];
        const held = this.pressedNotes.get(k.midi);
        const sust = (!held && this.appearance.showSustainEffect) ? this.sustainedNotes.get(k.midi) : null;
        if (!held && !sust) continue;

        const data = held || sust;
        const effectiveHex = this._resolveEffectHexForMidi(k.midi, data.colorHex);
        const pal = this.derivePalette(effectiveHex);

        const keyX = k.x + keyGap * 0.5;
        const keyW = Math.max(1, k.w - keyGap);
        const w = Math.max(2, keyW * widthRatio);
        const x = k.cx - w * 0.5;
        const radius = widthRatio >= 0.98 ? clipRadius : Math.min(4, w * 0.48);
        const velFactor = 0.55 + (data.velocity / 127) * 0.45;

        ctx.save();

        // Step A: Clip strictly to this white key's inner rounded rect
        drawRoundedRect(ctx, keyX, k.y + 1, keyW, k.h - 2, clipRadius);
        ctx.clip();

        // Step B: Punch out adjacent black key bounds so 0px of fill OR glow can bleed onto black keys
        const leftBk = keys[k.midi - 1];
        const rightBk = keys[k.midi + 1];
        if ((leftBk && leftBk.isBlack) || (rightBk && rightBk.isBlack)) {
          ctx.beginPath();
          ctx.rect(keyX - 2, k.y - 2, keyW + 4, k.h + 4);
          if (leftBk && leftBk.isBlack) {
            ctx.rect(leftBk.x - 0.5, leftBk.y - 1, leftBk.w + 1, leftBk.h + 1.5);
          }
          if (rightBk && rightBk.isBlack) {
            ctx.rect(rightBk.x - 0.5, rightBk.y - 1, rightBk.w + 1, rightBk.h + 1.5);
          }
          ctx.clip("evenodd");
        }

        ctx.shadowColor = isEllynight ? ELLYNIGHT_THEME.glowColor : `rgba(${pal.rgb}, 0.72)`;
        ctx.shadowBlur = held ? 10 + velFactor * 4 : 8;

        const grad = ctx.createLinearGradient(0, k.y + 1, 0, k.y + k.h - 1);
        if (isEllynight) {
          if (held) {
            grad.addColorStop(0, ELLYNIGHT_THEME.whitePressTop);
            grad.addColorStop(1, ELLYNIGHT_THEME.whitePressBottom);
          } else {
            grad.addColorStop(0, "rgba(220, 230, 255, 0.72)");
            grad.addColorStop(1, "rgba(110, 160, 255, 0.38)");
          }
        } else if (held) {
          grad.addColorStop(0, pal.core);
          grad.addColorStop(0.28, pal.glow);
          grad.addColorStop(1, pal.base);
        } else {
          grad.addColorStop(0, `rgba(${pal.rgb}, 0.72)`);
          grad.addColorStop(1, `rgba(${pal.rgb}, 0.38)`);
        }
        drawRoundedRect(ctx, x, k.y + 1, w, k.h - 2, radius);
        ctx.fillStyle = grad;
        ctx.fill();

        if (held) {
          if (widthRatio < 0.95) {
            ctx.shadowBlur = 0;
            const innerW = Math.max(1, w * 0.30);
            ctx.fillStyle = isEllynight
              ? `rgba(238, 245, 255, ${(0.20 + velFactor * 0.18).toFixed(2)})`
              : `rgba(255, 255, 255, ${(0.24 + velFactor * 0.22).toFixed(2)})`;
            drawRoundedRect(ctx, k.cx - innerW * 0.5, k.y + 2, innerW, Math.max(2, k.h - 4), innerW * 0.5);
            ctx.fill();
          }
          ctx.lineWidth = widthRatio >= 0.98 ? 1.0 : 0.9;
          ctx.strokeStyle = isEllynight ? ELLYNIGHT_THEME.whitePressTop : pal.core;
          drawRoundedRect(ctx, x, k.y + 1, w, k.h - 2, radius);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    _renderActiveBlackKeys(ctx) {
      const { blackKeys } = this.geo;
      const isEllynight = this.getEffectiveEffectTheme() === "ellynight";
      const widthRatio = clamp(Number(this.appearance.effectWidthRatio ?? 0.55), 0.20, 1.0);

      ctx.save();
      ctx.globalAlpha = 1.0;

      // Stage 4: Active black keys drawn strictly on top of all black key bases
      for (let i = 0; i < blackKeys.length; i++) {
        const k = blackKeys[i];
        const held = this.pressedNotes.get(k.midi);
        const sust = (!held && this.appearance.showSustainEffect) ? this.sustainedNotes.get(k.midi) : null;
        if (!held && !sust) continue;

        const data = held || sust;
        const effectiveHex = this._resolveEffectHexForMidi(k.midi, data.colorHex);
        const pal = this.derivePalette(effectiveHex);
        const w = Math.max(2, k.w * widthRatio);
        const x = k.cx - w * 0.5;
        const radius = widthRatio >= 0.98 ? 2.5 : Math.min(3, w * 0.45);
        const velFactor = 0.55 + (data.velocity / 127) * 0.45;

        ctx.save();
        ctx.shadowColor = isEllynight ? ELLYNIGHT_THEME.glowColor : `rgba(${pal.rgb}, 0.72)`;
        ctx.shadowBlur = held ? 10 + velFactor * 4 : 8;

        const grad = ctx.createLinearGradient(0, k.y, 0, k.y + k.h);
        if (isEllynight) {
          if (held) {
            grad.addColorStop(0, ELLYNIGHT_THEME.blackPressTop);
            grad.addColorStop(1, ELLYNIGHT_THEME.blackPressBottom);
          } else {
            grad.addColorStop(0, "rgba(238, 245, 255, 0.72)");
            grad.addColorStop(1, "rgba(59, 130, 246, 0.42)");
          }
        } else if (held) {
          grad.addColorStop(0, pal.base);
          grad.addColorStop(0.58, pal.glow);
          grad.addColorStop(1, pal.core);
        } else {
          grad.addColorStop(0, `rgba(${pal.rgb}, 0.46)`);
          grad.addColorStop(1, `rgba(${pal.rgb}, 0.76)`);
        }
        drawRoundedRect(ctx, x, k.y, w, k.h, radius);
        ctx.fillStyle = grad;
        ctx.fill();

        if (held) {
          if (widthRatio < 0.95) {
            ctx.shadowBlur = 0;
            const innerW = Math.max(1, w * 0.30);
            ctx.fillStyle = isEllynight
              ? `rgba(238, 245, 255, ${(0.22 + velFactor * 0.18).toFixed(2)})`
              : `rgba(255, 255, 255, ${(0.24 + velFactor * 0.22).toFixed(2)})`;
            drawRoundedRect(ctx, k.cx - innerW * 0.5, k.y + 2, innerW, Math.max(2, k.h - 4), innerW * 0.5);
            ctx.fill();
          }
          ctx.lineWidth = widthRatio >= 0.98 ? 1.0 : 0.9;
          ctx.strokeStyle = isEllynight ? ELLYNIGHT_THEME.blackPressTop : pal.core;
          drawRoundedRect(ctx, x, k.y, w, k.h, radius);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    _renderSparksLayer(ctx, now) {
      const { mode, cardX, cardY, cardW, cardH, kbX, kbY, kbW } = this.geo;
      const isEllynight = this.getEffectiveEffectTheme() === "ellynight";
      const sparkBottom = Math.max(0, kbY - FELT_BAR_HEIGHT);

      ctx.save();
      if (mode === "compact") {
        const radius = clamp(Math.round(Math.min(cardW, cardH) * 0.045), 10, 16);
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, radius);
        ctx.clip();
      }
      // Keep sparks strictly above the felt bar so additive halos never bleed onto black keys
      ctx.beginPath();
      ctx.rect(kbX - 24, 0, kbW + 48, sparkBottom);
      ctx.clip();

      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = "lighter";
      ctx.shadowBlur = 0;

      for (let i = 0; i < this.sparks.length; i++) {
        const s = this.sparks[i];
        const t = s.life / s.maxLife;
        const twinkle = 0.72 + 0.28 * Math.sin(now * 0.018 + s.phase);
        const alpha = Math.pow(1 - t, 1.35) * twinkle;
        if (alpha <= 0.02) continue;

        const effectiveHex = this._resolveEffectHexForMidi(s.midi ?? 60, s.colorHex);
        const pal = this.derivePalette(effectiveHex);
        const sz = s.size * (1 - t * 0.35);
        const haloR = sz * 2.1;

        // Luminous additive radial halo — NO dark stroke / NO dark shadow
        const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, haloR);
        if (isEllynight) {
          grad.addColorStop(0.0, `rgba(238, 245, 255, ${(alpha * 0.95).toFixed(3)})`);
          grad.addColorStop(0.38, `rgba(59, 130, 246, ${(alpha * 0.72).toFixed(3)})`);
          grad.addColorStop(1.0, "rgba(59, 130, 246, 0)");
        } else {
          grad.addColorStop(0.0, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
          grad.addColorStop(0.38, `rgba(${pal.sparkRgb}, ${(alpha * 0.72).toFixed(3)})`);
          grad.addColorStop(1.0, `rgba(${pal.sparkRgb}, 0)`);
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s.x, s.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous 4-point star sparkle core (fill ONLY, zero stroke)
        ctx.fillStyle = isEllynight
          ? `rgba(238, 245, 255, ${(alpha * 0.98).toFixed(3)})`
          : `rgba(255, 255, 255, ${(alpha * 0.98).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - sz * 1.9);
        ctx.lineTo(s.x + sz * 0.42, s.y - sz * 0.42);
        ctx.lineTo(s.x + sz * 1.9, s.y);
        ctx.lineTo(s.x + sz * 0.42, s.y + sz * 0.42);
        ctx.lineTo(s.x, s.y + sz * 1.9);
        ctx.lineTo(s.x - sz * 0.42, s.y + sz * 0.42);
        ctx.lineTo(s.x - sz * 1.9, s.y);
        ctx.lineTo(s.x - sz * 0.42, s.y - sz * 0.42);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  global.PianoRenderer = PianoRenderer;
})(window);
