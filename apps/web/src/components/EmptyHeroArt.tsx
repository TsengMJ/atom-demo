"use client";

export function EmptyHeroArt({ variant = "hero" }: { variant?: "hero" | "panel" }) {
  const src = variant === "panel" ? "/empty/panel.svg" : "/empty/hero.svg";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="mx-auto max-w-full opacity-90" width={variant === "panel" ? 200 : 280} height={variant === "panel" ? 140 : 160} />
  );
}
