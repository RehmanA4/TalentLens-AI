"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  function toggle() {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("talentlens-theme", theme); } catch {}
  }
  return <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle color theme" type="button">
    <Moon className="light-theme-icon" size={18} aria-hidden /><Sun className="dark-theme-icon" size={18} aria-hidden />
  </Button>;
}
