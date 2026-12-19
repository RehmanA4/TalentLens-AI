import { BriefcaseBusiness, LayoutDashboard, UsersRound, UploadCloud, Columns3, MessagesSquare, FilePenLine, Settings } from "lucide-react";
import { Bot } from "lucide-react";

export const navigation = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/agent", label: "Agent Command Center", icon: Bot },
  { href: "/campaigns", label: "Hiring Campaigns", icon: BriefcaseBusiness },
  { href: "/candidates", label: "Candidates", icon: UsersRound },
  { href: "/resumes", label: "Resume Upload", icon: UploadCloud },
  { href: "/pipeline", label: "Recruitment Pipeline", icon: Columns3 },
  { href: "/interviews", label: "Interview Preparation", icon: MessagesSquare },
  { href: "/job-postings", label: "Job Posting Studio", icon: FilePenLine },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;
