import React, { useEffect, useRef, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { cn } from "@/utils/cn";

interface PanelDropdownProps {
  label: string;
  ariaLabel: string;
  align?: "left" | "right";
  widthClass?: string;
  children: (close: () => void) => React.ReactNode;
}

export const PanelDropdown: React.FC<PanelDropdownProps> = ({
  label,
  ariaLabel,
  align = "right",
  widthClass = "w-56",
  children,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-surface-2)] text-[var(--greptile-text-primary)] hover:bg-[var(--greptile-card-hover)] transition-colors cursor-pointer"
      >
        <span>{label}</span>
        <ChevronsUpDown
          className="h-3.5 w-3.5 text-[var(--greptile-text-muted)]"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          className={cn(
            "absolute top-full mt-1 z-30 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] p-1 shadow-lg",
            align === "right" ? "right-0" : "left-0",
            widthClass
          )}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
};
