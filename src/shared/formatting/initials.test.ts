import { expect, it } from "vitest";
import { initials } from "./initials";

it("takes the first letters of the first two words of an Akun name", () => {
  expect(initials("Dewi Anggraini")).toBe("DA");
  expect(initials("  bayu   pratama  kusuma ")).toBe("BP");
  expect(initials("Admin PRISM Pertamina")).toBe("AP");
  expect(initials("Sari")).toBe("S");
});

it("falls back to PR when the name is empty", () => {
  expect(initials("   ")).toBe("PR");
});
