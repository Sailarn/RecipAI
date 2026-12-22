"use client";

import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";
import { RecipeDetail } from "@/components/recipe-detail";
import { useIsRebuiltPage, useNavigationStack } from "@/lib/navigation-stack";
import { routes } from "@/lib/routes";
import { useNavigate } from "@/lib/transitions";

/** `/<locale>/recipes/<id>` and its `/edit`, capturing the id. */
const RECIPE_ADDRESS = /^\/[^/]+\/recipes\/([^/]+)(?:\/edit)?\/?$/;

/**
 * Offline, the service worker answers a page it can't load (one this device
 * never opened, such as a shared recipe link) with the precached recipe list,
 * at the address that was asked for. Put the list at its own address and, for
 * a recipe address, open that recipe over it from the device, as a tap on its
 * card would; a recipe that isn't on the device shows the detail view's own
 * not-found state. Renders nothing. Skipped when the list is rebuilt beneath
 * an opened page, where the address belongs to that page, not to the list.
 * When the stack has already rebuilt the pages beneath the address, this
 * fallback list just makes way for the address's own view.
 */
export function OfflineFallbackRoute() {
  const locale = useLocale();
  const navigate = useNavigate();
  const handled = useRef(false);
  const isRebuiltPage = useIsRebuiltPage();
  const { canPop, elementFor } = useNavigationStack();

  useEffect(() => {
    if (handled.current || isRebuiltPage) return;
    handled.current = true;

    const listAddress = routes.recipes.list(locale);
    const requestedAddress = window.location.pathname;
    if (requestedAddress === listAddress) return;

    const requestedView = canPop ? elementFor(requestedAddress) : null;
    if (requestedView) {
      navigate.replace(requestedAddress, requestedView);
      return;
    }

    history.replaceState(null, "", listAddress);
    const recipeId = RECIPE_ADDRESS.exec(requestedAddress)?.[1];
    if (!recipeId) return;
    navigate.push(
      routes.recipes.detail(locale, recipeId),
      <RecipeDetail recipeId={recipeId} locale={locale} />,
    );
  }, [locale, navigate, isRebuiltPage, canPop, elementFor]);

  return null;
}
