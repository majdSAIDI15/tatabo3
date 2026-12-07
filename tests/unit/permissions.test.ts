import { describe, expect, it } from "vitest";
import { type Action, can, type StaffActor } from "@/server/permissions";

const MINE = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

const admin: StaffActor = {
  kind: "staff",
  id: "a",
  name: "a",
  username: "a",
  role: "super_admin",
  councilIds: new Set(),
};
const mod: StaffActor = {
  kind: "staff",
  id: "m",
  name: "m",
  username: "m",
  role: "moderator",
  councilIds: new Set([MINE]),
};

/** The cahier's role table (§2), as a matrix: [action, super admin, moderator on own council]. */
const MATRIX: [Action, boolean, boolean][] = [
  ["council.create", true, false],
  ["council.archive", true, false],
  ["council.delete", true, false],
  ["staff.manage", true, false],
  ["admin.audit", true, false],
  ["admin.import", true, false],
  ["admin.backup", true, false],
  ["admin.trash", true, false],
  ["admin.compare", true, false],
  ["council.view", true, true],
  ["council.settings", true, true],
  ["member.manage", true, true],
  ["session.manage", true, true],
  ["record.write", true, true],
  ["share.manage", true, true],
];

describe("permission matrix (cahier §2)", () => {
  it.each(MATRIX)("%s — super admin %s, moderator %s", (action, superOk, modOk) => {
    expect(can(admin, action, MINE)).toBe(superOk);
    expect(can(mod, action, MINE)).toBe(modOk);
    // A moderator never acts on a council that isn't assigned to them.
    expect(can(mod, action, OTHER)).toBe(false);
    // Council-scoped actions need a council id.
    if (modOk) expect(can(mod, action)).toBe(false);
  });

  it("denies anonymous callers everything", () => {
    for (const [action] of MATRIX) expect(can(null, action, MINE)).toBe(false);
  });
});
