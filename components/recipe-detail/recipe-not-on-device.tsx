"use client";

import { ArrowLeft, WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/routes";
import { useNavigate } from "@/lib/transitions";

/**
 * A recipe that isn't on this device, opened without a connection (a shared
 * or Telegram link, offline): the server can't be asked whether it exists, so
 * say what the device knows instead of calling it private.
 */
export function RecipeNotOnDevice({ locale }: { locale: string }) {
  const t = useTranslations("recipes");
  const navigate = useNavigate();
  const recipesUrl = routes.recipes.list(locale);

  return (
    <div className="h-full flex flex-col items-center justify-center px-9 text-center bg-[var(--bg-base)]">
      <div className="w-[88px] h-[88px] rounded-[28px] flex items-center justify-center mb-6 bg-[rgba(255,170,50,0.1)] border border-[rgba(255,200,100,0.2)] shadow-[0_0_40px_rgba(251,146,60,0.15)]">
        <WifiOff size={38} className="text-amber-400" />
      </div>
      <h1 className="font-[family-name:var(--font-display)] text-[26px] font-bold text-[var(--fg-1)] mb-3">
        {t("notOnDevice.title")}
      </h1>
      <p className="text-sm text-[var(--fg-2)] leading-relaxed mb-8 max-w-[280px]">
        {t("notOnDevice.body")}
      </p>
      <button
        type="button"
        onClick={() => navigate.back(recipesUrl)}
        className="flex items-center gap-2 px-7 py-[15px] rounded-[18px] border-0 bg-[var(--action-primary)] text-white text-[15px] font-bold shadow-[0_6px_24px_color-mix(in_oklch,var(--action-primary)_45%,transparent)]"
      >
        <ArrowLeft size={18} />
        {t("backToRecipes")}
      </button>
    </div>
  );
}
