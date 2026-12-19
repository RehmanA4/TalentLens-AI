# Synthetic resume corpus

All eight documents are original synthetic test files with fictional identities and example.invalid contact addresses. They cover backend, frontend, cloud infrastructure, security, academic projects, certifications, unclear experience, and transferable data operations. Four are PDFs and four are DOCX files. The first PDF spans two pages. The second sample places a project inside a DOCX table.

Run `node scripts/generate-synthetic-resumes.mjs` from the project root to regenerate the documents and digest manifest deterministically. The public sample download action serves only the eight manifest entries. Their provider fixture results depend on successfully parsed and verified source text.

The `qa/` directory includes an identical duplicate, a malformed PDF, an unsupported text file, an empty DOCX document, an image-only PDF and a DOCX document with an untrusted instruction. These are parser fixtures. They are excluded from the public sample menu.
