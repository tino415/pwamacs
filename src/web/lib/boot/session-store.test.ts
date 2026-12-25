import { beforeEach, describe, expect, test } from "vitest";
import { browserSessionStore } from "./session-store";

describe("the session store", () => {
  beforeEach(() => localStorage.clear());

  test("gives back what it saved", () => {
    const store = browserSessionStore();
    const session = { buffers: [{ kind: "text", saved: { path: "/notes" } }], current: 0 };

    store.save(session);

    expect(browserSessionStore().load()).toEqual(session);
  });

  test("has nothing before the first save", () => {
    expect(browserSessionStore().load()).toBeUndefined();
  });

  test.each(["not json", "{}", '{"buffers":"x","current":0}', '{"buffers":[]}'])(
    "treats %s as nothing",
    (stored) => {
      localStorage.setItem("pwamacs.session", stored);

      expect(browserSessionStore().load()).toBeUndefined();
    },
  );
});
