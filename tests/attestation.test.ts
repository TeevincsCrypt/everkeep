import { afterEach, expect, it, vi } from "vitest";
import { fetchAttestation } from "@/server/cctp";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());
const reply = (m: object) => vi.stubGlobal("fetch", async () => Response.json({ messages: [m] }));

it("waits while Circle's message is still empty, as seen on a real transfer", async () => {
  reply({ message: null, attestation: null, status: "pending_confirmations" });
  expect(await fetchAttestation("0x1")).toBeNull();
  reply({ message: "0x", attestation: "PENDING", status: "pending_confirmations" });
  expect(await fetchAttestation("0x1")).toBeNull();
});
it("returns the message once it is attested", async () => {
  reply({ message: "0x0102", attestation: "0x0a", status: "complete" });
  expect((await fetchAttestation("0x1"))?.message).toEqual(Buffer.from([1, 2]));
});
