import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import * as renderer from "./engine/renderer";
vi.mock("./components/Studio", () => ({ Studio: () => null }));
import { initialNodes, P } from "./glyph-core";
import { normalizeDocument, parseDocument, SAVE_KEY } from "./lab-document";
import { fetchGallery, fetchMe, saveGallery } from "./auth";

vi.mock("./auth", () => ({
  metric: vi.fn(),
  fetchMe: vi.fn(async () => ({ providers: [], user: null })),
  fetchGallery: vi.fn(async () => ({ ok: true, revision: "1", gallery: null })),
  saveGallery: vi.fn(async () => ({ revision: "2" })),
}));

const testUser = {
  role: "user" as const,
  id: "user1",
  provider: "github" as const,
  linked: [],
  login: "me",
  name: "Test",
  avatar: "",
};
async function mount() {
  const ref = React.createRef<App>();
  await act(async () => {
    const me = await fetchMe();
    render(<App ref={ref} workspace={{ ...me, project: "default", name: "Untitled" }} />);
  });
  return ref.current!;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  localStorage.setItem("gg.onboarded", "1");
  window.history.replaceState(null, "", "/");
  vi.mocked(fetchMe).mockResolvedValue({ providers: [], user: null });
  vi.mocked(fetchGallery).mockResolvedValue({ ok: true, revision: "1", gallery: null });
  vi.mocked(saveGallery).mockClear();
  vi.mocked(saveGallery).mockResolvedValue({ revision: "2" });
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("video recording lifecycle", () => {
  function recorderFixture() {
    const stopTrack = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
      configurable: true,
      value: () => ({ getTracks: () => [{ stop: stopTrack }] }),
    });
    class Recorder {
      static isTypeSupported = () => true;
      mimeType = "video/mp4";
      state = "inactive";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["video"]) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", Recorder);
    return stopTrack;
  }

  afterEach(() => {
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
  });

  it("freezes the starting appearance, uses recorder MIME and releases tracks on completion", async () => {
    const app = await mount();
    const stop = recorderFixture();
    const paint = vi.spyOn(app, "renderFrame").mockImplementation(() => {});
    const download = vi.spyOn(app, "downloadBlob").mockImplementation(() => {});
    act(() => app.setState({ font: "Geist Mono", palette: { ink: "#123456", accent: "#abcdef" } }));
    act(() => app.exportWebm());
    expect(app.state.exporting).toBe(true);
    act(() => app.setState({ font: "General Sans", palette: { ink: "#000000", accent: "#ffffff" } }));
    act(() => vi.advanceTimersByTime(3100));
    expect(paint.mock.calls.length).toBeGreaterThan(1);
    expect(paint.mock.calls.at(-1)?.[8]).toMatchObject({
      font: "Geist Mono",
      palette: { ink: "#123456", accent: "#abcdef" },
    });
    expect(download.mock.calls[0][0].type).toBe("video/mp4");
    expect(download.mock.calls[0][1]).toMatch(/\.mp4$/);
    expect(stop).toHaveBeenCalledOnce();
    expect(app.state.exporting).toBe(false);
    expect(app._cancelRecording).toBeNull();
  });

  it("cancels without downloading when the app unmounts during recording", async () => {
    const app = await mount();
    const stop = recorderFixture();
    vi.spyOn(app, "renderFrame").mockImplementation(() => {});
    const download = vi.spyOn(app, "downloadBlob").mockImplementation(() => {});
    act(() => app.exportWebm());
    cleanup();
    expect(stop).toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    expect(app._cancelRecording).toBeNull();
  });
});

describe("state and history", () => {
  it("flushes a pending edit on pagehide and reloads the detached draft", async () => {
    const app = await mount();
    act(() => app.setState({ char: "Ж", activeId: null, font: "Geist Mono" }));
    act(() => window.dispatchEvent(new Event("pagehide")));
    const d = parseDocument(localStorage.getItem(SAVE_KEY))!;
    expect(d.char).toBe("Ж");
    expect(d.activeId).toBeNull();
    expect(d.font).toBe("Geist Mono");
    expect(new App({}).state.activeId).toBeNull();
  });

  it("undoes a change before the history debounce and restores the font on redo", async () => {
    const app = await mount();
    act(() => app.setState({ font: "Geist Mono", char: "R" }));
    act(() => app.undo());
    expect(app.state.font).toBe("Instrument Serif");
    expect(app.state.char).toBe("&");
    act(() => app.redo());
    expect(app.state.font).toBe("Geist Mono");
    expect(app.state.char).toBe("R");
    act(() => app.undo());
    act(() => app.setChar("Q"));
    act(() => app.redo());
    expect(app.state.char).toBe("Q");
  });

  it("reports failed local storage and retries without claiming a successful write", async () => {
    const app = await mount();
    const set = vi
      .spyOn(localStorage, "setItem")
      .mockClear()
      .mockImplementationOnce(() => {
        throw new Error("quota");
      });
    act(() => app.persistLocal());
    expect(app.state.storageError).toBe(true);
    expect(app._lastSaved).toBe("");
    act(() => app.persistLocal());
    expect(set.mock.calls.filter(([key]) => key === SAVE_KEY)).toHaveLength(2);
    expect(app.state.storageError).toBe(false);
    expect(parseDocument(localStorage.getItem(SAVE_KEY))).not.toBeNull();
  });

  it("preserves an opened share while cloud state loads", async () => {
    window.history.replaceState(
      null,
      "",
      "/#g=" + encodeURIComponent(JSON.stringify({ c: "Q", p: P(), t: 2.5 })),
    );
    vi.mocked(fetchMe).mockResolvedValue({
      providers: ["github"],
      user: testUser,
    });
    vi.mocked(fetchGallery).mockResolvedValue({
      ok: true,
      revision: "1",
      gallery: normalizeDocument({ nodes: initialNodes() }),
    });
    const app = await mount();
    expect(app.state.char).toBe("Q");
    expect(app.state.activeId).toBeNull();
    expect(app.state.frozen).toBe(true);
    expect(app.t).toBe(2.5);
  });

  it("does not replace an edit made while the cloud read is in flight", async () => {
    let resolve!: (value: { ok: true; revision: string; gallery: unknown }) => void;
    vi.mocked(fetchMe).mockResolvedValue({
      providers: ["github"],
      user: testUser,
    });
    vi.mocked(fetchGallery).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const app = await mount();
    act(() => app.setChar("Z"));
    await act(async () => {
      resolve({ ok: true, revision: "1", gallery: normalizeDocument({ nodes: initialNodes() }) });
    });
    expect(app.state.char).toBe("Z");
  });

  it("never seeds over cloud data after a failed cloud read", async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      providers: ["github"],
      user: testUser,
    });
    vi.mocked(fetchGallery).mockResolvedValue({ ok: false });
    const app = await mount();
    act(() => app.setChar("Z"));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(app.state.cloud).toBe("error");
    expect(saveGallery).not.toHaveBeenCalled();
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
    expect(parseDocument(localStorage.getItem("gg.draft.user1.default"))?.char).toBe("Z");
  });

  it("serializes cloud writes and ignores duplicate requests for the same snapshot", async () => {
    const app = await mount();
    act(() => app.setState({ user: testUser }));
    app._cloudLoaded = true;
    let release!: (value: { revision: string }) => void;
    vi.mocked(saveGallery).mockImplementationOnce(
      () =>
        new Promise((done) => {
          release = done;
        }),
    );
    await act(async () => {
      app.pushCloud();
    });
    await act(async () => {
      app.pushCloud();
    });
    expect(saveGallery).toHaveBeenCalledTimes(1);
    act(() => app.setChar("Z"));
    await act(async () => {
      app.pushCloud();
    });
    expect(saveGallery).toHaveBeenCalledTimes(1);
    await act(async () => {
      release({ revision: "2" });
      await app._cloudQueue;
    });
    expect(saveGallery).toHaveBeenCalledTimes(2);
    expect(vi.mocked(saveGallery).mock.calls[1][0]).toMatchObject({ char: "Z" });
    expect(app.state.cloud).toBe("saved");
  });
});

describe("lineage operations", () => {
  it("forks a detached draft as an independent root and leaves the source untouched", async () => {
    const app = await mount();
    const source = JSON.stringify(app.state.nodes);
    act(() => app.loadPreset({ char: "Q", mode: "scan", params: P() }, false));
    act(() => app.commit("fork"));
    expect(app.state.nodes.at(-1)).toMatchObject({ char: "Q", parent: null, parent2: null });
    expect(JSON.stringify(app.state.nodes.slice(0, -1))).toBe(source);
  });

  it("preserves both breed parents on reparent and rejects cycles through either parent", async () => {
    const app = await mount();
    act(() => app.reparent("n6", "n2"));
    expect(app.state.nodes[5]).toMatchObject({ parent: "n2", parent2: "n5" });
    const before = JSON.stringify(app.state.nodes);
    act(() => app.reparent("n6", "n5"));
    act(() => app.reparent("n3", "n6"));
    expect(JSON.stringify(app.state.nodes)).toBe(before);
  });

  it("deletes descendants reached through the second parent and restores them with undo", async () => {
    const app = await mount();
    act(() => app.selectNode("n6"));
    act(() => app.setMate("n5"));
    act(() => app.deleteNode("n3"));
    expect(app.state.nodes.map((n) => n.id)).toEqual(["n1", "n2", "n4"]);
    expect(app.state.activeId).toBe("n2");
    expect(app.state.mateId).toBeNull();
    act(() => app.undo());
    expect(app.state.nodes).toHaveLength(6);
  });
});

describe("still export contract", () => {
  it.each(["png", "jpg"])(
    "exports %s with actual pixel size, custom appearance and a matching filename",
    async (format) => {
      const app = await mount();
      const ctx = {} as CanvasRenderingContext2D;
      const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
      const paint = vi.spyOn(app, "renderFrame").mockImplementation(() => {});
      const download = vi.spyOn(app, "downloadBlob").mockImplementation(() => {});
      vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
        this: HTMLCanvasElement,
        callback,
        mime,
      ) {
        expect(this.width).toBe(1024);
        expect(this.height).toBe(1024);
        expect(mime).toBe(format === "jpg" ? "image/jpeg" : "image/png");
        callback(new Blob(["image"], { type: mime }));
      });
      act(() =>
        app.setState({
          exportFormat: format,
          exportRes: "1k",
          font: "Geist Mono",
          palette: { ink: "#123456", accent: "#abcdef" },
        }),
      );
      act(() => app.exportNow());
      expect(paint.mock.calls[0][7]).toBe(format === "png" ? null : app.themes.light.bg);
      expect(paint.mock.calls[0][8]).toMatchObject({
        font: "Geist Mono",
        palette: { ink: "#123456", accent: "#abcdef" },
      });
      expect(download.mock.calls[0][1]).toMatch(new RegExp(`-1024px\\.${format}$`));
      expect(app.state.exporting).toBe(false);
      getContext.mockRestore();
    },
  );

  it("restores the interactive renderer even if painting an export throws", async () => {
    const app = await mount();
    const before = app.snapshot();
    app.mouse.active = true;
    vi.spyOn(renderer, "render").mockImplementation(() => {
      throw Error("draw failed");
    });
    const ctx = { clearRect: vi.fn(), globalAlpha: 0.5 } as unknown as CanvasRenderingContext2D;
    expect(() => app.renderFrame(ctx, 512, "dots", P(), "&", "light", 0, null)).toThrow();
    expect(app.mouse.active).toBe(true);
    expect(app.snapshot()).toEqual(before);
    expect(ctx.globalAlpha).toBe(1);
  });
});
describe("non-destructive edits", () => {
  it("keeps an unrelated unsaved edit when deleting and undoing a branch", async () => {
    const app = await mount();
    act(() => app.patch({ params: P({ scale: 1 }) }));
    act(() => app.deleteNode("n3"));
    expect(app.state.params.scale).toBe(1);
    act(() => app.undo());
    expect(app.state.params.scale).toBe(1);
    expect(app.state.nodes).toHaveLength(6);
  });
  it("does not save on share, hide or unmount and imports into the cloud graph only on request", async () => {
    const cloud = normalizeDocument({
      nodes: [...initialNodes(), { ...initialNodes()[0], id: "remote" }],
      char: "Y",
    })!;
    window.history.replaceState(null, "", "/#g=" + encodeURIComponent(JSON.stringify({ c: "Q", p: P() })));
    vi.mocked(fetchMe).mockResolvedValue({ providers: ["github"], user: testUser });
    vi.mocked(fetchGallery).mockResolvedValue({ ok: true, revision: "1", gallery: cloud });
    const app = await mount();
    act(() => {
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
    expect(saveGallery).not.toHaveBeenCalled();
    await act(async () => app.exitShare(true));
    expect(app.state.char).toBe("Y");
    expect(app.state.nodes).toHaveLength(8);
    expect(app.state.nodes.at(-1)).toMatchObject({ char: "Q", parent: null });
    expect(saveGallery).toHaveBeenCalledTimes(1);
  });
  it("retries identical snapshots after a failed write", async () => {
    const app = await mount();
    act(() => app.patch({ user: testUser }));
    app._cloudLoaded = true;
    vi.mocked(saveGallery).mockResolvedValueOnce(false);
    await act(async () => app.pushCloud());
    expect(app.state.cloud).toBe("error");
    await act(async () => app.pushCloud());
    expect(saveGallery).toHaveBeenCalledTimes(2);
  });
});
it("blocks writes when a different project is observed in another tab", async () => {
  const app = await mount();
  act(() => app.setChar("U"));
  const raw = JSON.stringify({ ...app.snapshot(), char: "V" });
  localStorage.setItem(SAVE_KEY, raw);
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: SAVE_KEY, newValue: raw })));
  act(() => app.persistLocal());
  expect(app.state.conflict).toBe("tab");
  expect(parseDocument(localStorage.getItem(SAVE_KEY))?.char).toBe("V");
  await act(async () => app.resolve(true));
  expect(app.state.char).toBe("V");
});

describe("cloud draft recovery", () => {
  beforeEach(() => {
    vi.mocked(fetchMe).mockResolvedValue({ providers: ["github"], user: testUser });
    vi.mocked(fetchGallery).mockResolvedValue({
      ok: true,
      revision: "7",
      gallery: normalizeDocument({ nodes: initialNodes() }),
    });
  });
  it("recovers a delayed save after reload without touching the guest project", async () => {
    const app = await mount();
    act(() => app.setChar("Я"));
    act(() => window.dispatchEvent(new Event("pagehide")));
    cleanup();
    const next = await mount();
    expect(next.state.char).toBe("Я");
    expect(saveGallery).toHaveBeenCalledWith(expect.objectContaining({ char: "Я" }), "7", {
      account: "user1",
      project: "default",
    });
    expect(localStorage.getItem("gg.draft.user1.default")).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });
  it("asks before overwriting a newer revision and can discard the interrupted save", async () => {
    const app = await mount();
    act(() => app.setChar("Я"));
    cleanup();
    vi.mocked(fetchGallery).mockResolvedValue({
      ok: true,
      revision: "8",
      gallery: normalizeDocument({ nodes: initialNodes(), char: "X" }),
    });
    const next = await mount();
    expect(next.state.conflict).toBe("cloud");
    expect(saveGallery).not.toHaveBeenCalled();
    act(() => next.resolve(true));
    expect(next.state.char).toBe("X");
    expect(localStorage.getItem("gg.draft.user1.default")).toBeNull();
  });
});

it("upgrades a guest project from v1 when opening My Projects", async () => {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ schemaVersion: 1, char: "Y", nodes: initialNodes() }));
  const app = await mount();
  await act(async () => app.flush());
  expect(JSON.parse(localStorage.getItem(SAVE_KEY)!)).toMatchObject({ schemaVersion: 2, char: "Y" });
});
