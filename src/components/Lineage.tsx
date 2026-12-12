import { useState, useEffect, useMemo, useRef } from "react";
import type App from "../App";
import { descendants, type GNode } from "../glyph-core";
import { layout } from "../state/lineage";
import { nodeGlyph } from "../engine/renderer";
import { Preview } from "./Canvas";
import css from "./studio.module.css";

export function Lineage({ app, compare }: { app: App; compare: () => void }) {
  const s = app.state,
    scroll = useRef<HTMLDivElement>(null);
  const [zoom, scale] = useState(1);
  const { positions, width, height } = useMemo(() => layout(s.nodes), [s.nodes]);
  const selected = s.nodes.find((n) => n.id === s.activeId);
  function center() {
    const current = positions.get(s.activeId || ""),
      el = scroll.current;
    if (current && el)
      el.scrollTo({
        left: (current.x + 36) * zoom - el.clientWidth / 2,
        top: (current.y + 38) * zoom - el.clientHeight / 2,
      });
  }
  useEffect(center, [s.activeId, zoom]);
  function edit(delta: Partial<GNode>) {
    app.action({ nodes: s.nodes.map((n) => (n === selected ? { ...n, ...delta } : n)) });
  }
  const rename = (node: GNode) => {
    const text = prompt("Rename node", node.label || node.kind);
    if (text !== null)
      app.action({ nodes: s.nodes.map((n) => (n === node ? { ...n, label: text.trim().slice(0, 18) } : n)) });
  };
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  return (
    <footer className={css.tree}>
      <section>
        <strong>
          Lineage <small>{s.nodes.length}</small>
        </strong>
        <div>
          <button title="Zoom out" onClick={() => scale(Math.max(0.4, zoom - 0.2))}>
            −
          </button>
          <button title="Center active node" onClick={center}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in" onClick={() => scale(Math.min(2, zoom + 0.2))}>
            +
          </button>
        </div>
        <div>
          <button
            disabled={!selected}
            title="Favorite"
            aria-pressed={!!selected?.favorite}
            onClick={() => edit({ favorite: !selected?.favorite })}
          >
            {selected?.favorite ? "★" : "☆"}
          </button>
          <input
            type="color"
            aria-label="Branch color"
            disabled={!selected}
            value={selected?.color || "#d8482b"}
            onChange={(e) => edit({ color: e.target.value })}
          />
          <button disabled={!selected} onClick={() => selected && rename(selected)}>
            Rename
          </button>
        </div>
        <div>
          <button disabled={!s.mateId || !s.activeId} onClick={compare}>
            Compare
          </button>
          <button
            disabled={!selected?.parent}
            title="Delete branch"
            onClick={() => {
              if (
                selected &&
                confirm("Delete this node and " + descendants(selected.id, s.nodes).size + " descendants?")
              )
                app.deleteNode(selected.id);
            }}
          >
            Delete
          </button>
        </div>
      </section>
      <div
        className={css.scroller}
        ref={scroll}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse" || (e.target as HTMLElement).closest("button")) return;
          const el = e.currentTarget;
          el.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) e.currentTarget.scrollTo(d.left + d.x - e.clientX, d.top + d.y - e.clientY);
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <div style={{ width: width * zoom, height: height * zoom, overflow: "hidden" }}>
          <div
            style={{
              width,
              height,
              transform: "scale(" + zoom + ")",
              transformOrigin: "top left",
              position: "relative",
            }}
          >
            <svg width={width} height={height}>
              {[...positions.values()].map(({ node, x, y }) =>
                [node.parent, node.parent2].map((id, i) => {
                  const p = id && positions.get(id);
                  if (!p) return null;
                  return (
                    <path
                      key={node.id + "-" + i}
                      d={
                        x - p.x > 140
                          ? "M" +
                            (p.x + 64) +
                            " " +
                            (p.y + 31) +
                            " q30 0 30 " +
                            (p.y < y ? 20 : -20) +
                            " V" +
                            (Math.max(p.y, y) + 76) +
                            " H" +
                            (x - 24) +
                            " V" +
                            (y + 31) +
                            " H" +
                            x
                          : "M" +
                            (p.x + 64) +
                            " " +
                            (p.y + 31) +
                            " C" +
                            (p.x + 109) +
                            " " +
                            (p.y + 31) +
                            " " +
                            (x - 44) +
                            " " +
                            (y + 31) +
                            " " +
                            x +
                            " " +
                            (y + 31)
                      }
                      fill="none"
                      stroke={node.color || (i ? "var(--accent)" : "var(--rule)")}
                      strokeWidth="1.6"
                      strokeDasharray={i ? "4 4" : undefined}
                    />
                  );
                }),
              )}
            </svg>
            {[...positions.values()].map(({ node, x, y }) => (
              <div className={css.node} key={node.id} data-gg-node="" style={{ left: x, top: y }}>
                <button
                  draggable={!!node.parent}
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", node.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    app.reparent(e.dataTransfer.getData("text/plain"), node.id);
                  }}
                  title={node.char + " · " + node.mode}
                  aria-pressed={s.activeId === node.id}
                  onClick={() => app.selectNode(node.id)}
                  onDoubleClick={() => rename(node)}
                  style={{ borderColor: node.color || undefined }}
                >
                  <Preview glyph={nodeGlyph(s, node)} />
                </button>
                <span>
                  {node.favorite ? "★ " : ""}
                  {node.label || node.kind}
                </span>
                {node.id !== s.activeId && (
                  <button
                    title={"Set mate " + node.char}
                    aria-pressed={s.mateId === node.id}
                    onClick={() => app.setMate(node.id)}
                  >
                    {s.mateId === node.id ? "◆" : "◇"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
