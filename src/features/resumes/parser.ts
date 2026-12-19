import "server-only";
import { join } from "node:path";
import { Worker, type WorkerOptions } from "node:worker_threads";
import type { FileKind } from "./files";

export type SourcePart = { text: string; page: number | null; paragraph: number | null };
export const parserVersion = "text-v1";

export class ResumeFailure extends Error {
  constructor(readonly code: string) { super(code); }
}

export async function parseResume(bytes: Buffer, kind: FileKind, maxChars: number): Promise<SourcePart[]> {
  const input = Uint8Array.from(bytes);
  const options: WorkerOptions = {
    workerData: { bytes: input, kind, maxChars }, transferList: [input.buffer], env: {}, execArgv: [],
    stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 },
  };
  // Keep PDF.js and its internal worker under Node's loader rather than bundling this entry through Turbopack.
  const worker: Worker = Reflect.construct(Worker, [join(process.cwd(), "scripts", "resume-parser.mjs"), options]);
  worker.stdout.resume();
  worker.stderr.resume();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<SourcePart[]>((resolve, reject) => {
      timer = setTimeout(() => reject(new ResumeFailure("PARSE_TIMEOUT")), 12_000);
      worker.once("message", (message: { result?: SourcePart[]; error?: string }) => {
        if (message.result) resolve(message.result);
        else reject(new ResumeFailure(message.error ?? "MALFORMED_DOCUMENT"));
      });
      worker.once("error", () => reject(new ResumeFailure("MALFORMED_DOCUMENT")));
      worker.once("exit", () => reject(new ResumeFailure("MALFORMED_DOCUMENT")));
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate().catch(() => {});
  }
}
