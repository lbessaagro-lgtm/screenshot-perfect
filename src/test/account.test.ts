import { describe, expect, it } from "vitest";

import { newPasswordError, passwordChangeError } from "@/lib/account";

describe("account password rules", () => {
  it("requires the current password for a signed-in change", () => {
    expect(passwordChangeError("", "nova-senha-segura", "nova-senha-segura")).toBe(
      "Informe sua senha atual.",
    );
  });

  it("keeps the minimum of 8 characters", () => {
    expect(newPasswordError("1234567", "1234567")).toBe(
      "A nova senha deve ter pelo menos 8 caracteres.",
    );
  });

  it("requires an identical confirmation and accepts a valid change", () => {
    expect(newPasswordError("nova-senha-segura", "outra-senha")).toBe(
      "A confirmação não é igual à nova senha.",
    );
    expect(passwordChangeError("atual", "nova-senha-segura", "nova-senha-segura")).toBeNull();
  });
});
