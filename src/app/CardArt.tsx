import { useEffect, useState, type ReactNode } from 'react';
import type { GameCategory, GameDefinition } from '../games/contract';

/** One scene per category, drawn in the game's colour (currentColor) on a 160×90 canvas. */
const SCENES: Record<GameCategory, ReactNode> = {
  destruction: (
    <>
      <g fill="currentColor">
        <rect x="22" y="58" width="26" height="14" rx="2" opacity="0.9" />
        <rect x="50" y="58" width="26" height="14" rx="2" opacity="0.7" />
        <rect x="36" y="42" width="26" height="14" rx="2" opacity="0.8" />
        <rect x="70" y="36" width="22" height="12" rx="2" opacity="0.55" transform="rotate(-18 81 42)" />
        <rect x="96" y="22" width="16" height="10" rx="2" opacity="0.45" transform="rotate(24 104 27)" />
        <rect x="118" y="44" width="12" height="8" rx="2" opacity="0.35" transform="rotate(-30 124 48)" />
      </g>
      <g stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.8">
        <path d="M112 62l10-6M114 72l14 0M108 52l6-12" />
      </g>
      <circle cx="104" cy="64" r="6" fill="currentColor" />
    </>
  ),
  relaxation: (
    <>
      <g fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
        <path d="M10 60c12-8 24-8 36 0s24 8 36 0 24-8 36 0 24 8 32 2" opacity="0.9" />
        <path d="M10 74c12-8 24-8 36 0s24 8 36 0 24-8 36 0 24 8 32 2" opacity="0.5" />
      </g>
      <g fill="currentColor">
        <circle cx="54" cy="34" r="9" opacity="0.35" />
        <circle cx="78" cy="22" r="5" opacity="0.55" />
        <circle cx="104" cy="36" r="7" opacity="0.45" />
        <circle cx="122" cy="20" r="3.5" opacity="0.7" />
      </g>
    </>
  ),
  precision: (
    <>
      <g fill="none" stroke="currentColor" strokeWidth="3.5">
        <circle cx="96" cy="45" r="30" opacity="0.35" />
        <circle cx="96" cy="45" r="19" opacity="0.6" />
      </g>
      <circle cx="96" cy="45" r="8" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
        <path d="M24 70l64-22" />
        <path d="M24 70l8-12M24 70l14 2" opacity="0.7" />
      </g>
    </>
  ),
  logic: (
    <>
      <g stroke="currentColor" strokeWidth="3" opacity="0.5">
        <path d="M30 60L62 30L96 52L130 26M62 30L96 52M96 52L112 72" />
      </g>
      <g fill="currentColor">
        <circle cx="30" cy="60" r="8" />
        <circle cx="62" cy="30" r="8" opacity="0.85" />
        <circle cx="96" cy="52" r="10" opacity="0.7" />
        <circle cx="130" cy="26" r="7" opacity="0.55" />
        <circle cx="112" cy="72" r="5" opacity="0.4" />
      </g>
    </>
  ),
  physics: (
    <>
      <ellipse cx="80" cy="46" rx="58" ry="16" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.45" transform="rotate(-12 80 46)" />
      <circle cx="80" cy="46" r="18" fill="currentColor" opacity="0.85" />
      <circle cx="80" cy="46" r="26" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <circle cx="132" cy="34" r="6" fill="currentColor" opacity="0.7" />
      <circle cx="28" cy="60" r="4" fill="currentColor" opacity="0.5" />
    </>
  ),
  skill: (
    <>
      <path d="M92 10L60 50h22l-12 32 40-44H86z" fill="currentColor" opacity="0.9" />
      <g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" opacity="0.5">
        <path d="M22 34h24M14 48h28M26 62h22" />
        <path d="M120 58h20M126 72h14" />
      </g>
    </>
  ),
};

/**
 * The card's picture: the image the game declares, loaded on demand; until it
 * arrives (or if the game has none yet) the illustration of its category.
 */
export function CardArt({ game }: { game: GameDefinition }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    game.image?.().then((url) => live && setSrc(url), () => {});
    return () => {
      live = false;
    };
  }, [game]);

  return (
    <div className="card-art" aria-hidden="true">
      {src ? (
        <img src={src} alt="" />
      ) : (
        <svg viewBox="0 0 160 90" focusable="false" data-category={game.category}>
          {SCENES[game.category]}
        </svg>
      )}
    </div>
  );
}
