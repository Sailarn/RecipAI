"use client";

import { useResumeLocation } from "@/lib/hooks/use-resume-location";

/** Runs "Open where I left off" inside the navigation stack. Renders nothing. */
export function ResumeLocation() {
  useResumeLocation();
  return null;
}
