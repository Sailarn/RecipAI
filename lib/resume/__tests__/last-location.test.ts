// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  isResumeEnabled,
  locationToRestore,
  readLastLocation,
  saveLastLocation,
  setResumeEnabled,
  startSession,
} from "../last-location";

const LIST = "/en/recipes";
const ENTRY = ["/en/recipes", "/uk/recipes"];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("last location", () => {
  describe("saving", () => {
    it("reads back what was saved", () => {
      saveLastLocation({ path: "/en/recipes/abc", scrollTop: 320 });

      expect(readLastLocation()).toEqual({
        path: "/en/recipes/abc",
        scrollTop: 320,
      });
    });

    it("refuses a path that leaves the site", () => {
      saveLastLocation({ path: "//evil.test/x", scrollTop: 0 });
      saveLastLocation({ path: "https://evil.test", scrollTop: 0 });

      expect(readLastLocation()).toBeNull();
    });

    it("ignores corrupt storage", () => {
      localStorage.setItem("recipai:last-location", "{not json");

      expect(readLastLocation()).toBeNull();
    });
  });

  describe("the setting", () => {
    it("is on by default", () => {
      expect(isResumeEnabled()).toBe(true);
    });

    it("off forgets the saved location and stops saving", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });

      setResumeEnabled(false);
      saveLastLocation({ path: "/en/profile", scrollTop: 0 });

      expect(isResumeEnabled()).toBe(false);
      expect(readLastLocation()).toBeNull();
    });

    it("on again saves again", () => {
      setResumeEnabled(false);

      setResumeEnabled(true);
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });

      expect(readLastLocation()?.path).toBe("/en/pantry");
    });
  });

  describe("startSession", () => {
    it("is true once per tab", () => {
      expect(startSession()).toBe(true);
      expect(startSession()).toBe(false);
    });
  });

  describe("locationToRestore", () => {
    it("restores on an app launch", () => {
      saveLastLocation({ path: "/en/recipes/abc", scrollTop: 0 });

      expect(locationToRestore(LIST, ENTRY)?.path).toBe("/en/recipes/abc");
    });

    it("lets a link opened from outside win", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });

      expect(locationToRestore("/en/recipes/shared-id", ENTRY)).toBeNull();
    });

    it("restores only the scroll when the list was the last page", () => {
      saveLastLocation({ path: LIST, scrollTop: 900 });

      expect(locationToRestore(LIST, ENTRY)).toEqual({
        path: LIST,
        scrollTop: 900,
      });
    });

    it("does nothing when the list was left at the top", () => {
      saveLastLocation({ path: LIST, scrollTop: 0 });

      expect(locationToRestore(LIST, ENTRY)).toBeNull();
    });

    it("does nothing when the setting is off", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });
      setResumeEnabled(false);

      expect(locationToRestore(LIST, ENTRY)).toBeNull();
    });
  });
});
