/**
 * Single timestamp delay queue for audio-MIDI sync compensation.
 * note_on, note_off, cc64, and chord_update ALL pass through this single queue.
 */
(function (global) {
  "use strict";

  class SyncQueue {
    constructor(delayMs = 70) {
      this.delayMs = 70;
      this.setDelay(delayMs);
      this._queue = [];
      this._seq = 0;
    }

    setDelay(delayMs) {
      const n = Number(delayMs);
      if (!Number.isFinite(n)) return;
      this.delayMs = Math.max(0, Math.min(300, Math.round(n)));
    }

    getDelay() {
      return this.delayMs;
    }

    enqueue(eventObj, now = performance.now()) {
      const dueAt = now + this.delayMs;
      const entry = { dueAt, seq: this._seq++, event: eventObj };

      // Insert keeping sorted order by (dueAt, seq) so decreasing delayMs preserves FIFO order cleanly
      const q = this._queue;
      if (q.length === 0 || q[q.length - 1].dueAt <= dueAt) {
        q.push(entry);
        return entry;
      }
      let idx = q.length;
      while (idx > 0 && (q[idx - 1].dueAt > dueAt || (q[idx - 1].dueAt === dueAt && q[idx - 1].seq > entry.seq))) {
        idx--;
      }
      q.splice(idx, 0, entry);
      return entry;
    }

    drain(now, callback) {
      const q = this._queue;
      let dispatched = 0;
      while (q.length > 0 && q[0].dueAt <= now) {
        const item = q.shift();
        dispatched++;
        callback(item.event, item.dueAt);
      }
      return dispatched;
    }

    clear() {
      this._queue.length = 0;
    }

    get size() {
      return this._queue.length;
    }
  }

  global.SyncQueue = SyncQueue;
})(window);
