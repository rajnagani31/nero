import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/utils/cn";

export interface FilterPopoverProps {
  triggerLabel: string;
  triggerIcon: React.ReactNode;
  ariaLabel: string;
  isActive?: boolean;
  align?: "left" | "right";
  widthClass?: string;
  triggerTestId?: string;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

export const FilterPopover: React.FC<FilterPopoverProps> = ({
  triggerLabel,
  triggerIcon,
  ariaLabel,
  isActive = false,
  align = "left",
  widthClass = "w-64",
  triggerTestId,
  onOpenChange,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const [horizontalOffset, setHorizontalOffset] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();

  const updateOpen = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [onOpenChange]
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        updateOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        updateOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, updateOpen]);

  useLayoutEffect(() => {
    if (!open) {
      setHorizontalOffset(0);
      return;
    }

    const updateHorizontalOffset = () => {
      const dialogEl = dialogRef.current;
      if (!dialogEl) return;

      const prevTransform = dialogEl.style.transform;
      dialogEl.style.transform = "";
      const rect = dialogEl.getBoundingClientRect();
      dialogEl.style.transform = prevTransform;
      const viewportMargin = 16;
      const maxRight = window.innerWidth - viewportMargin;

      let offset = 0;
      if (rect.right > maxRight) {
        offset = maxRight - rect.right;
      }
      if (rect.left + offset < viewportMargin) {
        offset = viewportMargin - rect.left;
      }

      setHorizontalOffset(offset);
    };

    updateHorizontalOffset();
    window.addEventListener("resize", updateHorizontalOffset);
    return () => {
      window.removeEventListener("resize", updateHorizontalOffset);
    };
  }, [open, align, widthClass]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        data-testid={triggerTestId}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? dialogId : undefined}
        onClick={() => updateOpen(!open)}
        className={cn(
          "inline-flex items-center justify-between gap-2 h-9 px-3 rounded-none border bg-[var(--greptile-surface-2)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--greptile-text-primary)]",
          open || isActive
            ? "border-[var(--greptile-text-muted)] text-[var(--greptile-text-primary)]"
            : "border-[var(--greptile-border)] text-[var(--greptile-text-secondary)] hover:border-[var(--greptile-text-muted)]"
        )}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <span className="text-[var(--greptile-text-primary)] shrink-0">
            {triggerIcon}
          </span>
          <span className="truncate max-w-[170px]">{triggerLabel}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-[var(--greptile-text-muted)] shrink-0 transition-transform duration-150",
            open ? "rotate-180" : "rotate-0"
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={dialogRef}
          id={dialogId}
          role="dialog"
          aria-label={ariaLabel}
          style={
            horizontalOffset !== 0
              ? { transform: `translateX(${horizontalOffset}px)` }
              : undefined
          }
          className={cn(
            "absolute top-full mt-1 z-50 max-w-[calc(100vw-2rem)] rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] shadow-xl",
            align === "right" ? "left-0 xl:left-auto xl:right-0" : "left-0",
            widthClass
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
};
