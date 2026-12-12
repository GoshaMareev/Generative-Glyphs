import { saveGallery, type Target } from "../auth";
import type { LabDocument } from "../lab-document";
import { serialized } from "./document";
export class CloudQueue {
  constructor(private target: Target) {}
  pending = Promise.resolve();
  revision?: string;
  saved = "";
  private queued = "";
  private epoch = 0;
  reset(doc: LabDocument | null, revision?: string) {
    this.epoch++;
    this.revision = revision;
    this.queued = "";
    this.saved = doc ? serialized(doc) : "";
  }
  send(
    doc: LabDocument,
    active: () => boolean,
    notify: (status: "saving" | "saved" | "error" | "conflict") => void,
  ) {
    const key = serialized(doc),
      epoch = this.epoch;
    if (key === (this.queued || this.saved)) return;
    this.queued = key;
    notify("saving");
    this.pending = this.pending.then(async () => {
      if (!active() || epoch !== this.epoch) return;
      const result = await saveGallery(doc, this.revision, this.target);
      if (!active() || epoch !== this.epoch) return;
      if (result === "conflict") {
        this.epoch++;
        this.queued = "";
        notify("conflict");
        return;
      }
      if (result) {
        this.saved = key;
        if (typeof result === "object") this.revision = result.revision;
      }
      if (key === this.queued) {
        this.queued = "";
        notify(result ? "saved" : "error");
      }
    });
  }
}
