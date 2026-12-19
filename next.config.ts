import type { NextConfig } from "next";

const resumeParserFiles = [
  "./scripts/resume-parser.mjs", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/**/*",
  "./node_modules/yauzl/**/*", "./node_modules/saxes/**/*", "./node_modules/xmlchars/**/*",
  "./node_modules/pend/**/*", "./node_modules/buffer-crc32/**/*",
];

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/v1/campaigns/*/resumes": resumeParserFiles,
    "/api/v1/resumes/*/retry": resumeParserFiles,
    "/api/v1/resumes/samples/*": ["./fixtures/resumes/*.docx", "./fixtures/resumes/*.pdf"],
  },
};

export default config;
