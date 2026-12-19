"use client";

import { AlertDialog, Dialog, DropdownMenu, Tabs, Tooltip } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "./button";

export { Dialog, DropdownMenu, Tabs };

export function IconTooltip({ label, children }: { label: string; children: ReactNode }) {
  return <Tooltip.Provider delayDuration={300}><Tooltip.Root><Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content className="tooltip" sideOffset={6}>{label}</Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root></Tooltip.Provider>;
}

export function ConfirmDialog({ title, detail, action, disabled, primary }: {
  title: string; detail: string; action: () => Promise<void>; disabled?: boolean; primary?: boolean;
}) {
  return <AlertDialog.Root>
    <AlertDialog.Trigger asChild><Button type="button" variant={primary ? "primary" : "outline"} disabled={disabled}>{title}</Button></AlertDialog.Trigger>
    <AlertDialog.Portal><AlertDialog.Overlay className="overlay" />
      <AlertDialog.Content className="confirm-dialog">
        <AlertDialog.Title>{title}</AlertDialog.Title>
        <AlertDialog.Description className="muted">{detail}</AlertDialog.Description>
        <div className="dialog-actions">
          <AlertDialog.Cancel asChild><Button type="button" variant="outline">Cancel</Button></AlertDialog.Cancel>
          <AlertDialog.Action asChild><Button type="button" onClick={() => void action()}>Confirm</Button></AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
