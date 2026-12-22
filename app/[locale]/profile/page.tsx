"use client";

import {
  ChevronRight,
  Globe,
  History,
  Info,
  Moon,
  Shield,
  Smartphone,
} from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { InstallPwaSheet } from "@/components/install-pwa-sheet";
import { ParseHistoryView } from "@/components/parse-history-view";
import { ProfileAuth } from "@/components/profile-auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { LOCALE_DISPLAY_NAME, type Locale, locales } from "@/i18n/config";
import { rememberLocale } from "@/i18n/locale-cookie";
import { getBuildId } from "@/lib/build-id";
import { usePwaInstall } from "@/lib/hooks/use-pwa-install";
import { useFeature } from "@/lib/platform";
import { routes } from "@/lib/routes";
import { CLOUD_PREF_KEYS, setCloudItem } from "@/lib/telegram/cloud-storage";
import { trackEvent } from "@/lib/telemetry";
import { useNavigate } from "@/lib/transitions";
import { AiAssistants } from "./components/ai-assistants";
import { PushNotificationToggle } from "./components/push-notification-toggle";
import { ResumeToggle } from "./components/resume-toggle";
import { RowDivider } from "./components/row-divider";
import { TelegramNotifyToggle } from "./components/telegram-notify-toggle";
import {
  CHEVRON_ICON_SIZE,
  CHEVRON_STROKE_WIDTH,
  ROW_CLASSES,
  ROW_ICON_CLASSES,
  ROW_ICON_SIZE,
  ROW_ICON_STROKE_WIDTH,
  ROW_LABEL_CLASSES,
} from "./constants";

export default function ProfilePage() {
  const t = useTranslations("profile");
  const params = useParams();
  const navigate = useNavigate();
  const locale = params.locale as Locale;
  const nextLocale =
    locales.find((candidateLocale) => candidateLocale !== locale) ?? locales[0];
  const { showInstallOption, install, isIOS } = usePwaInstall();
  const [showInstallSheet, setShowInstallSheet] = useState(false);
  const canInstall = useFeature("pwaInstall");

  const handleInstall = async () => {
    if (isIOS) {
      setShowInstallSheet(true);
      return;
    }
    const prompted = await install();
    if (!prompted) setShowInstallSheet(true);
  };

  const toggleLanguage = (e: React.MouseEvent) => {
    e.stopPropagation();
    trackEvent("language_changed", { locale: nextLocale });
    // Persist the explicit choice so a Mini App reopen restores it (the URL and
    // NEXT_LOCALE cookie don't survive the WebView). No-op outside Telegram.
    void setCloudItem(CLOUD_PREF_KEYS.locale, nextLocale);
    rememberLocale(nextLocale);
    const newPath = window.location.pathname.replace(
      `/${locale}`,
      `/${nextLocale}`,
    );
    navigate.push(newPath);
  };

  return (
    <div>
      <div className="px-4 max-w-md mx-auto pt-[max(20px,var(--top-gap))] pb-[100px]">
        <h1 className="mb-5 font-heading text-[26px] font-extrabold leading-tight tracking-tight text-[var(--fg-1)]">
          {t("title")}
        </h1>

        {/* Auth cards — ProfileAuth renders its own glass cards */}
        <ProfileAuth />

        <AiAssistants />

        {/* Settings card */}
        <div className="glass-card rounded-3xl overflow-hidden">
          <div className={`${ROW_CLASSES} cursor-default`}>
            <Moon
              size={ROW_ICON_SIZE}
              strokeWidth={ROW_ICON_STROKE_WIDTH}
              className={ROW_ICON_CLASSES}
            />
            <span className={ROW_LABEL_CLASSES}>{t("theme")}</span>
            <ThemeToggle />
          </div>

          <RowDivider />

          <button
            type="button"
            onClick={toggleLanguage}
            className={`${ROW_CLASSES} cursor-pointer [-webkit-tap-highlight-color:transparent]`}
          >
            <Globe
              size={ROW_ICON_SIZE}
              strokeWidth={ROW_ICON_STROKE_WIDTH}
              className={ROW_ICON_CLASSES}
            />
            <span className={ROW_LABEL_CLASSES}>{t("language")}</span>
            <span className="font-sans text-sm text-[var(--fg-2)]">
              {LOCALE_DISPLAY_NAME[nextLocale]}
            </span>
            <ChevronRight
              size={CHEVRON_ICON_SIZE}
              strokeWidth={CHEVRON_STROKE_WIDTH}
              className="shrink-0 text-[var(--fg-3)]"
            />
          </button>

          <PushNotificationToggle />

          <TelegramNotifyToggle />

          <ResumeToggle />

          <RowDivider />

          <button
            type="button"
            onClick={() =>
              navigate.push(routes.parseHistory(locale), <ParseHistoryView />)
            }
            className={`${ROW_CLASSES} cursor-pointer [-webkit-tap-highlight-color:transparent]`}
          >
            <History
              size={ROW_ICON_SIZE}
              strokeWidth={ROW_ICON_STROKE_WIDTH}
              className={ROW_ICON_CLASSES}
            />
            <span className={ROW_LABEL_CLASSES}>{t("importHistory")}</span>
            <ChevronRight
              size={CHEVRON_ICON_SIZE}
              strokeWidth={CHEVRON_STROKE_WIDTH}
              className="shrink-0 text-[var(--fg-3)]"
            />
          </button>

          <RowDivider />

          {canInstall && showInstallOption && (
            <>
              <button
                type="button"
                onClick={handleInstall}
                className={`${ROW_CLASSES} cursor-pointer [-webkit-tap-highlight-color:transparent]`}
              >
                <Smartphone
                  size={ROW_ICON_SIZE}
                  strokeWidth={ROW_ICON_STROKE_WIDTH}
                  className={ROW_ICON_CLASSES}
                />
                <span className={ROW_LABEL_CLASSES}>
                  {t("addToHomeScreen")}
                </span>
                <ChevronRight
                  size={CHEVRON_ICON_SIZE}
                  strokeWidth={CHEVRON_STROKE_WIDTH}
                  className="shrink-0 text-[var(--fg-3)]"
                />
              </button>
              <RowDivider />
            </>
          )}

          <a
            href="/privacy"
            className={`${ROW_CLASSES} cursor-pointer [-webkit-tap-highlight-color:transparent]`}
          >
            <Shield
              size={ROW_ICON_SIZE}
              strokeWidth={ROW_ICON_STROKE_WIDTH}
              className={ROW_ICON_CLASSES}
            />
            <span className={ROW_LABEL_CLASSES}>{t("privacyPolicy")}</span>
            <ChevronRight
              size={CHEVRON_ICON_SIZE}
              strokeWidth={CHEVRON_STROKE_WIDTH}
              className="shrink-0 text-[var(--fg-3)]"
            />
          </a>

          <RowDivider />

          <div className={`${ROW_CLASSES} cursor-default`}>
            <Info
              size={ROW_ICON_SIZE}
              strokeWidth={ROW_ICON_STROKE_WIDTH}
              className={ROW_ICON_CLASSES}
            />
            <span className={ROW_LABEL_CLASSES}>{t("version")}</span>
            {/* Build metadata: server and client can momentarily disagree in dev
                after a version bump (stale bundle). It always matches in a clean
                prod build, so suppress the benign hydration warning. */}
            {/* The build id rides along with the version so a support question
                ("what does your profile say?") pins the exact deploy — the
                package version only moves on a release, which is far too
                coarse to tell whether a device is stuck on old cached code. */}
            <span
              suppressHydrationWarning
              className="font-sans text-sm text-[var(--fg-3)]"
            >
              v{process.env.NEXT_PUBLIC_APP_VERSION} ·{" "}
              {getBuildId().slice(0, 7)}
            </span>
          </div>
        </div>
      </div>

      {showInstallSheet && (
        <InstallPwaSheet
          isIOS={isIOS}
          onClose={() => setShowInstallSheet(false)}
        />
      )}
    </div>
  );
}
