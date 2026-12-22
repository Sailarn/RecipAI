"use client";

import { useTranslations } from "next-intl";
import type { RefObject } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DeleteRecipeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  /** Where focus goes when the dialog closes and the recipe is still shown:
   *  the control that opened it. The dialog is opened from state, not an
   *  AlertDialogTrigger, so Radix has no trigger to return focus to. */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function DeleteRecipeDialog({
  open,
  onOpenChange,
  onConfirm,
  returnFocusRef,
}: DeleteRecipeDialogProps) {
  const t = useTranslations("common");
  const tRecipes = useTranslations("recipes");

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          const returnTarget = returnFocusRef?.current;
          // After a confirmed delete the view is gone; let focus settle on
          // the page the app navigates to.
          if (!returnTarget?.isConnected) return;
          event.preventDefault();
          returnTarget.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{tRecipes("deleteConfirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tRecipes("deleteConfirmMessage")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {t("delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
