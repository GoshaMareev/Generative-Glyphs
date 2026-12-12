// Generative Glyphs — Hybrid Type Lab.
// A live typography lab: letterforms grown from an animated noise field,
// branched like git (mutate / fork / breed), re-rendered across five styles,
// and exported as still, animation, embed, or share link.
//
// Ported from the imported claude.ai/design "Generative Glyphs - Hybrid"
// canvas into a real React + TypeScript app. The deterministic, DOM-free
// pieces live in ./glyph-core; this file owns the canvas engine, lifecycle,
// and view.

import React from "react";
import { fetchGallery, fetchMe, GGUser, logout, saveGallery } from "./auth";
import {
  applyMutation,
  blend,
  cap,
  descendants,
  GNode,
  initialNodes,
  MODE_ICON,
  MODE_LIST,
  MODE_NAME,
  Mode,
  NAV_LIST,
  Palette,
  Params,
  P,
  PRESETS,
  seedFrom,
  st,
  Theme,
  THEMES,
} from "./glyph-core";

import {
  FONTS,
  LabDocument,
  MAX_NODES,
  normalizeDocument,
  parseDocument,
  parseSharedGlyph,
  SAVE_KEY,
} from "./lab-document";
import { EXPORT_SIZES, exportFilename } from "./export-settings";

interface State {
  theme: "light" | "dark";
  mode: Mode;
  params: Params;
  mut: string;
  frozen: boolean;
  char: string;
  section: string;
  view: "lab" | "gallery";
  exportOpen: boolean;
  exportFormat: string;
  exportRes: string;
  exportBg: boolean;
  galleryFilter: string;
  exportTab: string;
  copied: boolean;
  ready: boolean;
  palette: Palette;
  focus: boolean;
  font: string;
  shared: boolean;
  compareOpen: boolean;
  onboard: boolean;
  nodes: GNode[];
  activeId: string | null;
  mateId: string | null;
  user: GGUser | null;
  authConfigured: boolean;
  cloud: "" | "saving" | "saved" | "error";
  storageError: boolean;
  notice: string;
  exporting: boolean;
}

interface Geo {
  ctx: CanvasRenderingContext2D;
  box: number;
  ox: number;
  oy: number;
  th: Theme;
  p: Params;
  t: number;
  w?: number;
  h?: number;
}

// Hoverable element: reproduces the design's `style-hover` by merging a hover
// CSS string on top of the base string while pointed at.
function H(props: any): React.ReactElement {
  const { tag = "div", css = "", hov = "", children, onMouseEnter, onMouseLeave, ...rest } = props;
  const [h, setH] = React.useState(false);
  return React.createElement(
    tag,
    {
      ...rest,
      style: st(hov && h ? css + ";" + hov : css),
      onMouseEnter: (e: any) => {
        setH(true);
        onMouseEnter && onMouseEnter(e);
      },
      onMouseLeave: (e: any) => {
        setH(false);
        onMouseLeave && onMouseLeave(e);
      },
    },
    children,
  );
}

export default class App extends React.Component<{}, State> {
  root = React.createRef<HTMLDivElement>();
  can = React.createRef<HTMLCanvasElement>();
  themes = THEMES;
  navList = NAV_LIST;
  modeList = MODE_LIST;
  presets = PRESETS;

  t = 0;
  lastT = 0;
  mask: { data: Uint8ClampedArray; w: number; h: number } | null = null;
  mouse = { x: 0, y: 0, active: false };
  maskCache: Record<string, { data: Uint8ClampedArray; w: number; h: number }> = {};
  nid = 7;
  ready = false;

  raf: number | null = null;
  exportRaf: number | null = null;
  _onKey: ((e: KeyboardEvent) => void) | null = null;
  _hist: LabDocument[] = [];
  _hi = 0;
  _histT: any = null;
  _saveT: any = null;
  _treeSig: string | null = null;
  _maskKey: string | null = null;
  _restoring = false;
  _dragId: string | null = null;
  _et = 0;
  _elast = 0;
  _cloudLoaded = false;
  _lastSaved = "";
  _cloudSaved = "";
  _cloudQueued = "";
  _openedShare = false;
  _cloudQueue: Promise<void> = Promise.resolve();
  _mounted = false;
  _onPageHide = () => this.persistLocal();
  _onVisibility = () => {
    if (document.visibilityState === "hidden") this.persistLocal();
  };
  _cancelRecording: (() => void) | null = null;

  constructor(props: {}) {
    super(props);
    const nodes0 = initialNodes();
    const state: State = {
      theme: "light",
      mode: "dots",
      params: P(),
      mut: "random",
      frozen: false,
      char: "&",
      section: "noise",
      view: "lab",
      exportOpen: false,
      exportFormat: "png",
      exportRes: "2k",
      exportBg: false,
      galleryFilter: "all",
      exportTab: "download",
      copied: false,
      ready: false,
      palette: { ink: "", accent: "" },
      focus: false,
      font: "Instrument Serif",
      shared: false,
      compareOpen: false,
      onboard: true,
      nodes: nodes0,
      activeId: "n1",
      mateId: null,
      user: null,
      authConfigured: false,
      cloud: "",
      storageError: false,
      notice: "",
      exporting: false,
    };
    state.char = nodes0[0].char;
    state.mode = nodes0[0].mode;
    state.params = { ...nodes0[0].params };

    const saved = this.loadSaved();
    if (saved) {
      Object.assign(state, saved);
      let mx = 6;
      saved.nodes.forEach((n: GNode) => {
        const k = parseInt(String(n.id).replace(/[^0-9]/g, ""), 10);
        if (Number.isSafeInteger(k) && k < Number.MAX_SAFE_INTEGER && k > mx) mx = k;
      });
      this.nid = mx + 1;
    }
    try {
      if (localStorage.getItem("gg.onboarded")) state.onboard = false;
    } catch (e) {}
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        state.frozen = true;
    } catch (e) {}
    this.state = state;
  }

  applyTheme(name: "light" | "dark") {
    const t = this.themes[name];
    const el = this.root.current;
    if (!el) return;
    const map: Record<string, string> = {
      "--bg": t.bg,
      "--panel": t.panel,
      "--panel2": t.panel2,
      "--ink": t.ink,
      "--muted": t.muted,
      "--line": t.line,
      "--line-strong": t.lineStrong,
      "--field": t.field,
      "--accent": t.accent,
      "--stage": t.stage,
    };
    for (const k in map) el.style.setProperty(k, map[k]);
  }

  componentDidMount() {
    this._mounted = true;
    window.addEventListener("pagehide", this._onPageHide);
    document.addEventListener("visibilitychange", this._onVisibility);
    this.applyTheme(this.state.theme);
    this.startLoop();
    this._onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (this.state.exportOpen) {
        if (e.key === "Escape") this.setState({ exportOpen: false });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) {
        e.preventDefault();
        this.redo();
        return;
      }
      if (e.key === "Escape" && this.state.focus) {
        this.setState({ focus: false });
        return;
      }
      const k = (e.key || "").toLowerCase();
      if (k === "g") {
        this.mouse.active = false;
        this.setState({ view: "gallery" });
        setTimeout(() => this.paintGallery(), 40);
      } else if (k === "l") {
        this.mouse.active = false;
        this.setState({ view: "lab" });
      } else if (k === "m") {
        this.commit("mutate");
      } else if (k === "f") {
        this.setState((s) => ({ frozen: !s.frozen }));
      } else if (k === "e") {
        this.setState({ exportOpen: true });
        setTimeout(() => this.paintExport(), 40);
      } else if (k === "t") {
        const n = this.state.theme === "light" ? "dark" : "light";
        this.setState({ theme: n });
        this.applyTheme(n);
      } else if (k === "p") {
        this.setState((s) => ({ focus: !s.focus }));
      } else if (["1", "2", "3", "4", "5"].indexOf(k) >= 0) {
        this.setState({ mode: (["dots", "scan", "ribbon", "contour", "hatch"] as Mode[])[+k - 1] });
      }
    };
    window.addEventListener("keydown", this._onKey);
    this._hist = [this.snapshot()];
    this._hi = 0;
    try {
      const mm = (location.hash || "").match(/g=([^&]+)/);
      if (mm) {
        const glyph = parseSharedGlyph(mm[1]);
        if (glyph) {
          const { time, ...settings } = glyph;
          this._openedShare = true;
          this.t = time;
          this.setState({ ...settings, frozen: true, activeId: null });
          this.applyTheme(glyph.theme);
          this._maskKey = null;
        }
        try {
          history.replaceState(null, "", location.pathname + location.search);
        } catch (e) {}
      }
    } catch (e) {}
    setTimeout(() => {
      this._treeSig = null;
      this.paintTree();
    }, 120);
    if (document.fonts && (document.fonts as any).ready) {
      (document.fonts as any).ready.then(() => {
        this._treeSig = null;
        this.paintTree();
      });
    }
    this.initAuth();
  }

  // --- GitHub auth + cloud gallery ---------------------------------------

  async initAuth() {
    // Tidy the ?auth=... marker GitHub bounces back through.
    try {
      if (/[?&]auth=/.test(location.search)) {
        history.replaceState(null, "", location.pathname + location.hash);
      }
    } catch (e) {}
    const atStart = JSON.stringify(this.currentDoc());
    const openedShare = this._openedShare;
    const me = await fetchMe();
    if (!this._mounted) return;
    await new Promise<void>((resolve) =>
      this.setState({ authConfigured: me.configured, user: me.user }, resolve),
    );
    if (!me.user) return;
    const response = await fetchGallery();
    if (!this._mounted || this.state.user?.login !== me.user.login) return;
    if (!response.ok) {
      this.setState({ cloud: "error" });
      return;
    }
    const cloud = normalizeDocument(response.gallery);
    if (response.gallery !== null && !cloud) {
      this.setState({ cloud: "error" });
      return;
    }
    this._cloudLoaded = true;
    // An edit made during login/loading, or an opened share, wins locally.
    if (cloud && !openedShare && JSON.stringify(this.currentDoc()) === atStart) {
      this.applyCloud(cloud);
    } else {
      this.pushCloud();
    }
  }

  currentDoc(): LabDocument {
    const s = this.state;
    return {
      schemaVersion: 1,
      nodes: s.nodes,
      activeId: s.activeId,
      mateId: s.mateId,
      char: s.char,
      mode: s.mode,
      params: s.params,
      mut: s.mut,
      theme: s.theme,
      palette: s.palette,
      font: s.font,
    };
  }

  applyCloud(doc: LabDocument) {
    const d = normalizeDocument(doc);
    if (!d) return;
    let mx = 6;
    d.nodes.forEach((n) => {
      const k = parseInt(n.id.replace(/[^0-9]/g, ""), 10);
      if (Number.isSafeInteger(k) && k < Number.MAX_SAFE_INTEGER) mx = Math.max(mx, k);
    });
    this.nid = mx + 1;
    this._maskKey = null;
    this._cloudSaved = JSON.stringify(d);
    this._cloudQueued = this._cloudSaved;
    this.applyTheme(d.theme);
    const { schemaVersion: _version, ...settings } = d;
    this.setState(settings, () => {
      clearTimeout(this._histT);
      this._hist = [this.snapshot()];
      this._hi = 0;
      this.forceUpdate();
    });
  }

  pushCloud() {
    if (!this.state.user || !this._cloudLoaded) return;
    const doc = this.snapshot();
    const serialized = JSON.stringify(doc);
    if (serialized === (this._cloudQueued || this._cloudSaved)) return;
    this._cloudQueued = serialized;
    const login = this.state.user.login;
    this.setState({ cloud: "saving" });
    // Serialize writes so a slow old request cannot overwrite a newer edit.
    this._cloudQueue = this._cloudQueue.then(async () => {
      if (!this._mounted || this.state.user?.login !== login) return;
      const ok = await saveGallery(doc);
      if (!this._mounted || this.state.user?.login !== login) return;
      if (ok) this._cloudSaved = serialized;
      if (JSON.stringify(this.currentDoc()) === serialized) this.setState({ cloud: ok ? "saved" : "error" });
    });
  }

  doLogout() {
    logout().then(() => {
      this._cloudLoaded = false;
      this._cloudSaved = "";
      this._cloudQueued = "";
      this.setState({ user: null, cloud: "" });
    });
  }

  startLoop() {
    if (this.raf) return;
    this.lastT = performance.now();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - this.lastT < 26) return;
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      if (!this.state.frozen) this.t += dt * (0.15 + this.state.params.speed * 1.5);
      try {
        this.draw();
      } catch (e) {}
    };
    this.raf = requestAnimationFrame(loop);
  }

  componentWillUnmount() {
    this._mounted = false;
    this.persistLocal();
    clearTimeout(this._saveT);
    clearTimeout(this._histT);
    window.removeEventListener("pagehide", this._onPageHide);
    document.removeEventListener("visibilitychange", this._onVisibility);
    this._cancelRecording?.();
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.exportRaf) cancelAnimationFrame(this.exportRaf);
    if (this._onKey) window.removeEventListener("keydown", this._onKey);
  }

  componentDidUpdate() {
    this.startLoop();
    this.paintGallery();
    this.paintExport();
    this.paintTree();
    this.paintCompare();
    this.saveState();
    this.recordHistory();
  }

  paintCompare() {
    if (!this.state.compareOpen || !this.root.current) return;
    const A = this.state.nodes.find((n) => n.id === this.state.activeId);
    const B = this.state.nodes.find((n) => n.id === this.state.mateId);
    const ca = this.root.current.querySelector("canvas[data-compare-a]") as HTMLCanvasElement | null;
    const cb = this.root.current.querySelector("canvas[data-compare-b]") as HTMLCanvasElement | null;
    if (ca && A) {
      try {
        this.drawInto(ca, { char: A.char, mode: A.mode, params: A.params, t: 0.4 });
      } catch (e) {}
    }
    if (cb && B) {
      try {
        this.drawInto(cb, { char: B.char, mode: B.mode, params: B.params, t: 0.4 });
      } catch (e) {}
    }
  }

  loadSaved(): LabDocument | null {
    try {
      return parseDocument(localStorage.getItem(SAVE_KEY));
    } catch {
      return null;
    }
  }

  snapshot(): LabDocument {
    return JSON.parse(JSON.stringify(this.currentDoc()));
  }

  flushHistory() {
    clearTimeout(this._histT);
    const snap = this.snapshot();
    if (JSON.stringify(this._hist[this._hi]) === JSON.stringify(snap)) return false;
    this._hist = this._hist.slice(0, this._hi + 1);
    this._hist.push(snap);
    if (this._hist.length > 60) this._hist.shift();
    this._hi = this._hist.length - 1;
    return true;
  }

  recordHistory() {
    if (this._restoring) return;
    clearTimeout(this._histT);
    this._histT = setTimeout(() => {
      if (this.flushHistory()) this.forceUpdate();
    }, 350);
  }

  applySnapshot(snap: LabDocument) {
    clearTimeout(this._histT);
    this._restoring = true;
    this._maskKey = null;
    this.applyTheme(snap.theme);
    this.setState(JSON.parse(JSON.stringify(snap)), () => {
      this._restoring = false;
      this.forceUpdate();
    });
  }

  undo() {
    this.flushHistory();
    if (this._hi > 0) {
      this._hi--;
      this.applySnapshot(this._hist[this._hi]);
    }
  }

  redo() {
    this.flushHistory();
    if (this._hist && this._hi < this._hist.length - 1) {
      this._hi++;
      this.applySnapshot(this._hist[this._hi]);
    }
  }

  persistLocal() {
    const serialized = JSON.stringify(this.currentDoc());
    if (serialized === this._lastSaved) return;
    try {
      localStorage.setItem(SAVE_KEY, serialized);
      this._lastSaved = serialized;
      if (this._mounted && this.state.storageError) this.setState({ storageError: false });
    } catch {
      if (this._mounted && !this.state.storageError) this.setState({ storageError: true });
    }
  }

  saveState() {
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => {
      this.persistLocal();
      this.pushCloud();
    }, 300);
  }

  paintTree() {
    if (this.state.view !== "lab" || !this.root.current) return;
    const sig =
      this.state.nodes.map((n) => n.id + n.char + n.mode + (n.label || "")).join("|") +
      "|" +
      this.state.theme;
    if (sig === this._treeSig) return;
    this._treeSig = sig;
    const th = this.themes[this.state.theme];
    this.root.current.querySelectorAll("canvas[data-node]").forEach((cvEl) => {
      const cv = cvEl as HTMLCanvasElement;
      const n = this.state.nodes.find((x) => x.id === cv.getAttribute("data-node"));
      if (!n) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = cv.getBoundingClientRect();
      const w = Math.max(2, r.width),
        h = Math.max(2, r.height);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 " + Math.round(w * 0.62) + 'px "Instrument Serif", Georgia, serif';
      ctx.fillStyle = th.glyphInk;
      ctx.globalAlpha = 0.92;
      ctx.fillText(n.char, w / 2, h / 2 + w * 0.05);
      ctx.globalAlpha = 1;
    });
  }

  drawInto(canvas: HTMLCanvasElement, preset: { char: string; mode: Mode; params: Params; t?: number }) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(2, r.width),
      h = Math.max(2, r.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const th = this.themes[this.state.theme];
    const box = Math.min(w, h) * 0.78,
      ox = (w - box) / 2,
      oy = (h - box) / 2;
    const geo: Geo = { ctx, box, ox, oy, th, p: preset.params, t: preset.t == null ? 0.35 : preset.t };
    const saved = this.mask;
    this.mask = this.maskCache[preset.char] || (this.maskCache[preset.char] = this.buildMask(preset.char));
    this.paintMode(preset.mode, geo);
    ctx.globalAlpha = 1;
    this.mask = saved;
  }

  paintGallery() {
    if (this.state.view !== "gallery" || !this.root.current) return;
    this.root.current.querySelectorAll("canvas[data-preset]").forEach((cvEl) => {
      const cv = cvEl as HTMLCanvasElement;
      const i = +(cv.getAttribute("data-preset") || "0");
      const p = this.presets[i];
      if (p) {
        try {
          this.drawInto(cv, p);
        } catch (e) {}
      }
    });
  }

  paintExport() {
    if (!this.state.exportOpen) {
      if (this.exportRaf) {
        cancelAnimationFrame(this.exportRaf);
        this.exportRaf = null;
      }
      return;
    }
    if (this.exportRaf) return;
    this._et = this.t;
    this._elast = performance.now();
    const loop = () => {
      if (!this.state.exportOpen || !this.root.current) {
        this.exportRaf = null;
        return;
      }
      const cv = this.root.current.querySelector("canvas[data-export]") as HTMLCanvasElement | null;
      if (cv) {
        const now = performance.now();
        const dt = Math.min(0.05, (now - this._elast) / 1000);
        this._elast = now;
        if (!this.state.frozen) this._et += dt * (0.15 + this.state.params.speed * 1.5);
        try {
          this.renderExportPreview(cv, this._et);
        } catch (e) {}
      }
      this.exportRaf = requestAnimationFrame(loop);
    };
    this.exportRaf = requestAnimationFrame(loop);
  }

  renderExportPreview(cv: HTMLCanvasElement, t: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    const w = Math.max(2, r.width),
      h = Math.max(2, r.height);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = this.themes[this.state.theme];
    const bg =
      this.state.exportBg || this.state.exportFormat === "jpg"
        ? th.bg
        : ["gif", "webm"].includes(this.state.exportFormat)
          ? th.stage
          : null;
    this.renderFrame(
      ctx,
      Math.min(w, h),
      this.state.mode,
      this.state.params,
      this.state.char,
      this.state.theme,
      t,
      bg,
    );
  }

  exportNow() {
    if (this.state.exporting) return;
    if (this.state.exportFormat === "gif") return this.exportGif();
    if (this.state.exportFormat === "webm") return this.exportWebm();
    const doc = this.snapshot();
    const format = this.state.exportFormat;
    const size = EXPORT_SIZES[this.state.exportRes] || 2048;
    const off = document.createElement("canvas");
    off.width = off.height = size;
    const ctx = off.getContext("2d");
    if (!ctx) return;
    const bg = this.state.exportBg || format === "jpg" ? this.themes[doc.theme].bg : null;
    const filename = exportFilename(seedFrom(doc.char, doc.params), format, this.state.exportRes);
    this.setState({ exporting: true, notice: "" });
    try {
      this.renderFrame(ctx, size, doc.mode, doc.params, doc.char, doc.theme, this.t, bg, doc);
      off.toBlob(
        (blob) => {
          if (!this._mounted) return;
          this.setState({ exporting: false });
          if (blob) this.downloadBlob(blob, filename);
          else this.setState({ notice: "Image export failed. Try a smaller resolution." });
        },
        format === "jpg" ? "image/jpeg" : "image/png",
        0.92,
      );
    } catch {
      this.setState({ exporting: false, notice: "Image export failed. Try a smaller resolution." });
    }
  }

  downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  renderFrame(
    ctx: CanvasRenderingContext2D,
    size: number,
    mode: Mode,
    params: Params,
    char: string,
    theme: "light" | "dark",
    t: number,
    bgColor: string | null,
    appearance = { font: this.state.font, palette: this.state.palette },
  ) {
    const base = this.themes[theme];
    const th = {
      ...base,
      glyphInk: appearance.palette.ink || base.glyphInk,
      glyphAccent: appearance.palette.accent || base.glyphAccent,
    };
    ctx.clearRect(0, 0, size, size);
    if (bgColor) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, size, size);
    }
    const box = size * 0.78,
      ox = (size - box) / 2,
      oy = (size - box) / 2;
    const geo: Geo = { ctx, box, ox, oy, th, p: params, t };
    const saved = this.mask,
      sm = this.mouse.active;
    this.mouse.active = false;
    try {
      this.mask = this.maskFor(char, appearance.font);
      this.paintMode(mode, geo);
    } finally {
      ctx.globalAlpha = 1;
      this.mask = saved;
      this.mouse.active = sm;
    }
  }

  hexRgb(h: string): number[] {
    h = (h || "#000").replace("#", "");
    if (h.length === 3)
      h = h
        .split("")
        .map((c) => c + c)
        .join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  gifPalette(th: Theme, bgHex: string): number[][] {
    const bg = this.hexRgb(bgHex),
      ink = this.hexRgb(th.glyphInk),
      acc = this.hexRgb(th.glyphAccent);
    const ramp = (a: number[], b: number[], n: number) => {
      const o: number[][] = [];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1);
        o.push([
          Math.round(a[0] + (b[0] - a[0]) * t),
          Math.round(a[1] + (b[1] - a[1]) * t),
          Math.round(a[2] + (b[2] - a[2]) * t),
        ]);
      }
      return o;
    };
    const pal = [bg]
      .concat(ramp(bg, ink, 15))
      .concat(ramp(bg, acc, 10))
      .concat(ramp(ink, acc, 6));
    while (pal.length < 32) pal.push([0, 0, 0]);
    return pal.slice(0, 32);
  }

  nearestColor(pal: number[][], r: number, g: number, b: number): number {
    let best = 0,
      bd = 1e12;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const d = (p[0] - r) * (p[0] - r) + (p[1] - g) * (p[1] - g) + (p[2] - b) * (p[2] - b);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  lzw(minCode: number, indices: Uint8Array): number[] {
    const out: number[] = [];
    let cur = 0,
      curBits = 0;
    const clear = 1 << minCode,
      eoi = clear + 1;
    let codeSize = minCode + 1,
      next = eoi + 1,
      dict = new Map<number, number>();
    const emit = (code: number) => {
      cur |= code << curBits;
      curBits += codeSize;
      while (curBits >= 8) {
        out.push(cur & 0xff);
        cur >>= 8;
        curBits -= 8;
      }
    };
    emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i],
        key = (prefix << 8) | k,
        got = dict.get(key);
      if (got !== undefined) prefix = got;
      else {
        emit(prefix);
        dict.set(key, next);
        next++;
        // Decoder creates entries one emitted code behind the encoder.
        // Grow only after the boundary entry, so both read the same width.
        if (next > 1 << codeSize && codeSize < 12) codeSize++;
        if (next === 4096) {
          emit(clear);
          dict = new Map();
          next = eoi + 1;
          codeSize = minCode + 1;
        }
        prefix = k;
      }
    }
    emit(prefix);
    if (next === 1 << codeSize && codeSize < 12) codeSize++;
    emit(eoi);
    if (curBits > 0) out.push(cur & 0xff);
    return out;
  }

  gifEncode(frames: Uint8Array[], w: number, h: number, pal: number[][], delayCs: number): number[] {
    const b: number[] = [];
    const push = (...x: number[]) => {
      for (const v of x) b.push(v & 0xff);
    };
    const pstr = (s: string) => {
      for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i));
    };
    pstr("GIF89a");
    push(w & 0xff, (w >> 8) & 0xff, h & 0xff, (h >> 8) & 0xff);
    push(0x80 | (4 << 4) | 4, 0, 0);
    for (let i = 0; i < 32; i++) {
      const c = pal[i] || [0, 0, 0];
      push(c[0], c[1], c[2]);
    }
    push(0x21, 0xff, 0x0b);
    pstr("NETSCAPE2.0");
    push(0x03, 0x01, 0x00, 0x00, 0x00);
    const minCode = 5;
    for (const idx of frames) {
      push(0x21, 0xf9, 0x04, 0x00, delayCs & 0xff, (delayCs >> 8) & 0xff, 0x00, 0x00);
      push(0x2c, 0, 0, 0, 0, w & 0xff, (w >> 8) & 0xff, h & 0xff, (h >> 8) & 0xff, 0x00);
      push(minCode);
      const data = this.lzw(minCode, idx);
      let i = 0;
      while (i < data.length) {
        const n = Math.min(255, data.length - i);
        push(n);
        for (let j = 0; j < n; j++) push(data[i + j]);
        i += n;
      }
      push(0x00);
    }
    push(0x3b);
    return b;
  }

  exportGif() {
    const size = 360,
      frames = 18,
      dt = 0.2;
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const ctx = off.getContext("2d");
    if (!ctx) return;
    const th = this.themedGlyph(this.state.theme);
    const bg = this.state.exportBg ? th.bg : th.stage;
    const pal = this.gifPalette(th, bg);
    const cache = new Int16Array(32768).fill(-1);
    const idxFrames: Uint8Array[] = [];
    for (let f = 0; f < frames; f++) {
      this.renderFrame(
        ctx,
        size,
        this.state.mode,
        this.state.params,
        this.state.char,
        this.state.theme,
        f * dt,
        bg,
      );
      const data = ctx.getImageData(0, 0, size, size).data;
      const idx = new Uint8Array(size * size);
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const r = data[i],
          g = data[i + 1],
          bch = data[i + 2];
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (bch >> 3);
        let ci = cache[key];
        if (ci < 0) {
          ci = this.nearestColor(pal, r, g, bch);
          cache[key] = ci;
        }
        idx[p] = ci;
      }
      idxFrames.push(idx);
    }
    const bytes = this.gifEncode(idxFrames, size, size, pal, 6);
    this.downloadBlob(
      new Blob([new Uint8Array(bytes)], { type: "image/gif" }),
      "glyph-" + seedFrom(this.state.char, this.state.params) + ".gif",
    );
  }

  exportWebm() {
    const size = 512;
    const doc = this.snapshot();
    const off = document.createElement("canvas");
    off.width = off.height = size;
    const ctx = off.getContext("2d");
    if (!ctx) return;
    const fallback = () => {
      this.setState({ notice: "Video recording is unavailable in this browser. Exported GIF instead." });
      this.exportGif();
    };
    if (!window.MediaRecorder || !off.captureStream) return fallback();
    const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
    const mime = candidates.find((type) => MediaRecorder.isTypeSupported(type));
    let stream: MediaStream | undefined;
    let rec: MediaRecorder;
    try {
      stream = off.captureStream(30);
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      return fallback();
    }
    const actualMime = rec.mimeType || mime || "video/webm";
    const ext = actualMime.includes("mp4") ? "mp4" : "webm";
    const chunks: Blob[] = [];
    let frame: number | null = null;
    let cancelled = false;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (frame !== null) cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      this._cancelRecording = null;
    };
    this._cancelRecording = () => {
      cancelled = true;
      if (rec.state !== "inactive") rec.stop();
      cleanup();
    };
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onerror = () => {
      cancelled = true;
      cleanup();
      if (rec.state !== "inactive") rec.stop();
      if (this._mounted)
        this.setState({ exporting: false, notice: "Video recording failed. Try GIF instead." });
    };
    rec.onstop = () => {
      cleanup();
      if (!this._mounted || cancelled) return;
      this.setState({ exporting: false });
      if (!chunks.length) {
        this.setState({ notice: "Video recording produced no frames. Try GIF instead." });
        return;
      }
      this.downloadBlob(
        new Blob(chunks, { type: actualMime }),
        exportFilename(seedFrom(doc.char, doc.params), ext, ""),
      );
      if (ext === "mp4")
        this.setState({ notice: "This browser recorded MP4. Your download uses the .mp4 extension." });
    };
    const th = this.themes[doc.theme];
    const bg = this.state.exportBg ? th.bg : th.stage;
    const phase = this.t;
    const start = performance.now();
    const loop = () => {
      const elapsed = (performance.now() - start) / 1000;
      try {
        this.renderFrame(
          ctx,
          size,
          doc.mode,
          doc.params,
          doc.char,
          doc.theme,
          phase + elapsed * (0.15 + doc.params.speed * 1.5),
          bg,
          doc,
        );
        if (elapsed < 3) frame = requestAnimationFrame(loop);
        else rec.stop();
      } catch {
        rec.onerror?.(new ErrorEvent("error"));
      }
    };
    this.setState({ exporting: true, notice: "" });
    try {
      rec.start();
      loop();
    } catch {
      cancelled = true;
      cleanup();
      this.setState({ exporting: false, notice: "Video recording failed. Try GIF instead." });
    }
  }

  fallbackCopy(text: string) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    } catch (e) {}
  }

  shareUrl(): string {
    const s = this.state;
    const obj = { c: s.char, m: s.mode, f: s.font, p: s.params, pal: s.palette, th: s.theme, t: this.t };
    return location.origin + location.pathname + "#g=" + encodeURIComponent(JSON.stringify(obj));
  }

  copyShare() {
    const url = this.shareUrl();
    const done = () => {
      this.setState({ shared: true });
      setTimeout(() => this.setState({ shared: false }), 1700);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, () => {
          this.fallbackCopy(url);
          done();
        });
      } else {
        this.fallbackCopy(url);
        done();
      }
    } catch (e) {
      this.fallbackCopy(url);
      done();
    }
  }

  copyEmbed() {
    const code = this.buildEmbedCode();
    const done = () => {
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 1600);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(done, () => {
          this.fallbackCopy(code);
          done();
        });
      } else {
        this.fallbackCopy(code);
        done();
      }
    } catch (e) {
      this.fallbackCopy(code);
      done();
    }
  }

  buildEmbedCode(): string {
    const s = this.state;
    const th = this.themedGlyph(s.theme);
    const cfg = {
      mode: s.mode,
      char: s.char,
      ink: th.glyphInk,
      accent: th.glyphAccent,
      stage: s.exportBg ? th.bg : th.stage,
      p: s.params,
    };
    const j = JSON.stringify(cfg);
    const OPEN = "<scr" + "ipt>",
      CLOSE = "</scr" + "ipt>";
    return (
      '<div style="width:280px;height:280px">\n' +
      '<canvas id="gg-glyph" width="560" height="560" style="width:100%;height:100%;display:block"></canvas>\n' +
      '<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap" rel="stylesheet">\n' +
      OPEN +
      "(function(){\n" +
      "var C=" +
      j +
      ";\n" +
      'var cv=document.getElementById("gg-glyph"),x=cv.getContext("2d"),W=cv.width,H=cv.height,S=320;\n' +
      'var mc=document.createElement("canvas");mc.width=mc.height=S;var mx=mc.getContext("2d"),MD;\n' +
      'function mask(){mx.clearRect(0,0,S,S);mx.fillStyle="#000";mx.textAlign="center";mx.textBaseline="middle";mx.font="700 240px \'Instrument Serif\',Georgia,serif";mx.fillText(C.char,S/2,S/2+12);MD=mx.getImageData(0,0,S,S).data;}\n' +
      "mask();if(document.fonts&&document.fonts.load){document.fonts.load(\"700 240px 'Instrument Serif'\").then(mask);}\n" +
      "function smp(u,v){if(u<0||u>1||v<0||v>1)return 0;var ix=Math.min(S-1,Math.max(0,u*S|0)),iy=Math.min(S-1,Math.max(0,v*S|0));return MD[(iy*S+ix)*4+3];}\n" +
      "function fd(t){return t*t*(3-2*t);}function lp(a,b,t){return a+(b-a)*t;}function hs(i,j){var n=Math.sin(i*127.1+j*311.7)*43758.5453;return n-Math.floor(n);}\n" +
      "function vn(x,y){var ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,a=hs(ix,iy),b=hs(ix+1,iy),c=hs(ix,iy+1),d=hs(ix+1,iy+1),ux=fd(fx),uy=fd(fy);return lp(lp(a,b,ux),lp(c,d,ux),uy);}\n" +
      "var p=C.p,t=0;\n" +
      "function frame(){t+=0.016*(0.15+p.speed*1.5);x.clearRect(0,0,W,H);x.fillStyle=C.stage;x.fillRect(0,0,W,H);var box=Math.min(W,H)*0.8,ox=(W-box)/2,oy=(H-box)/2,thr=34+(1-p.weight)*120;\n" +
      'if(C.mode==="dots"||C.mode==="contour"){var st=Math.max(6,11-Math.round(p.legibility*3)-Math.round(p.density*3)),ns=0.008+p.scale*0.03;for(var gy=0;gy<box;gy+=st)for(var gx=0;gx<box;gx+=st){var a=smp(gx/box,gy/box);if(a<thr)continue;if(C.mode==="contour"){var ed=smp((gx-st)/box,gy/box)<thr||smp((gx+st)/box,gy/box)<thr||smp(gx/box,(gy-st)/box)<thr||smp(gx/box,(gy+st)/box)<thr;if(!ed)continue;}var n=vn(gx*ns+t*(0.3+p.flow),gy*ns-t*0.12*p.flow),ang=n*6.2832,disp=(n-0.5)*2*(5+p.strength*58)*(0.35+p.maxwarp),X=ox+gx+Math.cos(ang)*disp,Y=oy+gy+Math.sin(ang)*disp;x.beginPath();x.fillStyle=n>0.82?C.accent:C.ink;x.globalAlpha=0.35+(a/255)*0.5;x.arc(X,Y,Math.max(0.6,(a/255)*(0.8+p.weight*2.5)),0,6.2832);x.fill();}}\n' +
      'else if(C.mode==="hatch"){var st=Math.max(5,9-Math.round(p.density*4)),ln=4+p.weight*11;x.lineWidth=0.6+p.weight*1.7;x.lineCap="round";for(var gy=0;gy<box;gy+=st)for(var gx=0;gx<box;gx+=st){var a=smp(gx/box,gy/box);if(a<thr)continue;var n=vn(gx*0.02+t*(0.3+p.flow),gy*0.02-t*0.1*p.flow),ang=n*6.2832+t*(0.2+p.speed)+p.contrast*3,l=ln*(0.5+a/255),dx=Math.cos(ang)*l*0.5,dy=Math.sin(ang)*l*0.5;x.beginPath();x.strokeStyle=n>0.8?C.accent:C.ink;x.globalAlpha=0.4+(a/255)*0.5;x.moveTo(ox+gx-dx,oy+gy-dy);x.lineTo(ox+gx+dx,oy+gy+dy);x.stroke();}}\n' +
      'else{var vert=C.mode==="ribbon",rs=Math.max(3,10-Math.round(p.density*6)),amp=3+p.strength*34;x.lineWidth=0.7+p.weight*2.6;x.lineCap="round";var row=0;for(var s2=0;s2<box;s2+=rs){var acc=row%6===0;row++;var started=false;x.beginPath();for(var q=0;q<=box;q+=3){var u=vert?s2/box:q/box,v=vert?q/box:s2/box,a2=smp(u,v);if(a2>thr){var n2=vn((vert?s2:q)*0.018+t*(0.3+p.flow),(vert?q:s2)*0.03),off=(n2-0.5)*2*amp*(0.35+p.maxwarp),X2=vert?ox+s2+off:ox+q,Y2=vert?oy+q:oy+s2+off;if(!started){x.moveTo(X2,Y2);started=true;}else x.lineTo(X2,Y2);}else if(started){x.strokeStyle=acc?C.accent:C.ink;x.globalAlpha=0.85;x.stroke();x.beginPath();started=false;}}if(started){x.strokeStyle=acc?C.accent:C.ink;x.globalAlpha=0.85;x.stroke();}}}\n' +
      "x.globalAlpha=1;requestAnimationFrame(frame);}\n" +
      "frame();\n" +
      "})();" +
      CLOSE +
      "\n" +
      "</div>"
    );
  }

  buildMask(char: string, font?: string) {
    const S = 320;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const x = c.getContext("2d")!;
    x.clearRect(0, 0, S, S);
    x.fillStyle = "#000";
    x.textAlign = "center";
    x.textBaseline = "middle";
    const fam = font || "Instrument Serif";
    let size = 240;
    x.font = "700 " + size + 'px "' + fam + '", Georgia, serif';
    const mw = x.measureText(char || "?").width || 1,
      maxW = S * 0.84;
    if (mw > maxW) {
      size = Math.max(46, Math.floor((size * maxW) / mw));
      x.font = "700 " + size + 'px "' + fam + '", Georgia, serif';
    }
    x.fillText(char || "?", S / 2, S / 2 + size * 0.05);
    return { data: x.getImageData(0, 0, S, S).data, w: S, h: S };
  }

  maskFor(char: string, font?: string) {
    const f = font || "Instrument Serif";
    const k = (char || "?") + "|" + f;
    return this.maskCache[k] || (this.maskCache[k] = this.buildMask(char, f));
  }

  sample(u: number, v: number): number {
    const m = this.mask;
    if (!m || u < 0 || u > 1 || v < 0 || v > 1) return 0;
    const ix = Math.min(m.w - 1, Math.max(0, Math.floor(u * m.w)));
    const iy = Math.min(m.h - 1, Math.max(0, Math.floor(v * m.h)));
    return m.data[(iy * m.w + ix) * 4 + 3];
  }

  fade(t: number) {
    return t * t * (3 - 2 * t);
  }
  lerp(a: number, b: number, t: number) {
    return a + (b - a) * t;
  }
  hash(i: number, j: number) {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  vnoise(x: number, y: number) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy;
    const a = this.hash(ix, iy),
      b = this.hash(ix + 1, iy),
      c = this.hash(ix, iy + 1),
      d = this.hash(ix + 1, iy + 1);
    const ux = this.fade(fx),
      uy = this.fade(fy);
    return this.lerp(this.lerp(a, b, ux), this.lerp(c, d, ux), uy);
  }

  setup() {
    const canvas = this.can.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(2, r.width),
      h = Math.max(2, r.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  cursor(x: number, y: number): [number, number] {
    if (!this.mouse.active) return [0, 0];
    const dx = x - this.mouse.x,
      dy = y - this.mouse.y;
    const dist = Math.hypot(dx, dy);
    const R = 150;
    if (dist > R || dist < 0.001) return [0, 0];
    const push = (1 - dist / R) * 26;
    return [(dx / dist) * push, (dy / dist) * push];
  }

  draw() {
    const cv = document.querySelector("canvas[data-stage]") as HTMLCanvasElement | null;
    if (!cv) return;
    (this.can as any).current = cv;
    const _ch = this.state.char || "?";
    const _fk = _ch + "|" + (this.state.font || "Instrument Serif");
    if (this._maskKey !== _fk || !this.mask) {
      try {
        this.mask = this.maskFor(_ch, this.state.font);
        this._maskKey = _fk;
      } catch (e) {
        return;
      }
    }
    const { ctx, w, h } = this.setup();
    const th = this.themedGlyph(this.state.theme);
    ctx.clearRect(0, 0, w, h);
    const box = Math.min(w, h) * 0.8;
    const ox = (w - box) / 2,
      oy = (h - box) / 2;
    const geo: Geo = { ctx, w, h, box, ox, oy, th, p: this.state.params, t: this.t };
    this.paintMode(this.state.mode, geo);
    ctx.globalAlpha = 1;
    if (!this.ready) {
      this.ready = true;
      this.setState({ ready: true });
    }
  }

  drawDots({ ctx, box, ox, oy, th, p, t }: Geo) {
    const step = Math.max(6, 11 - Math.round(p.legibility * 3) - Math.round(p.density * 3));
    const nScale = 0.008 + p.scale * 0.03;
    const thr = 34 + (1 - p.weight) * 120;
    for (let gy = 0; gy < box; gy += step) {
      for (let gx = 0; gx < box; gx += step) {
        const a = this.sample(gx / box, gy / box);
        if (a < thr) continue;
        const n = this.vnoise(gx * nScale + t * (0.3 + p.flow), gy * nScale - t * 0.12 * p.flow);
        const ang = n * 6.2831853;
        const disp = (n - 0.5) * 2 * (5 + p.strength * 58) * (0.35 + p.maxwarp);
        let x = ox + gx + Math.cos(ang) * disp,
          y = oy + gy + Math.sin(ang) * disp;
        const cp = this.cursor(x, y);
        x += cp[0];
        y += cp[1];
        const rad = Math.max(
          0.5,
          (a / 255) * (0.7 + p.weight * 2.5) * (0.7 + p.spikes * 1.6 * (0.5 + Math.abs(n - 0.5))),
        );
        ctx.beginPath();
        ctx.fillStyle = n > 0.82 ? th.glyphAccent : th.glyphInk;
        ctx.globalAlpha = 0.3 + (a / 255) * (0.35 + p.contrast * 0.5);
        ctx.arc(x, y, rad, 0, 6.2831853);
        ctx.fill();
      }
    }
  }

  drawLines({ ctx, box, ox, oy, th, p, t }: Geo, vertical: boolean) {
    const rowStep = Math.max(3, 10 - Math.round(p.density * 6));
    const amp = 3 + p.strength * 34;
    ctx.lineWidth = 0.7 + p.weight * 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const thr = 34 + (1 - p.weight) * 120;
    let line = 0;
    for (let s = 0; s < box; s += rowStep) {
      const accent = line % 6 === 0;
      line++;
      let started = false;
      ctx.beginPath();
      for (let q = 0; q <= box; q += 3) {
        const u = vertical ? s / box : q / box;
        const v = vertical ? q / box : s / box;
        const a = this.sample(u, v);
        if (a > thr) {
          const n = this.vnoise((vertical ? s : q) * 0.018 + t * (0.3 + p.flow), (vertical ? q : s) * 0.03);
          const off = (n - 0.5) * 2 * amp * (0.35 + p.maxwarp);
          let x = vertical ? ox + s + off : ox + q;
          let y = vertical ? oy + q : oy + s + off;
          const cp = this.cursor(x, y);
          x += cp[0];
          y += cp[1];
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        } else if (started) {
          ctx.strokeStyle = accent ? th.glyphAccent : th.glyphInk;
          ctx.globalAlpha = 0.85;
          ctx.stroke();
          ctx.beginPath();
          started = false;
        }
      }
      if (started) {
        ctx.strokeStyle = accent ? th.glyphAccent : th.glyphInk;
        ctx.globalAlpha = 0.85;
        ctx.stroke();
      }
    }
  }

  drawContour({ ctx, box, ox, oy, th, p, t }: Geo) {
    const step = Math.max(4, 8 - Math.round(p.density * 3));
    const e = step;
    const thr = 40 + (1 - p.weight) * 110;
    const nScale = 0.01 + p.scale * 0.028;
    for (let gy = 0; gy < box; gy += step) {
      for (let gx = 0; gx < box; gx += step) {
        const a = this.sample(gx / box, gy / box);
        if (a < thr) continue;
        const edge =
          this.sample((gx - e) / box, gy / box) < thr ||
          this.sample((gx + e) / box, gy / box) < thr ||
          this.sample(gx / box, (gy - e) / box) < thr ||
          this.sample(gx / box, (gy + e) / box) < thr;
        const n = this.vnoise(gx * nScale + t * (0.3 + p.flow), gy * nScale - t * 0.1 * p.flow);
        if (edge) {
          const ang = n * 6.2831853;
          const disp = (n - 0.5) * 2 * (4 + p.strength * 46) * (0.35 + p.maxwarp);
          let x = ox + gx + Math.cos(ang) * disp,
            y = oy + gy + Math.sin(ang) * disp;
          const cp = this.cursor(x, y);
          x += cp[0];
          y += cp[1];
          ctx.beginPath();
          ctx.fillStyle = n > 0.6 ? th.glyphAccent : th.glyphInk;
          ctx.globalAlpha = 0.9;
          ctx.arc(x, y, 1.1 + p.weight * 2.2 + p.spikes * 1.4, 0, 6.2831853);
          ctx.fill();
        } else if (n > 0.78) {
          let x = ox + gx,
            y = oy + gy;
          const cp = this.cursor(x, y);
          x += cp[0];
          y += cp[1];
          ctx.beginPath();
          ctx.fillStyle = th.glyphInk;
          ctx.globalAlpha = 0.12 + p.contrast * 0.18;
          ctx.arc(x, y, 0.8, 0, 6.2831853);
          ctx.fill();
        }
      }
    }
  }

  drawHatch({ ctx, box, ox, oy, th, p, t }: Geo) {
    const step = Math.max(5, 9 - Math.round(p.density * 4));
    const thr = 34 + (1 - p.weight) * 120;
    const len = 4 + p.weight * 11;
    ctx.lineWidth = 0.6 + p.weight * 1.7;
    ctx.lineCap = "round";
    for (let gy = 0; gy < box; gy += step)
      for (let gx = 0; gx < box; gx += step) {
        const a = this.sample(gx / box, gy / box);
        if (a < thr) continue;
        const n = this.vnoise(gx * 0.02 + t * (0.3 + p.flow), gy * 0.02 - t * 0.1 * p.flow);
        const ang = n * 6.2831853 + t * (0.2 + p.speed) + p.contrast * 3;
        const l = len * (0.5 + a / 255);
        let x = ox + gx,
          y = oy + gy;
        const cp = this.cursor(x, y);
        x += cp[0];
        y += cp[1];
        const dx = Math.cos(ang) * l * 0.5,
          dy = Math.sin(ang) * l * 0.5;
        ctx.beginPath();
        ctx.strokeStyle = n > 0.8 ? th.glyphAccent : th.glyphInk;
        ctx.globalAlpha = 0.4 + (a / 255) * 0.5;
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
    ctx.globalAlpha = 1;
  }

  paintMode(mode: Mode, geo: Geo) {
    if (mode === "dots") this.drawDots(geo);
    else if (mode === "scan") this.drawLines(geo, false);
    else if (mode === "ribbon") this.drawLines(geo, true);
    else if (mode === "hatch") this.drawHatch(geo);
    else this.drawContour(geo);
  }

  themedGlyph(name: "light" | "dark"): Theme {
    const t = this.themes[name];
    const pal = this.state.palette || { ink: "", accent: "" };
    return { ...t, glyphInk: pal.ink || t.glyphInk, glyphAccent: pal.accent || t.glyphAccent };
  }

  setChar(char: string) {
    const ch =
      Array.from(char || "")
        .slice(0, 6)
        .join("") || "?";
    this.setState({ char: ch });
  }

  loadPreset(p: { char: string; mode: Mode; params: Params }, openExp: boolean) {
    this.setState({
      char: p.char,
      mode: p.mode,
      params: { ...p.params },
      activeId: null,
      view: openExp ? this.state.view : "lab",
      exportOpen: !!openExp,
    });
    if (openExp) setTimeout(() => this.paintExport(), 40);
  }

  selectNode(id: string) {
    const n = this.state.nodes.find((x) => x.id === id);
    if (!n) return;
    this.setState({ activeId: id, char: n.char, mode: n.mode, params: { ...n.params } });
  }

  setMate(id: string) {
    this.setState((s) => ({ mateId: s.mateId === id ? null : id }));
  }

  reparent(dragId: string | null, targetId: string) {
    if (!dragId || dragId === targetId) return;
    this.setState((s) => {
      const drag = s.nodes.find((n) => n.id === dragId),
        target = s.nodes.find((n) => n.id === targetId);
      if (!drag || !target || drag.parent == null) return {} as any;
      const desc = descendants(dragId, s.nodes);
      if (desc.has(targetId) || drag.parent2 === targetId) return {} as any;
      return { nodes: s.nodes.map((n) => (n.id === dragId ? { ...n, parent: targetId } : n)) };
    });
  }

  renameNode(id: string) {
    const n = this.state.nodes.find((x) => x.id === id);
    if (!n) return;
    let name: string | null;
    try {
      name = window.prompt("Rename node", n.label || n.kind);
    } catch (e) {
      name = null;
    }
    if (name == null) return;
    name = name.trim().slice(0, 18);
    this.setState((s) => ({
      nodes: s.nodes.map((x) => (x.id === id ? { ...x, label: name || undefined } : x)),
    }));
  }

  commit(kind: string) {
    this.flushHistory();
    if (this.state.nodes.length >= MAX_NODES) {
      this.setState({ notice: "Lineage limit reached (400 nodes). Delete a branch to continue." });
      return;
    }
    this.setState(
      (s) => {
        const A = s.nodes.find((n) => n.id === s.activeId);
        if (kind === "breed" && (!A || !s.mateId || s.mateId === A.id)) return null;
        let id: string;
        do {
          id = "n" + this.nid;
          this.nid = this.nid >= Number.MAX_SAFE_INTEGER ? 1 : this.nid + 1;
        } while (s.nodes.some((n) => n.id === id));
        let node: GNode;
        if (kind === "fork")
          node = {
            id,
            char: s.char,
            kind: "fork",
            parent: A?.id ?? null,
            parent2: null,
            mode: s.mode,
            params: { ...s.params },
          };
        else if (kind === "breed") {
          const mate = s.nodes.find((n) => n.id === s.mateId);
          if (!A || !mate || mate.id === A.id) return {} as any;
          node = {
            id,
            char: s.char,
            kind: "breed",
            parent: A?.id ?? null,
            parent2: mate.id,
            mode: s.mode,
            params: blend(s.params, mate.params),
          };
        } else {
          node = {
            id,
            char: s.char,
            kind: s.mut === "random" ? "mutate" : s.mut,
            parent: A?.id ?? null,
            parent2: null,
            mode: s.mode,
            params: applyMutation(s.params, s.mut),
          };
        }
        return {
          nodes: [...s.nodes, node],
          activeId: id,
          char: node.char,
          mode: node.mode,
          params: { ...node.params },
        };
      },
      () => {
        this.flushHistory();
        this.forceUpdate();
      },
    );
  }

  deleteNode(id: string) {
    this.setState((s) => {
      const target = s.nodes.find((n) => n.id === id);
      if (!target || target.parent == null) return {} as any;
      const desc = descendants(id, s.nodes);
      desc.add(id);
      const remaining = s.nodes.filter((n) => !desc.has(n.id));
      if (!remaining.length) return {} as any;
      let activeId = s.activeId;
      if (activeId && desc.has(activeId))
        activeId =
          target.parent && remaining.some((n) => n.id === target.parent) ? target.parent : remaining[0].id;
      const an = remaining.find((n) => n.id === activeId) || remaining[0];
      const mateId = s.mateId && desc.has(s.mateId) ? null : s.mateId;
      if (s.activeId === null) return { nodes: remaining, mateId };
      return {
        nodes: remaining,
        activeId: an.id,
        mateId,
        char: an.char,
        mode: an.mode,
        params: { ...an.params },
      };
    });
  }

  renderVals(): any {
    const s = this.state;
    this.startLoop();
    const chipBase =
      "display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 8px;border-radius:7px;font-size:11px;cursor:pointer;font-family:inherit;transition:background .15s,color .15s,border-color .15s;";
    const kinds = ["random", "soften", "sharpen", "grow", "erode", "distort", "pulse"];
    const chips = kinds.map((k) => ({
      label: cap(k),
      key: k,
      style:
        chipBase +
        (k === s.mut
          ? "background:var(--ink);color:var(--bg);border:1px solid var(--ink);"
          : "background:transparent;color:var(--ink);border:1px solid var(--line);"),
      onClick: () => this.setState({ mut: k }),
    }));
    const set: Record<string, (e: any) => void> = {};
    (Object.keys(s.params) as (keyof Params)[]).forEach((k) => {
      set[k] = (e: any) => {
        const v = parseFloat(e.currentTarget.value);
        this.setState((st2) => ({ params: { ...st2.params, [k]: v } }));
      };
    });
    const lbl: Record<string, string> = {};
    for (const k in s.params) lbl[k] = (s.params as any)[k].toFixed(2);

    const modeBtnBase =
      "display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:11px 12px;border-radius:9px;cursor:pointer;font-family:inherit;text-align:left;transition:background .15s,border-color .15s,color .15s;";
    const modeBtns = this.modeList.map((x) => ({
      title: x.t,
      desc: x.d,
      style:
        modeBtnBase +
        (x.m === s.mode
          ? "background:var(--ink);color:var(--bg);border:1px solid var(--ink);"
          : "background:var(--field);color:var(--ink);border:1px solid var(--line);"),
      onClick: () => this.setState({ mode: x.m }),
    }));

    const navItems = this.navList.map((n, i) => {
      const active = s.section === n.s;
      const style =
        "width:100%;display:flex;align-items:center;gap:12px;padding:12px 20px;background:" +
        (active ? "var(--panel2)" : "transparent") +
        ";border:0;border-bottom:1px solid var(--line);border-left:2px solid " +
        (active ? "var(--accent)" : "transparent") +
        ";cursor:pointer;color:var(--ink);font-family:inherit;";
      return {
        index: String(i + 1).padStart(2, "0"),
        label: n.t,
        tick: active ? "●" : "",
        style,
        onClick: () => this.setState({ section: n.s }),
      };
    });

    const nodes = s.nodes;
    const byId: Record<string, GNode> = Object.create(null);
    nodes.forEach((n) => {
      byId[n.id] = n;
    });
    const depthOf = (n: GNode) => {
      let d = 0,
        p = n.parent,
        g = 0;
      while (p != null && byId[p] && g < 40) {
        d++;
        p = byId[p].parent;
        g++;
      }
      return d;
    };
    const colW = 152,
      rowH = 70,
      pad = 16,
      NODE = 46;
    const rowByGen: Record<number, number> = {};
    const pos: Record<string, { gen: number; r: number }> = Object.create(null);
    nodes.forEach((n) => {
      const gen = depthOf(n);
      const r = rowByGen[gen] || 0;
      rowByGen[gen] = r + 1;
      pos[n.id] = { gen, r };
    });
    const treeNodes = nodes.map((n) => {
      const pp = pos[n.id];
      const x = pad + pp.gen * colW,
        y = pad + pp.r * rowH;
      return {
        id: n.id,
        char: n.char,
        kind: n.kind,
        active: n.id === s.activeId,
        isMate: n.id === s.mateId,
        canDelete: n.parent != null,
        showMate: n.id !== s.activeId,
        showDelete: n.parent != null,
        tileStyle:
          "position:relative;width:46px;height:46px;border-radius:9px;overflow:hidden;background:var(--field);border:1px solid var(--line);" +
          (n.id === s.activeId
            ? "outline:2px solid var(--accent);outline-offset:2px;"
            : n.id === s.mateId
              ? "outline:2px dashed var(--accent);outline-offset:2px;"
              : ""),
        mateBtnStyle:
          "width:21px;height:21px;border-radius:50%;border:1px solid " +
          (n.id === s.mateId ? "var(--accent)" : "var(--line-strong)") +
          ";background:" +
          (n.id === s.mateId ? "var(--accent)" : "var(--panel)") +
          ";color:" +
          (n.id === s.mateId ? "#fff" : "var(--ink)") +
          ";cursor:pointer;font-size:10px;line-height:1;display:grid;place-items:center;",
        kindLabel: n.label || n.kind,
        modeIcon: MODE_ICON[n.mode] || "·",
        modeTitle: MODE_NAME[n.mode] || n.mode,
        draggable: n.parent != null,
        left: x + "px",
        top: y + "px",
        _x: x,
        _cy: y + NODE / 2,
        _xr: x + NODE,
        onClick: () => this.selectNode(n.id),
        onDblClick: () => this.renameNode(n.id),
        onDragStart: (e: any) => {
          this._dragId = n.id;
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            try {
              e.dataTransfer.setData("text/plain", n.id);
            } catch (x2) {}
          }
        },
        onDragOver: (e: any) => {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        },
        onDrop: (e: any) => {
          e.preventDefault();
          const id = this._dragId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
          this.reparent(id, n.id);
          this._dragId = null;
        },
        onDelete: (e: any) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.deleteNode(n.id);
        },
        onMate: (e: any) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.setMate(n.id);
        },
      };
    });
    const maxGen = Math.max(0, ...Object.values(pos).map((p) => p.gen));
    const maxRowCount = Math.max(1, ...Object.values(rowByGen));
    const treeW = pad * 2 + maxGen * colW + NODE;
    const treeH = pad * 2 + (maxRowCount - 1) * rowH + NODE + 24;
    const tnById: Record<string, any> = {};
    treeNodes.forEach((t) => {
      tnById[t.id] = t;
    });
    const treeEdges: { d: string; style: string }[] = [];
    nodes.forEach((n) => {
      const c = tnById[n.id];
      const dx = colW * 0.42;
      const mk = (pid: string, breed: boolean) => {
        const pn = tnById[pid];
        if (!pn) return;
        const d =
          "M " +
          pn._xr +
          " " +
          pn._cy +
          " C " +
          (pn._xr + dx) +
          " " +
          pn._cy +
          ", " +
          (c._x - dx) +
          " " +
          c._cy +
          ", " +
          c._x +
          " " +
          c._cy;
        treeEdges.push({
          d,
          style: breed
            ? "stroke:var(--accent);stroke-width:1.5;fill:none;stroke-dasharray:3 3;"
            : "stroke:var(--line-strong);stroke-width:1.5;fill:none;",
        });
      };
      if (n.parent != null) mk(n.parent, false);
      if (n.parent2 != null) mk(n.parent2, true);
    });
    const nodeCountLabel = String(nodes.length).padStart(2, "0");
    const mateNode = nodes.find((n) => n.id === s.mateId);
    const activeNode = nodes.find((n) => n.id === s.activeId) || nodes[0];
    const canBreed = !!(s.activeId && mateNode && mateNode.id !== s.activeId);
    const rowStyle = () =>
      "display:grid;grid-template-columns:1fr auto auto;gap:16px;align-items:baseline;padding:7px 0;border-bottom:1px solid var(--line);font-family:'Geist Mono',monospace;font-size:11px;";
    const numStyle = (ch: boolean) =>
      "text-align:right;min-width:44px;font-variant-numeric:tabular-nums;" +
      (ch ? "color:var(--accent);" : "color:var(--muted);");
    const compareRows =
      !activeNode || !mateNode
        ? []
        : (() => {
            const A = activeNode,
              B = mateNode,
              rows: any[] = [];
            const add = (label: string, a: any, b: any) => {
              const ch = String(a) !== String(b);
              rows.push({
                label,
                a: String(a),
                b: String(b),
                rowStyle: rowStyle(),
                aStyle: numStyle(ch),
                labelStyle:
                  "color:" +
                  (ch ? "var(--ink)" : "var(--muted)") +
                  ";text-transform:uppercase;letter-spacing:0.08em;",
              });
            };
            add("Char", A.char, B.char);
            add("Mode", MODE_NAME[A.mode] || A.mode, MODE_NAME[B.mode] || B.mode);
            (Object.keys(A.params) as (keyof Params)[]).forEach((k) =>
              add(k as string, (A.params[k] || 0).toFixed(2), (B.params[k] || 0).toFixed(2)),
            );
            return rows;
          })();

    const modeName = (this.modeList.find((x) => x.m === s.mode) || ({} as any)).t || "Dots";
    const secLabelMap: Record<string, string> = {
      genome: "Genome",
      noise: "Noise",
      shape: "Shape",
      motion: "Motion",
      palette: "Palette",
      export: "Export",
    };
    const secIndex = String(this.navList.findIndex((n) => n.s === s.section) + 1).padStart(2, "0");

    const seg = (active: boolean) =>
      "height:30px;padding:0 15px;border-radius:100px;border:0;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;transition:background .15s,color .15s;" +
      (active ? "background:var(--ink);color:var(--bg);" : "background:transparent;color:var(--muted);");
    const modeNameOf = (mm: string) => MODE_NAME[mm] || mm;
    const chipB =
      "height:30px;padding:0 13px;border-radius:100px;font-size:11px;cursor:pointer;font-family:inherit;transition:background .15s,color .15s,border-color .15s;";
    const galleryChips = ["all", "dots", "scan", "ribbon", "contour"].map((fl) => ({
      label: fl === "all" ? "All" : modeNameOf(fl),
      style:
        chipB +
        (s.galleryFilter === fl
          ? "background:var(--ink);color:var(--bg);border:1px solid var(--ink);"
          : "background:transparent;color:var(--ink);border:1px solid var(--line);"),
      onClick: () => this.setState({ galleryFilter: fl }),
    }));
    const cards = this.presets
      .map((p, idx) => ({
        idx,
        name: p.name,
        char: p.char,
        modeName: modeNameOf(p.mode),
        seed: seedFrom(p.char, p.params),
        show: s.galleryFilter === "all" || s.galleryFilter === p.mode,
        onOpen: () => this.loadPreset(p, false),
        onExport: (e: any) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.loadPreset(p, true);
        },
        delay: "0ms",
      }))
      .filter((c) => c.show);
    cards.forEach((c, i) => {
      c.delay = i * 45 + "ms";
    });
    const fmtBtns = ["png", "jpg", "gif", "webm"].map((v) => ({
      label: v.toUpperCase(),
      style:
        "flex:1;text-align:center;padding:12px 0;font-family:'Geist Mono',monospace;font-size:11px;cursor:pointer;border:0;background:" +
        (s.exportFormat === v ? "var(--ink)" : "transparent") +
        ";color:" +
        (s.exportFormat === v ? "var(--bg)" : "var(--muted)") +
        ";",
      onClick: () => this.setState({ exportFormat: v }),
    }));
    const animated = s.exportFormat === "gif" || s.exportFormat === "webm";
    const resBtns = Object.keys(EXPORT_SIZES).map((v) => ({
      label: EXPORT_SIZES[v] + " px",
      style:
        "flex:1;text-align:center;padding:12px 0;font-family:'Geist Mono',monospace;font-size:12px;cursor:pointer;border:0;background:" +
        (s.exportRes === v ? "var(--ink)" : "transparent") +
        ";color:" +
        (s.exportRes === v ? "var(--bg)" : "var(--muted)") +
        ";",
      onClick: () => this.setState({ exportRes: v }),
    }));

    return {
      P: s.params,
      lbl,
      set,
      chips,
      modeBtns,
      navItems,
      treeNodes,
      treeEdges,
      treeW,
      treeH,
      char: s.char,
      seed: seedFrom(s.char, s.params),
      modeName,
      modeTick: modeName,
      liveLabel: s.frozen ? "FROZEN" : "LIVE",
      knob: s.theme === "light" ? "2px" : "31px",
      knobIcon: s.theme === "light" ? "☀" : "☾",
      freezeLabel: s.frozen ? "Resume" : "Freeze",
      sectionLabel: secLabelMap[s.section],
      sectionIndex: secIndex,
      isGenome: s.section === "genome",
      isNoise: s.section === "noise",
      isShape: s.section === "shape",
      isMotion: s.section === "motion",
      isPalette: s.section === "palette",
      isExport: s.section === "export",
      mutate: () => this.commit("mutate"),
      fork: () => this.commit("fork"),
      breed: () => this.commit("breed"),
      nodeCountLabel,
      canBreed,
      compareRows,
      compareOpen: s.compareOpen,
      compareA: {
        char: activeNode ? activeNode.char : "",
        kind: activeNode ? activeNode.label || activeNode.kind : "",
      },
      compareB: {
        char: mateNode ? mateNode.char : "",
        kind: mateNode ? mateNode.label || mateNode.kind : "",
      },
      openCompare: () => {
        if (canBreed) {
          this.setState({ compareOpen: true });
          setTimeout(() => this.paintCompare(), 40);
        }
      },
      closeCompare: () => this.setState({ compareOpen: false }),
      compareBtnStyle:
        "height:26px;padding:0 10px;display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line);border-radius:7px;background:transparent;cursor:pointer;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:var(--ink);" +
        (canBreed ? "" : "opacity:0.34;cursor:default;"),
      freeze: () => this.setState((s2) => ({ frozen: !s2.frozen })),
      toggleTheme: () => {
        const next = s.theme === "light" ? "dark" : "light";
        this.setState({ theme: next });
        this.applyTheme(next);
      },
      setCharField: (e: any) => this.setChar(e.currentTarget.value),
      onMove: (e: any) => {
        const r = this.can.current!.getBoundingClientRect();
        this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, active: true };
      },
      onLeave: () => {
        this.mouse.active = false;
      },
      isLab: s.view === "lab",
      isGallery: s.view === "gallery",
      viewLabStyle: seg(s.view === "lab"),
      viewGalleryStyle: seg(s.view === "gallery"),
      setViewLab: () => {
        this.mouse.active = false;
        this.setState({ view: "lab" });
      },
      setViewGallery: () => {
        this.mouse.active = false;
        this.setState({ view: "gallery" });
        setTimeout(() => this.paintGallery(), 40);
      },
      galleryChips,
      cards,
      exportOpen: s.exportOpen,
      notReady: !s.ready,
      galleryEmpty: cards.length === 0,
      openExport: () => {
        this.setState({ exportOpen: true });
        setTimeout(() => this.paintExport(), 40);
      },
      closeExport: () => this.setState({ exportOpen: false }),
      stop: (e: any) => {
        if (e && e.stopPropagation) e.stopPropagation();
      },
      exportNow: () => this.exportNow(),
      fmtBtns,
      resBtns,
      exportBg: s.exportBg,
      toggleExportBg: () => this.setState((s2) => ({ exportBg: !s2.exportBg })),
      bgKnob: s.exportBg ? "22px" : "2px",
      exportModeName: modeNameOf(s.mode),
      exportFormatUpper: s.exportFormat.toUpperCase(),
      exportIsAnimated: animated,
      exportFilename: exportFilename(seedFrom(s.char, s.params), s.exportFormat, s.exportRes),
      exporting: s.exporting,
      exportDetails:
        s.exportFormat === "gif"
          ? "360 × 360 px · 18 frames · opaque background"
          : s.exportFormat === "webm"
            ? "512 × 512 px · 3 seconds · MP4 or GIF fallback"
            : `${EXPORT_SIZES[s.exportRes] || 2048} × ${EXPORT_SIZES[s.exportRes] || 2048} px · ${s.exportFormat === "jpg" || s.exportBg ? "opaque background" : "transparent background"}`,
      isDownloadTab: s.exportTab !== "embed",
      isEmbedTab: s.exportTab === "embed",
      setDownloadTab: () => this.setState({ exportTab: "download" }),
      setEmbedTab: () => this.setState({ exportTab: "embed" }),
      dlTabStyle:
        "flex:1;padding:11px 0;text-align:center;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;background:none;border:0;border-bottom:2px solid " +
        (s.exportTab !== "embed" ? "var(--ink)" : "transparent") +
        ";color:" +
        (s.exportTab !== "embed" ? "var(--ink)" : "var(--muted)") +
        ";",
      embTabStyle:
        "flex:1;padding:11px 0;text-align:center;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;background:none;border:0;border-bottom:2px solid " +
        (s.exportTab === "embed" ? "var(--ink)" : "transparent") +
        ";color:" +
        (s.exportTab === "embed" ? "var(--ink)" : "var(--muted)") +
        ";",
      embedCode: s.exportOpen && s.exportTab === "embed" ? this.buildEmbedCode() : "",
      copyEmbed: () => this.copyEmbed(),
      copyLabel: s.copied ? "Copied ✓" : "Copy embed code",
      copyShare: () => this.copyShare(),
      shareLabel: s.shared ? "Link copied ✓" : "Copy share link",
      palInk: s.palette.ink || this.themes[s.theme].glyphInk,
      palAccent: s.palette.accent || this.themes[s.theme].glyphAccent,
      paletteEdited: !!(s.palette.ink || s.palette.accent),
      setInk: (e: any) => {
        const v = e.currentTarget.value;
        this.setState((s2) => ({ palette: { ...s2.palette, ink: v } }));
      },
      setAccent: (e: any) => {
        const v = e.currentTarget.value;
        this.setState((s2) => ({ palette: { ...s2.palette, accent: v } }));
      },
      resetPalette: () => this.setState({ palette: { ink: "", accent: "" } }),
      onboard: s.onboard,
      startOnboard: () => {
        try {
          localStorage.setItem("gg.onboarded", "1");
        } catch (e) {}
        this.setState({ onboard: false });
      },
      openHelp: () => this.setState({ onboard: true }),
      font: s.font,
      fontOptions: FONTS,
      setFont: (e: any) => {
        const v = e.currentTarget.value;
        this.setState({ font: v });
        this._maskKey = null;
      },
      focusFlag: s.focus ? "1" : "0",
      focusLabel: s.focus ? "Exit focus" : "Focus",
      toggleFocus: () => this.setState((s2) => ({ focus: !s2.focus })),
      undo: () => this.undo(),
      redo: () => this.redo(),
      undoStyle:
        "width:27px;height:26px;display:grid;place-items:center;border:1px solid var(--line);border-radius:7px;background:transparent;cursor:pointer;font-size:13px;color:var(--ink);font-family:inherit;" +
        (this._hi > 0 ? "" : "opacity:0.32;cursor:default;"),
      redoStyle:
        "width:27px;height:26px;display:grid;place-items:center;border:1px solid var(--line);border-radius:7px;background:transparent;cursor:pointer;font-size:13px;color:var(--ink);font-family:inherit;" +
        (this._hist && this._hi < this._hist.length - 1 ? "" : "opacity:0.32;cursor:default;"),
      user: s.user,
      authConfigured: s.authConfigured,
      showLogin: s.authConfigured && !s.user,
      cloudLabel:
        s.cloud === "saving"
          ? "☁ Saving…"
          : s.cloud === "saved"
            ? "☁ Synced"
            : s.cloud === "error"
              ? "☁ Offline"
              : "",
      doLogout: () => this.doLogout(),
    };
  }

  render() {
    const v = this.renderVals();
    return (
      <div
        ref={this.root}
        data-gg-root
        data-gg-focus={v.focusFlag}
        style={st(
          "--bg:#ECE9E2;--panel:#F4F1EA;--panel2:#FBFAF6;--ink:#161410;--muted:#8C8879;--line:rgba(22,20,16,0.12);--line-strong:rgba(22,20,16,0.26);--field:#FFFFFF;--accent:#D8482B;--stage:#E7E4DC;min-height:100vh;height:100vh;background:var(--bg);color:var(--ink);display:grid;grid-template-rows:66px minmax(0,1fr) auto;font-family:'General Sans',system-ui,sans-serif;overflow:hidden;position:relative;",
        )}
      >
        {/* TOPBAR */}
        <header
          data-gg-top
          style={st(
            "display:flex;align-items:center;justify-content:space-between;gap:24px;padding:0 28px;border-bottom:1px solid var(--line);background:var(--panel);",
          )}
        >
          <div style={st("display:flex;align-items:center;gap:14px;")}>
            <div
              style={st(
                "width:34px;height:34px;border:1px solid var(--line-strong);border-radius:9px;display:grid;place-items:center;font-family:'Instrument Serif',serif;font-size:23px;line-height:1;",
              )}
            >
              &amp;
            </div>
            <div style={st("display:flex;flex-direction:column;line-height:1.12;")}>
              <span
                style={st(
                  "font-family:'Cabinet Grotesk',sans-serif;font-size:16px;font-weight:700;letter-spacing:-0.015em;",
                )}
              >
                Generative Glyphs
              </span>
              <span
                style={st(
                  "font-family:'Geist Mono',monospace;font-size:9.5px;letter-spacing:0.2em;text-transform:uppercase;color:var(--muted);",
                )}
              >
                Type Lab — Hybrid
              </span>
            </div>
          </div>
          <div
            style={st(
              "display:inline-flex;background:var(--panel2);border:1px solid var(--line);border-radius:100px;padding:3px;gap:3px;",
            )}
          >
            <button type="button" onClick={v.setViewLab} style={st(v.viewLabStyle)}>
              Lab
            </button>
            <button type="button" onClick={v.setViewGallery} style={st(v.viewGalleryStyle)}>
              Gallery
            </button>
          </div>
          <div data-gg-actions style={st("display:flex;align-items:center;gap:20px;")}>
            <H
              tag="button"
              type="button"
              onClick={v.mutate}
              css="display:inline-flex;align-items:center;gap:8px;background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;position:relative;"
              hov="opacity:0.62;"
            >
              <span style={st("width:6px;height:6px;border-radius:50%;background:var(--accent);")}></span>
              Mutate
              <span
                style={st(
                  "position:absolute;left:14px;right:0;bottom:2px;height:1.5px;background:var(--accent);",
                )}
              ></span>
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.fork}
              title="Fork active node"
              css="background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;"
              hov="opacity:0.62;"
            >
              Fork
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.breed}
              title="Breed active × mate (set a ◇ mate on a node)"
              css="background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;"
              hov="opacity:0.62;"
            >
              Breed
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.freeze}
              css="background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;display:inline-block;width:60px;text-align:center;"
              hov="opacity:0.62;"
            >
              {v.freezeLabel}
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.openExport}
              css="background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;"
              hov="opacity:0.62;"
            >
              Export
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.toggleFocus}
              title="Focus stage (P · Esc to exit)"
              css="background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;"
              hov="opacity:0.62;"
            >
              {v.focusLabel}
            </H>
            <H
              tag="button"
              type="button"
              onClick={v.openHelp}
              aria-label="Help and about"
              title="Help / about"
              css="width:26px;height:26px;display:grid;place-items:center;border:1px solid var(--line-strong);border-radius:50%;background:transparent;color:var(--ink);font:inherit;font-size:12px;cursor:pointer;"
              hov="background:var(--panel2);"
            >
              ?
            </H>
            {v.user ? (
              <div style={st("display:flex;align-items:center;gap:10px;")}>
                {v.cloudLabel && (
                  <span
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:9.5px;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);",
                    )}
                  >
                    {v.cloudLabel}
                  </span>
                )}
                <H
                  tag="button"
                  type="button"
                  onClick={v.doLogout}
                  title={"Signed in as " + v.user.login + " — click to log out"}
                  css="display:inline-flex;align-items:center;gap:7px;background:none;border:0;font:inherit;font-size:13px;color:var(--ink);cursor:pointer;padding:2px 0;"
                  hov="opacity:0.62;"
                >
                  <img
                    src={v.user.avatar}
                    alt=""
                    width={22}
                    height={22}
                    style={st(
                      "width:22px;height:22px;border-radius:50%;border:1px solid var(--line-strong);display:block;",
                    )}
                  />
                  <span
                    style={st("max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;")}
                  >
                    {v.user.login}
                  </span>
                </H>
              </div>
            ) : (
              v.showLogin && (
                <H
                  tag="a"
                  href="/auth/login"
                  title="Sign in with GitHub to sync your gallery across devices"
                  css="display:inline-flex;align-items:center;gap:8px;text-decoration:none;background:none;border:0;font:inherit;font-size:13.5px;color:var(--ink);cursor:pointer;padding:8px 0;"
                  hov="opacity:0.62;"
                >
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"></path>
                  </svg>
                  Sign in
                </H>
              )
            )}
            <span style={st("width:1px;height:24px;background:var(--line);")}></span>
            <button
              type="button"
              onClick={v.toggleTheme}
              aria-label="Toggle theme"
              title="Toggle light / dark"
              style={st(
                "position:relative;width:58px;height:29px;border-radius:100px;border:1px solid var(--line-strong);background:var(--field);cursor:pointer;padding:0;flex:0 0 auto;",
              )}
            >
              <span
                style={st(
                  "position:absolute;top:2px;left:" +
                    v.knob +
                    ";width:23px;height:23px;border-radius:50%;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:12px;line-height:1;transition:left .24s cubic-bezier(.4,0,.2,1);",
                )}
              >
                {v.knobIcon}
              </span>
            </button>
          </div>
        </header>

        {/* BODY */}
        <div style={st("min-height:0;position:relative;overflow:hidden;")}>
          {v.isLab && (
            <div
              data-gg-body
              style={st(
                "display:grid;grid-template-columns:clamp(212px,19vw,272px) minmax(0,1fr) clamp(300px,26vw,372px);height:100%;min-height:0;animation:gg-fade-in .34s ease both;",
              )}
            >
              {/* LEFT */}
              <nav
                data-gg-side
                style={st(
                  "border-right:1px solid var(--line);background:var(--panel);overflow:auto;min-height:0;display:flex;flex-direction:column;",
                )}
              >
                <div
                  style={st(
                    "padding:20px 20px 8px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:var(--muted);display:flex;justify-content:space-between;",
                  )}
                >
                  <span>00 · Renderer</span>
                  <span style={st("color:var(--accent);")}>{v.modeTick}</span>
                </div>
                <div style={st("display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 18px 18px;")}>
                  {v.modeBtns.map((m: any, i: number) => (
                    <button key={i} type="button" onClick={m.onClick} style={st(m.style)}>
                      <span style={st("font-size:13px;font-weight:600;")}>{m.title}</span>
                      <span
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:9px;letter-spacing:0.08em;opacity:0.7;",
                        )}
                      >
                        {m.desc}
                      </span>
                    </button>
                  ))}
                </div>

                <div
                  style={st(
                    "padding:16px 20px 8px;border-top:1px solid var(--line);font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:var(--muted);",
                  )}
                >
                  Genome index
                </div>
                {v.navItems.map((nav: any, i: number) => (
                  <button key={i} type="button" onClick={nav.onClick} style={st(nav.style)}>
                    <span
                      style={st(
                        "font-family:'Geist Mono',monospace;font-size:11px;color:var(--muted);width:22px;",
                      )}
                    >
                      {nav.index}
                    </span>
                    <span style={st("font-size:13.5px;font-weight:500;flex:1;text-align:left;")}>
                      {nav.label}
                    </span>
                    <span
                      style={st("font-family:'Geist Mono',monospace;font-size:11px;color:var(--accent);")}
                    >
                      {nav.tick}
                    </span>
                  </button>
                ))}

                <div
                  style={st(
                    "margin-top:auto;padding:18px 20px;border-top:1px solid var(--line);display:grid;gap:9px;",
                  )}
                >
                  <div
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:var(--muted);",
                    )}
                  >
                    Acceptance
                  </div>
                  <div
                    style={st(
                      "display:flex;justify-content:space-between;font-family:'Geist Mono',monospace;font-size:11px;",
                    )}
                  >
                    <span style={st("color:var(--muted);")}>legibility</span>
                    <span>{v.lbl.legibility}</span>
                  </div>
                  <div
                    style={st(
                      "display:flex;justify-content:space-between;font-family:'Geist Mono',monospace;font-size:11px;",
                    )}
                  >
                    <span style={st("color:var(--muted);")}>render</span>
                    <span>{v.modeName}</span>
                  </div>
                  <div
                    style={st(
                      "display:flex;justify-content:space-between;font-family:'Geist Mono',monospace;font-size:11px;",
                    )}
                  >
                    <span style={st("color:var(--muted);")}>frame</span>
                    <span>60 fps</span>
                  </div>
                  <div
                    style={st(
                      "margin-top:6px;padding-top:12px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;align-items:center;gap:5px;",
                    )}
                  >
                    {["M", "F", "G", "E", "T", "1–4"].map((kk) => (
                      <span
                        key={kk}
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:10px;padding:2px 6px;border:1px solid var(--line);border-radius:5px;color:var(--ink);",
                        )}
                      >
                        {kk}
                      </span>
                    ))}
                    <span
                      style={st(
                        "font-family:'Geist Mono',monospace;font-size:9px;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);margin-left:2px;",
                      )}
                    >
                      keys
                    </span>
                  </div>
                </div>
              </nav>

              {/* CENTER STAGE */}
              <section
                data-gg-stage
                style={st("position:relative;background:var(--stage);overflow:hidden;min-width:0;")}
              >
                <canvas
                  ref={this.can}
                  data-stage
                  onMouseMove={v.onMove}
                  onMouseLeave={v.onLeave}
                  style={st(
                    "position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;",
                  )}
                ></canvas>
                {v.notReady && (
                  <div
                    style={st(
                      "position:absolute;inset:0;display:grid;place-items:center;background:var(--stage);z-index:3;animation:gg-fade-in .2s ease;",
                    )}
                  >
                    <div style={st("display:grid;gap:14px;justify-items:center;")}>
                      <div
                        style={st(
                          "width:150px;height:3px;border-radius:3px;background:linear-gradient(90deg,transparent,var(--line-strong),transparent);background-size:200% 100%;animation:gg-shimmer 1.1s linear infinite;",
                        )}
                      ></div>
                      <span
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:var(--muted);",
                        )}
                      >
                        Compiling glyph…
                      </span>
                    </div>
                  </div>
                )}
                <div
                  style={st(
                    "position:absolute;left:28px;top:24px;display:inline-flex;align-items:center;gap:8px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;color:var(--muted);",
                  )}
                >
                  <span
                    style={st(
                      "width:6px;height:6px;border-radius:50%;background:var(--accent);animation:gg-pulse 1.7s ease-in-out infinite;",
                    )}
                  ></span>
                  {v.liveLabel}
                </div>
                <div
                  style={st(
                    "position:absolute;right:28px;top:24px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;color:var(--muted);text-align:right;",
                  )}
                >
                  SEED {v.seed}
                </div>
                <div
                  style={st(
                    "position:absolute;left:28px;bottom:24px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;color:var(--muted);text-transform:uppercase;",
                  )}
                >
                  {v.modeName}
                </div>
                <div
                  style={st(
                    "position:absolute;right:28px;bottom:24px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;color:var(--muted);",
                  )}
                >
                  1024 × 1024
                </div>
                <div
                  style={st(
                    "position:absolute;left:28px;top:43px;font-family:'Geist Mono',monospace;font-size:9.5px;letter-spacing:0.14em;color:var(--muted);opacity:0.72;",
                  )}
                >
                  hover to warp
                </div>
              </section>

              {/* RIGHT PANEL */}
              <aside
                data-gg-side
                style={st(
                  "border-left:1px solid var(--line);background:var(--panel);overflow:auto;min-height:0;display:flex;flex-direction:column;",
                )}
              >
                <div
                  style={st(
                    "padding:20px;border-bottom:1px solid var(--line);display:flex;align-items:baseline;justify-content:space-between;",
                  )}
                >
                  <h3
                    style={st(
                      "margin:0;font-family:'Cabinet Grotesk',sans-serif;font-size:17px;font-weight:700;letter-spacing:-0.01em;",
                    )}
                  >
                    {v.sectionLabel}
                  </h3>
                  <span
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;color:var(--muted);",
                    )}
                  >
                    {v.sectionIndex} / 06
                  </span>
                </div>
                <div style={st("padding:22px;display:grid;gap:16px;flex:1;")}>
                  {v.isGenome && (
                    <div style={st("display:grid;gap:16px;")}>
                      <label style={st("display:grid;gap:8px;")}>
                        <span
                          style={st(
                            "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                          )}
                        >
                          Char / word
                        </span>
                        <input
                          value={v.char}
                          maxLength={6}
                          onChange={v.setCharField}
                          style={st(
                            "width:100%;height:42px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink);font-family:'Instrument Serif',serif;font-size:20px;outline:none;",
                          )}
                        />
                      </label>
                      <label style={st("display:grid;gap:8px;")}>
                        <span
                          style={st(
                            "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                          )}
                        >
                          Mask font
                        </span>
                        <select
                          value={v.font}
                          onChange={v.setFont}
                          style={st(
                            "width:100%;height:40px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink);font:inherit;font-size:13px;outline:none;cursor:pointer;",
                          )}
                        >
                          {v.fontOptions.map((f: string) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div style={st("display:grid;grid-template-columns:1fr 1fr;gap:8px;")}>
                        {v.chips.map((chip: any) => (
                          <button key={chip.key} type="button" onClick={chip.onClick} style={st(chip.style)}>
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {v.isNoise &&
                    this.renderSliders(v, [
                      ["Scale", "scale"],
                      ["Strength", "strength"],
                      ["Flow", "flow"],
                      ["Density", "density"],
                    ])}
                  {v.isShape &&
                    this.renderSliders(v, [
                      ["Weight", "weight"],
                      ["Contrast", "contrast"],
                      ["Spikes", "spikes"],
                    ])}
                  {v.isMotion && (
                    <div style={st("display:grid;gap:18px;")}>
                      {this.slider(v, "Speed", "speed")}
                      {this.slider(v, "Warp", "maxwarp")}
                      <div
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:11px;color:var(--muted);line-height:1.6;border:1px solid var(--line);border-radius:8px;padding:12px;",
                        )}
                      >
                        Motion drives the flow field. Freeze from the top bar to hold a frame for export.
                      </div>
                    </div>
                  )}
                  {v.isPalette && (
                    <div style={st("display:grid;gap:10px;")}>
                      {this.colorRow(v, "Ink", v.palInk, v.setInk)}
                      {this.colorRow(v, "Accent", v.palAccent, v.setAccent)}
                      {v.paletteEdited && (
                        <H
                          tag="button"
                          type="button"
                          onClick={v.resetPalette}
                          css="height:34px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--muted);font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.12em;text-transform:uppercase;cursor:pointer;"
                          hov="color:var(--ink);border-color:var(--line-strong);"
                        >
                          Reset to theme
                        </H>
                      )}
                    </div>
                  )}
                  {v.isExport && (
                    <div style={st("display:grid;gap:14px;")}>
                      <div
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:11px;color:var(--muted);line-height:1.65;border:1px solid var(--line);border-radius:9px;padding:13px;",
                        )}
                      >
                        Export the current glyph as a still (
                        <span style={st("color:var(--ink);")}>PNG / JPG</span>), an animation (
                        <span style={st("color:var(--ink);")}>GIF / WebM</span>), or a copy-paste{" "}
                        <span style={st("color:var(--ink);")}>embed</span> snippet.
                      </div>
                      <H
                        tag="button"
                        type="button"
                        onClick={v.openExport}
                        css="display:flex;align-items:center;justify-content:center;gap:9px;height:48px;border:0;border-radius:9px;background:var(--ink);color:var(--bg);font:inherit;font-size:13.5px;font-weight:500;letter-spacing:0.02em;cursor:pointer;"
                        hov="opacity:0.88;"
                      >
                        Open export panel →
                      </H>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}

          {v.isGallery && (
            <div style={st("height:100%;overflow:auto;animation:gg-fade-up .4s ease both;")}>
              <div style={st("padding:28px 32px;display:flex;flex-direction:column;gap:24px;")}>
                <div
                  style={st(
                    "display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;",
                  )}
                >
                  <div style={st("display:grid;gap:7px;")}>
                    <span
                      style={st(
                        "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:var(--muted);",
                      )}
                    >
                      Library
                    </span>
                    <h2
                      style={st(
                        "margin:0;font-family:'Cabinet Grotesk',sans-serif;font-size:30px;font-weight:700;letter-spacing:-0.02em;white-space:nowrap;",
                      )}
                    >
                      Saved glyphs
                    </h2>
                  </div>
                  <div style={st("display:flex;gap:8px;flex-wrap:wrap;")}>
                    {v.galleryChips.map((c: any, i: number) => (
                      <button key={i} type="button" onClick={c.onClick} style={st(c.style)}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  style={st(
                    "display:grid;grid-template-columns:repeat(auto-fill,minmax(214px,1fr));gap:16px;",
                  )}
                >
                  {v.cards.map((card: any) => (
                    <H
                      key={card.idx}
                      onClick={card.onOpen}
                      css={
                        "position:relative;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel2);cursor:pointer;display:flex;flex-direction:column;opacity:0;animation:gg-fade-up .5s ease both;animation-delay:" +
                        card.delay +
                        ";transition:transform .2s ease,border-color .2s ease,box-shadow .2s ease;"
                      }
                      hov="border-color:var(--line-strong);transform:translateY(-3px);box-shadow:0 18px 40px -22px rgba(0,0,0,0.4);"
                    >
                      <div
                        style={st(
                          "position:relative;aspect-ratio:1/1;background:var(--stage);overflow:hidden;",
                        )}
                      >
                        <canvas
                          data-preset={card.idx}
                          style={st("position:absolute;inset:0;width:100%;height:100%;display:block;")}
                        ></canvas>
                        <span
                          style={st(
                            "position:absolute;left:12px;top:12px;font-family:'Geist Mono',monospace;font-size:9px;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);",
                          )}
                        >
                          {card.modeName}
                        </span>
                        <H
                          tag="button"
                          type="button"
                          onClick={card.onExport}
                          title="Export"
                          css="position:absolute;right:10px;top:10px;width:30px;height:30px;display:grid;place-items:center;border-radius:8px;border:1px solid var(--line);background:var(--field);color:var(--ink);cursor:pointer;font-family:'Geist Mono',monospace;font-size:14px;line-height:1;"
                          hov="background:var(--panel);"
                        >
                          ↧
                        </H>
                      </div>
                      <div
                        style={st(
                          "display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 15px;",
                        )}
                      >
                        <div style={st("display:grid;gap:3px;min-width:0;")}>
                          <strong style={st("font-size:14px;font-weight:600;")}>{card.name}</strong>
                          <small
                            style={st(
                              "font-family:'Geist Mono',monospace;font-size:10px;color:var(--muted);white-space:nowrap;",
                            )}
                          >
                            “{card.char}” · {card.seed}
                          </small>
                        </div>
                        <span
                          style={st(
                            "font-family:'Instrument Serif',serif;font-size:28px;line-height:1;color:var(--ink);",
                          )}
                        >
                          {card.char}
                        </span>
                      </div>
                    </H>
                  ))}
                </div>
                {v.galleryEmpty && (
                  <div
                    style={st(
                      "padding:64px;text-align:center;font-family:'Geist Mono',monospace;font-size:12px;letter-spacing:0.06em;color:var(--muted);border:1px dashed var(--line);border-radius:14px;",
                    )}
                  >
                    No glyphs in this filter.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* LINEAGE */}
        {v.isLab && (
          <footer
            data-gg-foot
            style={st(
              "display:grid;grid-template-columns:auto minmax(0,1fr);border-top:1px solid var(--line);background:var(--panel2);height:200px;min-height:0;",
            )}
          >
            <div
              style={st(
                "display:flex;flex-direction:column;justify-content:center;gap:12px;padding:0 24px;border-right:1px solid var(--line);min-width:190px;",
              )}
            >
              <div style={st("display:grid;gap:3px;")}>
                <span
                  style={st(
                    "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:var(--muted);",
                  )}
                >
                  Lineage
                </span>
                <strong
                  style={st("font-family:'Cabinet Grotesk',sans-serif;font-size:16px;font-weight:700;")}
                >
                  Tree · {v.nodeCountLabel} nodes
                </strong>
              </div>
              <div style={st("display:flex;gap:6px;align-items:center;")}>
                <button
                  type="button"
                  onClick={v.undo}
                  aria-label="Undo"
                  title="Undo (Ctrl+Z)"
                  style={st(v.undoStyle)}
                >
                  ↶
                </button>
                <button
                  type="button"
                  onClick={v.redo}
                  aria-label="Redo"
                  title="Redo (Ctrl+Shift+Z)"
                  style={st(v.redoStyle)}
                >
                  ↷
                </button>
                <button
                  type="button"
                  onClick={v.openCompare}
                  aria-label="Compare active node with mate"
                  title="Compare active vs ◇ mate"
                  style={st(v.compareBtnStyle)}
                >
                  ⇄ Diff
                </button>
              </div>
              <div style={st("display:grid;gap:7px;")}>
                <span
                  style={st(
                    "display:inline-flex;align-items:center;gap:9px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.04em;color:var(--muted);",
                  )}
                >
                  <svg width="22" height="8">
                    <line
                      x1="0"
                      y1="4"
                      x2="22"
                      y2="4"
                      style={st("stroke:var(--line-strong);stroke-width:1.5;")}
                    ></line>
                  </svg>
                  fork
                </span>
                <span
                  style={st(
                    "display:inline-flex;align-items:center;gap:9px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.04em;color:var(--muted);",
                  )}
                >
                  <svg width="22" height="8">
                    <line
                      x1="0"
                      y1="4"
                      x2="22"
                      y2="4"
                      style={st("stroke:var(--accent);stroke-width:1.5;stroke-dasharray:3 3;")}
                    ></line>
                  </svg>
                  breed
                </span>
                <span
                  style={st(
                    "font-family:'Geist Mono',monospace;font-size:8.5px;letter-spacing:0.02em;color:var(--muted);opacity:0.8;line-height:1.4;margin-top:2px;",
                  )}
                >
                  drag → re-parent
                  <br />
                  dbl-click → rename
                </span>
              </div>
            </div>
            <div style={st("overflow:auto;padding:16px 20px;")}>
              <div style={st("position:relative;width:" + v.treeW + "px;height:" + v.treeH + "px;")}>
                <svg
                  width={v.treeW}
                  height={v.treeH}
                  style={st("position:absolute;left:0;top:0;overflow:visible;pointer-events:none;")}
                >
                  {v.treeEdges.map((e: any, i: number) => (
                    <path key={i} d={e.d} style={st(e.style)}></path>
                  ))}
                </svg>
                {v.treeNodes.map((n: any) => (
                  <div
                    key={n.id}
                    data-gg-node
                    draggable={n.draggable}
                    onClick={n.onClick}
                    onDoubleClick={n.onDblClick}
                    onDragStart={n.onDragStart}
                    onDragOver={n.onDragOver}
                    onDrop={n.onDrop}
                    title="Drag onto another node to re-parent · double-click to rename"
                    style={st(
                      "position:absolute;left:" +
                        n.left +
                        ";top:" +
                        n.top +
                        ";width:46px;display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;",
                    )}
                  >
                    <div style={st(n.tileStyle)}>
                      <canvas
                        data-node={n.id}
                        style={st("position:absolute;inset:0;width:100%;height:100%;display:block;")}
                      ></canvas>
                      <span
                        title={n.modeTitle}
                        style={st(
                          "position:absolute;top:2px;right:2px;min-width:15px;height:15px;padding:0 3px;border-radius:5px;background:var(--panel);border:1px solid var(--line);display:grid;place-items:center;font-family:'Geist Mono',monospace;font-size:9px;color:var(--muted);line-height:1;pointer-events:none;",
                        )}
                      >
                        {n.modeIcon}
                      </span>
                    </div>
                    <small
                      style={st(
                        "font-family:'Geist Mono',monospace;font-size:9px;letter-spacing:0.04em;color:var(--muted);white-space:nowrap;max-width:66px;overflow:hidden;text-overflow:ellipsis;",
                      )}
                    >
                      {n.kindLabel}
                    </small>
                    {n.isMate && (
                      <small
                        style={st(
                          "font-family:'Geist Mono',monospace;font-size:8px;letter-spacing:0.1em;text-transform:uppercase;color:var(--accent);white-space:nowrap;margin-top:-2px;",
                        )}
                      >
                        ◇ mate
                      </small>
                    )}
                    <div
                      data-gg-act
                      style={st(
                        "position:absolute;top:-10px;left:0;right:0;display:flex;justify-content:center;gap:5px;z-index:4;",
                      )}
                    >
                      {n.showMate && (
                        <H
                          tag="button"
                          type="button"
                          onClick={n.onMate}
                          title="Set / unset breed mate"
                          css={n.mateBtnStyle}
                          hov="border-color:var(--accent);"
                        >
                          ◇
                        </H>
                      )}
                      {n.showDelete && (
                        <H
                          tag="button"
                          type="button"
                          onClick={n.onDelete}
                          title="Delete this branch"
                          css="width:21px;height:21px;border-radius:50%;border:1px solid var(--line-strong);background:var(--panel);color:var(--accent);cursor:pointer;font-size:12px;line-height:1;display:grid;place-items:center;"
                          hov="background:var(--accent);color:#fff;border-color:var(--accent);"
                        >
                          ×
                        </H>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </footer>
        )}

        {/* ONBOARDING */}
        {v.onboard && this.renderOnboard(v)}
        {/* COMPARE */}
        {v.compareOpen && this.renderCompare(v)}
        {/* EXPORT */}
        {v.exportOpen && this.renderExport(v)}
        {(this.state.storageError || this.state.notice) && (
          <div
            role="status"
            style={st(
              "position:absolute;bottom:20px;left:50%;transform:translateX(-50%);z-index:100;background:var(--panel2);border:1px solid var(--line-strong);border-radius:9px;padding:12px 16px;font-size:12px;max-width:80%;",
            )}
          >
            {this.state.storageError
              ? "Local save unavailable. Keep this tab open until storage is available."
              : this.state.notice}
            {this.state.notice && (
              <button
                type="button"
                onClick={() => this.setState({ notice: "" })}
                aria-label="Dismiss message"
                style={st("margin-left:12px;background:none;border:0;color:var(--ink);cursor:pointer;")}
              >
                ×
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  slider(v: any, label: string, key: string) {
    return (
      <label style={st("display:grid;gap:9px;")} key={key}>
        <span style={st("display:flex;justify-content:space-between;align-items:baseline;")}>
          <span
            style={st(
              "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
            )}
          >
            {label}
          </span>
          <span
            style={st("font-family:'Geist Mono',monospace;font-size:11px;font-variant-numeric:tabular-nums;")}
          >
            {v.lbl[key]}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={v.P[key]}
          onChange={v.set[key]}
          style={st("width:100%;cursor:pointer;")}
        />
      </label>
    );
  }

  renderSliders(v: any, items: [string, string][]) {
    return <div style={st("display:grid;gap:18px;")}>{items.map(([l, k]) => this.slider(v, l, k))}</div>;
  }

  colorRow(v: any, label: string, value: string, onChange: (e: any) => void) {
    return (
      <H
        tag="label"
        css="display:flex;align-items:center;gap:12px;cursor:pointer;padding:8px 10px;border:1px solid var(--line);border-radius:9px;"
        hov="border-color:var(--line-strong);"
      >
        <span
          style={st(
            "position:relative;width:34px;height:34px;border-radius:7px;border:1px solid var(--line);overflow:hidden;flex:0 0 auto;background:" +
              value +
              ";",
          )}
        >
          <input
            type="color"
            value={value}
            onChange={onChange}
            style={st(
              "position:absolute;top:-6px;left:-6px;width:calc(100% + 12px);height:calc(100% + 12px);border:0;padding:0;margin:0;cursor:pointer;opacity:0;",
            )}
          />
        </span>
        <span style={st("display:flex;flex-direction:column;gap:1px;min-width:0;")}>
          <span
            style={st(
              "font-family:'Geist Mono',monospace;font-size:9.5px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
            )}
          >
            {label}
          </span>
          <span
            style={st(
              "font-family:'Geist Mono',monospace;font-size:11px;color:var(--ink);text-transform:uppercase;",
            )}
          >
            {value}
          </span>
        </span>
      </H>
    );
  }

  renderOnboard(v: any) {
    return (
      <div
        style={st(
          "position:absolute;inset:0;z-index:60;display:grid;place-items:center;background:rgba(10,9,7,0.62);backdrop-filter:blur(4px);padding:32px;animation:gg-fade-in .25s ease;",
        )}
      >
        <div
          style={st(
            "width:520px;max-width:100%;max-height:90%;overflow:auto;background:var(--panel);border:1px solid var(--line-strong);border-radius:16px;box-shadow:0 44px 100px -30px rgba(0,0,0,0.6);padding:30px;animation:gg-modal-in .3s cubic-bezier(.2,.7,.2,1) both;",
          )}
        >
          <div style={st("display:flex;align-items:center;gap:13px;margin-bottom:18px;")}>
            <div
              style={st(
                "width:42px;height:42px;border:1px solid var(--line-strong);border-radius:10px;display:grid;place-items:center;font-family:'Instrument Serif',serif;font-size:27px;line-height:1;",
              )}
            >
              &amp;
            </div>
            <div>
              <div
                style={st(
                  "font-family:'Cabinet Grotesk',sans-serif;font-size:23px;font-weight:700;letter-spacing:-0.02em;",
                )}
              >
                Generative Glyphs
              </div>
              <div
                style={st(
                  "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:var(--muted);",
                )}
              >
                Type Lab — Hybrid
              </div>
            </div>
          </div>
          <p style={st("margin:0 0 20px;font-size:14.5px;line-height:1.6;color:var(--muted);")}>
            Grow letterforms from a living noise field — tweak the genome, branch it like git, switch render
            styles, then export or share.
          </p>
          <div style={st("display:grid;gap:12px;margin-bottom:24px;font-size:13px;line-height:1.5;")}>
            {[
              ["1", "Tweak", " — the right panel (Noise · Shape · Motion) reshapes the active glyph live."],
              [
                "2",
                "Branch",
                " — Mutate / Fork / Breed commit new nodes in the lineage tree below. Drag to re-parent, double-click to rename.",
              ],
              ["3", "Render", " — pick Dots · Scanline · Ribbon · Contour · Hatch. Hover the stage to warp."],
              ["4", "Export", " — still (PNG/JPG), animation (GIF/WebM), embed snippet or a share link."],
            ].map(([num, strong, rest]) => (
              <div key={num} style={st("display:flex;gap:12px;align-items:flex-start;")}>
                <span
                  style={st(
                    "flex:0 0 auto;width:20px;height:20px;border:1px solid var(--line-strong);border-radius:50%;display:grid;place-items:center;font-family:'Geist Mono',monospace;font-size:10px;",
                  )}
                >
                  {num}
                </span>
                <span>
                  <strong>{strong}</strong>
                  {rest}
                </span>
              </div>
            ))}
          </div>
          <div
            style={st(
              "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.06em;color:var(--muted);margin-bottom:22px;",
            )}
          >
            KEYS · M mutate · F freeze · P focus · ⌘/Ctrl+Z undo · 1–5 modes
          </div>
          <H
            tag="button"
            type="button"
            onClick={v.startOnboard}
            css="width:100%;height:48px;border:0;border-radius:10px;background:var(--ink);color:var(--bg);font:inherit;font-size:14px;font-weight:600;letter-spacing:0.01em;cursor:pointer;"
            hov="opacity:0.9;"
          >
            Start creating
          </H>
        </div>
      </div>
    );
  }

  renderCompare(v: any) {
    return (
      <div
        onClick={v.closeCompare}
        style={st(
          "position:absolute;inset:0;z-index:50;display:grid;place-items:center;background:rgba(10,9,7,0.5);backdrop-filter:blur(3px);padding:40px;animation:gg-fade-in .2s ease;",
        )}
      >
        <div
          onClick={v.stop}
          style={st(
            "width:620px;max-width:100%;max-height:88%;overflow:auto;background:var(--panel);border:1px solid var(--line-strong);border-radius:16px;box-shadow:0 40px 100px -30px rgba(0,0,0,0.6);animation:gg-modal-in .28s cubic-bezier(.2,.7,.2,1) both;",
          )}
        >
          <div
            style={st(
              "padding:20px;border-bottom:1px solid var(--line);display:flex;align-items:baseline;justify-content:space-between;",
            )}
          >
            <h3
              style={st("margin:0;font-family:'Cabinet Grotesk',sans-serif;font-size:18px;font-weight:700;")}
            >
              Compare · diff
            </h3>
            <H
              tag="button"
              type="button"
              onClick={v.closeCompare}
              css="background:none;border:0;color:var(--muted);font-size:22px;line-height:1;cursor:pointer;"
              hov="color:var(--ink);"
            >
              ×
            </H>
          </div>
          <div style={st("display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:20px;")}>
            <div style={st("display:grid;gap:8px;justify-items:center;")}>
              <div
                style={st(
                  "position:relative;width:100%;aspect-ratio:1/1;background:var(--stage);border:2px solid var(--accent);border-radius:10px;overflow:hidden;",
                )}
              >
                <canvas
                  data-compare-a
                  style={st("position:absolute;inset:0;width:100%;height:100%;display:block;")}
                ></canvas>
              </div>
              <span
                style={st(
                  "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--muted);",
                )}
              >
                A · {v.compareA.kind}
              </span>
            </div>
            <div style={st("display:grid;gap:8px;justify-items:center;")}>
              <div
                style={st(
                  "position:relative;width:100%;aspect-ratio:1/1;background:var(--stage);border:2px dashed var(--accent);border-radius:10px;overflow:hidden;",
                )}
              >
                <canvas
                  data-compare-b
                  style={st("position:absolute;inset:0;width:100%;height:100%;display:block;")}
                ></canvas>
              </div>
              <span
                style={st(
                  "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--muted);",
                )}
              >
                B · {v.compareB.kind}
              </span>
            </div>
          </div>
          <div style={st("padding:0 20px 20px;")}>
            <div
              style={st(
                "display:grid;grid-template-columns:1fr auto auto;gap:16px;padding:6px 0;font-family:'Geist Mono',monospace;font-size:9px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--line-strong);",
              )}
            >
              <span>Gene</span>
              <span style={st("text-align:right;min-width:44px;")}>A</span>
              <span style={st("text-align:right;min-width:44px;")}>B</span>
            </div>
            {v.compareRows.map((row: any, i: number) => (
              <div key={i} style={st(row.rowStyle)}>
                <span style={st(row.labelStyle)}>{row.label}</span>
                <span style={st(row.aStyle)}>{row.a}</span>
                <span style={st(row.aStyle)}>{row.b}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  renderExport(v: any) {
    return (
      <div
        onClick={v.closeExport}
        style={st(
          "position:absolute;inset:0;z-index:50;display:grid;place-items:center;background:rgba(10,9,7,0.5);backdrop-filter:blur(3px);padding:40px;animation:gg-fade-in .2s ease;",
        )}
      >
        <div
          onClick={v.stop}
          data-gg-modal
          style={st(
            "width:760px;max-width:100%;background:var(--panel);border:1px solid var(--line-strong);border-radius:16px;overflow:hidden;box-shadow:0 40px 100px -30px rgba(0,0,0,0.6);display:grid;grid-template-columns:minmax(0,1fr) 320px;animation:gg-modal-in .28s cubic-bezier(.2,.7,.2,1) both;",
          )}
        >
          <div
            style={st(
              "position:relative;background:var(--stage);border-right:1px solid var(--line);aspect-ratio:1/1;",
            )}
          >
            <canvas
              data-export
              style={st("position:absolute;inset:0;width:100%;height:100%;display:block;")}
            ></canvas>
            <span
              style={st(
                "position:absolute;left:18px;top:16px;font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;color:var(--muted);",
              )}
            >
              PREVIEW · {v.exportModeName}
            </span>
          </div>
          <div style={st("display:flex;flex-direction:column;min-width:0;")}>
            <div
              style={st(
                "padding:20px;border-bottom:1px solid var(--line);display:flex;align-items:baseline;justify-content:space-between;",
              )}
            >
              <h3
                style={st(
                  "margin:0;font-family:'Cabinet Grotesk',sans-serif;font-size:18px;font-weight:700;",
                )}
              >
                Export
              </h3>
              <H
                tag="button"
                type="button"
                onClick={v.closeExport}
                css="background:none;border:0;color:var(--muted);font-size:22px;line-height:1;cursor:pointer;"
                hov="color:var(--ink);"
              >
                ×
              </H>
            </div>
            <div style={st("display:flex;border-bottom:1px solid var(--line);")}>
              <button type="button" onClick={v.setDownloadTab} style={st(v.dlTabStyle)}>
                Download
              </button>
              <button type="button" onClick={v.setEmbedTab} style={st(v.embTabStyle)}>
                Embed
              </button>
            </div>
            {v.isDownloadTab && (
              <div style={st("padding:20px;display:grid;gap:18px;flex:1;")}>
                <div style={st("display:grid;gap:9px;")}>
                  <span
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                    )}
                  >
                    Format
                  </span>
                  <div
                    style={st("display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;")}
                  >
                    {v.fmtBtns.map((b: any, i: number) => (
                      <button key={i} type="button" onClick={b.onClick} style={st(b.style)}>
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>
                {!v.exportIsAnimated && (
                  <div style={st("display:grid;gap:9px;")}>
                    <span
                      style={st(
                        "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                      )}
                    >
                      Resolution
                    </span>
                    <div
                      style={st(
                        "display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;",
                      )}
                    >
                      {v.resBtns.map((b: any, i: number) => (
                        <button key={i} type="button" onClick={b.onClick} style={st(b.style)}>
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p style={st("margin:0;font-size:12px;color:var(--muted);")}>{v.exportDetails}</p>
                <div style={st("display:flex;align-items:center;justify-content:space-between;gap:12px;")}>
                  <span
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                    )}
                  >
                    Background
                  </span>
                  <button
                    type="button"
                    onClick={v.toggleExportBg}
                    style={st(
                      "position:relative;width:44px;height:24px;border-radius:100px;border:1px solid var(--line-strong);background:var(--field);cursor:pointer;padding:0;flex:0 0 auto;",
                    )}
                  >
                    <span
                      style={st(
                        "position:absolute;top:2px;left:" +
                          v.bgKnob +
                          ";width:18px;height:18px;border-radius:50%;background:var(--ink);transition:left .2s;",
                      )}
                    ></span>
                  </button>
                </div>
                <div style={st("display:grid;gap:7px;")}>
                  <span
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted);",
                    )}
                  >
                    Filename
                  </span>
                  <div
                    style={st(
                      "font-family:'Geist Mono',monospace;font-size:12px;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:11px 12px;background:var(--field);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;",
                    )}
                  >
                    {v.exportFilename}
                  </div>
                </div>
                <div style={st("margin-top:auto;display:grid;gap:10px;")}>
                  <H
                    tag="button"
                    type="button"
                    onClick={v.exportNow}
                    disabled={v.exporting}
                    css="height:48px;border:0;border-radius:9px;background:var(--accent);color:#150b08;font:inherit;font-size:14px;font-weight:600;cursor:pointer;"
                    hov="opacity:0.9;"
                  >
                    {v.exporting ? "Exporting…" : "Export " + v.exportFormatUpper}
                  </H>
                  <H
                    tag="button"
                    type="button"
                    onClick={v.copyShare}
                    title="Copy a link that reopens this exact glyph"
                    css="height:44px;border:1px solid var(--line);border-radius:9px;background:transparent;color:var(--ink);font:inherit;font-size:13px;cursor:pointer;"
                    hov="background:var(--panel2);"
                  >
                    {v.shareLabel}
                  </H>
                  <H
                    tag="button"
                    type="button"
                    onClick={v.closeExport}
                    css="height:40px;border:0;border-radius:9px;background:transparent;color:var(--muted);font:inherit;font-size:12.5px;cursor:pointer;"
                    hov="color:var(--ink);"
                  >
                    Cancel
                  </H>
                </div>
              </div>
            )}
            {v.isEmbedTab && (
              <div style={st("padding:20px;display:flex;flex-direction:column;gap:14px;flex:1;")}>
                <p style={st("margin:0;font-size:12.5px;line-height:1.55;color:var(--muted);")}>
                  Paste into any site — renders this glyph{" "}
                  <strong style={st("color:var(--ink);")}>live &amp; animated</strong>, zero dependencies.
                </p>
                <div
                  style={st(
                    "width:100%;flex:1;min-height:158px;overflow:auto;font-family:'Geist Mono',monospace;font-size:10px;line-height:1.5;color:var(--ink);background:var(--field);border:1px solid var(--line);border-radius:8px;padding:12px;white-space:pre;user-select:all;-webkit-user-select:all;",
                  )}
                >
                  {v.embedCode}
                </div>
                <button
                  type="button"
                  onClick={v.copyEmbed}
                  style={st(
                    "height:46px;border:0;border-radius:9px;background:var(--ink);color:var(--bg);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;",
                  )}
                >
                  {v.copyLabel}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
}
