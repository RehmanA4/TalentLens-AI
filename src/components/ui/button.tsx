import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const styles = cva("button", {
  variants: { variant: { primary: "button-primary", outline: "button-outline", ghost: "button-ghost" }, size: { default: "", icon: "button-icon" } },
  defaultVariants: { variant: "primary", size: "default" },
});

export function Button({ asChild, variant, size, className, ...props }: ComponentProps<"button"> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component className={cn(styles({ variant, size }), className)} {...props} />;
}
