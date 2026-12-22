import type { Span } from "./ast/nodes.ts";

// Keeps what the program printed before it stopped.
export class RuntimeError extends Error {
  readonly output: string[];
  readonly span: Span | null;
  constructor(message: string, output: string[], span: Span | null = null) {
    super(message);
    this.name = "RuntimeError";
    this.output = output;
    this.span = span;
  }
}
