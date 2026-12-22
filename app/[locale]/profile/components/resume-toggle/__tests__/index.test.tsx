/**
 * @vitest-environment happy-dom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  isResumeEnabled,
  readLastLocation,
  saveLastLocation,
} from "@/lib/resume/last-location";
import { ResumeToggle } from "../index";

beforeEach(() => {
  localStorage.clear();
});

describe("ResumeToggle", () => {
  it("is on by default", () => {
    render(<ResumeToggle />);

    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("openWhereLeftOff")).toBeInTheDocument();
  });

  it("turning it off forgets the saved page", () => {
    saveLastLocation({ path: "/en/pantry", scrollTop: 0 });
    render(<ResumeToggle />);

    fireEvent.click(screen.getByRole("switch"));

    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(isResumeEnabled()).toBe(false);
    expect(readLastLocation()).toBeNull();
  });

  it("shows off when it was turned off before", () => {
    localStorage.setItem("recipai:resume-enabled", "off");

    render(<ResumeToggle />);

    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });
});
