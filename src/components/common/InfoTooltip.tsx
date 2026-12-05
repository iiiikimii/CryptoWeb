/**
 * Komponen Tooltip Edukasi reusable (ikon `?` kecil).
 * Mendukung hover (desktop) dan klik/tap (mobile) agar trader pemula bisa
 * membaca penjelasan istilah teknikal kapan saja tanpa meninggalkan dashboard.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface InfoTooltipProps {
  title: string;
  description: string;
  align?: 'left' | 'center' | 'right';
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  title,
  description,
  align = 'center',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  // Tutup tooltip saat pengguna klik di luar area atau menekan tombol Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setIsPinned(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setIsPinned(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const positionClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => {
        if (!isPinned) setIsOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={`Penjelasan tentang ${title}`}
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setIsPinned((prev) => {
            const next = !prev;
            setIsOpen(next);
            return next;
          });
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-slate-400 hover:text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/50 transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {isOpen && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute bottom-full mb-2 z-50 w-60 sm:w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-[#2F3B54] bg-[#0F1420] p-2.5 shadow-2xl shadow-black/60 text-left ${positionClass}`}
        >
          <div className="text-[11px] font-bold text-sky-300 mb-0.5">
            {title}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-200 font-normal">
            {description}
          </p>
        </div>
      )}
    </span>
  );
};
