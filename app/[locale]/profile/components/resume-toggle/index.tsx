"use client";

import { Bookmark, BookmarkCheck, History } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { TogglePill } from "@/components/toggle-pill";
import { isResumeEnabled, setResumeEnabled } from "@/lib/resume/last-location";
import {
  ROW_CLASSES,
  ROW_ICON_CLASSES,
  ROW_ICON_SIZE,
  ROW_ICON_STROKE_WIDTH,
  ROW_LABEL_CLASSES,
} from "../../constants";
import { RowDivider } from "../row-divider";

/** "Open where I left off": on by default; off forgets the saved page. */
export function ResumeToggle() {
  const t = useTranslations("profile");
  const [enabled, setEnabled] = useState(true);

  // localStorage is read after mount so the server render and the first
  // client render agree.
  useEffect(() => {
    setEnabled(isResumeEnabled());
  }, []);

  const toggle = () => {
    setResumeEnabled(!enabled);
    setEnabled(!enabled);
  };

  return (
    <>
      <RowDivider />
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={toggle}
        className={`${ROW_CLASSES} cursor-pointer [-webkit-tap-highlight-color:transparent]`}
      >
        <History
          size={ROW_ICON_SIZE}
          strokeWidth={ROW_ICON_STROKE_WIDTH}
          className={ROW_ICON_CLASSES}
        />
        <span className={ROW_LABEL_CLASSES}>{t("openWhereLeftOff")}</span>
        <TogglePill
          checked={enabled}
          offIcon={Bookmark}
          onIcon={BookmarkCheck}
        />
      </button>
    </>
  );
}
