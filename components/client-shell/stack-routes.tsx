"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { routes } from "@/lib/routes";
import type { StackRoute } from "@/lib/stack-routes";

// Loaded on demand: a page rebuilt beneath another one is off screen at first,
// and importing every stacked page here put them all in the app's startup
// bundle. Client-only, so the server never renders the hidden pages.
const RecipesPage = dynamic(() => import("@/app/[locale]/recipes/page"), {
  ssr: false,
});
const ProfilePage = dynamic(() => import("@/app/[locale]/profile/page"), {
  ssr: false,
});
const RecipeDetail = dynamic(
  () =>
    import("@/components/recipe-detail").then((module) => module.RecipeDetail),
  { ssr: false },
);
const RecipeEditView = dynamic(
  () =>
    import("@/components/recipe-edit-view").then(
      (module) => module.RecipeEditView,
    ),
  { ssr: false },
);
const PantryPage = dynamic(
  () => import("@/components/pantry").then((module) => module.PantryPage),
  { ssr: false },
);
const ParseHistoryView = dynamic(
  () =>
    import("@/components/parse-history-view").then(
      (module) => module.ParseHistoryView,
    ),
  { ssr: false },
);
const LoginView = dynamic(
  () => import("@/components/login-view").then((module) => module.LoginView),
  { ssr: false },
);

// Every page that opens on top of another one, with the page beneath it.
// When the app opens straight on one of them, the navigation stack rebuilds
// the pages beneath (lib/stack-routes.ts). Roots are the tab pages a chain
// ends on. A new stacked page only needs an entry here.
export const STACK_ROUTES: readonly StackRoute[] = [
  {
    pattern: /^\/([^/]+)\/recipes$/,
    element: () => <RecipesPage />,
  },
  {
    pattern: /^\/([^/]+)\/profile$/,
    element: () => <ProfilePage />,
  },
  {
    pattern: /^\/([^/]+)\/recipes\/(?!parse$)([^/]+)$/,
    parent: ({ locale }) => routes.recipes.list(locale),
    element: ({ locale, params: [recipeId] }) => (
      <RecipeDetail recipeId={recipeId} locale={locale} />
    ),
  },
  {
    pattern: /^\/([^/]+)\/recipes\/([^/]+)\/edit$/,
    parent: ({ locale, params: [recipeId] }) =>
      routes.recipes.detail(locale, recipeId),
    element: ({ params: [recipeId] }) => <RecipeEditView recipeId={recipeId} />,
  },
  {
    pattern: /^\/([^/]+)\/pantry$/,
    parent: ({ locale }) => routes.recipes.list(locale),
    element: () => (
      <Suspense>
        <PantryPage />
      </Suspense>
    ),
  },
  {
    pattern: /^\/([^/]+)\/parse-history$/,
    parent: ({ locale }) => routes.profile(locale),
    element: () => <ParseHistoryView />,
  },
  {
    pattern: /^\/([^/]+)\/login$/,
    parent: ({ locale }) => routes.profile(locale),
    element: ({ locale }) => <LoginView locale={locale} />,
  },
];
