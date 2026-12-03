"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn("h-10 w-full rounded-xl border border-hairline bg-surface px-3.5 text-sm text-ink placeholder:text-faint shadow-hair outline-none transition focus:border-accent/50 focus:ring-4 focus:ring-accent/10", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn("w-full resize-none rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-faint shadow-hair outline-none transition focus:border-accent/50 focus:ring-4 focus:ring-accent/10", className)} {...props} />
));
Textarea.displayName = "Textarea";
