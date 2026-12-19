export function Brand({ iconOnly = false }: { iconOnly?: boolean }) {
  return <span className="brand"><svg viewBox="0 0 38 38" width="36" height="36" aria-hidden="true">
    <rect width="38" height="38" rx="11" fill="#5b50e6" />
    <path d="M11 15v-3a2 2 0 0 1 2-2h3m6 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-6 0h-3a2 2 0 0 1-2-2v-3" stroke="white" strokeWidth="1.7" strokeLinecap="round" fill="none" />
    <path d="M14.5 19.5h3l2.1-4.7 2 8.4 1.7-3.7h1" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>{!iconOnly && <span>TalentLens <span className="brand-ai">AI</span></span>}</span>;
}
