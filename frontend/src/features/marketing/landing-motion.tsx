"use client";

import { MotionConfig } from "motion/react";

/** Animations on the landing page follow the visitor's "reduce motion" setting. */
export function LandingMotion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
