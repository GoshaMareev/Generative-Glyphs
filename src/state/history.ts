import { serialized } from "./document";
import type { LabDocument } from "../lab-document";
export class History {
  private stack: LabDocument[] = [];
  private cursor = 0;
  reset(d: LabDocument) {
    this.stack = [d];
    this.cursor = 0;
  }
  add(d: LabDocument) {
    if (this.stack[this.cursor] && serialized(this.stack[this.cursor]) === serialized(d)) return false;
    this.stack = [...this.stack.slice(0, this.cursor + 1), d].slice(-60);
    this.cursor = this.stack.length - 1;
    return true;
  }
  get canUndo() {
    return this.cursor > 0;
  }
  get canRedo() {
    return this.cursor < this.stack.length - 1;
  }
  step(direction: 1 | -1) {
    const next = this.stack[this.cursor + direction];
    if (next) this.cursor += direction;
    return next;
  }
}
