import type { ReactNode, SVGProps } from 'react';
import type { DriftKind } from '../lib/diff';
import type { ActionId, Severity } from '../lib/rules/types';

/**
 * Hand-drawn 20×20 icons. Every icon is decorative (`aria-hidden`): meaning always comes
 * from adjacent text, never from the icon or its colour alone.
 */
function Svg({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

interface IconProps {
  className?: string;
}

const KIND_GLYPHS: Record<DriftKind, ReactNode> = {
  added: <path d="M10 6.5v7M6.5 10h7" />,
  removed: <path d="M6.5 10h7" />,
  changed: <path d="M6 11.2c1.3-2.4 2.7-2.4 4 0s2.7 2.4 4 0" />,
  unchanged: <path d="M6.5 8.5h7M6.5 11.5h7" />,
};

/** Drift kinds share one outlined-square family, told apart by the glyph inside. */
export function KindIcon({ kind, className }: IconProps & { kind: DriftKind }) {
  return (
    <Svg className={className}>
      <rect x="3" y="3" width="14" height="14" rx="3.5" />
      {KIND_GLYPHS[kind]}
    </Svg>
  );
}

const EXCLAMATION = (
  <>
    <path d="M10 6.6v4" stroke="var(--icon-glyph)" strokeWidth="2" />
    <circle cx="10" cy="13.6" r="1.05" fill="var(--icon-glyph)" stroke="none" />
  </>
);

/** Severities use filled shapes of different outlines, so shape alone tells them apart. */
export function SeverityIcon({ severity, className }: IconProps & { severity: Severity }) {
  const fill = { fill: 'var(--icon-fill)', stroke: 'none' };
  switch (severity) {
    case 'critical':
      return (
        <Svg className={className}>
          <path d="M7 2h6l5 5v6l-5 5H7l-5-5V7z" {...fill} />
          {EXCLAMATION}
        </Svg>
      );
    case 'high':
      return (
        <Svg className={className}>
          <path d="M10 1.8 18.6 17H1.4z" {...fill} strokeLinejoin="round" />
          <path d="M10 7.6v4" stroke="var(--icon-glyph)" strokeWidth="2" />
          <circle cx="10" cy="14.3" r="1.05" fill="var(--icon-glyph)" stroke="none" />
        </Svg>
      );
    case 'medium':
      return (
        <Svg className={className}>
          <path d="M10 1.5 18.5 10 10 18.5 1.5 10z" {...fill} />
          {EXCLAMATION}
        </Svg>
      );
    case 'low':
      return (
        <Svg className={className}>
          <circle cx="10" cy="10" r="8" {...fill} />
          <path d="m6.8 8.6 3.2 3.2 3.2-3.2" stroke="var(--icon-glyph)" strokeWidth="2" />
        </Svg>
      );
    case 'info':
      return (
        <Svg className={className}>
          <circle cx="10" cy="10" r="7.25" stroke="var(--icon-fill)" strokeWidth="1.75" />
          <path d="M10 9v4.6" stroke="var(--icon-fill)" strokeWidth="2" />
          <circle cx="10" cy="6.2" r="1.05" fill="var(--icon-fill)" stroke="none" />
        </Svg>
      );
  }
}

const ACTION_GLYPHS: Record<ActionId, ReactNode> = {
  'revert-live': (
    <>
      <path d="M4.5 8.5A6 6 0 1 1 5 13" />
      <path d="M4 4.5v4h4" />
    </>
  ),
  'reconcile-code': <path d="m7 6-4 4 4 4M13 6l4 4-4 4M11 4.5 9 15.5" />,
  investigate: (
    <>
      <circle cx="8.75" cy="8.75" r="5" />
      <path d="m12.5 12.5 4 4" />
    </>
  ),
  acknowledge: <path d="m4.5 10.5 3.5 3.5 7.5-8" />,
};

export function ActionIcon({ action, className }: IconProps & { action: ActionId }) {
  return <Svg className={className}>{ACTION_GLYPHS[action]}</Svg>;
}

export const SearchIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="8.75" cy="8.75" r="5" />
    <path d="m12.5 12.5 4 4" />
  </Svg>
);

export const ChevronDownIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="m5.5 8 4.5 4.5L14.5 8" />
  </Svg>
);

export const SortIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M7 4v12M4 7l3-3 3 3M13 16V4M10 13l3 3 3-3" />
  </Svg>
);

export const CloseIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
  </Svg>
);

export const KeyboardIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <rect x="2.5" y="5" width="15" height="10" rx="2" />
    <path d="M5.5 8h.01M8.5 8h.01M11.5 8h.01M14.5 8h.01M6.5 12h7" />
  </Svg>
);

export const SunIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="10" cy="10" r="3.5" />
    <path d="M10 2v1.5M10 16.5V18M2 10h1.5M16.5 10H18M4.3 4.3l1.1 1.1M14.6 14.6l1.1 1.1M4.3 15.7l1.1-1.1M14.6 5.4l1.1-1.1" />
  </Svg>
);

export const MoonIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z" />
  </Svg>
);

export const CheckIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="m4.5 10.5 3.5 3.5 7.5-8" />
  </Svg>
);

export const CircleIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="10" cy="10" r="7" />
  </Svg>
);

export const CheckCircleIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="10" cy="10" r="7" fill="currentColor" stroke="none" />
    <path d="m6.8 10.2 2.2 2.2 4.2-4.6" stroke="var(--color-surface)" strokeWidth="2" />
  </Svg>
);

export const LinkIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5l-1 1" />
    <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" />
  </Svg>
);

export const FilterIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M3 5h14M5.5 10h9M8 15h4" />
  </Svg>
);

export const InfoIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M10 9v4.6" />
    <circle cx="10" cy="6.3" r="0.6" fill="currentColor" />
  </Svg>
);

/** Two offset rings: desired state and the actual state that drifted from it. */
export const LogoMark = ({ className }: IconProps) => (
  <svg
    viewBox="0 0 32 32"
    width="32"
    height="32"
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    <rect width="32" height="32" rx="8" fill="var(--logo-bg)" />
    <circle cx="13" cy="16" r="7.25" fill="none" stroke="var(--logo-desired)" strokeWidth="2.5" />
    <circle
      cx="19"
      cy="16"
      r="7.25"
      fill="none"
      stroke="var(--logo-actual)"
      strokeWidth="2.5"
      strokeDasharray="3.2 2.4"
    />
  </svg>
);
