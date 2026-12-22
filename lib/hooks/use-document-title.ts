import { useEffect } from "react";

/**
 * Sets the browser tab title while a view is shown and puts the previous one
 * back when it goes away. Needed for views the server can't title: a recipe
 * lives on the device, so the server only knows public recipes, and a view
 * pushed onto the navigation stack never gets route metadata at all.
 * `null` leaves the title alone.
 */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    const previousTitle = document.title;
    document.title = title;
    return () => {
      document.title = previousTitle;
    };
  }, [title]);
}
