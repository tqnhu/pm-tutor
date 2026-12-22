import type { ReactNode } from "react";

const Svg = ({ children }: { children: ReactNode }) =>
  <svg className="navicon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

/** Line icons for the sidebar. They sit beside the words and carry no meaning of their own. */
export const NAV_ICONS: Record<string, ReactNode> = {
  Today: <Svg><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></Svg>,
  Practice: <Svg><path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3" /></Svg>,
  "Interview prep": <Svg><path d="M5 5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-8l-4 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /></Svg>,
  Progress: <Svg><path d="M5 20V12M12 20V5M19 20V9" /></Svg>,
  History: <Svg><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2" /></Svg>,
};

/** A pencil for "edit this". Always paired with an accessible name on the button that holds it. */
export const PencilIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3" /></svg>;
