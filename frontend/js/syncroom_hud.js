/**
 * Midnight Glass & Starlight SYNCROOM Session Member HUD renderer.
 * Supports SYNCROOM theoretical maximum of 8 members.
 */
(function (global) {
  "use strict";

  const MAX_MEMBERS = 8;

  const SESSION_COLORS = {
    piano: "#8FA8FF",
    vocal: "#FF9AE2",
    drums: "#FFB46B",
    "e.guitar": "#6DE2FF",
    "a.guitar": "#7CEBB8",
    "e.bass": "#B388FF",
    synth: "#7AA2FF",
    keyboard: "#9EB4FF",
    strings: "#F6B4FF",
    wind: "#7EF2D2",
    percussion: "#FFD47A",
    etc: "#BAC7EC",
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function getSessionColor(session) {
    const key = String(session || "etc").trim().toLowerCase();
    return SESSION_COLORS[key] || SESSION_COLORS.etc;
  }

  function getSessionInitial(session) {
    const clean = String(session || "?").trim();
    if (!clean) return "?";
    return clean.replace(/^[ea]\./i, "").slice(0, 2).toUpperCase();
  }

  class SyncroomHud {
    constructor(containerEl) {
      this.el = containerEl;
      this.enabled = false;
      this.orientation = "vertical";
      this.hideSelf = true;
      this.x = 0.02;
      this.y = 0.06;
      this.scale = 1.0;
      this.members = [];
      this._lastRenderKey = "";
      this._visibleCount = 0;
    }

    setConfig(cfg = {}, enabledOverride = null) {
      if (!cfg || typeof cfg !== "object") return;
      this.enabled = enabledOverride !== null ? Boolean(enabledOverride) : Boolean(cfg.enabled);
      this.orientation = cfg.orientation === "horizontal" ? "horizontal" : "vertical";
      this.hideSelf = cfg.hideSelf !== false;
      if (cfg.x !== undefined && Number.isFinite(Number(cfg.x))) this.x = clamp(Number(cfg.x), 0, 1);
      if (cfg.y !== undefined && Number.isFinite(Number(cfg.y))) this.y = clamp(Number(cfg.y), 0, 1);
      if (cfg.scale !== undefined && Number.isFinite(Number(cfg.scale))) this.scale = clamp(Number(cfg.scale), 0.5, 2.0);
      if (Array.isArray(cfg.members)) {
        this.members = cfg.members.slice(0, MAX_MEMBERS);
      }
      this.render();
    }

    setMembers(members) {
      this.members = Array.isArray(members) ? members.slice(0, MAX_MEMBERS) : [];
      this.render();
    }

    getVisibleMembers() {
      const result = [];
      for (let i = 0; i < this.members.length && result.length < MAX_MEMBERS; i++) {
        const m = this.members[i];
        if (!m || m.enabled === false) continue;
        if (this.hideSelf && m.isSelf) continue;
        const hasContent = Boolean(m.avatarDataUri) || Boolean((m.session || "").trim()) || Boolean((m.name || "").trim());
        if (!hasContent) continue;
        result.push(m);
      }
      return result;
    }

    position() {
      const el = this.el;
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const margin = 12;

      el.style.transformOrigin = "top left";
      el.style.transform = `scale(${this.scale})`;

      const baseW = el.offsetWidth || 96;
      const baseH = el.offsetHeight || 96;
      const scaledW = baseW * this.scale;
      const scaledH = baseH * this.scale;

      const rawX = this.x * vw;
      const rawY = this.y * vh;
      const maxX = Math.max(margin, vw - scaledW - margin);
      const maxY = Math.max(margin, vh - scaledH - margin);
      const clampedX = Math.max(margin, Math.min(maxX, Math.round(rawX)));
      const clampedY = Math.max(margin, Math.min(maxY, Math.round(rawY)));

      el.style.left = `${clampedX}px`;
      el.style.top = `${clampedY}px`;
    }

    render() {
      const el = this.el;
      const visible = this.enabled ? this.getVisibleMembers() : [];
      this._visibleCount = visible.length;

      el.dataset.enabled = String(this.enabled);
      el.dataset.orientation = this.orientation;
      el.dataset.hideSelf = String(this.hideSelf);
      el.dataset.totalCount = String(this.members.length);
      el.dataset.visibleCount = String(visible.length);

      el.classList.toggle("horizontal", this.orientation === "horizontal");
      el.classList.toggle("vertical", this.orientation !== "horizontal");
      // When 5-8 members are displayed vertically, switch to compact 2-column grid so all 8 fit cleanly
      el.classList.toggle("wrap-grid", this.orientation !== "horizontal" && visible.length > 4);

      if (!this.enabled || visible.length === 0) {
        el.classList.add("hidden");
        if (this._lastRenderKey !== "") {
          this._lastRenderKey = "";
          el.innerHTML = "";
        }
        return;
      }

      el.classList.remove("hidden");

      const key = JSON.stringify(
        visible.map((m) => [m.id, m.session, m.name, m.isSelf, m.avatarDataUri ? m.avatarDataUri.length : 0, (m.avatarDataUri || "").slice(-20)])
      );
      if (key !== this._lastRenderKey) {
        this._lastRenderKey = key;
        const frag = document.createDocumentFragment();

        for (let i = 0; i < visible.length; i++) {
          const m = visible[i];
          const session = (m.session || "Etc").trim() || "Etc";
          const color = getSessionColor(session);

          const card = document.createElement("div");
          card.className = "sr-member";
          card.dataset.memberId = String(m.id || i + 1);
          card.style.setProperty("--sr-color", color);

          const ring = document.createElement("div");
          ring.className = "sr-avatar-ring";

          if (m.avatarDataUri && m.avatarDataUri.startsWith("data:image/")) {
            const img = document.createElement("img");
            img.className = "sr-avatar-img";
            img.src = m.avatarDataUri;
            img.alt = `${session} avatar`;
            ring.appendChild(img);
          } else {
            const fallback = document.createElement("div");
            fallback.className = "sr-avatar-fallback";
            fallback.textContent = getSessionInitial(session);
            ring.appendChild(fallback);
          }

          const badge = document.createElement("span");
          badge.className = "sr-session-badge";
          badge.textContent = session;

          card.appendChild(ring);
          card.appendChild(badge);

          if (m.name && m.name.trim()) {
            const nick = document.createElement("span");
            nick.className = "sr-member-name";
            nick.textContent = m.name.trim();
            card.appendChild(nick);
          }

          frag.appendChild(card);
        }

        el.innerHTML = "";
        el.appendChild(frag);
      }

      this.position();
    }

    getState() {
      return {
        enabled: this.enabled,
        orientation: this.orientation,
        hideSelf: this.hideSelf,
        totalCount: this.members.length,
        visibleCount: this._visibleCount,
      };
    }
  }

  global.SyncroomHud = SyncroomHud;
})(window);
