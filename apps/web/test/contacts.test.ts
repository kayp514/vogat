import { describe, expect, it } from "vitest";
import { parseContactInput } from "@/lib/contacts";
import { formatPhone, normalizePhone } from "@/lib/phone";

describe("normalizePhone", () => {
  it.each([
    ["(514) 555-0100", "+15145550100"],
    ["1 514 555 0100", "+15145550100"],
    ["+44 20 7946 0958", "+442079460958"],
    ["101", "101"],
  ])("stores %s as %s", (typed, stored) => expect(normalizePhone(typed)).toBe(stored));

  it.each(["", "555-0100", "call me", "+1 514", "514 555 0100 x12"])("refuses %o", (typed) =>
    expect(normalizePhone(typed)).toBeNull(),
  );

  it("shows a stored number, and keeps one it can't read", () => {
    expect(formatPhone("+15145550100")).toBe("+1 514 555 0100");
    expect(formatPhone("101")).toBe("101");
  });
});

describe("parseContactInput", () => {
  const input = { givenName: " Ann ", familyName: "", phones: [{ type: "work", number: "514 555 0100" }], emails: [] };

  it("trims, normalizes and leaves out empty rows", () => {
    const emails = [{ type: "work", email: "" }, { type: "home", email: " Ann@Acme.Example " }];
    expect(parseContactInput({ ...input, emails })).toEqual({
      ok: true,
      input: {
        givenName: "Ann",
        familyName: "",
        phones: [{ id: undefined, type: "work", number: "+15145550100" }],
        emails: [{ id: undefined, type: "home", email: "ann@acme.example" }],
      },
    });
  });

  it("names the field that is wrong", () => {
    const phones = [{ type: "work", number: "514 555 0100" }, { type: "home", number: "12" + "3".repeat(30) }];
    const result = parseContactInput({ givenName: "", familyName: " ", phones, emails: [{ email: "nope" }] });
    expect(result.ok || Object.keys(result.errors).sort()).toEqual(["emails.0", "name", "phones.1"]);
  });

  it("needs a number or an email, and survives anything sent to the action", () => {
    expect(parseContactInput({ ...input, phones: [] })).toMatchObject({ errors: { form: expect.any(String) } });
    for (const value of [null, "x", { phones: "x", emails: [null, 1] }]) expect(parseContactInput(value).ok).toBe(false);
  });
});
