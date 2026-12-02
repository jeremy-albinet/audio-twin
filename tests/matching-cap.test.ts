// runMatching stops after a few turned-down candidates instead of querying for every one.
import { describe, expect, it, vi } from "vitest";
import { getRepo } from "@/server/repo";
import { runMatching } from "@/server/service";
import { twinCard, twinSelf, youCard, youSelf } from "./helpers";

// Every candidate turns the subject down, so runMatching would try all of them without a cap.
vi.mock("@/lib/matching", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/matching")>()),
  acceptsMatch: () => false,
}));

const newSubmission = (userId: string, self: typeof youSelf, twin: typeof youCard) =>
  getRepo().insertSubmission({
    userId,
    self,
    twin,
    editedFields: [],
    autoReveal: false,
    contactNote: null,
    ocrRaw: null,
  });

describe("runMatching", () => {
  it("gives up after a few turned-down candidates", async () => {
    const subject = await newSubmission("cap-subject", youSelf, youCard);
    // Their cards describe the subject (one-way), so none of them is ruled out as a tie.
    for (let i = 0; i < 12; i++) await newSubmission(`cap-candidate-${i}`, { ...twinSelf, age: 40 }, twinCard);
    const findCandidates = vi.spyOn(getRepo(), "findCandidates");
    try {
      expect(await runMatching(subject.id)).toBeNull();
      // One query for the subject's pool, then one per candidate tried (at most 5).
      expect(findCandidates.mock.calls.length).toBe(6);
    } finally {
      findCandidates.mockRestore();
    }
  });
});
