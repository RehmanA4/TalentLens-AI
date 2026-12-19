import { parentPort, workerData } from "node:worker_threads";
import { createRequire } from "node:module";
import { SaxesParser } from "saxes";

const require = createRequire(import.meta.url);
const yauzl = require("yauzl");
const MAX_PAGES = 30;
const MAX_ENTRIES = 240;
const MAX_INFLATED = 32 * 1024 * 1024;
const MAX_XML = 4 * 1024 * 1024;
const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

class ParseFailure extends Error {
  constructor(code) { super(code); this.code = code; }
}

function collect(maxChars) {
  const segments = [];
  let count = 0;
  return {
    segments,
    add(text, location) {
      const normalized = text.normalize("NFKC").replace(/\r\n?/g, "\n").split("\n")
        .map((line) => line.replace(/[^\S\n]+/g, " ").trim()).join("\n")
        .replace(/\n{3,}/g, "\n\n").trim();
      if (!normalized) return;
      count += normalized.length + 1;
      if (count > maxChars || segments.length >= 600) throw new ParseFailure("SOURCE_TOO_LONG");
      segments.push({ ...location, text: normalized });
    },
  };
}

async function parsePdf(bytes, maxChars) {
  if (!/%%EOF\s*$/.test(Buffer.from(bytes.subarray(Math.max(0, bytes.length - 2048))).toString("latin1"))) {
    throw new ParseFailure("MALFORMED_DOCUMENT");
  }
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: bytes, verbosity: 0, disableFontFace: true, useSystemFonts: false,
    useWorkerFetch: false, isEvalSupported: false, enableXfa: false, disableAutoFetch: true,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages < 1 || pdf.numPages > MAX_PAGES) throw new ParseFailure("PAGE_LIMIT");
    const output = collect(maxChars);
    for (let page = 1; page <= pdf.numPages; page++) {
      const documentPage = await pdf.getPage(page);
      const stream = documentPage.streamTextContent();
      const reader = stream.getReader();
      const lines = [];
      let chars = 0;
      let previousY;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        for (const item of chunk.value.items) {
          if (!("str" in item)) continue;
          const y = item.transform[5];
          if (previousY !== undefined && Math.abs(previousY - y) > 2) lines.push("\n");
          lines.push(item.str, item.hasEOL ? "\n" : " ");
          chars += item.str.length + 2;
          if (chars > maxChars * 2) throw new ParseFailure("SOURCE_TOO_LONG");
          previousY = y;
        }
      }
      output.add(lines.join(""), { page, paragraph: null });
      documentPage.cleanup();
    }
    if (output.segments.map((part) => part.text).join("").replace(/\s/g, "").length < 15) throw new ParseFailure("OCR_REQUIRED");
    return output.segments;
  } catch (error) {
    if (error?.name === "PasswordException") throw new ParseFailure("PASSWORD_REQUIRED");
    throw error;
  } finally {
    await task.destroy();
  }
}

async function readEntry(zip, entry) {
  const stream = await new Promise((resolve, reject) => zip.openReadStream(entry, (error, data) => error ? reject(error) : resolve(data)));
  let total = 0;
  const chunks = [];
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > MAX_XML) throw new ParseFailure("ARCHIVE_LIMIT");
    chunks.push(chunk);
  }
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ParseFailure("UNSUPPORTED_DOCUMENT");
  return xml;
}

async function readDocx(buffer) {
  const zip = await new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true },
    (error, opened) => error ? reject(error) : resolve(opened)));
  try {
    if (zip.entryCount > MAX_ENTRIES) throw new ParseFailure("ARCHIVE_LIMIT");
    const entries = await new Promise((resolve, reject) => {
      const found = new Map();
      let inflated = 0;
      zip.once("error", reject);
      zip.once("end", () => resolve(found));
      zip.on("entry", (entry) => {
        const name = entry.fileName.toLowerCase();
        inflated += entry.uncompressedSize;
        if (inflated > MAX_INFLATED || found.size >= MAX_ENTRIES) { reject(new ParseFailure("ARCHIVE_LIMIT")); return; }
        if (found.has(name) || entry.isEncrypted() || /(?:^|\/)(?:activex|embeddings)(?:\/|$)|vbaproject|\.(?:exe|dll|com|bat|ps1|js|bin)$/i.test(name)) {
          reject(new ParseFailure("UNSUPPORTED_DOCUMENT")); return;
        }
        found.set(name, entry);
        zip.readEntry();
      });
      zip.readEntry();
    });
    const content = entries.get("[content_types].xml");
    const main = entries.get("word/document.xml");
    if (!content || !main) throw new ParseFailure("UNSUPPORTED_DOCUMENT");
    if (!(await readEntry(zip, content)).includes(CONTENT_TYPE)) throw new ParseFailure("UNSUPPORTED_DOCUMENT");
    return await readEntry(zip, main);
  } finally {
    zip.close();
  }
}

async function parseDocx(bytes, maxChars) {
  const xml = await readDocx(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const output = collect(maxChars);
  const parser = new SaxesParser({ xmlns: true });
  let paragraph = 0;
  let text = null;
  let inText = false;
  let words = 0;
  parser.on("error", (error) => { throw error; });
  parser.on("doctype", () => { throw new ParseFailure("UNSUPPORTED_DOCUMENT"); });
  parser.on("opentag", (tag) => {
    if (tag.uri !== wordNamespace) return;
    if (tag.local === "p") { paragraph++; text = ""; }
    if (tag.local === "t") inText = true;
    if ((tag.local === "tab" || tag.local === "br" || tag.local === "cr") && text !== null) text += " ";
  });
  parser.on("text", (value) => {
    if (!inText || text === null) return;
    words += value.length;
    if (words > maxChars * 2) throw new ParseFailure("SOURCE_TOO_LONG");
    text += value;
  });
  parser.on("closetag", (tag) => {
    if (tag.uri !== wordNamespace) return;
    if (tag.local === "t") inText = false;
    if (tag.local === "p" && text !== null) {
      output.add(text, { page: null, paragraph });
      text = null;
    }
  });
  parser.write(xml).close();
  if (!output.segments.length) throw new ParseFailure("EMPTY_DOCUMENT");
  return output.segments;
}

try {
  const { bytes, kind, maxChars } = workerData;
  const result = kind === "pdf" ? await parsePdf(bytes, maxChars) : await parseDocx(bytes, maxChars);
  parentPort.postMessage({ result });
} catch (error) {
  parentPort.postMessage({ error: error instanceof ParseFailure ? error.code : "MALFORMED_DOCUMENT" });
}
