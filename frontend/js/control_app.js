(function () {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  // Layer 1 ONLY: keyboard base color & opacity presets (never touch effect colors)
  const KEYBOARD_PRESETS = {
    midnight_glass: {
      whiteKeyColor: "#161E3A",
      blackKeyColor: "#090D1D",
      keyBorderColor: "#475A99",
      keyboardOpacity: 0.85,
    },
    silver_white: {
      whiteKeyColor: "#D8E1F8",
      blackKeyColor: "#141A30",
      keyBorderColor: "#C8D0E4",
      keyboardOpacity: 0.90,
    },
    pure_dark: {
      whiteKeyColor: "#0D1020",
      blackKeyColor: "#04060E",
      keyBorderColor: "#2C3866",
      keyboardOpacity: 0.88,
    },
  };

  // Layer 2 ONLY: effect / waterfall / spark / top accent presets (never touch keyboard base colors)
  const EFFECT_PRESETS = {
    pink: {
      singleEffectColor: "#D85FCE",
      leftHandColor: "#EC4899",
      rightHandColor: "#D85FCE",
    },
    ellynight: {
      singleEffectColor: "#3B82F6",
      leftHandColor: "#6EA0FF",
      rightHandColor: "#3B82F6",
    },
  };

  function midiToName(midi) {
    const m = Math.max(21, Math.min(108, Math.round(Number(midi) || 60)));
    const octave = Math.floor(m / 12) - 1;
    return `${NOTE_NAMES[m % 12]}${octave} (${m})`;
  }

  // Elements
  const wsPill = document.getElementById("ws-pill");
  const wsStatusText = document.getElementById("ws-status-text");
  const midiPill = document.getElementById("midi-pill");
  const midiStatusText = document.getElementById("midi-status-text");
  const demoPill = document.getElementById("demo-pill");
  const btnDemo = document.getElementById("btn-demo");
  const btnPanic = document.getElementById("btn-panic");
  const btnReset = document.getElementById("btn-reset");
  const previewMeta = document.getElementById("preview-meta");
  const previewTitle = document.getElementById("preview-title");
  const previewWrap = document.getElementById("preview-wrap");
  const previewIframe = document.getElementById("preview-iframe");
  const previewStage = document.getElementById("preview-stage");
  const compactBox = document.getElementById("compact-box");
  const compactBoxLabel = document.getElementById("compact-box-label");
  const compactWfLine = document.getElementById("compact-wf-line");
  const chordHudBox = document.getElementById("chord-hud-box");
  const syncroomHudBox = document.getElementById("syncroom-hud-box");

  const MAX_SYNCROOM_MEMBERS = 8;
  const STANDARD_SESSIONS = [
    "Piano", "Vocal", "Drums", "E.Guitar", "A.Guitar", "E.Bass",
    "Synth", "Keyboard", "Strings", "Wind", "Percussion", "Etc",
  ];

  const layoutFullBtn = document.getElementById("layout-full-btn");
  const layoutCompactBtn = document.getElementById("layout-compact-btn");
  const compactControlsBlock = document.getElementById("compact-controls-block");
  const btnCopyFitUrl = document.getElementById("btn-copy-fit-url");
  const fitUrlText = document.getElementById("fit-url-text");
  const snapBtns = Array.from(document.querySelectorAll(".snap-btn"));
  const compactXSlider = document.getElementById("compact-x-slider");
  const compactXValue = document.getElementById("compact-x-value");
  const compactYSlider = document.getElementById("compact-y-slider");
  const compactYValue = document.getElementById("compact-y-value");
  const compactWSlider = document.getElementById("compact-w-slider");
  const compactWValue = document.getElementById("compact-w-value");
  const compactHSlider = document.getElementById("compact-h-slider");
  const compactHValue = document.getElementById("compact-h-value");
  const compactWfSlider = document.getElementById("compact-wf-slider");
  const compactWfValue = document.getElementById("compact-wf-value");

  const portSelect = document.getElementById("midi-port-select");
  const btnRefreshPorts = document.getElementById("btn-refresh-ports");
  const portHint = document.getElementById("port-hint");

  const delaySlider = document.getElementById("delay-slider");
  const delayValue = document.getElementById("delay-value");
  const delayMinus = document.getElementById("delay-minus");
  const delayPlus = document.getElementById("delay-plus");

  const splitSlider = document.getElementById("split-slider");
  const splitValue = document.getElementById("split-value");

  const presetBtns = Array.from(document.querySelectorAll(".preset-btn"));
  const opacitySlider = document.getElementById("opacity-slider");
  const opacityValue = document.getElementById("opacity-value");

  const whiteKeyColor = document.getElementById("white-key-color");
  const whiteKeyHex = document.getElementById("white-key-hex");
  const blackKeyColor = document.getElementById("black-key-color");
  const blackKeyHex = document.getElementById("black-key-hex");
  const borderKeyColor = document.getElementById("border-key-color");
  const borderKeyHex = document.getElementById("border-key-hex");

  const themePinkBtn = document.getElementById("theme-pink-btn");
  const themeEllynightBtn = document.getElementById("theme-ellynight-btn");
  const btnCopyThemePink = document.getElementById("btn-copy-theme-pink");
  const btnCopyThemeEllynight = document.getElementById("btn-copy-theme-ellynight");

  const modeSplitBtn = document.getElementById("mode-split");
  const modeSingleBtn = document.getElementById("mode-single");
  const splitColorsBlock = document.getElementById("split-colors-block");
  const singleColorBlock = document.getElementById("single-color-block");
  const btnOddEye = document.getElementById("btn-odd-eye");
  const lhColor = document.getElementById("lh-color");
  const lhHex = document.getElementById("lh-hex");
  const rhColor = document.getElementById("rh-color");
  const rhHex = document.getElementById("rh-hex");
  const singleColor = document.getElementById("single-color");
  const singleHex = document.getElementById("single-hex");
  const effectWidthSlider = document.getElementById("effect-width-slider");
  const effectWidthValue = document.getElementById("effect-width-value");
  const effectSpeedSlider = document.getElementById("effect-speed-slider");
  const effectSpeedValue = document.getElementById("effect-speed-value");

  const toggleWaterfall = document.getElementById("toggle-waterfall");
  const toggleSparks = document.getElementById("toggle-sparks");
  const toggleSustainEffect = document.getElementById("toggle-sustain-effect");

  const toggleChord = document.getElementById("toggle-chord");
  const minNotes3Btn = document.getElementById("min-notes-3");
  const minNotes2Btn = document.getElementById("min-notes-2");
  const debounceSlider = document.getElementById("debounce-slider");
  const debounceValue = document.getElementById("debounce-value");
  const chordPosAutoBtn = document.getElementById("chord-pos-auto");
  const chordPosCustomBtn = document.getElementById("chord-pos-custom");
  const chordCustomPosBlock = document.getElementById("chord-custom-pos-block");
  const chordXSlider = document.getElementById("chord-x-slider");
  const chordXValue = document.getElementById("chord-x-value");
  const chordYSlider = document.getElementById("chord-y-slider");
  const chordYValue = document.getElementById("chord-y-value");

  // SYNCROOM elements
  const toggleSrEnabled = document.getElementById("toggle-sr-enabled");
  const toggleSrHideSelf = document.getElementById("toggle-sr-hide-self");
  const srOrientVerticalBtn = document.getElementById("sr-orient-vertical");
  const srOrientHorizontalBtn = document.getElementById("sr-orient-horizontal");
  const srXSlider = document.getElementById("sr-x-slider");
  const srXValue = document.getElementById("sr-x-value");
  const srYSlider = document.getElementById("sr-y-slider");
  const srYValue = document.getElementById("sr-y-value");
  const srScaleSlider = document.getElementById("sr-scale-slider");
  const srScaleValue = document.getElementById("sr-scale-value");
  const srKeywordInput = document.getElementById("sr-keyword-input");
  const srWatchSelect = document.getElementById("sr-watch-select");
  const srScanCountSelect = document.getElementById("sr-scan-count-select");
  const btnSrCapture = document.getElementById("btn-sr-capture");
  const btnSrScan = document.getElementById("btn-sr-scan");
  const srScanStatus = document.getElementById("sr-scan-status");
  const roiPanel = document.getElementById("roi-calibration-panel");
  const roiCanvas = document.getElementById("roi-canvas");
  const roiCtx = roiCanvas.getContext("2d");
  const btnRoiSave = document.getElementById("btn-roi-save");
  const btnRoiClose = document.getElementById("btn-roi-close");
  const roiXInput = document.getElementById("roi-x-input");
  const roiYInput = document.getElementById("roi-y-input");
  const roiWInput = document.getElementById("roi-w-input");
  const roiHInput = document.getElementById("roi-h-input");
  const roiRInput = document.getElementById("roi-r-input");
  const syncroomSlotsGrid = document.getElementById("syncroom-slots-grid");
  const btnSrClearAll = document.getElementById("btn-sr-clear-all");
  const srPresetNameInput = document.getElementById("sr-preset-name");
  const btnSrPresetSave = document.getElementById("btn-sr-preset-save");
  const srPresetsList = document.getElementById("sr-presets-list");

  let selectedSlotId = 1;
  let roiImage = null;
  let roiOrigW = 0;
  let roiOrigH = 0;
  let roiScale = 1;
  let roiDragging = false;
  let roiDragStart = null;
  let srSlotsSignature = "";
  let srPresets = {};

  let config = null;
  let midiStatus = null;
  let ws = null;
  let reconnectDelay = 500;
  let patchTimer = null;
  let pendingPatch = {};
  let activeDrag = null;
  let knownAssetVersion = null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function round4(v) {
    return Math.round(v * 10000) / 10000;
  }

  function scalePreview() {
    const w = previewWrap.clientWidth;
    if (!w) return;
    const scale = w / 1920;
    previewIframe.style.transform = `scale(${scale})`;
  }
  if (window.ResizeObserver) {
    new ResizeObserver(scalePreview).observe(previewWrap);
  }
  window.addEventListener("resize", scalePreview);
  scalePreview();

  function deepMerge(target, patch) {
    for (const key of Object.keys(patch)) {
      const val = patch[key];
      if (val && typeof val === "object" && !Array.isArray(val)) {
        if (!target[key] || typeof target[key] !== "object") target[key] = {};
        deepMerge(target[key], val);
      } else {
        target[key] = val;
      }
    }
    return target;
  }

  function sendPatchNow(patch) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "update_config", payload: patch }));
    } else {
      fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }
  }

  function queuePatch(patch, immediate = false) {
    if (immediate) {
      if (patchTimer) {
        clearTimeout(patchTimer);
        patchTimer = null;
      }
      const merged = deepMerge(pendingPatch, patch);
      pendingPatch = {};
      sendPatchNow(merged);
      return;
    }
    deepMerge(pendingPatch, patch);
    if (!patchTimer) {
      patchTimer = setTimeout(() => {
        patchTimer = null;
        const toSend = pendingPatch;
        pendingPatch = {};
        sendPatchNow(toSend);
      }, 45);
    }
  }

  function sendWsOrPost(wsType, postUrl) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: wsType }));
    } else {
      fetch(postUrl, { method: "POST" }).catch(() => {});
    }
  }

  function renderPorts() {
    const targetPort = (config && config.midi && config.midi.portName) || "Ellynight_MIDI_Out";
    const available = (midiStatus && Array.isArray(midiStatus.availablePorts)) ? midiStatus.availablePorts : [];
    const options = new Set([targetPort, ...available]);

    portSelect.innerHTML = "";
    for (const port of options) {
      const opt = document.createElement("option");
      opt.value = port;
      const isPresent = available.includes(port);
      opt.textContent = isPresent ? port : `${port} (대기 중)`;
      if (port === targetPort) opt.selected = true;
      portSelect.appendChild(opt);
    }
  }

  function renderMidiStatus() {
    if (!midiStatus) return;
    if (midiStatus.connected) {
      midiPill.className = "pill ok";
      midiStatusText.textContent = `MIDI 연결: ${midiStatus.connectedPort}`;
      portHint.textContent = `정상 수신 중 (${midiStatus.connectedPort})`;
    } else {
      midiPill.className = "pill warn";
      midiStatusText.textContent = `MIDI 대기 (${midiStatus.targetPort})`;
      portHint.innerHTML = midiStatus.availablePorts.length === 0
        ? "감지된 loopMIDI 포트가 없습니다. 가상 데모로 바로 테스트할 수 있습니다."
        : `대상 포트 <code>${midiStatus.targetPort}</code> 대기 중 — 목록에서 선택하거나 포트를 확인하세요.`;
    }

    const demoOn = Boolean(midiStatus.demoActive);
    demoPill.classList.toggle("hidden-block", !demoOn);
    demoPill.classList.toggle("demo", demoOn);
    btnDemo.textContent = demoOn ? "가상 데모 정지" : "가상 데모 시작";
    btnDemo.classList.toggle("active", demoOn);

    renderPorts();
  }

  function updatePreviewMeta() {
    if (!config) return;
    const { midi, appearance, layout } = config;
    const modeLabel = layout && layout.mode === "compact" ? "Compact" : "Full";
    previewMeta.textContent = `${modeLabel} · 88건반 (A0~C8) · Sync ${midi.delayMs}ms · 투명도 ${Math.round(appearance.keyboardOpacity * 100)}%`;
  }

  function renderCompactUI() {
    if (!config || !config.layout) return;
    const isCompact = config.layout.mode === "compact";
    const c = config.layout.compact || { x: 0.04, y: 0.62, width: 0.56, height: 0.34, waterfallRatio: 0.65 };

    layoutFullBtn.classList.toggle("active", !isCompact);
    layoutCompactBtn.classList.toggle("active", isCompact);
    compactControlsBlock.classList.toggle("hidden-block", !isCompact);
    compactBox.classList.toggle("hidden-block", !isCompact);

    previewTitle.innerHTML = isCompact
      ? "실시간 16:9 프리뷰 (드래그·모서리 리사이즈 가능 · <code>/overlay</code>)"
      : "실시간 16:9 오버레이 프리뷰 (<code>/overlay</code> · 1920×1080 투명 배경)";

    const maxX = Math.max(0, 1 - c.width);
    const maxY = Math.max(0, 1 - c.height);
    const cx = clamp(Number(c.x), 0, maxX);
    const cy = clamp(Number(c.y), 0, maxY);
    const cw = clamp(Number(c.width), 0.20, 1.0);
    const ch = clamp(Number(c.height), 0.10, 1.0);
    const wf = clamp(Number(c.waterfallRatio), 0.0, 0.85);

    compactBox.style.left = `${(cx * 100).toFixed(2)}%`;
    compactBox.style.top = `${(cy * 100).toFixed(2)}%`;
    compactBox.style.width = `${(cw * 100).toFixed(2)}%`;
    compactBox.style.height = `${(ch * 100).toFixed(2)}%`;
    compactBoxLabel.textContent = `x:${Math.round(cx * 100)}% y:${Math.round(cy * 100)}% · ${Math.round(cw * 100)}%×${Math.round(ch * 100)}%`;

    compactWfLine.style.top = `${(wf * 100).toFixed(1)}%`;
    compactWfLine.classList.toggle("hidden-block", wf <= 0.02);

    compactXSlider.max = String(Math.round(maxX * 100));
    compactYSlider.max = String(Math.round(maxY * 100));
    compactXSlider.value = String(Math.round(cx * 100));
    compactYSlider.value = String(Math.round(cy * 100));
    compactWSlider.value = String(Math.round(cw * 100));
    compactHSlider.value = String(Math.round(ch * 100));
    compactWfSlider.value = String(Math.round(wf * 100));

    compactXValue.textContent = `${Math.round(cx * 100)}%`;
    compactYValue.textContent = `${Math.round(cy * 100)}%`;
    compactWValue.textContent = `${Math.round(cw * 100)}%`;
    compactHValue.textContent = `${Math.round(ch * 100)}%`;
    compactWfValue.textContent = `${Math.round(wf * 100)}%`;
  }

  function renderChordPositionUI() {
    if (!config || !config.chordHud) return;
    const ch = config.chordHud;
    const isCustom = ch.positionMode === "custom";
    chordPosAutoBtn.classList.toggle("active", !isCustom);
    chordPosCustomBtn.classList.toggle("active", isCustom);
    chordCustomPosBlock.classList.toggle("hidden-block", !isCustom);
    chordHudBox.classList.toggle("hidden-block", !(ch.enabled && isCustom));

    const cx = clamp(Number(ch.customX ?? 0.04), 0, 1);
    const cy = clamp(Number(ch.customY ?? 0.50), 0, 1);
    chordXSlider.value = String(Math.round(cx * 100));
    chordYSlider.value = String(Math.round(cy * 100));
    chordXValue.textContent = `${Math.round(cx * 100)}%`;
    chordYValue.textContent = `${Math.round(cy * 100)}%`;
    chordHudBox.style.left = `${(cx * 100).toFixed(2)}%`;
    chordHudBox.style.top = `${(cy * 100).toFixed(2)}%`;
  }

  function renderConfig() {
    if (!config) return;
    const { midi, appearance, chordHud } = config;

    // MIDI & Sync
    delaySlider.value = String(midi.delayMs);
    delayValue.textContent = `${midi.delayMs} ms`;
    splitSlider.value = String(midi.splitMidi);
    splitValue.textContent = midiToName(midi.splitMidi);
    updatePreviewMeta();

    // Layer 1: Keyboard base presets & opacity
    const activeKbTheme = appearance.keyboardTheme || appearance.preset || "midnight_glass";
    for (const btn of presetBtns) {
      btn.classList.toggle("active", btn.dataset.keyboardTheme === activeKbTheme);
    }
    const opPct = Math.round(appearance.keyboardOpacity * 100);
    opacitySlider.value = String(opPct);
    opacityValue.textContent = `${opPct}%`;

    // Base colors
    whiteKeyColor.value = appearance.whiteKeyColor;
    whiteKeyHex.textContent = appearance.whiteKeyColor.toUpperCase();
    blackKeyColor.value = appearance.blackKeyColor;
    blackKeyHex.textContent = appearance.blackKeyColor.toUpperCase();
    borderKeyColor.value = appearance.keyBorderColor;
    borderKeyHex.textContent = appearance.keyBorderColor.toUpperCase();

    // Layer 2: Effect preset switcher (pink / ellynight / custom)
    const activeEffectTheme = appearance.effectTheme || appearance.colorTheme || "pink";
    if (themePinkBtn) themePinkBtn.classList.toggle("active", activeEffectTheme === "pink");
    if (themeEllynightBtn) themeEllynightBtn.classList.toggle("active", activeEffectTheme === "ellynight");

    // Effect colors
    const isSplit = appearance.effectColorMode !== "single";
    modeSplitBtn.classList.toggle("active", isSplit);
    modeSingleBtn.classList.toggle("active", !isSplit);
    splitColorsBlock.classList.toggle("hidden-block", !isSplit);
    singleColorBlock.classList.toggle("hidden-block", isSplit);

    lhColor.value = appearance.leftHandColor;
    lhHex.textContent = appearance.leftHandColor.toUpperCase();
    rhColor.value = appearance.rightHandColor;
    rhHex.textContent = appearance.rightHandColor.toUpperCase();
    singleColor.value = appearance.singleEffectColor;
    singleHex.textContent = appearance.singleEffectColor.toUpperCase();

    const widthPct = Math.round(clamp(Number(appearance.effectWidthRatio ?? 0.55), 0.20, 1.0) * 100);
    effectWidthSlider.value = String(widthPct);
    effectWidthValue.textContent = `${widthPct}%`;

    const speedVal = clamp(Number(appearance.effectSpeed ?? 1.0), 0.25, 3.0);
    effectSpeedSlider.value = String(Math.round(speedVal * 100));
    effectSpeedValue.textContent = `${speedVal.toFixed(2)}×`;

    toggleWaterfall.checked = Boolean(appearance.showWaterfall);
    toggleSparks.checked = Boolean(appearance.showSparks);
    toggleSustainEffect.checked = Boolean(appearance.showSustainEffect);

    // Chord HUD
    toggleChord.checked = Boolean(chordHud.enabled);
    minNotes3Btn.classList.toggle("active", chordHud.minNotes !== 2);
    minNotes2Btn.classList.toggle("active", chordHud.minNotes === 2);
    debounceSlider.value = String(chordHud.debounceMs);
    debounceValue.textContent = `${chordHud.debounceMs} ms`;

    if (!activeDrag) {
      renderCompactUI();
      renderChordPositionUI();
      renderSyncroomUI();
    }
    renderPorts();
  }

  // Event bindings
  btnDemo.addEventListener("click", () => {
    sendWsOrPost("demo_toggle", "/api/demo/toggle");
  });

  btnPanic.addEventListener("click", () => {
    sendWsOrPost("midi_panic", "/api/midi/panic");
  });

  btnReset.addEventListener("click", () => {
    fetch("/api/config/reset", { method: "POST" }).catch(() => {});
  });

  btnRefreshPorts.addEventListener("click", () => {
    sendWsOrPost("refresh_ports", "/api/midi/ports");
  });

  portSelect.addEventListener("change", () => {
    queuePatch({ midi: { portName: portSelect.value } }, true);
  });

  function setDelayLocal(val, immediate = false) {
    const clamped = Math.max(0, Math.min(300, Math.round(val)));
    delaySlider.value = String(clamped);
    delayValue.textContent = `${clamped} ms`;
    if (config) {
      config.midi.delayMs = clamped;
      updatePreviewMeta();
    }
    queuePatch({ midi: { delayMs: clamped } }, immediate);
  }

  delaySlider.addEventListener("input", () => setDelayLocal(Number(delaySlider.value)));
  delayMinus.addEventListener("click", () => setDelayLocal(Number(delaySlider.value) - 5, true));
  delayPlus.addEventListener("click", () => setDelayLocal(Number(delaySlider.value) + 5, true));

  splitSlider.addEventListener("input", () => {
    const v = Number(splitSlider.value);
    splitValue.textContent = midiToName(v);
    queuePatch({ midi: { splitMidi: v } });
  });

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => {
      const name = btn.dataset.keyboardTheme;
      const p = KEYBOARD_PRESETS[name];
      if (!p) return;
      const kbPatch = { keyboardTheme: name, ...p };
      if (config && config.appearance) {
        Object.assign(config.appearance, kbPatch);
        renderConfig();
      }
      // Strictly Layer 1 ONLY — never overwrite effectTheme or effect colors
      queuePatch({ appearance: kbPatch }, true);
    });
  }

  opacitySlider.addEventListener("input", () => {
    const pct = Number(opacitySlider.value);
    opacityValue.textContent = `${pct}%`;
    const op = Math.round((pct / 100) * 100) / 100;
    if (config) {
      config.appearance.keyboardOpacity = op;
      updatePreviewMeta();
    }
    queuePatch({ appearance: { keyboardOpacity: op } });
  });

  function bindColor(inputEl, hexEl, key, customKeyField = "") {
    inputEl.addEventListener("input", () => {
      const hex = inputEl.value.toUpperCase();
      hexEl.textContent = hex;
      const appearancePatch = { [key]: hex };
      if (customKeyField) appearancePatch[customKeyField] = "custom";
      if (config && config.appearance) {
        Object.assign(config.appearance, appearancePatch);
        renderConfig();
      }
      queuePatch({ appearance: appearancePatch });
    });
  }

  bindColor(whiteKeyColor, whiteKeyHex, "whiteKeyColor", "keyboardTheme");
  bindColor(blackKeyColor, blackKeyHex, "blackKeyColor", "keyboardTheme");
  bindColor(borderKeyColor, borderKeyHex, "keyBorderColor", "keyboardTheme");
  bindColor(lhColor, lhHex, "leftHandColor", "effectTheme");
  bindColor(rhColor, rhHex, "rightHandColor", "effectTheme");
  bindColor(singleColor, singleHex, "singleEffectColor", "effectTheme");

  function setEffectTheme(theme) {
    const next = theme === "ellynight" ? "ellynight" : "pink";
    const fx = EFFECT_PRESETS[next];
    const fxPatch = { effectTheme: next, ...fx };
    if (config && config.appearance) {
      Object.assign(config.appearance, fxPatch);
      renderConfig();
    }
    try { localStorage.setItem("midi_overlay_effect_theme", next); } catch (_err) {}
    // Strictly Layer 2 ONLY — sync effect color pickers & never touch keyboardTheme or base colors
    queuePatch({ appearance: fxPatch }, true);
  }

  function bindCopyUrlBtn(btn, pathStr) {
    if (!btn) return;
    btn.addEventListener("click", () => {
      const fullUrl = `${location.origin}${pathStr}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fullUrl).catch(() => {});
      }
      const prev = btn.textContent;
      btn.textContent = "복사됨!";
      setTimeout(() => { btn.textContent = prev; }, 1200);
    });
  }

  if (themePinkBtn) themePinkBtn.addEventListener("click", () => setEffectTheme("pink"));
  if (themeEllynightBtn) themeEllynightBtn.addEventListener("click", () => setEffectTheme("ellynight"));
  bindCopyUrlBtn(btnCopyThemePink, "/overlay?theme=pink");
  bindCopyUrlBtn(btnCopyThemeEllynight, "/overlay?theme=ellynight");

  modeSplitBtn.addEventListener("click", () => {
    queuePatch({ appearance: { effectColorMode: "split" } }, true);
  });
  modeSingleBtn.addEventListener("click", () => {
    queuePatch({ appearance: { effectColorMode: "single" } }, true);
  });
  btnOddEye.addEventListener("click", () => {
    const patch = {
      effectTheme: "custom",
      effectColorMode: "split",
      leftHandColor: "#2F6BFF",
      rightHandColor: "#B388FF",
    };
    if (config && config.appearance) {
      Object.assign(config.appearance, patch);
      renderConfig();
    }
    queuePatch({ appearance: patch }, true);
  });

  effectWidthSlider.addEventListener("input", () => {
    const pct = Number(effectWidthSlider.value);
    const ratio = round4(clamp(pct / 100, 0.20, 1.0));
    effectWidthValue.textContent = `${pct}%`;
    if (config && config.appearance) {
      config.appearance.effectWidthRatio = ratio;
    }
    queuePatch({ appearance: { effectWidthRatio: ratio } });
  });
  effectWidthSlider.addEventListener("change", () => {
    const pct = Number(effectWidthSlider.value);
    const ratio = round4(clamp(pct / 100, 0.20, 1.0));
    effectWidthValue.textContent = `${pct}%`;
    queuePatch({ appearance: { effectWidthRatio: ratio } }, true);
  });

  effectSpeedSlider.addEventListener("input", () => {
    const speed = round4(clamp(Number(effectSpeedSlider.value) / 100, 0.25, 3.0));
    effectSpeedValue.textContent = `${speed.toFixed(2)}×`;
    if (config && config.appearance) {
      config.appearance.effectSpeed = speed;
    }
    queuePatch({ appearance: { effectSpeed: speed } });
  });
  effectSpeedSlider.addEventListener("change", () => {
    const speed = round4(clamp(Number(effectSpeedSlider.value) / 100, 0.25, 3.0));
    effectSpeedValue.textContent = `${speed.toFixed(2)}×`;
    queuePatch({ appearance: { effectSpeed: speed } }, true);
  });

  toggleWaterfall.addEventListener("change", () => {
    queuePatch({ appearance: { showWaterfall: toggleWaterfall.checked } }, true);
  });
  toggleSparks.addEventListener("change", () => {
    queuePatch({ appearance: { showSparks: toggleSparks.checked } }, true);
  });
  toggleSustainEffect.addEventListener("change", () => {
    queuePatch({ appearance: { showSustainEffect: toggleSustainEffect.checked } }, true);
  });

  toggleChord.addEventListener("change", () => {
    queuePatch({ chordHud: { enabled: toggleChord.checked } }, true);
  });
  minNotes3Btn.addEventListener("click", () => {
    queuePatch({ chordHud: { minNotes: 3 } }, true);
  });
  minNotes2Btn.addEventListener("click", () => {
    queuePatch({ chordHud: { minNotes: 2 } }, true);
  });
  debounceSlider.addEventListener("input", () => {
    const ms = Number(debounceSlider.value);
    debounceValue.textContent = `${ms} ms`;
    queuePatch({ chordHud: { debounceMs: ms } });
  });

  // Layout mode & Compact Card controls
  layoutFullBtn.addEventListener("click", () => {
    if (config) config.layout.mode = "full";
    renderCompactUI();
    updatePreviewMeta();
    queuePatch({ layout: { mode: "full" } }, true);
  });

  layoutCompactBtn.addEventListener("click", () => {
    if (config) config.layout.mode = "compact";
    renderCompactUI();
    updatePreviewMeta();
    queuePatch({ layout: { mode: "compact" } }, true);
  });

  btnCopyFitUrl.addEventListener("click", () => {
    const fullUrl = `${location.origin}/overlay?mode=compact&fit=1`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fullUrl).catch(() => {});
    }
    const prev = btnCopyFitUrl.textContent;
    btnCopyFitUrl.textContent = "복사됨!";
    setTimeout(() => { btnCopyFitUrl.textContent = prev; }, 1200);
  });

  function applyCompactPatch(patch, immediate = false) {
    if (!config) return;
    const c = { ...config.layout.compact, ...patch };
    c.width = round4(clamp(Number(c.width), 0.20, 1.0));
    c.height = round4(clamp(Number(c.height), 0.10, 1.0));
    c.x = round4(clamp(Number(c.x), 0.0, 1.0 - c.width));
    c.y = round4(clamp(Number(c.y), 0.0, 1.0 - c.height));
    c.waterfallRatio = round4(clamp(Number(c.waterfallRatio), 0.0, 0.85));
    config.layout.compact = c;
    renderCompactUI();
    queuePatch({ layout: { compact: c } }, immediate);
  }

  for (const btn of snapBtns) {
    btn.addEventListener("click", () => {
      if (!config) return;
      const w = clamp(Number(config.layout.compact.width), 0.20, 1.0);
      const h = clamp(Number(config.layout.compact.height), 0.10, 1.0);
      const padX = 0.03;
      const padY = 0.04;
      let x = padX;
      let y = Math.max(0, 1 - h - padY);
      const key = btn.dataset.snap;
      if (key === "br") { x = Math.max(0, 1 - w - padX); y = Math.max(0, 1 - h - padY); }
      else if (key === "tl") { x = padX; y = padY; }
      else if (key === "tr") { x = Math.max(0, 1 - w - padX); y = padY; }
      else if (key === "bc") { x = Math.max(0, (1 - w) * 0.5); y = Math.max(0, 1 - h - padY); }
      applyCompactPatch({ x, y }, true);
    });
  }

  compactXSlider.addEventListener("input", () => applyCompactPatch({ x: Number(compactXSlider.value) / 100 }));
  compactYSlider.addEventListener("input", () => applyCompactPatch({ y: Number(compactYSlider.value) / 100 }));
  compactWSlider.addEventListener("input", () => applyCompactPatch({ width: Number(compactWSlider.value) / 100 }));
  compactHSlider.addEventListener("input", () => applyCompactPatch({ height: Number(compactHSlider.value) / 100 }));
  compactWfSlider.addEventListener("input", () => applyCompactPatch({ waterfallRatio: Number(compactWfSlider.value) / 100 }));

  // Chord HUD position mode
  chordPosAutoBtn.addEventListener("click", () => {
    if (config) config.chordHud.positionMode = "auto";
    renderChordPositionUI();
    queuePatch({ chordHud: { positionMode: "auto" } }, true);
  });
  chordPosCustomBtn.addEventListener("click", () => {
    if (config) config.chordHud.positionMode = "custom";
    renderChordPositionUI();
    queuePatch({ chordHud: { positionMode: "custom" } }, true);
  });
  chordXSlider.addEventListener("input", () => {
    const x = round4(clamp(Number(chordXSlider.value) / 100, 0, 1));
    if (config) config.chordHud.customX = x;
    renderChordPositionUI();
    queuePatch({ chordHud: { customX: x } });
  });
  chordYSlider.addEventListener("input", () => {
    const y = round4(clamp(Number(chordYSlider.value) / 100, 0, 1));
    if (config) config.chordHud.customY = y;
    renderChordPositionUI();
    queuePatch({ chordHud: { customY: y } });
  });

  // Interactive 16:9 drag & corner resize (Pointer Events)
  function startStageDrag(kind, corner, e) {
    if (!config) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = previewStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const targetEl = e.currentTarget;
    if (targetEl.setPointerCapture) {
      try { targetEl.setPointerCapture(e.pointerId); } catch (_err) {}
    }

    activeDrag = {
      kind,
      corner,
      pointerId: e.pointerId,
      targetEl,
      startX: e.clientX,
      startY: e.clientY,
      stageW: rect.width,
      stageH: rect.height,
      origCompact: { ...config.layout.compact },
      origChord: { x: config.chordHud.customX ?? 0.04, y: config.chordHud.customY ?? 0.50 },
      origSyncroom: { x: config.syncroomHud.x ?? 0.02, y: config.syncroomHud.y ?? 0.06 },
    };
    if (kind === "move" || kind === "resize") {
      compactBox.classList.add("dragging");
    }
  }

  function onStagePointerMove(e) {
    if (!activeDrag || e.pointerId !== activeDrag.pointerId || !config) return;
    const dx = (e.clientX - activeDrag.startX) / activeDrag.stageW;
    const dy = (e.clientY - activeDrag.startY) / activeDrag.stageH;

    if (activeDrag.kind === "move") {
      const o = activeDrag.origCompact;
      const nx = round4(clamp(o.x + dx, 0, 1 - o.width));
      const ny = round4(clamp(o.y + dy, 0, 1 - o.height));
      config.layout.compact = { ...o, x: nx, y: ny };
      renderCompactUI();
      queuePatch({ layout: { compact: config.layout.compact } });
    } else if (activeDrag.kind === "resize") {
      const o = activeDrag.origCompact;
      const minW = 0.20;
      const minH = 0.10;
      let left = o.x;
      let top = o.y;
      let right = o.x + o.width;
      let bottom = o.y + o.height;
      const c = activeDrag.corner;

      if (c.includes("w")) left = clamp(o.x + dx, 0, right - minW);
      if (c.includes("e")) right = clamp(o.x + o.width + dx, left + minW, 1);
      if (c.includes("n")) top = clamp(o.y + dy, 0, bottom - minH);
      if (c.includes("s")) bottom = clamp(o.y + o.height + dy, top + minH, 1);

      config.layout.compact = {
        ...o,
        x: round4(left),
        y: round4(top),
        width: round4(right - left),
        height: round4(bottom - top),
      };
      renderCompactUI();
      queuePatch({ layout: { compact: config.layout.compact } });
    } else if (activeDrag.kind === "chord") {
      const nx = round4(clamp(activeDrag.origChord.x + dx, 0, 1));
      const ny = round4(clamp(activeDrag.origChord.y + dy, 0, 1));
      config.chordHud.customX = nx;
      config.chordHud.customY = ny;
      renderChordPositionUI();
      queuePatch({ chordHud: { customX: nx, customY: ny } });
    } else if (activeDrag.kind === "syncroom") {
      const nx = round4(clamp(activeDrag.origSyncroom.x + dx, 0, 1));
      const ny = round4(clamp(activeDrag.origSyncroom.y + dy, 0, 1));
      config.syncroomHud.x = nx;
      config.syncroomHud.y = ny;
      renderSyncroomPositionUI();
      queuePatch({ syncroomHud: { x: nx, y: ny } });
    }
  }

  function endStageDrag(e) {
    if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
    const finishedKind = activeDrag.kind;
    compactBox.classList.remove("dragging");
    activeDrag = null;

    if (!config) return;
    if (finishedKind === "move" || finishedKind === "resize") {
      queuePatch({ layout: { compact: config.layout.compact } }, true);
    } else if (finishedKind === "chord") {
      queuePatch({ chordHud: { customX: config.chordHud.customX, customY: config.chordHud.customY } }, true);
    } else if (finishedKind === "syncroom") {
      queuePatch({ syncroomHud: { x: config.syncroomHud.x, y: config.syncroomHud.y } }, true);
    }
  }

  compactBox.addEventListener("pointerdown", (e) => {
    if (e.target.classList.contains("resize-handle")) return;
    startStageDrag("move", "", e);
  });
  for (const handle of compactBox.querySelectorAll(".resize-handle")) {
    handle.addEventListener("pointerdown", (e) => {
      startStageDrag("resize", handle.dataset.corner || "se", e);
    });
  }
  chordHudBox.addEventListener("pointerdown", (e) => {
    startStageDrag("chord", "", e);
  });
  syncroomHudBox.addEventListener("pointerdown", (e) => {
    startStageDrag("syncroom", "", e);
  });

  window.addEventListener("pointermove", onStagePointerMove);
  window.addEventListener("pointerup", endStageDrag);
  window.addEventListener("pointercancel", endStageDrag);

  // ---------------- Phase 4: SYNCROOM HUD (Max 8 Members) ----------------

  function setSrStatus(message, kind = "") {
    srScanStatus.textContent = message;
    srScanStatus.className = `status-banner${kind ? " " + kind : ""}`;
  }

  function getSlotsMap() {
    const map = new Map();
    const list = (config && config.syncroomHud && Array.isArray(config.syncroomHud.members))
      ? config.syncroomHud.members
      : [];
    for (const m of list) {
      if (m && m.id >= 1 && m.id <= MAX_SYNCROOM_MEMBERS) {
        map.set(m.id, m);
      }
    }
    return map;
  }

  function getMemberOrDefault(slotId) {
    const existing = getSlotsMap().get(slotId);
    if (existing) return { ...existing };
    return {
      id: slotId,
      session: slotId === 1 ? "Piano" : "",
      name: "",
      avatarDataUri: "",
      isSelf: slotId === 1,
      enabled: true,
    };
  }

  function saveMemberSlot(slotId, patch, immediate = true) {
    if (!config) return;
    const map = getSlotsMap();
    const current = getMemberOrDefault(slotId);
    const updated = { ...current, ...patch, id: slotId };
    map.set(slotId, updated);

    const nextMembers = [];
    for (let id = 1; id <= MAX_SYNCROOM_MEMBERS; id++) {
      const m = map.get(id);
      if (!m) continue;
      if (m.avatarDataUri || (m.session && m.session.trim()) || (m.name && m.name.trim())) {
        nextMembers.push(m);
      }
    }
    config.syncroomHud.members = nextMembers;
    srSlotsSignature = "";
    renderSyncroomSlots();
    queuePatch({ syncroomHud: { members: nextMembers } }, immediate);
  }

  function clearMemberSlot(slotId) {
    if (!config) return;
    const nextMembers = (config.syncroomHud.members || []).filter((m) => m.id !== slotId);
    config.syncroomHud.members = nextMembers;
    srSlotsSignature = "";
    renderSyncroomSlots();
    queuePatch({ syncroomHud: { members: nextMembers } }, true);
  }

  function circularCropFileToDataUri(file, size = 128) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("이미지 읽기 실패"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("이미지 디코딩 실패"));
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, size, size);

          // Anti-aliased circular clip removes square/white corners
          ctx.save();
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();

          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = (img.height - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          ctx.restore();

          resolve(canvas.toDataURL("image/png"));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function renderSyncroomPositionUI() {
    if (!config || !config.syncroomHud) return;
    const sr = config.syncroomHud;
    const sx = clamp(Number(sr.x ?? 0.02), 0, 1);
    const sy = clamp(Number(sr.y ?? 0.06), 0, 1);
    const sc = clamp(Number(sr.scale ?? 1.0), 0.5, 2.0);

    srXSlider.value = String(Math.round(sx * 100));
    srXValue.textContent = `${Math.round(sx * 100)}%`;
    srYSlider.value = String(Math.round(sy * 100));
    srYValue.textContent = `${Math.round(sy * 100)}%`;
    srScaleSlider.value = String(Math.round(sc * 100));
    srScaleValue.textContent = `${sc.toFixed(2)}×`;

    syncroomHudBox.classList.toggle("hidden-block", !sr.enabled);
    syncroomHudBox.style.left = `${(sx * 100).toFixed(2)}%`;
    syncroomHudBox.style.top = `${(sy * 100).toFixed(2)}%`;
  }

  function renderSyncroomUI() {
    if (!config || !config.syncroomHud) return;
    const sr = config.syncroomHud;
    toggleSrEnabled.checked = Boolean(sr.enabled);
    toggleSrHideSelf.checked = sr.hideSelf !== false;
    const isHoriz = sr.orientation === "horizontal";
    srOrientVerticalBtn.classList.toggle("active", !isHoriz);
    srOrientHorizontalBtn.classList.toggle("active", isHoriz);

    if (document.activeElement !== srKeywordInput) {
      srKeywordInput.value = (sr.calibration && sr.calibration.windowTitleKeyword) || "SYNCROOM";
    }
    srWatchSelect.value = String(sr.autoWatchSec || 0);
    srScanCountSelect.value = String(clamp(Math.round(Number(sr.scanCount ?? 4)), 1, MAX_SYNCROOM_MEMBERS));

    if (sr.calibration && document.activeElement !== roiXInput && document.activeElement !== roiYInput &&
        document.activeElement !== roiWInput && document.activeElement !== roiHInput && document.activeElement !== roiRInput) {
      roiXInput.value = String(sr.calibration.roiX ?? 0);
      roiYInput.value = String(sr.calibration.roiY ?? 0);
      roiWInput.value = String(sr.calibration.rowWidth ?? 140);
      roiHInput.value = String(sr.calibration.rowHeight ?? 150);
      roiRInput.value = String(sr.calibration.avatarRadius ?? 42);
      drawRoiCanvas();
    }

    renderSyncroomPositionUI();
    renderSyncroomSlots();
  }

  function renderSyncroomSlots() {
    const map = getSlotsMap();
    const sig = JSON.stringify({
      sel: selectedSlotId,
      members: Array.from({ length: MAX_SYNCROOM_MEMBERS }, (_, idx) => {
        const m = map.get(idx + 1);
        return m ? [m.id, m.session, m.name, m.isSelf, m.enabled, m.avatarDataUri ? m.avatarDataUri.length : 0] : [idx + 1, null];
      }),
    });
    if (sig === srSlotsSignature) return;
    srSlotsSignature = sig;

    const frag = document.createDocumentFragment();
    for (let id = 1; id <= MAX_SYNCROOM_MEMBERS; id++) {
      const m = map.get(id) || { id, session: "", name: "", avatarDataUri: "", isSelf: id === 1, enabled: true };
      const isCustomSession = m.session && !STANDARD_SESSIONS.includes(m.session);

      const card = document.createElement("div");
      card.className = `member-slot${selectedSlotId === id ? " selected" : ""}`;
      card.dataset.slotId = String(id);
      card.addEventListener("click", (e) => {
        if (e.target.closest("input, select, button, label")) return;
        selectedSlotId = id;
        srSlotsSignature = "";
        renderSyncroomSlots();
      });

      const head = document.createElement("div");
      head.className = "slot-head";
      head.innerHTML = `<span>Slot ${id}</span>`;

      const flags = document.createElement("div");
      flags.className = "slot-head-flags";

      const selfLabel = document.createElement("label");
      const selfChk = document.createElement("input");
      selfChk.type = "checkbox";
      selfChk.checked = Boolean(m.isSelf);
      selfChk.addEventListener("change", () => {
        saveMemberSlot(id, { isSelf: selfChk.checked }, true);
      });
      selfLabel.append(selfChk, document.createTextNode("본인"));

      const enLabel = document.createElement("label");
      const enChk = document.createElement("input");
      enChk.type = "checkbox";
      enChk.checked = m.enabled !== false;
      enChk.addEventListener("change", () => {
        saveMemberSlot(id, { enabled: enChk.checked }, true);
      });
      enLabel.append(enChk, document.createTextNode("표시"));

      flags.append(selfLabel, enLabel);
      head.appendChild(flags);

      const body = document.createElement("div");
      body.className = "slot-body";

      const avatarWrap = document.createElement("div");
      avatarWrap.className = `slot-avatar-wrap${m.avatarDataUri ? " has-img" : ""}`;
      avatarWrap.title = `Slot ${id} 선택 후 Ctrl+V로 이미지 붙여넣기`;
      if (m.avatarDataUri) {
        const img = document.createElement("img");
        img.src = m.avatarDataUri;
        img.alt = `Slot ${id} avatar`;
        avatarWrap.appendChild(img);
      } else {
        avatarWrap.textContent = "Ctrl+V\n붙여넣기";
      }
      avatarWrap.addEventListener("click", () => {
        selectedSlotId = id;
        srSlotsSignature = "";
        renderSyncroomSlots();
      });

      const inputs = document.createElement("div");
      inputs.className = "slot-inputs";

      const sel = document.createElement("select");
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "-- 세션 선택 --";
      sel.appendChild(emptyOpt);
      for (const s of STANDARD_SESSIONS) {
        const opt = document.createElement("option");
        opt.value = s;
        opt.textContent = s;
        if (m.session === s) opt.selected = true;
        sel.appendChild(opt);
      }
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = "직접 입력";
      if (isCustomSession) customOpt.selected = true;
      sel.appendChild(customOpt);

      const customInput = document.createElement("input");
      customInput.type = "text";
      customInput.placeholder = "직접 세션명 (예: Cello)";
      customInput.value = isCustomSession ? m.session : "";
      customInput.classList.toggle("hidden-block", !isCustomSession);

      sel.addEventListener("change", () => {
        if (sel.value === "__custom__") {
          customInput.classList.remove("hidden-block");
          customInput.focus();
        } else {
          customInput.classList.add("hidden-block");
          saveMemberSlot(id, { session: sel.value }, true);
        }
      });

      customInput.addEventListener("change", () => {
        saveMemberSlot(id, { session: customInput.value.trim() || "Etc" }, true);
      });

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.placeholder = "표시 이름 (선택)";
      nameInput.value = m.name || "";
      nameInput.addEventListener("change", () => {
        saveMemberSlot(id, { name: nameInput.value.trim() }, true);
      });

      const actions = document.createElement("div");
      actions.className = "slot-actions";

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "image/*";
      fileInput.className = "hidden-block";
      fileInput.addEventListener("change", async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          const uri = await circularCropFileToDataUri(file, 128);
          saveMemberSlot(id, { avatarDataUri: uri, session: m.session || "Etc" }, true);
          setSrStatus(`Slot ${id}에 원형 크롭 이미지를 적용했습니다.`, "ok");
        } catch (err) {
          setSrStatus(`Slot ${id} 이미지 처리 실패: ${err.message}`, "warn");
        }
      });

      const btnUpload = document.createElement("button");
      btnUpload.type = "button";
      btnUpload.className = "small";
      btnUpload.textContent = "파일";
      btnUpload.addEventListener("click", () => fileInput.click());

      const btnClear = document.createElement("button");
      btnClear.type = "button";
      btnClear.className = "small danger";
      btnClear.textContent = "비우기";
      btnClear.addEventListener("click", () => clearMemberSlot(id));

      actions.append(btnUpload, btnClear, fileInput);
      inputs.append(sel, customInput, nameInput, actions);
      body.append(avatarWrap, inputs);
      card.append(head, body);
      frag.appendChild(card);
    }

    syncroomSlotsGrid.innerHTML = "";
    syncroomSlotsGrid.appendChild(frag);
  }

  // Global Ctrl+V paste handler for active SYNCROOM slot
  document.addEventListener("paste", async (e) => {
    const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
    const imgItem = items.find((it) => it.type && it.type.startsWith("image/"));
    if (!imgItem) return;

    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();

    try {
      const uri = await circularCropFileToDataUri(file, 128);
      const cur = getMemberOrDefault(selectedSlotId);
      saveMemberSlot(selectedSlotId, { avatarDataUri: uri, session: cur.session || "Etc" }, true);
      setSrStatus(`Slot ${selectedSlotId}에 클립보드 이미지를 원형 크롭하여 붙여넣었습니다.`, "ok");
    } catch (err) {
      setSrStatus(`클립보드 이미지 붙여넣기 실패: ${err.message}`, "warn");
    }
  });

  function getScanCount() {
    const raw = Number(srScanCountSelect ? srScanCountSelect.value : (config && config.syncroomHud ? config.syncroomHud.scanCount : 4));
    if (!Number.isFinite(raw)) return 4;
    return clamp(Math.round(raw), 1, MAX_SYNCROOM_MEMBERS);
  }

  // ROI calibration canvas drawing (shows selected scanCount row boxes: 1..8)
  function drawRoiCanvas() {
    if (!roiImage) return;
    const cw = roiCanvas.width;
    const ch = roiCanvas.height;
    roiCtx.clearRect(0, 0, cw, ch);
    roiCtx.drawImage(roiImage, 0, 0, cw, ch);

    const rx = (Number(roiXInput.value) || 0) * roiScale;
    const ry = (Number(roiYInput.value) || 0) * roiScale;
    const rw = Math.max(20, (Number(roiWInput.value) || 140) * roiScale);
    const rh = Math.max(20, (Number(roiHInput.value) || 150) * roiScale);
    const rr = Math.max(8, (Number(roiRInput.value) || 42) * roiScale);
    const count = getScanCount();

    for (let idx = 0; idx < count; idx++) {
      const top = ry + idx * rh;
      if (top >= ch) break;
      roiCtx.strokeStyle = idx === 0 ? "#6de2ff" : "rgba(179, 136, 255, 0.72)";
      roiCtx.lineWidth = idx === 0 ? 2 : 1.25;
      roiCtx.strokeRect(rx, top, rw, rh);

      // Circular avatar guide preview
      const cx = rx + rw * 0.5;
      const cy = Math.min(top + rh - rr, Math.max(top + rr, top + rh * 0.36));
      roiCtx.beginPath();
      roiCtx.arc(cx, cy, Math.min(rr, rw * 0.5, rh * 0.5), 0, Math.PI * 2);
      roiCtx.strokeStyle = idx === 0 ? "rgba(60, 224, 155, 0.9)" : "rgba(179, 136, 255, 0.55)";
      roiCtx.stroke();

      roiCtx.fillStyle = idx === 0 ? "#6de2ff" : "#d8c4ff";
      roiCtx.font = "bold 11px Segoe UI, sans-serif";
      roiCtx.fillText(`#${idx + 1}`, rx + 4, top + 13);
    }
  }

  roiCanvas.addEventListener("pointerdown", (e) => {
    if (!roiImage) return;
    const rect = roiCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (roiCanvas.width / rect.width);
    const y = (e.clientY - rect.top) * (roiCanvas.height / rect.height);
    roiDragging = true;
    roiDragStart = { x, y };
  });

  roiCanvas.addEventListener("pointermove", (e) => {
    if (!roiDragging || !roiDragStart || !roiImage) return;
    const rect = roiCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (roiCanvas.width / rect.width);
    const y = (e.clientY - rect.top) * (roiCanvas.height / rect.height);
    const left = Math.max(0, Math.min(roiDragStart.x, x));
    const top = Math.max(0, Math.min(roiDragStart.y, y));
    const w = Math.max(40, Math.abs(x - roiDragStart.x));
    const h = Math.max(40, Math.abs(y - roiDragStart.y));

    roiXInput.value = String(Math.round(left / roiScale));
    roiYInput.value = String(Math.round(top / roiScale));
    roiWInput.value = String(Math.round(w / roiScale));
    roiHInput.value = String(Math.round(h / roiScale));
    roiRInput.value = String(Math.max(16, Math.round(Math.min(w, h) * 0.30 / roiScale)));
    drawRoiCanvas();
  });

  window.addEventListener("pointerup", () => { roiDragging = false; roiDragStart = null; });
  for (const inp of [roiXInput, roiYInput, roiWInput, roiHInput, roiRInput]) {
    inp.addEventListener("input", drawRoiCanvas);
  }

  // SYNCROOM event bindings
  toggleSrEnabled.addEventListener("change", () => {
    if (config) config.syncroomHud.enabled = toggleSrEnabled.checked;
    renderSyncroomPositionUI();
    queuePatch({ syncroomHud: { enabled: toggleSrEnabled.checked } }, true);
  });

  toggleSrHideSelf.addEventListener("change", () => {
    if (config) config.syncroomHud.hideSelf = toggleSrHideSelf.checked;
    queuePatch({ syncroomHud: { hideSelf: toggleSrHideSelf.checked } }, true);
  });

  srOrientVerticalBtn.addEventListener("click", () => {
    queuePatch({ syncroomHud: { orientation: "vertical" } }, true);
  });
  srOrientHorizontalBtn.addEventListener("click", () => {
    queuePatch({ syncroomHud: { orientation: "horizontal" } }, true);
  });

  srXSlider.addEventListener("input", () => {
    const x = round4(clamp(Number(srXSlider.value) / 100, 0, 1));
    if (config) config.syncroomHud.x = x;
    renderSyncroomPositionUI();
    queuePatch({ syncroomHud: { x } });
  });
  srYSlider.addEventListener("input", () => {
    const y = round4(clamp(Number(srYSlider.value) / 100, 0, 1));
    if (config) config.syncroomHud.y = y;
    renderSyncroomPositionUI();
    queuePatch({ syncroomHud: { y } });
  });
  srScaleSlider.addEventListener("input", () => {
    const scale = round4(clamp(Number(srScaleSlider.value) / 100, 0.5, 2.0));
    if (config) config.syncroomHud.scale = scale;
    renderSyncroomPositionUI();
    queuePatch({ syncroomHud: { scale } });
  });

  srKeywordInput.addEventListener("change", () => {
    queuePatch({ syncroomHud: { calibration: { windowTitleKeyword: srKeywordInput.value.trim() || "SYNCROOM" } } }, true);
  });

  srWatchSelect.addEventListener("change", () => {
    queuePatch({ syncroomHud: { autoWatchSec: Number(srWatchSelect.value) || 0 } }, true);
  });

  srScanCountSelect.addEventListener("change", () => {
    const count = getScanCount();
    if (config && config.syncroomHud) {
      config.syncroomHud.scanCount = count;
    }
    drawRoiCanvas();
    queuePatch({ syncroomHud: { scanCount: count } }, true);
    setSrStatus(`자동 스캔 인원수를 ${count}명으로 저장했습니다. (수동 슬롯은 최대 8개 유지)`);
  });

  btnSrCapture.addEventListener("click", async () => {
    const kw = srKeywordInput.value.trim() || "SYNCROOM";
    setSrStatus(`'${kw}' 창 캡처 중...`);
    try {
      const res = await fetch(`/api/syncroom/capture?keyword=${encodeURIComponent(kw)}`);
      const data = await res.json();
      if (!data.ok || !data.imageDataUri) {
        setSrStatus(data.error || "SYNCROOM 창을 캡처하지 못했습니다.", "warn");
        roiPanel.classList.add("hidden-block");
        return;
      }
      const img = new Image();
      img.onload = () => {
        roiImage = img;
        roiOrigW = data.width || img.width;
        roiOrigH = data.height || img.height;
        const maxDisplayW = 900;
        const targetW = Math.min(maxDisplayW, img.width);
        const targetH = Math.round(img.height * (targetW / img.width));
        roiCanvas.width = targetW;
        roiCanvas.height = targetH;
        roiScale = targetW / roiOrigW;
        roiPanel.classList.remove("hidden-block");
        drawRoiCanvas();
        setSrStatus(`'${data.windowTitle}' 캡처 완료 (${roiOrigW}×${roiOrigH}). 첫 번째 멤버 행을 드래그한 뒤 [ROI 저장]을 누르세요.`, "ok");
      };
      img.src = data.imageDataUri;
    } catch (err) {
      setSrStatus(`창 캡처 요청 실패: ${err.message}`, "warn");
    }
  });

  btnRoiSave.addEventListener("click", () => {
    const cal = {
      windowTitleKeyword: srKeywordInput.value.trim() || "SYNCROOM",
      roiX: Math.max(0, Math.round(Number(roiXInput.value) || 0)),
      roiY: Math.max(0, Math.round(Number(roiYInput.value) || 0)),
      rowWidth: Math.max(40, Math.round(Number(roiWInput.value) || 140)),
      rowHeight: Math.max(40, Math.round(Number(roiHInput.value) || 150)),
      avatarRadius: Math.max(16, Math.round(Number(roiRInput.value) || 42)),
    };
    queuePatch({ syncroomHud: { calibration: cal } }, true);
    setSrStatus(`ROI 보정값이 저장되었습니다 (x:${cal.roiX}, y:${cal.roiY}, ${cal.rowWidth}×${cal.rowHeight}, r:${cal.avatarRadius}).`, "ok");
  });

  btnRoiClose.addEventListener("click", () => {
    roiPanel.classList.add("hidden-block");
  });

  btnSrScan.addEventListener("click", async () => {
    const scanCount = getScanCount();
    setSrStatus(`SYNCROOM 멤버 스캔 중 (${scanCount}행)...`);
    try {
      const cal = {
        windowTitleKeyword: srKeywordInput.value.trim() || "SYNCROOM",
        roiX: Math.max(0, Math.round(Number(roiXInput.value) || 0)),
        roiY: Math.max(0, Math.round(Number(roiYInput.value) || 0)),
        rowWidth: Math.max(40, Math.round(Number(roiWInput.value) || 140)),
        rowHeight: Math.max(40, Math.round(Number(roiHInput.value) || 150)),
        avatarRadius: Math.max(16, Math.round(Number(roiRInput.value) || 42)),
      };
      const res = await fetch("/api/syncroom/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ calibration: cal, scanCount }),
      });
      const data = await res.json();
      if (!data.ok) {
        setSrStatus(data.error || "멤버 스캔에 실패했습니다.", "warn");
      } else {
        setSrStatus(`'${data.windowTitle}'에서 ${scanCount}행 스캔, 멤버 ${data.scannedCount}명을 감지했습니다.`, "ok");
      }
    } catch (err) {
      setSrStatus(`스캔 요청 오류: ${err.message}`, "warn");
    }
  });

  btnSrClearAll.addEventListener("click", () => {
    if (!config) return;
    config.syncroomHud.members = [];
    srSlotsSignature = "";
    renderSyncroomSlots();
    queuePatch({ syncroomHud: { members: [] } }, true);
    setSrStatus("모든 슬롯(1~8)을 비웠습니다.");
  });

  // Member presets CRUD
  function renderSrPresets() {
    const names = Object.keys(srPresets || {});
    if (names.length === 0) {
      srPresetsList.innerHTML = '<span class="hint">저장된 프리셋이 없습니다.</span>';
      return;
    }
    srPresetsList.innerHTML = "";
    for (const name of names) {
      const chip = document.createElement("div");
      chip.className = "saved-preset-chip";
      const label = document.createElement("span");
      const count = Array.isArray(srPresets[name]) ? srPresets[name].length : 0;
      label.textContent = `${name} (${count}명)`;

      const btnLoad = document.createElement("button");
      btnLoad.type = "button";
      btnLoad.className = "small";
      btnLoad.textContent = "불러오기";
      btnLoad.addEventListener("click", async () => {
        try {
          const res = await fetch(`/api/syncroom/presets/${encodeURIComponent(name)}/apply`, { method: "POST" });
          if (res.ok) {
            setSrStatus(`프리셋 '${name}'을(를) 불러왔습니다.`, "ok");
          } else {
            setSrStatus(`프리셋 '${name}' 불러오기 실패.`, "warn");
          }
        } catch (err) {
          setSrStatus(`프리셋 불러오기 오류: ${err.message}`, "warn");
        }
      });

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "small danger";
      btnDel.textContent = "삭제";
      btnDel.addEventListener("click", async () => {
        try {
          const res = await fetch(`/api/syncroom/presets/${encodeURIComponent(name)}`, { method: "DELETE" });
          const data = await res.json();
          srPresets = data.presets || {};
          renderSrPresets();
          setSrStatus(`프리셋 '${name}'을(를) 삭제했습니다.`);
        } catch (err) {
          setSrStatus(`프리셋 삭제 오류: ${err.message}`, "warn");
        }
      });

      chip.append(label, btnLoad, btnDel);
      srPresetsList.appendChild(chip);
    }
  }

  async function fetchSrPresets() {
    try {
      const res = await fetch("/api/syncroom/presets");
      const data = await res.json();
      srPresets = data.presets || {};
      renderSrPresets();
    } catch (_err) {}
  }

  btnSrPresetSave.addEventListener("click", async () => {
    const name = srPresetNameInput.value.trim();
    if (!name) {
      setSrStatus("프리셋 이름을 입력해 주세요.", "warn");
      srPresetNameInput.focus();
      return;
    }
    const members = (config && config.syncroomHud && Array.isArray(config.syncroomHud.members))
      ? config.syncroomHud.members
      : [];
    try {
      const res = await fetch("/api/syncroom/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, members }),
      });
      const data = await res.json();
      srPresets = data.presets || {};
      srPresetNameInput.value = "";
      renderSrPresets();
      setSrStatus(`프리셋 '${name}' (${members.length}명)을 저장했습니다.`, "ok");
    } catch (err) {
      setSrStatus(`프리셋 저장 오류: ${err.message}`, "warn");
    }
  });

  fetchSrPresets();

  // WebSocket sync
  function connectWs() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${location.host}/ws`);

    ws.addEventListener("open", () => {
      reconnectDelay = 500;
      wsPill.className = "pill ok";
      wsStatusText.textContent = "WS 연결됨";
    });

    ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (_err) {
        return;
      }
      if (msg.type === "server_hello" && msg.payload && msg.payload.assetVersion) {
        const ver = String(msg.payload.assetVersion);
        if (knownAssetVersion !== null && ver !== knownAssetVersion) {
          location.reload();
          return;
        }
        knownAssetVersion = ver;
      } else if (msg.type === "config_sync") {
        config = msg.payload;
        renderConfig();
      } else if (msg.type === "midi_status") {
        midiStatus = msg.payload;
        renderMidiStatus();
      } else if (msg.type === "syncroom_status" && msg.payload) {
        if (msg.payload.ok) {
          setSrStatus(msg.payload.message || "SYNCROOM 멤버 스캔 완료.", "ok");
        } else if (msg.payload.error) {
          setSrStatus(msg.payload.error, "warn");
        }
      }
    });

    ws.addEventListener("close", () => {
      wsPill.className = "pill warn";
      wsStatusText.textContent = "WS 재연결 중...";
      setTimeout(connectWs, reconnectDelay);
      reconnectDelay = Math.min(3000, Math.round(reconnectDelay * 1.4));
    });

    ws.addEventListener("error", () => {
      try {
        ws.close();
      } catch (_err) {
        // ignore
      }
    });
  }

  connectWs();
})();
