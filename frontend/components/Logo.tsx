import Link from "next/link";
import { useId } from "react";

/**
 * Official DressSync lockup (primary-light / primary-dark), inlined verbatim from the
 * supplied SVGs so the brand typeface (Outfit, loaded by the app) applies — an <img>
 * SVG cannot use page fonts and would fall back to Arial. The C2PA metadata block was
 * dropped; geometry, colours and text are unchanged.
 */
export function LogoMark({
  variant = "light",
  height = 40,
  className,
  title = "DressSync",
}: {
  variant?: "light" | "dark";
  height?: number;
  className?: string;
  title?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const dark = variant === "dark";
  const stop2 = dark ? "#A78BFA" : "#8B5CF6";
  const font = "var(--font-outfit), 'Outfit', 'Poppins', Arial, sans-serif";

  return (
    <svg
      role="img"
      aria-label={title}
      viewBox="0 0 660 200"
      width={(660 / 200) * height}
      height={height}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={`t${uid}`} x1="375" y1="0" x2="560" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="1" stopColor={stop2} />
        </linearGradient>
        <linearGradient id={`g${uid}`} x1="60" y1="100" x2="340" y2="285" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="1" stopColor={stop2} />
        </linearGradient>
      </defs>
      <g transform="translate(8,4.5) scale(0.5)">
        <g fill="none" stroke={`url(#g${uid})`} strokeWidth="22" strokeLinecap="round" strokeLinejoin="round">
          <path d="M200,168 L200,146 C200,124 214,112 232,112 C250,112 262,124 262,140 C262,154 252,164 240,164" />
          <path d="M200,168 L62,282 L338,282 Z" />
        </g>
        <path
          d="M200,196 C204,218 212,226 234,230 C212,234 204,242 200,264 C196,242 188,234 166,230 C188,226 196,218 200,196 Z"
          fill="#FF7A59"
        />
      </g>
      <text x="206" y="110" fontSize="74" letterSpacing="-1.5" fontWeight="700" fontFamily={font}>
        <tspan fill={dark ? "#FFFFFF" : "#0F1020"}>Dress</tspan>
        <tspan fill={`url(#t${uid})`}>Sync</tspan>
      </text>
      <text x="210" y="144" fontSize="13" letterSpacing="3.6" fontWeight="500" fontFamily={font} fill={dark ? "#9EA3C8" : "#6B7080"}>
        AI-POWERED FASHION &amp; ACCESSORIES
      </text>
    </svg>
  );
}

export default function Logo({
  variant = "light",
  height = 40,
  href = "/",
  className,
}: {
  variant?: "light" | "dark";
  height?: number;
  href?: string | null;
  className?: string;
}) {
  const mark = <LogoMark variant={variant} height={height} className={className} />;
  if (!href) return mark;
  return (
    <Link href={href} aria-label="DressSync home" className="inline-flex shrink-0 items-center">
      {mark}
    </Link>
  );
}
