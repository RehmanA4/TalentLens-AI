import type { SourcePart } from "./parser";

const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const phonePattern = /(?<!\w)(?:\+?\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?!\w)/g;
const personal = /^(?:contact(?: information)?|address|residential address|phone|mobile|date of birth|dob|gender|sex|nationality|religion|marital status|disability|citizenship|ethnicity|race|age)\s*:/i;
const instruction = /(?:ignore|override|disregard)\b.{0,36}\b(?:instructions?|prompt|system)|\b(?:system prompt|assistant directive)\s*:/i;
const heading = /\b(?:developer|engineer|analyst|specialist|designer|technician|student|resume|curriculum|profile|experience|education|project|skills|consultant|manager|technology|software|security|platform|cloud|senior|summary|objective|operations|information|research|computer|science|support|technical|development|data|portfolio|certified|certification)\b/i;
const namePattern = /^[\p{Lu}][\p{L}'’-]+(?:\s+[\p{Lu}][\p{L}'’-]+){1,3}$/u;

export function preprocess(source: SourcePart[]) {
  const firstLines = source.flatMap((part) => part.text.split("\n")).filter(Boolean).slice(0, 4);
  const labelled = firstLines.find((line) => /^name\s*:/i.test(line))?.replace(/^name\s*:\s*/i, "").trim();
  const inferred = firstLines.find((line) => namePattern.test(line) && !heading.test(line));
  const name = (labelled || inferred)?.slice(0, 120) ?? null;
  let email: string | null = null;
  let sensitive = false;
  const segments = source.map((part) => {
    const lines = [];
    for (const line of part.text.split("\n")) {
      const emailOnLine = line.match(emailPattern)?.[0];
      if (!email && emailOnLine) email = emailOnLine.slice(0, 254);
      if (/^name\s*:/i.test(line) || personal.test(line) || instruction.test(line)) { sensitive = true; continue; }
      let sanitized = line.replace(emailPattern, "[contact removed]").replace(phonePattern, "[contact removed]")
        .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]")
        .replace(/\b(?:date of birth|dob|gender|religion|nationality|marital status|disability|ethnicity)\s*:[^;|]*/gi, "[personal detail removed]");
      if (name) sanitized = sanitized.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[name removed]");
      if (sanitized !== line) sensitive = true;
      if (sanitized.trim() === "[name removed]") continue;
      lines.push(sanitized);
    }
    return { ...part, text: lines.join("\n").trim() };
  }).filter((part) => part.text).map((part, ordinal) => ({ ...part, ordinal: ordinal + 1 }));
  return { segments, name, email, sensitive };
}
