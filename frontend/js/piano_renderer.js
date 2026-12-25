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
  const MAX_SPARKS = 240;

  // Silver-White × Royal Blue theme palette (keeps inactive key base fills from user config)
  const ROYAL_BLUE_HEX = "#3B82F6";
  const THEME_BORDERS = {
    frame: "#2A314A",
    topAccent: "rgba(59, 130, 246, 0.45)",
    whiteDivider: "#C8D0E4",
    blackBorder: "#3A4366",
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
        preset: "midnight_glass",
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
      const palette = {
        hex: key,
        rgb: `${r}, ${g}, ${b}`,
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

    getEffectColorForMidi(midi) {
      if (this.appearance.effectColorMode === "single") {
        return this.appearance.singleEffectColor || "#5B8CFF";
      }
      return midi < this.splitMidi
        ? this.appearance.leftHandColor || "#2F6BFF"
        : this.appearance.rightHandColor || "#B388FF";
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

      // Match offscreen waterfall canvas to roll area only when dimensions change
      const wfW = Math.max(1, Math.round(this.geo.kbW * this.dpr));
      const wfH = Math.max(1, Math.round(Math.max(1, this.geo.rollH) * this.dpr));
      if (wfW !== this._lastWfW || wfH !== this._lastWfH) {
        this.wfCanvas.width = wfW;
        this.wfCanvas.height = wfH;
        this._lastWfW = wfW;
        this._lastWfH = wfH;
      }

      // Scale scroll speed smoothly to roll height and user-configured effectSpeed multiplier
      const baseSpeed = this.geo.rollH > 0 ? Math.max(75, this.geo.rollH * 0.82) : 140;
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
      const count = 3 + Math.round((velocity / 127) * 5);
      for (let i = 0; i < count; i++) {
        if (this.sparks.length >= MAX_SPARKS) {
          this.sparks.shift();
        }
        const speedMult = clamp(Number(this.appearance.effectSpeed ?? 1.0), 0.25, 3.0);
        const sparkSpeedScale = Math.pow(speedMult, 0.7);
        const spread = (Math.random() - 0.5) * key.w * 0.9;
        const speed = (36 + Math.random() * 115 + (velocity / 127) * 40) * sparkSpeedScale;
        this.sparks.push({
          x: key.cx + spread,
          y: this.geo.kbY + 1,
          vx: (Math.random() - 0.5) * 42,
          vy: -speed,
          size: 1.5 + Math.random() * 2.8,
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
      // LAYER 1: Keyboard Base ONLY (keyboardOpacity applies strictly here)
      // ================================================================
      this._renderKeyboardBaseLayer(ctx);

      // ================================================================
      // LAYER 2: Waterfall Note Bars (globalAlpha = 1.0, top 35% fade out)
      // ================================================================
      if (this.appearance.showWaterfall && this.bars.length > 0) {
        this._renderWaterfallLayer(ctx, now);
      }

      // ================================================================
      // LAYER 3: Active Key Highlights & Starlight Sparks (always vivid)
      // ================================================================
      this._renderActiveHighlightsLayer(ctx, now);
      if (this.appearance.showSparks && this.sparks.length > 0) {
        this._renderSparksLayer(ctx, now);
      }

      ctx.restore();
    }

    _renderKeyboardBaseLayer(ctx) {
      const { mode, cardX, cardY, cardW, cardH, kbX, kbY, kbW, kbH, whiteKeys, blackKeys } = this.geo;
      const app = this.appearance;
      const opacity = clamp(Number(app.keyboardOpacity), 0, 1);
      if (opacity <= 0.002) return;

      const borderRgb = hexToRgb(app.keyBorderColor);
      const whiteRgb = hexToRgb(app.whiteKeyColor);
      const blackRgb = hexToRgb(app.blackKeyColor);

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
        ctx.strokeStyle = THEME_BORDERS.frame;
        ctx.stroke();

        // Thin top accent line above keyboard (1.5px)
        ctx.fillStyle = THEME_BORDERS.topAccent;
        ctx.fillRect(kbX, kbY - 1.5, kbW, 1.5);
      } else {
        // Full-bar Midnight Glass chassis behind the 88 keys
        const framePad = 5;
        drawRoundedRect(ctx, kbX - framePad, kbY - 4, kbW + framePad * 2, kbH + 9, 10);
        const frameGrad = ctx.createLinearGradient(0, kbY - 4, 0, kbY + kbH + 5);
        frameGrad.addColorStop(0, "rgba(10, 15, 34, 0.92)");
        frameGrad.addColorStop(1, "rgba(6, 9, 22, 0.96)");
        ctx.fillStyle = frameGrad;
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = THEME_BORDERS.frame;
        ctx.stroke();

        // Thin top accent line above keyboard (1.5px)
        ctx.fillStyle = THEME_BORDERS.topAccent;
        ctx.fillRect(kbX, kbY - 1.5, kbW, 1.5);
      }

      // White keys (52 keys, A0..C8) — inactive base fill preserved from user config
      const whiteGrad = ctx.createLinearGradient(0, kbY, 0, kbY + kbH);
      whiteGrad.addColorStop(0, `rgb(${Math.max(0, whiteRgb.r - 12)}, ${Math.max(0, whiteRgb.g - 12)}, ${Math.max(0, whiteRgb.b - 10)})`);
      whiteGrad.addColorStop(0.22, app.whiteKeyColor);
      whiteGrad.addColorStop(1, `rgb(${Math.min(255, whiteRgb.r + 16)}, ${Math.min(255, whiteRgb.g + 16)}, ${Math.min(255, whiteRgb.b + 20)})`);

      const ww = whiteKeys[0] ? whiteKeys[0].w : 10;
      const keyGap = ww > 12 ? 1.0 : ww > 6 ? 0.6 : 0.35;
      const keyRadius = ww > 10 ? 2.5 : 1.5;
      const borderStroke = app.preset === "custom" ? app.keyBorderColor : THEME_BORDERS.whiteDivider;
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

      // Subtle octave C labels (C1..C8) on white keys when there is room
      const labelFontSize = Math.max(8, Math.min(11, Math.floor(ww * 0.44)));
      if (labelFontSize >= 8 && ww >= 13 && kbH >= 48) {
        ctx.font = `600 ${labelFontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = app.preset === "silver_white" ? "rgba(74, 88, 128, 0.72)" : `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, 0.72)`;
        for (let i = 0; i < whiteKeys.length; i++) {
          const k = whiteKeys[i];
          if (k.pc === 0) {
            const octave = Math.floor(k.midi / 12) - 1;
            ctx.fillText(`C${octave}`, k.cx, k.y + k.h - 6);
          }
        }
      }

      // Black keys (36 keys) — inactive base fill preserved from user config
      const blackGrad = ctx.createLinearGradient(0, kbY, 0, kbY + this.geo.blackH);
      blackGrad.addColorStop(0, `rgb(${Math.min(255, blackRgb.r + 18)}, ${Math.min(255, blackRgb.g + 22)}, ${Math.min(255, blackRgb.b + 36)})`);
      blackGrad.addColorStop(0.75, app.blackKeyColor);
      blackGrad.addColorStop(1, `rgb(${Math.min(255, blackRgb.r + 10)}, ${Math.min(255, blackRgb.g + 14)}, ${Math.min(255, blackRgb.b + 24)})`);

      const blackRadius = ww > 10 ? 2.5 : 1.4;
      const blackStrokeW = ww < 7 ? 0.75 : 1.0;

      for (let i = 0; i < blackKeys.length; i++) {
        const k = blackKeys[i];
        drawRoundedRect(ctx, k.x, k.y, k.w, k.h, blackRadius);
        ctx.fillStyle = blackGrad;
        ctx.fill();
        ctx.lineWidth = blackStrokeW;
        ctx.strokeStyle = THEME_BORDERS.blackBorder;
        ctx.stroke();

        // Top glass bevel highlight
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fillRect(k.x + 1, k.y + 1, Math.max(1, k.w - 2), Math.max(1.5, k.h * 0.14));
      }

      // Split point subtle divider notch when in split mode
      if (this.appearance.effectColorMode === "split") {
        const splitKey = this.geo.keys[this.splitMidi];
        if (splitKey) {
          const sx = splitKey.isBlack ? splitKey.cx : splitKey.x;
          ctx.strokeStyle = "rgba(179, 136, 255, 0.48)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx, kbY - 4);
          ctx.lineTo(sx, kbY + Math.min(12, kbH * 0.25));
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    _renderWaterfallLayer(ctx, now) {
      const { kbX, rollTopY, rollH, kbW, keys } = this.geo;
      if (rollH < 8) return;
      const wCtx = this.wfCtx;
      wCtx.save();
      wCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      wCtx.clearRect(0, 0, kbW, rollH);

      const speed = this.scrollSpeedPxPerSec / 1000; // px per ms
      const widthRatio = clamp(Number(this.appearance.effectWidthRatio ?? 0.55), 0.20, 1.0);

      for (let i = 0; i < this.bars.length; i++) {
        const b = this.bars[i];
        const k = keys[b.midi];
        if (!k) continue;

        const barBottom = b.endAt === null ? rollH : rollH - (now - b.endAt) * speed;
        const barTop = rollH - (now - b.startAt) * speed;
        if (barBottom <= 0 || barTop >= rollH) continue;

        const drawTop = Math.max(-8, barTop);
        const drawBottom = Math.min(rollH, barBottom);
        const drawH = Math.max(4, drawBottom - drawTop);

        const w = Math.max(2, k.w * widthRatio);
        const x = (k.cx - kbX) - w * 0.5;
        const pal = this.derivePalette(b.colorHex);
        const isRoyalBlue = (b.colorHex || "").toUpperCase() === ROYAL_BLUE_HEX;
        const velFactor = 0.55 + (b.velocity / 127) * 0.45;
        const barRadius = Math.min(5, w * 0.45);

        // Restrained outer glow (10~13px) so overlapping chords stay legible
        wCtx.save();
        wCtx.shadowColor = isRoyalBlue ? "rgba(59, 130, 246, 0.72)" : `rgba(${pal.rgb}, 0.72)`;
        wCtx.shadowBlur = 10 + velFactor * 3;

        // Waterfall note bar body
        wCtx.fillStyle = isRoyalBlue ? "rgba(59, 130, 246, 0.85)" : `rgba(${pal.rgb}, 0.85)`;
        drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
        wCtx.fill();

        // Crisp 1px luminous border (#DCE6FF for Royal Blue)
        wCtx.shadowBlur = 0;
        wCtx.lineWidth = 1;
        wCtx.strokeStyle = isRoyalBlue ? "#DCE6FF" : pal.core;
        drawRoundedRect(wCtx, x, drawTop, w, drawH, barRadius);
        wCtx.stroke();

        // Subtle luminous inner core stripe
        const coreW = Math.max(1, w * 0.34);
        wCtx.fillStyle = isRoyalBlue
          ? `rgba(238, 245, 255, ${(0.18 + velFactor * 0.18).toFixed(2)})`
          : `rgba(255, 255, 255, ${(0.18 + velFactor * 0.20).toFixed(2)})`;
        drawRoundedRect(wCtx, x + (w - coreW) * 0.5, drawTop + 1.5, coreW, Math.max(2, drawH - 3), coreW * 0.5);
        wCtx.fill();
        wCtx.restore();
      }

      // Top 35% fade-out mask (prevents hard rectangular clipping at top edge)
      wCtx.globalCompositeOperation = "destination-in";
      const fadeGrad = wCtx.createLinearGradient(0, 0, 0, rollH);
      fadeGrad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
      fadeGrad.addColorStop(0.35, "rgba(0, 0, 0, 1)");
      fadeGrad.addColorStop(1.0, "rgba(0, 0, 0, 1)");
      wCtx.fillStyle = fadeGrad;
      wCtx.fillRect(0, 0, kbW, rollH);
      wCtx.globalCompositeOperation = "source-over";
      wCtx.restore();

      // Composite waterfall at FULL opacity (independent of keyboardOpacity)
      ctx.save();
      ctx.globalAlpha = 1.0;
      ctx.drawImage(this.wfCanvas, 0, 0, this.wfCanvas.width, this.wfCanvas.height, kbX, rollTopY, kbW, rollH);
      ctx.restore();
    }

    _renderActiveHighlightsLayer(ctx) {
      const { kbX, kbY, kbW, kbH, whiteKeys, blackKeys } = this.geo;

      ctx.save();
      ctx.globalAlpha = 1.0;

      // Subtle glowing rim along keyboard top edge during active notes
      if (this.pressedNotes.size > 0 || this.pedalGlow > 0.02) {
        const rimAlpha = Math.min(0.75, 0.25 + this.pedalGlow * 0.35 + (this.pressedNotes.size > 0 ? 0.12 : 0));
        const rimGrad = ctx.createLinearGradient(kbX, kbY - 1.5, kbX + kbW, kbY - 1.5);
        const lhHex = this.appearance.effectColorMode === "single"
          ? this.appearance.singleEffectColor
          : this.appearance.leftHandColor;
        const rhHex = this.appearance.effectColorMode === "single"
          ? this.appearance.singleEffectColor
          : this.appearance.rightHandColor;
        const lh = this.derivePalette(lhHex);
        const rh = this.derivePalette(rhHex);
        rimGrad.addColorStop(0, `rgba(${lh.rgb}, ${rimAlpha.toFixed(2)})`);
        rimGrad.addColorStop(1, `rgba(${rh.rgb}, ${rimAlpha.toFixed(2)})`);
        ctx.fillStyle = rimGrad;
        ctx.fillRect(kbX, kbY - 1.5, kbW, 1.5);
      }

      // Active white keys — physically pressed keys always shown; sustain glow shown only if showSustainEffect is ON
      const widthRatio = clamp(Number(this.appearance.effectWidthRatio ?? 0.55), 0.20, 1.0);
      const keyGap = whiteKeys[0] && whiteKeys[0].w > 10 ? 1.0 : 0.6;
      for (let i = 0; i < whiteKeys.length; i++) {
        const k = whiteKeys[i];
        const held = this.pressedNotes.get(k.midi);
        const sust = (!held && this.appearance.showSustainEffect) ? this.sustainedNotes.get(k.midi) : null;
        if (!held && !sust) continue;

        const data = held || sust;
        const pal = this.derivePalette(data.colorHex);
        const isRoyalBlue = (data.colorHex || "").toUpperCase() === ROYAL_BLUE_HEX;
        const fullW = Math.max(1, k.w - keyGap);
        const w = Math.max(2, fullW * widthRatio);
        const x = k.cx - w * 0.5;
        const radius = widthRatio >= 0.98 ? 2.5 : Math.min(4, w * 0.48);
        const velFactor = 0.55 + (data.velocity / 127) * 0.45;

        ctx.save();
        ctx.shadowColor = isRoyalBlue ? "rgba(59, 130, 246, 0.72)" : `rgba(${pal.rgb}, 0.72)`;
        ctx.shadowBlur = held ? 10 + velFactor * 4 : 8;

        const grad = ctx.createLinearGradient(0, k.y + 1, 0, k.y + k.h - 1);
        if (isRoyalBlue) {
          if (held) {
            grad.addColorStop(0, "#DCE6FF");
            grad.addColorStop(1, "#6EA0FF");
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
            ctx.fillStyle = isRoyalBlue
              ? `rgba(238, 245, 255, ${(0.20 + velFactor * 0.18).toFixed(2)})`
              : `rgba(255, 255, 255, ${(0.24 + velFactor * 0.22).toFixed(2)})`;
            drawRoundedRect(ctx, k.cx - innerW * 0.5, k.y + 2, innerW, Math.max(2, k.h - 4), innerW * 0.5);
            ctx.fill();
          }
          ctx.lineWidth = widthRatio >= 0.98 ? 1.0 : 0.9;
          ctx.strokeStyle = isRoyalBlue ? "#DCE6FF" : pal.core;
          drawRoundedRect(ctx, x, k.y + 1, w, k.h - 2, radius);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Active black keys drawn on top — sustain glow shown only if showSustainEffect is ON
      for (let i = 0; i < blackKeys.length; i++) {
        const k = blackKeys[i];
        const held = this.pressedNotes.get(k.midi);
        const sust = (!held && this.appearance.showSustainEffect) ? this.sustainedNotes.get(k.midi) : null;
        if (!held && !sust) continue;

        const data = held || sust;
        const pal = this.derivePalette(data.colorHex);
        const isRoyalBlue = (data.colorHex || "").toUpperCase() === ROYAL_BLUE_HEX;
        const w = Math.max(2, k.w * widthRatio);
        const x = k.cx - w * 0.5;
        const radius = widthRatio >= 0.98 ? 2.5 : Math.min(3, w * 0.45);
        const velFactor = 0.55 + (data.velocity / 127) * 0.45;

        ctx.save();
        ctx.shadowColor = isRoyalBlue ? "rgba(59, 130, 246, 0.72)" : `rgba(${pal.rgb}, 0.72)`;
        ctx.shadowBlur = held ? 10 + velFactor * 4 : 8;

        const grad = ctx.createLinearGradient(0, k.y, 0, k.y + k.h);
        if (isRoyalBlue) {
          if (held) {
            grad.addColorStop(0, "#EEF5FF");
            grad.addColorStop(1, "#3B82F6");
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
            ctx.fillStyle = isRoyalBlue
              ? `rgba(238, 245, 255, ${(0.22 + velFactor * 0.18).toFixed(2)})`
              : `rgba(255, 255, 255, ${(0.24 + velFactor * 0.22).toFixed(2)})`;
            drawRoundedRect(ctx, k.cx - innerW * 0.5, k.y + 2, innerW, Math.max(2, k.h - 4), innerW * 0.5);
            ctx.fill();
          }
          ctx.lineWidth = widthRatio >= 0.98 ? 1.0 : 0.9;
          ctx.strokeStyle = isRoyalBlue ? "#EEF5FF" : pal.core;
          drawRoundedRect(ctx, x, k.y, w, k.h, radius);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle bottom sustain pedal ambient bar (Royal Blue)
      if (this.pedalGlow > 0.02) {
        ctx.fillStyle = `rgba(59, 130, 246, ${(this.pedalGlow * 0.55).toFixed(2)})`;
        ctx.fillRect(kbX, kbY + kbH + 1, kbW, 2);
      }

      ctx.restore();
    }

    _renderSparksLayer(ctx, now) {
      const { mode, cardX, cardY, cardW, cardH } = this.geo;
      ctx.save();
      if (mode === "compact") {
        const radius = clamp(Math.round(Math.min(cardW, cardH) * 0.045), 10, 16);
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, radius);
        ctx.clip();
      }
      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = "lighter";

      for (let i = 0; i < this.sparks.length; i++) {
        const s = this.sparks[i];
        const t = s.life / s.maxLife;
        const twinkle = 0.7 + 0.3 * Math.sin(now * 0.018 + s.phase);
        const alpha = Math.pow(1 - t, 1.35) * twinkle;
        if (alpha <= 0.02) continue;

        const pal = this.derivePalette(s.colorHex);
        const isRoyalBlue = (s.colorHex || "").toUpperCase() === ROYAL_BLUE_HEX;
        const sz = s.size * (1 - t * 0.35);

        // Soft circular Royal Blue outer halo (restrained so overlapping chords never blow out)
        ctx.fillStyle = isRoyalBlue
          ? `rgba(59, 130, 246, ${(alpha * 0.48).toFixed(3)})`
          : `rgba(${pal.rgb}, ${(alpha * 0.48).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, sz * 2.0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 4-point star sparkle core (#EEF5FF for Royal Blue)
        ctx.fillStyle = isRoyalBlue
          ? `rgba(238, 245, 255, ${(alpha * 0.95).toFixed(3)})`
          : `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`;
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
