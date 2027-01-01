import type { SVGProps } from 'react';

type GlyphProps = SVGProps<SVGSVGElement>;

function Glyph({ children, ...props }: GlyphProps) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export function PinIcon(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M7.3 2.1a.75.75 0 0 1 1.06 0l5.54 5.54a.75.75 0 0 1-.53 1.28h-2.1l-2.46 2.46v2.05a.75.75 0 0 1-1.28.53l-2.2-2.2-2.78 2.78a.75.75 0 0 1-1.06-1.06l2.78-2.78-2.2-2.2a.75.75 0 0 1 .53-1.28h2.05L7.1 4.77V2.63c0-.2.07-.38.2-.53Z" />
    </Glyph>
  );
}

export function PinOffIcon(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M7.34 2.1a.75.75 0 0 1 1.06 0l5.54 5.54a.75.75 0 0 1-.53 1.28h-2.14l-.38.38L7.1 5.51V2.63c0-.2.09-.39.24-.53ZM2.24 2.24a.75.75 0 0 1 1.06 0l10.46 10.46a.75.75 0 0 1-1.06 1.06l-3.89-3.89v3.56a.75.75 0 0 1-1.28.53l-2.2-2.2-2.78 2.78a.75.75 0 0 1-1.06-1.06l2.78-2.78-2.2-2.2a.75.75 0 0 1 .53-1.28h2.05l.31-.31-2.72-2.72a.75.75 0 0 1 0-1.06Z" />
    </Glyph>
  );
}

export function QrIcon(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path
        fillRule="evenodd"
        d="M2 1.5h4.5a.5.5 0 0 1 .5.5v4.5a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5ZM3 3v2.5h2.5V3H3Zm6.5-1.5H14a.5.5 0 0 1 .5.5v4.5a.5.5 0 0 1-.5.5H9.5a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5Zm1 1.5v2.5H13V3h-2.5ZM2 9h4.5a.5.5 0 0 1 .5.5V14a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5V9.5A.5.5 0 0 1 2 9Zm1 1.5V13h2.5v-2.5H3ZM9 9h2.5v2.5H9V9Zm4 0h1.5v2H13V9Zm-4 4h2v1.5H9V13Zm2.5-1.5h3v3h-1.5V13h-1.5v-1.5Z"
      />
    </Glyph>
  );
}
