"use client";

import { User } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalAuthWaiting } from "@/components/external-auth-waiting";
import { LoginView } from "@/components/login-view";
import { Skeleton } from "@/components/ui";
import { authClient } from "@/lib/auth/auth-client";
import {
  assertSeparateAuthOrigins,
  EXTERNAL_AUTH_TTL_MS,
  getExternalAuthUrl,
} from "@/lib/auth/external-auth-config";
import { useAwaitingTelegramAutoSignIn } from "@/lib/hooks/use-awaiting-telegram-auto-sign-in";
import { Capability } from "@/lib/platform";
import { isStandalonePwa } from "@/lib/pwa";
import { routes } from "@/lib/routes";
import { trackEvent } from "@/lib/telemetry";
import { useNavigate } from "@/lib/transitions";
import { LinkedAccounts } from "./linked-accounts";
import { useLinkedAccounts } from "./use-linked-accounts";
import { UserCard } from "./user-card";

export function ProfileAuth() {
  const tAuth = useTranslations("auth");
  const tProfile = useTranslations("profile");
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();
  const navigate = useNavigate();
  const { locale } = useParams<{ locale: string }>();

  // Inside Telegram, sign-in is silent and always attempted on launch, so hold
  // the skeleton until it settles instead of flashing the signed-out prompt. A
  // first-time user hits this window longer because their account is being
  // created; the prompt is only correct once auto sign-in has failed or the
  // user explicitly signed out (authStatus stays "signed-in", session null).
  const awaitingTelegramAutoSignIn = useAwaitingTelegramAutoSignIn(!!session);
  const {
    linkedProviders,
    telegramLinked,
    passkeyAdded,
    isLoading,
    refreshLinkedAccounts,
    removePasskeys,
  } = useLinkedAccounts(!!session);
  const [externalLinkUrl, setExternalLinkUrl] = useState<string>();
  const [externalLinkError, setExternalLinkError] = useState<string>();
  const linkPolling = useRef<number | undefined>(undefined);
  const linkTimeout = useRef<number | undefined>(undefined);

  const stopLinkPolling = useCallback(() => {
    if (linkPolling.current) window.clearInterval(linkPolling.current);
    if (linkTimeout.current) window.clearTimeout(linkTimeout.current);
    linkPolling.current = undefined;
    linkTimeout.current = undefined;
  }, []);

  useEffect(
    () => () => {
      stopLinkPolling();
    },
    [stopLinkPolling],
  );

  useEffect(() => {
    if (!externalLinkUrl) return;
    const refreshOnFocus = () => void refreshLinkedAccounts();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [externalLinkUrl, refreshLinkedAccounts]);

  const handleSignIn = () =>
    navigate.push(routes.login(locale), <LoginView locale={locale} />);

  const handleSignOut = async () => {
    trackEvent("logout", undefined);
    await authClient.signOut();
    router.refresh();
  };

  const handleLinkGoogle = async () => {
    trackEvent("account_linked", { provider: "google" });
    if (isStandalonePwa()) {
      setExternalLinkError(undefined);
      try {
        const externalOrigin = getExternalAuthUrl({
          configuredUrl: process.env.NEXT_PUBLIC_EXTERNAL_AUTH_URL,
        });
        assertSeparateAuthOrigins(window.location.origin, externalOrigin);
        const response = await authClient.externalLink.generate();
        if (!response.data?.token) {
          // Surface the real reason instead of a dead-end "could not start":
          // 429 is the generate rate limit; any other status is shown so the
          // failure is diagnosable on-device.
          const status = response.error?.status;
          setExternalLinkError(
            status === 429
              ? tAuth("tooManyAttempts")
              : tAuth("linkStartFailedWithStatus", {
                  status: status ?? "unknown",
                }),
          );
          return;
        }
        const url = `${externalOrigin}${routes.externalAuth.link(locale)}#token=${encodeURIComponent(response.data.token)}`;
        setExternalLinkUrl(url);
        linkPolling.current = window.setInterval(async () => {
          const providers = await refreshLinkedAccounts();
          if (providers.includes("google")) {
            stopLinkPolling();
            setExternalLinkUrl(undefined);
          }
        }, 5000);
        linkTimeout.current = window.setTimeout(() => {
          stopLinkPolling();
          setExternalLinkUrl(undefined);
          setExternalLinkError(tAuth("linkExpired"));
        }, EXTERNAL_AUTH_TTL_MS);
      } catch {
        stopLinkPolling();
        setExternalLinkUrl(undefined);
        setExternalLinkError(tAuth("linkStartFailed"));
      }
      return;
    }
    await authClient.linkSocial({
      provider: "google",
      callbackURL: routes.profile(locale),
    });
  };

  const handleAddPasskey = async () => {
    trackEvent("account_linked", { provider: "passkey" });
    const result = await authClient.passkey.addPasskey();
    if (result.data) await refreshLinkedAccounts();
  };

  const handleRemovePasskey = async () => {
    try {
      await removePasskeys();
      toast.success(tProfile("passkeyDisconnected"));
    } catch (caughtError) {
      toast.error(tProfile("passkeyDisconnectFailed"));
      throw caughtError;
    }
  };

  // The identity card renders as soon as the session is known; only the parts
  // that depend on the linked accounts (the recipe bot link and the Connected
  // accounts rows) keep a placeholder until those lists arrive.
  if (isPending || awaitingTelegramAutoSignIn) {
    return (
      <>
        <div className="glass-card mb-3 rounded-3xl px-4 py-5">
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="w-16 h-16 rounded-full" />
            <div className="flex flex-col items-center gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-10 w-full rounded-[14px]" />
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-11 w-full rounded-[14px]" />
          </div>
        </div>
        <Capability name="accountLinking">
          <LinkedAccounts
            isLoading
            linkedProviders={[]}
            telegramLinked={false}
            passkeyAdded={false}
            onLinkGoogle={() => {}}
            onAddPasskey={() => {}}
            onRemovePasskey={async () => {}}
          />
        </Capability>
      </>
    );
  }

  if (session) {
    return (
      <div className="animate-[fade-in_200ms_ease]">
        <UserCard
          user={session.user}
          telegramLinked={isLoading ? undefined : telegramLinked}
          onSignOut={handleSignOut}
        />
        {externalLinkUrl && (
          <div className="glass-card mb-3 rounded-3xl p-5">
            <ExternalAuthWaiting
              url={externalLinkUrl}
              title={tAuth("waitingForGoogle")}
              onCancel={() => {
                stopLinkPolling();
                setExternalLinkUrl(undefined);
              }}
            />
          </div>
        )}
        {externalLinkError && (
          <p className="mb-3 text-center text-xs text-red-400">
            {externalLinkError}
          </p>
        )}
        {/* Account linking (Google/Passkey/Telegram) is unsupported in the
            Telegram WebView and redundant with the Telegram identity. */}
        <Capability name="accountLinking">
          <LinkedAccounts
            isLoading={isLoading}
            linkedProviders={linkedProviders}
            telegramLinked={telegramLinked}
            passkeyAdded={passkeyAdded}
            onLinkGoogle={handleLinkGoogle}
            onAddPasskey={handleAddPasskey}
            onRemovePasskey={handleRemovePasskey}
          />
        </Capability>
      </div>
    );
  }

  return (
    <div className="animate-[fade-in_200ms_ease] glass-card mb-3 rounded-3xl px-4 pt-6 pb-5 flex flex-col items-center gap-[14px] text-center">
      <div className="w-16 h-16 rounded-full bg-white/[0.08] border border-white/[0.12] flex items-center justify-center">
        <User size={28} strokeWidth={1.5} className="text-[var(--fg-3)]" />
      </div>
      <p className="font-sans text-sm leading-[1.5] text-[var(--fg-2)]">
        {tProfile("loginPrompt")}
      </p>
      <button
        type="button"
        onClick={handleSignIn}
        className="w-full p-3.5 rounded-[14px] border border-[rgba(255,220,120,0.35)] bg-[linear-gradient(135deg,rgba(255,180,60,0.85),rgba(255,150,30,0.90))] backdrop-blur-[12px] text-[#1a0f00] font-sans text-[15px] font-bold cursor-pointer shadow-[0_4px_18px_rgba(255,160,40,0.30)] transition-opacity duration-150"
      >
        {tProfile("login")}
      </button>
    </div>
  );
}
