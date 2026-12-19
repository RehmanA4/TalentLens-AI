"use client";

import { useEffect } from "react";
import { toast } from "sonner";

export function CreationNotice() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("created") !== "1") return;
    toast.success("Campaign created");
    url.searchParams.delete("created");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  return null;
}
