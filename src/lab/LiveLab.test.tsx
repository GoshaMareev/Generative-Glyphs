import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import LiveLab from "./LiveLab";
import { LAB_STORAGE_KEY } from "../storage";

describe("LiveLab", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders the lab with the initial glyph", () => {
    render(<LiveLab />);

    expect(screen.getByRole("heading", { name: "Generative Glyphs" })).toBeInTheDocument();
    expect(screen.getByLabelText("Glyph character")).toHaveValue("G");
    expect(screen.getByTestId("node-count")).toHaveTextContent("1 nodes");
  });

  it("creates lineage nodes for mutate and fork", async () => {
    render(<LiveLab />);

    fireEvent.click(screen.getByRole("button", { name: /mutate/i }));
    await waitFor(() =>
      expect(screen.getByTestId("node-count")).toHaveTextContent("2 nodes")
    );

    fireEvent.click(screen.getByRole("button", { name: /fork/i }));
    await waitFor(() =>
      expect(screen.getByTestId("node-count")).toHaveTextContent("3 nodes")
    );
  });

  it("persists the lab state to localStorage", async () => {
    render(<LiveLab />);

    fireEvent.click(screen.getByRole("button", { name: /mutate/i }));

    await waitFor(() => {
      const raw = window.localStorage.getItem(LAB_STORAGE_KEY);
      expect(raw).not.toBeNull();
      expect(JSON.parse(raw ?? "{}").nodes).toHaveLength(2);
    });
  });
});
