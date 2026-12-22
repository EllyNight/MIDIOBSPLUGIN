/**
 * 12-bit pitch-class bitmask chord detector with strict Short-Circuit ON/OFF and debounce.
 * When enabled === false, chord evaluation and history updates are completely skipped.
 */
(function (global) {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

  // Precomputed 12-bit pitch-class templates (root = bit 0)
  // Ordered by specificity/commonness with priority score bonus.
  const CHORD_TEMPLATES = [
    // Triads & suspended
    { suffix: "", intervals: [0, 4, 7], priority: 100 },
    { suffix: "m", intervals: [0, 3, 7], priority: 99 },
    { suffix: "sus4", intervals: [0, 5, 7], priority: 90 },
    { suffix: "sus2", intervals: [0, 2, 7], priority: 89 },
    { suffix: "dim", intervals: [0, 3, 6], priority: 88 },
    { suffix: "aug", intervals: [0, 4, 8], priority: 87 },

    // Sixth & add9
    { suffix: "6", intervals: [0, 4, 7, 9], priority: 86 },
    { suffix: "m6", intervals: [0, 3, 7, 9], priority: 85 },
    { suffix: "add9", intervals: [0, 2, 4, 7], priority: 88 },
    { suffix: "m(add9)", intervals: [0, 2, 3, 7], priority: 87 },
    { suffix: "6/9", intervals: [0, 2, 4, 7, 9], priority: 84 },
    { suffix: "6/9", intervals: [0, 2, 4, 9], priority: 74 },

    // Seventh chords
    { suffix: "maj7", intervals: [0, 4, 7, 11], priority: 96 },
    { suffix: "maj7", intervals: [0, 4, 11], priority: 80 },
    { suffix: "7", intervals: [0, 4, 7, 10], priority: 95 },
    { suffix: "7", intervals: [0, 4, 10], priority: 79 },
    { suffix: "m7", intervals: [0, 3, 7, 10], priority: 95 },
    { suffix: "m7", intervals: [0, 3, 10], priority: 78 },
    { suffix: "m(maj7)", intervals: [0, 3, 7, 11], priority: 88 },
    { suffix: "m7b5", intervals: [0, 3, 6, 10], priority: 91 },
    { suffix: "dim7", intervals: [0, 3, 6, 9], priority: 91 },
    { suffix: "7sus4", intervals: [0, 5, 7, 10], priority: 86 },
    { suffix: "aug7", intervals: [0, 4, 8, 10], priority: 82 },
    { suffix: "maj7#5", intervals: [0, 4, 8, 11], priority: 82 },

    // Extended chords (full & piano omit-5 voicings)
    { suffix: "maj9", intervals: [0, 2, 4, 7, 11], priority: 98 },
    { suffix: "maj9", intervals: [0, 2, 4, 11], priority: 92 },
    { suffix: "9", intervals: [0, 2, 4, 7, 10], priority: 96 },
    { suffix: "9", intervals: [0, 2, 4, 10], priority: 90 },
    { suffix: "m9", intervals: [0, 2, 3, 7, 10], priority: 97 },
    { suffix: "m9", intervals: [0, 2, 3, 10], priority: 91 },
    { suffix: "9sus4", intervals: [0, 2, 5, 7, 10], priority: 89 },
    { suffix: "11", intervals: [0, 2, 4, 5, 7, 10], priority: 90 },
    { suffix: "11", intervals: [0, 2, 5, 7, 10], priority: 87 },
    { suffix: "m11", intervals: [0, 2, 3, 5, 7, 10], priority: 93 },
    { suffix: "m11", intervals: [0, 3, 5, 7, 10], priority: 88 },
    { suffix: "m11", intervals: [0, 2, 3, 5, 10], priority: 84 },
    { suffix: "13", intervals: [0, 2, 4, 7, 9, 10], priority: 94 },
    { suffix: "13", intervals: [0, 2, 4, 9, 10], priority: 92 },
    { suffix: "13", intervals: [0, 4, 9, 10], priority: 88 },
    { suffix: "13", intervals: [0, 4, 7, 9, 10], priority: 90 },
    { suffix: "maj13", intervals: [0, 2, 4, 7, 9, 11], priority: 94 },
    { suffix: "maj13", intervals: [0, 2, 4, 9, 11], priority: 90 },
    { suffix: "maj13", intervals: [0, 4, 9, 11], priority: 86 },

    // Dyad / power chord (matched when minNotes === 2)
    { suffix: "5", intervals: [0, 7], priority: 70 },
  ].map((tpl) => {
    let mask = 0;
    for (const iv of tpl.intervals) mask |= 1 << (iv % 12);
    return {
      suffix: tpl.suffix,
      mask,
      count: tpl.intervals.length,
      priority: tpl.priority,
    };
  });

  function rotateMask(mask, rootPc) {
    return ((mask >>> rootPc) | (mask << (12 - rootPc))) & 0xfff;
  }

  function popCount(n) {
    let c = 0;
    let x = n & 0xfff;
    while (x) {
      x &= x - 1;
      c++;
    }
    return c;
  }

  function matchMaskExact(mask, bassPc, minNotes, allowSlash) {
    const uniqueCount = popCount(mask);
    if (uniqueCount < Math.min(2, minNotes)) return null;

    let best = null;
    for (let rootPc = 0; rootPc < 12; rootPc++) {
      if ((mask & (1 << rootPc)) === 0) continue;
      const rotated = rotateMask(mask, rootPc);
      const isRootInBass = rootPc === bassPc;
      if (!allowSlash && !isRootInBass) continue;

      for (let i = 0; i < CHORD_TEMPLATES.length; i++) {
        const tpl = CHORD_TEMPLATES[i];
        if (tpl.suffix === "5" && minNotes > 2) continue;
        if (rotated !== tpl.mask) continue;

        const score = tpl.priority + (isRootInBass ? 24 : 0) + tpl.count * 2;
        if (!best || score > best.score) {
          const name = isRootInBass
            ? NOTE_NAMES[rootPc] + tpl.suffix
            : `${NOTE_NAMES[rootPc]}${tpl.suffix}/${NOTE_NAMES[bassPc]}`;
          best = { name, rootPc, bassPc, score, suffix: tpl.suffix };
        }
      }
    }
    return best;
  }

  class ChordEngine {
    constructor(config = {}) {
      this.enabled = config.enabled !== false;
      this.minNotes = config.minNotes === 2 ? 2 : 3;
      this.debounceMs = Number.isFinite(Number(config.debounceMs))
        ? Math.max(0, Math.min(150, Math.round(Number(config.debounceMs))))
        : 40;

      this.rawHeldNotes = new Set();
      this.rawSustainedNotes = new Set();
      this.rawPedalDown = false;

      this._dirty = false;
      this._pendingSince = 0;
      this.currentChord = "";
      this.currentBass = "";
      this.history = [];

      // Diagnostic counters for verifying Short-Circuit behavior
      this.stats = {
        evaluations: 0,
        skipped: 0,
      };
    }

    setConfig(cfg = {}) {
      const nextEnabled = cfg.enabled !== undefined ? Boolean(cfg.enabled) : this.enabled;
      if (cfg.minNotes !== undefined) {
        this.minNotes = Number(cfg.minNotes) === 2 ? 2 : 3;
      }
      if (cfg.debounceMs !== undefined) {
        const d = Number(cfg.debounceMs);
        if (Number.isFinite(d)) this.debounceMs = Math.max(0, Math.min(150, Math.round(d)));
      }

      if (this.enabled && !nextEnabled) {
        this.enabled = false;
        this.reset();
        return;
      }
      if (!this.enabled && nextEnabled) {
        this.enabled = true;
        this._dirty = false;
        return;
      }
      this.enabled = nextEnabled;
    }

    reset() {
      this.rawHeldNotes.clear();
      this.rawSustainedNotes.clear();
      this.rawPedalDown = false;
      this._dirty = false;
      this._pendingSince = 0;
      this.currentChord = "";
      this.currentBass = "";
      this.history = [];
    }

    onRawMidi(evt, now = performance.now()) {
      // Strict Short-Circuit: skip everything when Chord HUD is disabled
      if (!this.enabled) {
        this.stats.skipped++;
        return;
      }

      const type = evt.event;
      if (type === "panic") {
        this.reset();
        return;
      }

      if (type === "note_on") {
        const midi = evt.midi | 0;
        this.rawHeldNotes.add(midi);
        this.rawSustainedNotes.delete(midi);
        this._dirty = true;
        this._pendingSince = now;
      } else if (type === "note_off") {
        const midi = evt.midi | 0;
        this.rawHeldNotes.delete(midi);
        if (this.rawPedalDown) {
          this.rawSustainedNotes.add(midi);
        } else {
          this.rawSustainedNotes.delete(midi);
        }
        this._dirty = true;
        this._pendingSince = now;
      } else if (type === "cc64") {
        const pressed = Boolean(evt.pressed !== undefined ? evt.pressed : evt.value >= 64);
        this.rawPedalDown = pressed;
        if (!pressed) {
          this.rawSustainedNotes.clear();
        }
        this._dirty = true;
        this._pendingSince = now;
      }
    }

    poll(now = performance.now()) {
      // Strict Short-Circuit: never evaluate when disabled
      if (!this.enabled || !this._dirty) return null;
      if (now - this._pendingSince < this.debounceMs) return null;

      this._dirty = false;
      this.stats.evaluations++;

      const activeSet = new Set(this.rawHeldNotes);
      for (const n of this.rawSustainedNotes) activeSet.add(n);

      const detected = this._detectChord(activeSet);
      const nextChord = detected ? detected.name : "";
      const nextBass = detected ? NOTE_NAMES[detected.bassPc] : "";

      if (nextChord !== this.currentChord) {
        if (this.currentChord && this.currentChord !== nextChord) {
          if (this.history[0] !== this.currentChord) {
            this.history.unshift(this.currentChord);
            if (this.history.length > 4) this.history.length = 4;
          }
        }
        this.currentChord = nextChord;
        this.currentBass = nextBass;
      }

      return {
        event: "chord_update",
        chord: this.currentChord,
        bassNote: this.currentBass,
        history: this.history.slice(),
        pedal: this.rawPedalDown,
        noteCount: activeSet.size,
        emitAt: this._pendingSince + this.debounceMs,
      };
    }

    _detectChord(activeSet) {
      if (activeSet.size < this.minNotes) return null;

      let lowestMidi = 128;
      let fullMask = 0;
      for (const midi of activeSet) {
        if (midi < lowestMidi) lowestMidi = midi;
        fullMask |= 1 << (midi % 12);
      }

      const bassPc = lowestMidi % 12;
      const uniqueCount = popCount(fullMask);
      if (uniqueCount < 2) return null;

      // 1) Try full-mask match (prefer root-position, allow slash inversions)
      const direct = matchMaskExact(fullMask, bassPc, this.minNotes, true);
      if (direct) return direct;

      // 2) Try upper-structure slash chord (e.g. Fmaj9/G where bass G is separate from F-A-C-E-G/A-C-E)
      let upperMask = 0;
      let upperCount = 0;
      for (const midi of activeSet) {
        const pc = midi % 12;
        if (pc === bassPc && midi === lowestMidi) continue;
        if ((upperMask & (1 << pc)) === 0) upperCount++;
        upperMask |= 1 << pc;
      }
      if (upperCount >= 3) {
        const upper = matchMaskExact(upperMask, bassPc, 3, true);
        if (upper) {
          // Ensure slash bass is preserved as lowest pitch class
          const rootName = NOTE_NAMES[upper.rootPc];
          return {
            name: `${rootName}${upper.suffix}/${NOTE_NAMES[bassPc]}`,
            rootPc: upper.rootPc,
            bassPc,
            score: upper.score - 4,
          };
        }
      }

      // 3) Fallback: best triad/7th root subset when extra passing tones are held
      let bestSubset = null;
      for (let rootPc = 0; rootPc < 12; rootPc++) {
        if ((fullMask & (1 << rootPc)) === 0) continue;
        const rotated = rotateMask(fullMask, rootPc);
        for (let i = 0; i < CHORD_TEMPLATES.length; i++) {
          const tpl = CHORD_TEMPLATES[i];
          if (tpl.count < 3) continue;
          if ((rotated & tpl.mask) !== tpl.mask) continue;
          const extra = popCount(rotated & ~tpl.mask);
          if (extra > 2) continue;
          const isRootInBass = rootPc === bassPc;
          const score = tpl.priority + (isRootInBass ? 22 : 0) + tpl.count * 3 - extra * 14;
          if (!bestSubset || score > bestSubset.score) {
            bestSubset = {
              name: isRootInBass
                ? NOTE_NAMES[rootPc] + tpl.suffix
                : `${NOTE_NAMES[rootPc]}${tpl.suffix}/${NOTE_NAMES[bassPc]}`,
              rootPc,
              bassPc,
              score,
            };
          }
        }
      }
      return bestSubset;
    }
  }

  global.ChordEngine = ChordEngine;
})(window);
