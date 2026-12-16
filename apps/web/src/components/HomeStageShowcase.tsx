"use client";

import { useEffect, useRef } from "react";
import { HOME_SHOWCASE_SLOTS } from "@/lib/home-showcase";

export function HomeStageShowcase({ lang = "zh-Hant" }: { lang?: string }) {
  const en = lang === "en";
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const videos = [...root.querySelectorAll("video")];
    const tryPlay = () => {
      for (const v of videos) {
        v.muted = true;
        void v.play().catch(() => {});
      }
    };
    tryPlay();
    const onVis = () => {
      if (document.visibilityState === "visible") tryPlay();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  return (
    <div className="relay-stage-shelf" ref={rootRef} aria-hidden="true">
      <div className="relay-stage-deck" />
      {HOME_SHOWCASE_SLOTS.map((slot, i) => {
        const copy = en ? slot.en : slot.zh;
        return (
          <div key={slot.id} className={`relay-stage-slot relay-stage-s${i + 1}`}>
            <video autoPlay muted loop playsInline poster={slot.poster} preload="metadata">
              <source src={slot.video} type="video/mp4" />
            </video>
            <div className="relay-stage-cap">
              <span className="relay-stage-tag">{copy.tag}</span>
              <strong>{copy.title}</strong>
              <em>{copy.sub}</em>
            </div>
          </div>
        );
      })}
    </div>
  );
}
