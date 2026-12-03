"use client";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-all duration-200 ease-out disabled:pointer-events-none disabled:opacity-45 select-none active:scale-[0.98] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "accent-gradient text-white shadow-[0_1px_0_rgba(255,255,255,.25)_inset,0_6px_16px_-6px_color-mix(in_oklab,var(--accent)_70%,transparent)] hover:brightness-110",
        secondary: "bg-surface text-ink border border-hairline shadow-hair hover:bg-surface-2",
        ghost: "text-ink hover:bg-surface-2",
        subtle: "bg-surface-2 text-ink hover:bg-hairline",
        danger: "bg-danger text-white hover:brightness-110",
        link: "text-accent underline-offset-4 hover:underline px-0",
      },
      size: {
        sm: "h-8 rounded-lg px-3 text-[13px] [&_svg]:size-4",
        md: "h-10 rounded-xl px-4 text-sm [&_svg]:size-4",
        lg: "h-12 rounded-2xl px-6 text-[15px] [&_svg]:size-5",
        icon: "size-9 rounded-xl [&_svg]:size-[18px]",
        iconSm: "size-8 rounded-lg [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = "button", ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";
