import React, { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import { cn } from "@/utils/cn";

export interface InfoTooltipProps {
  text: string;
  label?: string;
  align?: "left" | "center" | "right";
  className?: string;
  iconClassName?: string;
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  text,
  label = "More information",
  align = "center",
  className,
  iconClassName,
}) => {
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipId = useId();

  const open = hoverOpen || focusOpen || pinnedOpen;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setPinnedOpen(false);
        setHoverOpen(false);
        setFocusOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinnedOpen(false);
        setHoverOpen(false);
        setFocusOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleBlur = (event: React.FocusEvent<HTMLSpanElement>) => {
    if (
      containerRef.current &&
      !containerRef.current.contains(event.relatedTarget as Node | null)
    ) {
      setFocusOpen(false);
      setPinnedOpen(false);
    }
  };

  const alignmentClasses =
    align === "left"
      ? "left-0"
      : align === "right"
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <span
      ref={containerRef}
      onMouseEnter={() => setHoverOpen(true)}
      onMouseLeave={() => setHoverOpen(false)}
      onBlur={handleBlur}
      className={cn("relative inline-flex items-center", className)}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          if (pinnedOpen) {
            setPinnedOpen(false);
            setHoverOpen(false);
            setFocusOpen(false);
          } else {
            setPinnedOpen(true);
          }
        }}
        onFocus={() => setFocusOpen(true)}
        className="inline-flex items-center justify-center p-0.5 rounded-none text-[var(--greptile-text-faint)] hover:text-[var(--greptile-text-muted)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--greptile-text-primary)] transition-colors cursor-pointer"
      >
        <Info className={cn("h-3.5 w-3.5", iconClassName)} aria-hidden="true" />
      </button>

      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            "absolute bottom-full mb-2 w-60 max-w-[calc(100vw-2rem)] z-50 rounded-none border border-[var(--greptile-border)] bg-[var(--greptile-card)] px-2.5 py-2 text-[11px] leading-relaxed font-sans font-normal normal-case tracking-normal text-[var(--greptile-text-secondary)] shadow-lg pointer-events-auto",
            alignmentClasses
          )}
        >
          {text}
        </span>
      ) : null}
    </span>
  );
};
