import React from "react";
import { fetchGallery, fetchMe, logout, type GGUser } from "./auth";
import { descendants, THEMES, type Mode, type Params, type Preset } from "./glyph-core";
import {
  MAX_NODES,
  MAX_DOCUMENT_LENGTH,
  parseDocument,
  SAVE_KEY,
  normalizeDocument,
  type LabDocument,
} from "./lab-document";
import { documentOf, start, serialized, readLocal } from "./state/document";
import { append, remove, variation } from "./state/lineage";
import { History } from "./state/history";
import { CloudQueue } from "./state/cloud-sync";
import { nodeGlyph, render, interpolate } from "./engine/renderer";
import { paint } from "./engine/geometry";
import { downloadBlob } from "./export/raster";
import { exportFilename, EXPORT_SIZES } from "./export-settings";
import { paths, svg } from "./export/svg";
import { Studio } from "./components/Studio";
import { recordVideo } from "./export/video";
import { animate } from "./export/animate";
export interface State extends LabDocument {
  frozen: boolean;
  sharing: boolean;
  storageError: boolean;
  notice: string;
  user: GGUser | null;
  authConfigured: boolean;
  cloud: "" | "saving" | "saved" | "error" | "loading" | "conflict";
  conflict: "tab" | "cloud" | "invalid" | null;
  exportFormat: string;
  exportRes: string;
  exportBg: boolean;
  exporting: boolean;
  progress: number;
  playing: boolean;
}
export default class App extends React.Component<object, State> {
  readonly themes = THEMES;
  readonly history = new History();
  private initial = start();
  private base = this.initial.initial;
  private baseline = this.initial.raw;
  private queue = new CloudQueue();
  private revisionConflict: LabDocument | null = null;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private histTimer?: ReturnType<typeof setTimeout>;
  private attempt = 0;
  _mounted = false;
  _lastSaved = "";
  _cloudLoaded = false;
  get _cloudQueue() {
    return this.queue.pending;
  }
  t = this.initial.share?.time ?? 0;
  mouse = { active: false, x: 0, y: 0 };
  _cancelRecording: (() => void) | null = null;
  state: State = {
    ...this.base,
    ...this.initial.share,
    activeId: this.initial.share ? null : this.base.activeId,
    sharing: !!this.initial.share,
    frozen: !!this.initial.share || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    user: null,
    authConfigured: false,
    cloud: "",
    storageError: false,
    notice: "",
    conflict: this.initial.invalid ? "invalid" : null,
    exportFormat: "png",
    exportRes: "1k",
    exportBg: false,
    exporting: false,
    progress: 0,
    playing: false,
  };
  patch = (changes: Partial<State>, done?: () => void) =>
    this.setState(changes as Pick<State, keyof State>, done);
  snapshot() {
    return documentOf(this.state);
  }
  componentDidMount() {
    this._mounted = true;
    this.history.reset(this.snapshot());
    window.addEventListener("pagehide", this.persistLocal);
    window.addEventListener("storage", this.onStorage);
    document.addEventListener("visibilitychange", this.hide);
    if (location.search.includes("auth=")) history.replaceState(null, "", location.pathname + location.hash);
    void this.load();
  }
  componentWillUnmount() {
    if (serialized(this.state) !== serialized(this.base) || this.baseline) this.persistLocal();
    this._mounted = false;
    this.attempt++;
    clearTimeout(this.saveTimer);
    clearTimeout(this.histTimer);
    this._cancelRecording?.();
    window.removeEventListener("pagehide", this.persistLocal);
    window.removeEventListener("storage", this.onStorage);
    document.removeEventListener("visibilitychange", this.hide);
  }
  componentDidUpdate(_: unknown, prev: State) {
    const before = documentOf(prev);
    if (
      prev.sharing === this.state.sharing &&
      (Object.keys(before) as (keyof LabDocument)[]).every((key) => before[key] === this.state[key])
    )
      return;
    clearTimeout(this.histTimer);
    clearTimeout(this.saveTimer);
    this.histTimer = setTimeout(() => {
      if (this.flushHistory()) this.forceUpdate();
    }, 350);
    this.saveTimer = setTimeout(() => {
      this.persistLocal();
      this.pushCloud();
    }, 300);
  }
  hide = () => {
    if (document.visibilityState === "hidden") this.persistLocal();
  };
  onStorage = (event: StorageEvent) => {
    if (event.key === SAVE_KEY && event.newValue !== this.baseline && !this.state.sharing) {
      this.queue.reset(null);
      this._cloudLoaded = false;
      this.patch({ conflict: "tab" });
    }
  };
  persistLocal = () => {
    if (this.state.sharing || this.state.conflict) return;
    const raw = serialized(this.state);
    if (raw === this._lastSaved) return;
    try {
      if (readLocal() !== this.baseline) {
        if (this._mounted) this.patch({ conflict: "tab" });
        return;
      }
      if (raw.length > MAX_DOCUMENT_LENGTH) throw Error();
      localStorage.setItem(SAVE_KEY, raw);
      this.baseline = this._lastSaved = raw;
      if (this.state.storageError && this._mounted) this.patch({ storageError: false });
    } catch {
      if (this._mounted) this.patch({ storageError: true });
    }
  };
  async load() {
    const id = ++this.attempt,
      origin = serialized(this.state);
    this._cloudLoaded = false;
    this.patch({ cloud: "loading" });
    const me = await fetchMe();
    if (!this._mounted || id !== this.attempt) return;
    this.patch({ authConfigured: me.configured, user: me.user, cloud: me.user ? "loading" : "" });
    if (!me.user) return;
    const result = await fetchGallery();
    if (!this._mounted || id !== this.attempt) return;
    const remote = result.ok ? normalizeDocument(result.gallery) : null;
    if (!result.ok || (result.gallery !== null && !remote)) {
      this.patch({ cloud: "error" });
      return;
    }
    this.queue.reset(remote, result.revision);
    this._cloudLoaded = true;
    const local = this.state.sharing ? this.base : this.snapshot();
    if (this.state.conflict === "tab" || this.state.conflict === "invalid") {
      this.patch({ cloud: "" });
      return;
    }
    if (remote && serialized(remote) !== serialized(local)) {
      if (
        this.baseline ||
        origin !== serialized(this.state) ||
        this.state.conflict ||
        serialized(local) !== serialized(this.initial.initial)
      ) {
        this.revisionConflict = remote;
        this.patch({ cloud: "conflict", conflict: this.state.conflict || "cloud" });
        return;
      }
      if (this.state.sharing) {
        this.base = remote;
        this.patch({ cloud: "saved" });
      } else this.replace(remote);
    } else this.patch({ cloud: remote ? "saved" : "" }, () => this.pushCloud());
  }
  replace(doc: LabDocument) {
    this.history.reset(doc);
    this.base = doc;
    this.patch({ ...doc, conflict: null, cloud: this.state.user ? "saved" : "", playing: false });
  }
  pushCloud() {
    if (
      !this._cloudLoaded ||
      !this.state.user ||
      this.state.sharing ||
      this.state.conflict ||
      this.baseline !== readLocal()
    )
      return;
    const login = this.state.user.login;
    this.queue.send(
      this.snapshot(),
      () => this._mounted && this.state.user?.login === login && !this.state.conflict,
      (status) => {
        if (status === "conflict") {
          this._cloudLoaded = false;
          void this.load();
        } else this.patch({ cloud: status });
      },
    );
  }
  resolve(useIncoming: boolean) {
    const conflict = this.state.conflict;
    if (conflict === "cloud") {
      if (this.state.sharing) {
        if (useIncoming && this.revisionConflict) this.base = this.revisionConflict;
        this.patch({ conflict: null, cloud: "" });
        return;
      }
      if (useIncoming && this.revisionConflict) this.replace(this.revisionConflict);
      else
        this.patch({ conflict: null, cloud: "" }, () => {
          this.persistLocal();
          this.pushCloud();
        });
    } else {
      this.baseline = readLocal();
      this._lastSaved = "";
      this._cloudLoaded = false;
      const disk = parseDocument(this.baseline);
      if (conflict === "invalid" && this.baseline) {
        this.downloadBlob(
          new Blob([this.baseline], { type: "application/octet-stream" }),
          "glyphs-unreadable-backup.txt",
        );
      }
      if (useIncoming && disk) {
        this.base = disk;
        this.history.reset(disk);
        this.patch({ ...disk, conflict: null }, () => void this.load());
      } else
        this.patch({ conflict: null }, () => {
          this.persistLocal();
          void this.load();
        });
    }
  }
  signOut() {
    void logout().then(() => {
      this.attempt++;
      this.queue.reset(null);
      this._cloudLoaded = false;
      this.patch({
        user: null,
        cloud: "",
        conflict: this.state.conflict === "cloud" ? null : this.state.conflict,
      });
    });
  }
  exitShare(save: boolean) {
    if (save && (this.state.cloud === "loading" || this.state.conflict || this.state.cloud === "error"))
      return;
    if (save && this.base.nodes.length >= MAX_NODES) {
      this.patch({ notice: "Gallery full. Remove a branch before saving." });
      return;
    }
    const addition = save ? append(this.snapshot(), "shared", this.state.params, null) : null;
    const doc = addition
      ? { ...this.base, nodes: [...this.base.nodes, { ...addition.nodes.at(-1)!, id: crypto.randomUUID() }] }
      : this.base;
    history.replaceState(null, "", location.pathname);
    this.t = 0;
    this.history.reset(this.base);
    this.patch(
      {
        ...doc,
        sharing: false,
        frozen: false,
        notice: save ? "Saved as an independent node. Your draft is unchanged." : "",
      },
      () => {
        if (save) {
          this.flushHistory();
          this.persistLocal();
          this.pushCloud();
        }
      },
    );
  }
  flushHistory() {
    clearTimeout(this.histTimer);
    return this.history.add(this.snapshot());
  }
  undo() {
    this.step(-1);
  }
  redo() {
    this.step(1);
  }
  step(direction: 1 | -1) {
    this.flushHistory();
    const d = this.history.step(direction);
    if (d) this.patch({ ...d, playing: false });
  }
  action(changes: Partial<State>) {
    this.flushHistory();
    this.patch(changes, () => {
      this.flushHistory();
      this.forceUpdate();
    });
  }
  setChar(char: string) {
    this.patch({ char: Array.from(char).slice(0, 6).join("") || "?", playing: false });
  }
  loadPreset(p: Omit<Preset, "name">, _export: boolean) {
    this.action({ char: p.char, mode: p.mode, params: p.params, activeId: null, playing: false });
  }
  selectNode(id: string) {
    const n = this.state.nodes.find((n) => n.id === id);
    if (n)
      this.action({
        ...nodeGlyph(this.state, n),
        activeId: id,
        mateId: id === this.state.mateId ? null : this.state.mateId,
        playing: false,
      });
  }
  setMate(id: string) {
    this.patch({ mateId: this.state.mateId === id || this.state.activeId === id ? null : id });
  }
  reparent(id: string, target: string) {
    const { nodes } = this.state,
      n = nodes.find((n) => n.id === id);
    if (
      !n?.parent ||
      id === target ||
      n.parent2 === target ||
      !nodes.some((n) => n.id === target) ||
      descendants(id, nodes).has(target)
    )
      return;
    this.action({ nodes: nodes.map((n) => (n.id === id ? { ...n, parent: target } : n)) });
  }
  deleteNode(id: string) {
    const changes = remove(this.state, id);
    if (changes) this.action(changes);
  }
  commit(kind: string, ratio = 0.5) {
    const d = this.state;
    if (d.nodes.length >= MAX_NODES)
      return this.patch({ notice: "Lineage limit reached (400 nodes). Delete a branch to continue." });
    if (kind === "breed") {
      const b = d.nodes.find((n) => n.id === d.mateId);
      if (!d.activeId || !b || b.id === d.activeId) return;
      this.action({
        ...append(d, "breed", variation(d, "", Math.random, ratio, b.params), d.activeId, b.id),
        playing: false,
      });
    } else
      this.action({
        ...append(
          d,
          kind === "mutate" && d.mut !== "random" ? d.mut : kind,
          kind === "mutate" ? variation(d, d.mut, Math.random, 1) : d.params,
        ),
        playing: false,
      });
  }
  downloadBlob = downloadBlob;
  renderFrame(
    ctx: CanvasRenderingContext2D,
    size: number,
    mode: Mode,
    params: Params,
    char: string,
    theme: State["theme"],
    t: number,
    bg: string | null,
    doc = this.snapshot(),
  ) {
    try {
      paint(ctx, render({ ...doc, char, mode, params, theme }, t), size, bg);
    } finally {
      ctx.globalAlpha = 1;
    }
  }
  frame(t = this.t) {
    return this.state.playing ? interpolate(this.state, t) : this.state;
  }
  exportWebm() {
    recordVideo(this);
  }
  exportGif() {
    void animate(this, "gif");
  }
  exportNow() {
    const s = this.state;
    if (s.exporting) return;
    if (s.exportFormat === "gif") return this.exportGif();
    if (s.exportFormat === "webm") return this.exportWebm();
    if (s.exportFormat === "sequence") return void animate(this, "sequence");
    const doc = { ...this.snapshot(), params: this.frame().params };
    const { exportFormat: format, exportRes: resolution } = s,
      size = EXPORT_SIZES[resolution];
    const bg = s.exportBg || format === "jpg" ? THEMES[s.theme].bg : null;
    const name = exportFilename(String(s.seed), format, resolution);
    try {
      if (format === "svg")
        return this.downloadBlob(
          new Blob([svg(paths(render(doc, this.t)), bg)], { type: "image/svg+xml" }),
          name,
        );
      const off = document.createElement("canvas");
      off.width = off.height = size;
      this.renderFrame(off.getContext("2d")!, size, s.mode, doc.params, s.char, s.theme, this.t, bg, doc);
      this.patch({ exporting: true });
      off.toBlob(
        (blob) => {
          if (!this._mounted) return;
          this.patch({ exporting: false, notice: blob ? "" : "Export failed" });
          if (blob) this.downloadBlob(blob, name);
        },
        format === "jpg" ? "image/jpeg" : "image/png",
        0.92,
      );
    } catch {
      this.patch({ exporting: false, notice: "Unable to export image." });
    }
  }
  render() {
    return <Studio app={this} />;
  }
}
