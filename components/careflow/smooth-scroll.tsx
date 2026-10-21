'use client';

import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, type ReactNode } from 'react';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

// Lenis smooth scrolling, created imperatively so the React tree never changes and native
// scrolling keeps working until (and unless) Lenis starts. Lenis runs its own animation loop
// (autoRaf) and pushes every position to ScrollTrigger so scroll reveals stay in sync.
// Skipped for touch devices and reduced-motion users; nested scrollers use `data-lenis-prevent`.
export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (reduced || coarse) return;

    const lenis = new Lenis({ autoRaf: true, lerp: 0.12, smoothWheel: true, anchors: { offset: -64 } });
    lenis.on('scroll', ScrollTrigger.update);
    return () => lenis.destroy();
  }, []);

  return <>{children}</>;
}
