/**
 * @vitest-environment happy-dom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DeleteRecipeDialog } from "../index";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

/** A Delete button that opens the dialog from state, as the app does. */
function DeleteFlow({ onConfirm = vi.fn() }: { onConfirm?: () => void }) {
  const [open, setOpen] = useState(false);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={deleteButtonRef} type="button" onClick={() => setOpen(true)}>
        open-delete
      </button>
      <DeleteRecipeDialog
        open={open}
        onOpenChange={setOpen}
        onConfirm={onConfirm}
        returnFocusRef={deleteButtonRef}
      />
    </>
  );
}

describe("DeleteRecipeDialog", () => {
  describe("focus after closing", () => {
    it("goes back to the control that opened it after Cancel", async () => {
      render(<DeleteFlow />);
      fireEvent.click(screen.getByRole("button", { name: "open-delete" }));

      fireEvent.click(await screen.findByRole("button", { name: "cancel" }));

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "open-delete" }),
        ).toHaveFocus(),
      );
    });

    it("goes back to the control that opened it after Escape", async () => {
      render(<DeleteFlow />);
      fireEvent.click(screen.getByRole("button", { name: "open-delete" }));
      const dialog = await screen.findByRole("alertdialog");

      fireEvent.keyDown(dialog, { key: "Escape" });

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "open-delete" }),
        ).toHaveFocus(),
      );
    });
  });

  it("calls onConfirm when Delete is chosen", async () => {
    const onConfirm = vi.fn();
    render(<DeleteFlow onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "open-delete" }));

    fireEvent.click(await screen.findByRole("button", { name: "delete" }));

    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
