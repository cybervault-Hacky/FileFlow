"use client";
import { MotionConfig } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";

/** localStorage key shared with the Settings "Reduce motion" toggle. */
export const MOTION_PREF_KEY = "fileflow:reduce-motion";
export const MOTION_PREF_EVENT = "fileflow:reduce-motion-change";

/** Applies the device-local reduce-motion preference. Default (never set)
 *  is "never", which is exactly framer-motion's default behaviour, so the
 *  approved animations are unchanged unless the user opts in here. */
export default function MotionPreference({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    const read = () => {
      try {
        setReduce(window.localStorage.getItem(MOTION_PREF_KEY) === "1");
      } catch {
        /* storage unavailable */
      }
    };
    read();
    window.addEventListener(MOTION_PREF_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(MOTION_PREF_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  return (
    <MotionConfig reducedMotion={reduce ? "always" : "never"}>
      {children}
    </MotionConfig>
  );
}
