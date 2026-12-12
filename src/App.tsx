import React from "react";
import type { Format } from "./admin-data";
import { fetchGallery, metric, request, type GGUser } from "./auth";
import { descendants, THEMES, type Mode, type Params, type Preset } from "./glyph-core";
import {
  MAX_NODES,
  MAX_DOCUMENT_LENGTH,
  parseDocument,
  normalizeDocument,
  type LabDocument,
} from "./lab-document";
import { documentOf, start, serialized, readLocal } from "./state/document";
import { append, remove, variation } from "./state/lineage";
import { History } from "./state/history";
import { CloudQueue } from "./state/cloud-sync";
import { nodeGlyph, render, interpolate } from "./engine/renderer";
import { paint } from "./engine/geometry";
import { setup, dimensions } from "./export/stills";
import { downloadBlob } from "./export/raster";
import { exportFilename, EXPORT_SIZES } from "./export-settings";
import { paths, svg } from "./export/svg";
import { keyFor, type Workspace } from "./state/library";
import { Studio } from "./components/Studio";
import { recordVideo } from "./export/video";
import { animate } from "./export/animate";
export interface State extends LabDocument {
  intensity: number;
  aspect: string;
  videoSize: number;
  fps: number;
  frozen: boolean;
  sharing: boolean;
  storageError: boolean;
  notice: string;
  user: GGUser | null;
  projectName: string;
  cloud: "" | "saving" | "saved" | "error" | "loading" | "conflict";
  conflict: "tab" | "cloud" | "invalid" | null;
  exportFormat: string;
  exportRes: string;
  exportBg: boolean;
  exporting: boolean;
  progress: number;
  playing: boolean;
}
export default class App extends React.Component<
  { workspace?: Workspace; switchProject?: (id: string, name: string, user: GGUser | null) => void },
  State
> {
  readonly themes = THEMES;
  readonly history = new History();
  readonly project = this.props.workspace?.project || "default";
  readonly target = { account: this.props.workspace?.user?.id || "", project: this.project };
  private storageKey = keyFor(this.project, this.target.account);
  private initial = start(this.storageKey);
  private base = this.initial.initial;
  private baseline = this.initial.raw;
  private queue = new CloudQueue(this.target);
  private revisionConflict: LabDocument | null = null;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private histTimer?: ReturnType<typeof setTimeout>;
  private attempt = 0;
  _mounted = false;
  _lastSaved =
    this.target.account && this.initial.raw && !this.initial.invalid
      ? serialized(this.base)
      : this.initial.raw || "";
  _cloudLoaded = false;
  get revision() {
    return this.queue.revision;
  }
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
    intensity: 1,
    aspect: "1:1",
    videoSize: 512,
    fps: 30,
    frozen: !!this.initial.share || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    user: this.props.workspace?.user || null,
    projectName: this.props.workspace?.name || "Untitled",
    cloud: "",
    storageError: false,
    notice: this.props.workspace?.notice || "",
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
    window.addEventListener("gg-session-changed", this.sessionChanged);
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
    window.removeEventListener("gg-session-changed", this.sessionChanged);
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
  sessionChanged = () => {
    if (!this.state.user) return;
    this.persistLocal();
    location.reload();
  };
  hide = () => {
    if (document.visibilityState === "hidden") this.persistLocal();
  };
  onStorage = (event: StorageEvent) => {
    if (event.key === this.storageKey && event.newValue !== this.baseline && !this.state.sharing) {
      this.queue.reset(null);
      this._cloudLoaded = false;
      this.patch({ conflict: "tab" });
    }
  };
  persistLocal = () => {
    if (this.state.sharing || this.state.conflict) return;
    const raw = serialized(this.state);
    if (this.state.user && !this._cloudLoaded && !this.baseline && raw === serialized(this.initial.initial))
      return;
    if (raw === this._lastSaved) return;
    try {
      if (readLocal(this.storageKey) !== this.baseline) {
        if (this._mounted) this.patch({ conflict: "tab" });
        return;
      }
      if (raw.length > MAX_DOCUMENT_LENGTH) throw Error();
      const stored =
        this.state.user && this.queue.revision
          ? JSON.stringify({ ...this.snapshot(), baseRevision: this.queue.revision })
          : raw;
      if (stored.length > MAX_DOCUMENT_LENGTH) throw Error();
      localStorage.setItem(this.storageKey, stored);
      this.baseline = stored;
      this._lastSaved = raw;
      if (!this.state.user) localStorage.setItem("gg.updated." + this.project, String(Date.now()));
      if (this.state.storageError && this._mounted) this.patch({ storageError: false });
    } catch {
      if (this._mounted) this.patch({ storageError: true });
    }
  };
  async load() {
    if (!this.state.user) return;
    const id = ++this.attempt,
      origin = serialized(this.state);
    this._cloudLoaded = false;
    this.patch({ cloud: "loading" });
    const result = await fetchGallery(this.target);
    if (!this._mounted || id !== this.attempt) return;
    const remote = result.ok ? normalizeDocument(result.gallery) : null;
    if (!result.ok || !remote) {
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
    if (serialized(remote) !== serialized(local)) {
      // Resume an interrupted save only if the cloud is still at its base revision.
      if (
        !this.state.sharing &&
        !this.state.conflict &&
        this.baseline &&
        result.revision &&
        JSON.parse(this.baseline).baseRevision === result.revision &&
        readLocal(this.storageKey) === this.baseline
      ) {
        this.pushCloud();
        return;
      }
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
      this._lastSaved = serialized(remote);
      if (this.state.sharing) {
        this.base = remote;
        this.patch({ cloud: "saved" });
      } else this.replace(remote);
    } else {
      this.acknowledge();
      this.patch({ cloud: "saved" });
    }
  }
  private acknowledge() {
    // Keep only unacknowledged changes locally. Never show a cached cloud
    // document as the guest project after logout.
    this._lastSaved = this.queue.saved;
    if (
      this.baseline &&
      readLocal(this.storageKey) === this.baseline &&
      (this._lastSaved === serialized(this.state) || this.state.conflict === "cloud" || this.state.sharing)
    ) {
      try {
        localStorage.removeItem(this.storageKey);
        this.baseline = null;
      } catch {
        /* conflict check on reload */
      }
    }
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
      this.baseline !== readLocal(this.storageKey)
    )
      return;
    const account = this.state.user.id;
    this.queue.send(
      this.snapshot(),
      () => this._mounted && this.state.user?.id === account && !this.state.conflict,
      (status) => {
        if (status === "conflict") {
          this._cloudLoaded = false;
          void this.load();
        } else {
          if (status === "saved") this.acknowledge();
          this.patch({ cloud: status });
        }
      },
    );
  }
  resolve(useIncoming: boolean) {
    const conflict = this.state.conflict;
    if (conflict === "cloud") {
      if (useIncoming) this.acknowledge();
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
      this.baseline = readLocal(this.storageKey);
      this._lastSaved = "";
      this._cloudLoaded = false;
      const disk = parseDocument(this.baseline);
      if (conflict === "invalid" && this.baseline) {
        this.downloadBlob(
          new Blob([this.baseline], { type: "application/octet-stream" }),
          "glyphs-unreadable-backup.txt",
        );
      }
      if (useIncoming && !disk && this.state.user && conflict === "tab") {
        this.patch({ conflict: null }, () => location.reload());
        return;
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
  async flush() {
    if (this.state.sharing || this.state.conflict || this.state.cloud === "loading")
      throw Error("Resolve the current project first.");
    clearTimeout(this.saveTimer);
    this.persistLocal();
    const current = serialized(this.state);
    if (this.state.user) {
      this.pushCloud();
      await this.queue.pending;
      if (!this._cloudLoaded || this.queue.saved !== current)
        throw Error("Sync failed. Retry before leaving this project.");
    } else if (readLocal(this.storageKey) !== current)
      throw Error("Storage unavailable. Download a JSON backup.");
  }
  async signOut() {
    await this.flush();
    await request(this.target.account, "/auth/logout", "POST");
    location.replace(location.pathname);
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
          kind === "mutate" ? variation(d, d.mut, Math.random, d.intensity) : d.params,
        ),
        playing: false,
      });
  }
  downloadBlob = downloadBlob;
  exportEvent(format: Format | "error") {
    if (this.state.user)
      metric(
        this.state.user.id,
        format === "error" ? { kind: "error", detail: "export" } : { kind: "export", format },
      );
  }
  exportFile(blob: Blob, name: string, format: Format) {
    this.downloadBlob(blob, name);
    this.exportEvent(format);
  }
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
      const { w, h, side } = dimensions(1024, s.aspect);
      if (format === "svg")
        return this.exportFile(
          new Blob(
            [
              svg(
                '<g transform="translate(' +
                  (w - side) / 2 +
                  " " +
                  (h - side) / 2 +
                  ") scale(" +
                  side / 1024 +
                  ')">' +
                  paths(render(doc, this.t)) +
                  "</g>",
                bg,
                w,
                h,
              ),
            ],
            { type: "image/svg+xml" },
          ),
          name,
          "svg",
        );
      const off = document.createElement("canvas");
      const target = setup(off, size, s.aspect, bg);
      this.renderFrame(target.ctx, target.side, s.mode, doc.params, s.char, s.theme, this.t, bg, doc);
      this.patch({ exporting: true });
      off.toBlob(
        (blob) => {
          if (!this._mounted) return;
          this.patch({ exporting: false, notice: blob ? "" : "Export failed" });
          if (blob) this.exportFile(blob, name, format === "jpg" ? "jpg" : "png");
          else this.exportEvent("error");
        },
        format === "jpg" ? "image/jpeg" : "image/png",
        0.92,
      );
    } catch {
      this.exportEvent("error");
      this.patch({ exporting: false, notice: "Unable to export image." });
    }
  }
  render() {
    if (this.state.user && this.state.cloud === "loading" && !this.state.sharing && !this.baseline)
      return <div className="launch">Opening project…</div>;
    return <Studio app={this} />;
  }
}
