"use client";

import { useParams } from "next/navigation";
import { memo, useCallback, useRef, useState } from "react";
import { AddToCollectionSheet } from "@/components/add-to-collection-sheet";
import { DeleteRecipeDialog } from "@/components/delete-recipe-dialog";
import { RecipeCardContextMenu } from "@/components/recipe-card-context-menu";
import { RecipeDetail } from "@/components/recipe-detail";
import { useDeleteRecipe } from "@/hooks/use-delete-recipe";
import { useLongPress } from "@/hooks/use-long-press";
import { useReportFailure } from "@/hooks/use-report-failure";
import { updateRecipe } from "@/lib/db/recipes";
import type { Collection, Recipe } from "@/lib/db/schema";
import { useHaptics } from "@/lib/platform";
import { prewarmRecipeImage } from "@/lib/prewarm-recipe-images";
import { routes } from "@/lib/routes";
import { trackEvent } from "@/lib/telemetry";
import type { RecipeViewSource } from "@/lib/telemetry/events";
import { useNavigate } from "@/lib/transitions";
import { cn } from "@/lib/utils";
import { CardFooter } from "./card-footer";
import { CardThumbnail } from "./card-thumbnail";
import {
  type CardLayout,
  clampMenuPos,
  THUMBNAIL_IMAGE_WIDTH,
} from "./constants";

interface RecipeCardProps {
  recipe: Recipe;
  collections: Collection[];
  priority?: boolean;
  pantryMatch?: { missing: number; total: number } | null;
  /** Which browsing context this card is being rendered in, passed on to the
   *  detail view it pushes. Threaded as a prop rather than read from context
   *  because `navigate.push` renders the detail view in the shell's navigation
   *  stack, outside this page's tree — no provider here would reach it. */
  via: RecipeViewSource;
  layout?: CardLayout;
}

export const RecipeCard = memo(function RecipeCard({
  recipe,
  collections,
  priority = false,
  pantryMatch,
  via,
  layout = "compact",
}: RecipeCardProps) {
  const params = useParams();
  const locale = params.locale as string;
  const navigate = useNavigate();
  const haptics = useHaptics();
  const deleteWithUndo = useDeleteRecipe();
  const reportFailure = useReportFailure();
  const [hovered, setHovered] = useState(false);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [showCollectionSheet, setShowCollectionSheet] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const didLongPress = useRef(false);
  const cardRef = useRef<HTMLButtonElement>(null);

  const handleLongPress = useCallback((pos: { x: number; y: number }) => {
    didLongPress.current = true;
    setMenuPos(clampMenuPos(pos.x, pos.y));
  }, []);

  const longPressHandlers = useLongPress(handleLongPress, () => {
    didLongPress.current = false;
  });

  async function handleToggleStatus() {
    const next = recipe.status === "tried" ? null : "tried";
    trackEvent("recipe_tried_toggled", { tried: next === "tried" });
    await updateRecipe(recipe.id, { status: next }).catch(reportFailure);
  }

  async function handleAddToCollection(collectionId: string) {
    const current = recipe.collectionIds ?? [];
    const updated = current.includes(collectionId)
      ? current.filter((id) => id !== collectionId)
      : [...current, collectionId];
    await updateRecipe(recipe.id, { collectionIds: updated }).catch(
      reportFailure,
    );
  }

  async function handleDelete() {
    haptics.notify("warning");
    await deleteWithUndo(recipe.id).catch(reportFailure);
  }

  return (
    <>
      <button
        ref={cardRef}
        type="button"
        data-layout={layout}
        onClick={() => {
          if (didLongPress.current) {
            didLongPress.current = false;
            return;
          }
          navigate.push(
            routes.recipes.detail(locale, recipe.id),
            <RecipeDetail
              recipeId={recipe.id}
              locale={locale}
              initialRecipe={recipe}
              via={via}
            />,
          );
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setHovered(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setHovered(false);
          longPressHandlers.onPointerLeave();
        }}
        onPointerDown={(event) => {
          // Warm the detail hero the instant a tap starts, so it's ready
          // before RecipeDetail mounts — same intent-based idea as the
          // bottom nav's onPointerDown Dexie prefetch for the Recipes tab.
          prewarmRecipeImage(recipe);
          longPressHandlers.onPointerDown(event);
        }}
        onPointerUp={longPressHandlers.onPointerUp}
        onPointerCancel={longPressHandlers.onPointerCancel}
        onPointerMove={longPressHandlers.onPointerMove}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          // On fine-pointer devices (mouse/trackpad) right-click opens the app context menu.
          // On touch, the long-press timer handles it; here we just block the browser menu.
          if (
            typeof window !== "undefined" &&
            typeof window.matchMedia === "function" &&
            window.matchMedia("(pointer: fine)").matches
          ) {
            didLongPress.current = true;
            setMenuPos(clampMenuPos(event.clientX, event.clientY));
          }
        }}
        className={cn(
          "group/card glass-card cursor-pointer h-full data-[layout=tile]:aspect-square data-[layout=tile]:relative flex flex-col gap-0 overflow-hidden p-0 text-left rounded-[22px] select-none [-webkit-touch-callout:none] [transition:box-shadow_0.2s_ease,border-color_0.2s_ease,transform_0.15s_ease]",
          hovered &&
            "-translate-y-0.5 shadow-[0_8px_36px_rgba(0,0,0,0.60),inset_0_1px_0_rgba(255,220,130,0.18)] border-[rgba(255,210,130,0.28)]",
        )}
      >
        <CardThumbnail
          recipe={recipe}
          priority={priority}
          imageWidth={THUMBNAIL_IMAGE_WIDTH[layout]}
        />
        <CardFooter
          title={recipe.title}
          servings={recipe.servings}
          pantryMatch={pantryMatch}
        />
      </button>

      {menuPos && (
        <RecipeCardContextMenu
          status={recipe.status ?? null}
          position={menuPos}
          onClose={() => setMenuPos(null)}
          onToggleStatus={handleToggleStatus}
          onAddToCollection={() => {
            setMenuPos(null);
            setShowCollectionSheet(true);
          }}
          onDelete={() => setShowDeleteConfirm(true)}
        />
      )}

      <DeleteRecipeDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        onConfirm={handleDelete}
        returnFocusRef={cardRef}
      />

      {showCollectionSheet && (
        <AddToCollectionSheet
          collections={collections}
          currentCollectionIds={recipe.collectionIds ?? []}
          onSelect={(id) => {
            handleAddToCollection(id);
          }}
          onClose={() => setShowCollectionSheet(false)}
        />
      )}
    </>
  );
});
