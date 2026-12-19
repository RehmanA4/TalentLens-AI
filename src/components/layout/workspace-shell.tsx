"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronsUpDown, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Toaster } from "sonner";
import { Brand } from "./brand";
import { navigation } from "./navigation";
import { ThemeToggle } from "./theme";
import { Button } from "@/components/ui/button";
import { Dialog, DropdownMenu, IconTooltip } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";

export function WorkspaceShell({ children, workspace, name, logout }: {
  children: ReactNode; workspace: string; name: string; logout: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const active = navigation.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

  function links(compact = false) {
    return <nav className="side-nav" aria-label="Workspace pages">
      {navigation.map(({ href, label, icon: Icon }) => {
        const link = <Link href={href} aria-label={label} aria-current={active?.href === href ? "page" : undefined}
          className={cn("nav-item", active?.href === href && "nav-item-active")} onClick={() => setMobileOpen(false)}>
          <Icon size={19} aria-hidden />{!compact && <span>{label}</span>}
        </Link>;
        return compact ? <IconTooltip key={href} label={label}>{link}</IconTooltip> : <div key={href}>{link}</div>;
      })}
    </nav>;
  }

  return <div className={cn("workspace-shell", collapsed && "workspace-collapsed")}>
    <a className="skip-link" href="#workspace-content">Skip to content</a>
    <aside className="desktop-sidebar">
      <Link href="/dashboard" className="sidebar-brand" aria-label="TalentLens AI dashboard"><Brand iconOnly={collapsed} /></Link>
      {!collapsed && <p className="sidebar-label">WORKSPACE</p>}
      {links(collapsed)}
      <div className="sidebar-bottom">
        <Button variant="ghost" type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
          {collapsed ? <PanelLeftOpen size={19} /> : <><PanelLeftClose size={19} /><span>Collapse menu</span></>}
        </Button>
      </div>
    </aside>
    <div className="workspace-body">
      <header className="topbar">
        <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
          <Dialog.Trigger asChild><button className="button button-ghost button-icon mobile-trigger" aria-label="Open navigation" type="button"><Menu size={21} /></button></Dialog.Trigger>
          <Dialog.Portal><Dialog.Overlay className="overlay" /><Dialog.Content className="mobile-sidebar">
            <Dialog.Title className="sr-only">Workspace navigation</Dialog.Title>
            <Dialog.Description className="sr-only">Navigate between TalentLens AI pages.</Dialog.Description>
            <div className="mobile-brand"><Brand /><Dialog.Close asChild><button className="button button-ghost button-icon" aria-label="Close navigation" type="button"><X size={20} /></button></Dialog.Close></div>
            {links()}
          </Dialog.Content></Dialog.Portal>
        </Dialog.Root>
        <nav aria-label="Breadcrumb" className="breadcrumbs"><span className="breadcrumb-workspace">{workspace}</span><ChevronRight size={14} aria-hidden />
          {pathname === "/campaigns/new" ? <><Link href="/campaigns">Hiring Campaigns</Link><ChevronRight size={14} aria-hidden /><span aria-current="page">Create campaign</span></> :
            <span aria-current="page">{active?.label ?? "Workspace"}</span>}
        </nav>
        <div className="topbar-actions"><ThemeToggle />
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className="account-trigger" aria-label="Account menu">
              <span className="avatar">{initials}</span><span className="account-name">{name}</span><ChevronsUpDown size={15} aria-hidden />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal><DropdownMenu.Content className="account-menu" align="end" sideOffset={8}>
              <DropdownMenu.Label className="account-label">{workspace}</DropdownMenu.Label>
              <DropdownMenu.Item asChild><Link href="/settings">Workspace settings</Link></DropdownMenu.Item>
              <form action={logout}><DropdownMenu.Item asChild onSelect={(event) => event.preventDefault()}><button type="submit"><LogOut size={16} aria-hidden /> Sign out</button></DropdownMenu.Item></form>
            </DropdownMenu.Content></DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>
      <main id="workspace-content" className="workspace-main" tabIndex={-1}>{children}</main>
    </div>
    <Toaster position="bottom-right" richColors visibleToasts={1} toastOptions={{ className: "workspace-toast" }} />
  </div>;
}
