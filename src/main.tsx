import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { fetchMe } from "./auth";
import App from "./App";
import { openWorkspace, remember, type Workspace } from "./state/library";
import "./styles.css";

function Lab({ initial }: { initial: Workspace }) {
  const [workspace, set] = useState(initial);
  return (
    <App
      key={workspace.project}
      workspace={workspace}
      switchProject={(project, name, user) => {
        remember(project, workspace.user?.id);
        set({ ...workspace, user, project, name, notice: "" });
      }}
    />
  );
}
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
const root = createRoot(document.getElementById("root")!);
root.render(<div className="launch">Opening Type Lab…</div>);
async function launch() {
  if (/^\/admin(?:\/|$)/.test(location.pathname)) {
    const { user } = await fetchMe();
    if (user?.role !== "admin") {
      location.replace("/");
      return;
    }
    const { Admin } = await import("./components/Admin");
    root.render(<Admin user={user} />);
    return;
  }
  const initial = await openWorkspace();
  root.render(
    <StrictMode>
      <Lab initial={initial} />
    </StrictMode>,
  );
}
launch().catch(() =>
  root.render(
    <div className="launch">
      Could not open your library. <button onClick={() => location.reload()}>Retry</button>
    </div>,
  ),
);
