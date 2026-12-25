import { describe, expect, it, vi } from "vitest";
import { MachineError, createMachineClient } from "./client";

describe("createMachineClient", () => {
  function answering(response: Response | (() => Promise<Response>)) {
    return vi.fn<typeof fetch>(async () =>
      typeof response === "function" ? response() : response,
    );
  }

  async function failureOf(promise: Promise<unknown>): Promise<MachineError> {
    const error: unknown = await promise.then(
      () => undefined,
      (reason: unknown) => reason,
    );
    if (!(error instanceof MachineError)) throw new Error("expected a MachineError");
    return error;
  }

  it("posts the request as JSON with the page's cookie and answers the response", async () => {
    const fetcher = answering(Response.json({ path: "/home/x", entries: [] }));
    const listing = await createMachineClient(fetcher).call("/api/files/list", { path: "/home/x" });
    expect(listing).toEqual({ path: "/home/x", entries: [] });
    expect(fetcher).toHaveBeenCalledWith("/api/files/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "/home/x" }),
      credentials: "same-origin",
    });
  });

  it("turns an error answer into its code and sentence", async () => {
    const fetcher = answering(
      Response.json({ error: "No such file: /home/x/a.", code: "not-found" }, { status: 404 }),
    );
    const error = await failureOf(
      createMachineClient(fetcher).call("/api/files/read", { path: "/home/x/a" }),
    );
    expect(error.code).toBe("not-found");
    expect(error.message).toBe("No such file: /home/x/a.");
  });

  it("is logged out on a 401", async () => {
    const fetcher = answering(
      Response.json({ error: "not logged in", code: "failed" }, { status: 401 }),
    );
    const error = await failureOf(createMachineClient(fetcher).call("/api/machine", {}));
    expect(error.code).toBe("logged-out");
  });

  it("is unreachable when the fetch fails", async () => {
    const fetcher = answering(() => Promise.reject(new TypeError("Failed to fetch")));
    const error = await failureOf(createMachineClient(fetcher).call("/api/machine", {}));
    expect(error.code).toBe("unreachable");
  });

  it("is unreachable when the answer is not JSON", async () => {
    const fetcher = answering(new Response("<html>proxy</html>", { status: 200 }));
    const error = await failureOf(createMachineClient(fetcher).call("/api/machine", {}));
    expect(error.code).toBe("unreachable");
  });

  it("fails on an error status with no readable body", async () => {
    const fetcher = answering(new Response("Bad Gateway", { status: 502 }));
    const error = await failureOf(createMachineClient(fetcher).call("/api/machine", {}));
    expect(error.code).toBe("failed");
    expect(error.message).toBe("The machine answered with status 502.");
  });

  it("fails on an error status whose JSON is not an error answer", async () => {
    const fetcher = answering(Response.json({ message: "oops" }, { status: 500 }));
    const error = await failureOf(createMachineClient(fetcher).call("/api/machine", {}));
    expect(error.code).toBe("failed");
  });
});
