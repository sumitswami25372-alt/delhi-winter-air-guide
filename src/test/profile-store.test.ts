import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/domain/profile";
import { clearProfile, PROFILE_STORAGE_KEY, saveProfile, useProfile } from "@/lib/profile-store";

describe("profile-store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearProfile();
  });

  it("saves and restores a household profile via localStorage", () => {
    const custom = {
      ...DEFAULT_PROFILE,
      location: { ...DEFAULT_PROFILE.location, name: "Lucknow" },
    };
    saveProfile(custom);
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    expect(raw).toContain("Lucknow");

    const { result } = renderHook(() => useProfile());
    expect(result.current.profile.location.name).toBe("Lucknow");
  });

  it("updates and resets profile state reactively", () => {
    const { result } = renderHook(() => useProfile());
    act(() => {
      result.current.update((p) => ({
        ...p,
        household: { ...p.household, children: 4 },
      }));
    });
    expect(result.current.profile.household.children).toBe(4);

    act(() => {
      result.current.reset();
    });
    expect(result.current.profile).toEqual(DEFAULT_PROFILE);
  });

  it("degrades gracefully to in-memory storage when localStorage throws", () => {
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    try {
      const custom = {
        ...DEFAULT_PROFILE,
        home: { ...DEFAULT_PROFILE.home, areaSqm: 120 },
      };
      expect(() => saveProfile(custom)).not.toThrow();
    } finally {
      setSpy.mockRestore();
    }
  });

  it("falls back cleanly if localStorage.getItem throws and reacts to storage events", () => {
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    try {
      const { result } = renderHook(() => useProfile());
      expect(result.current.profile).toEqual(DEFAULT_PROFILE);
      act(() => {
        window.dispatchEvent(new StorageEvent("storage", { key: PROFILE_STORAGE_KEY }));
      });
      expect(result.current.profile).toEqual(DEFAULT_PROFILE);
    } finally {
      getSpy.mockRestore();
    }
  });
});
