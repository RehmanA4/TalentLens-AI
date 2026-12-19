import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { defaultConfig, fixturePlan, groundKit, kitText, planSchema, safeInterviewText, type KitContext } from "@/features/interviews/model";

const first = randomUUID();
const second = randomUUID();
const context: KitContext = {
  requirements: [
    { id: first, title: "TypeScript", description: "Build TypeScript HTTP APIs.", priority: "REQUIRED" },
    { id: second, title: "Testing", description: "Write automated integration tests.", priority: "PREFERRED" },
  ],
  sources: [{ id: 1, requirementId: first, evidenceId: randomUUID(), quote: "TypeScript for internal HTTP APIs.", page: 2, paragraph: null }],
  statuses: { [first]: "PARTIALLY_SUPPORTED", [second]: "NOT_DOCUMENTED" },
};

it("grounds an eight-question kit in approved requirements and exact source passages", () => {
  const plan = planSchema.parse(fixturePlan(defaultConfig, context));
  const kit = groundKit(plan, defaultConfig, context, randomUUID);
  expect(kit.questions).toHaveLength(8);
  expect(new Set(kit.questions.map(item => item.category)).size).toBe(4);
  expect(kit.questions[0]).toMatchObject({ requirementId: first, sourceId: 1, category: "VERIFICATION" });
  expect(kitText(kit, true, "Synthetic demo interview kit")).toContain("TypeScript for internal HTTP APIs. (page 2)");
  expect(kitText(kit, false, "Synthetic demo interview kit")).not.toMatch(/^#/m);
});

it("asks an open verification question when documentation is missing", () => {
  const kit = groundKit(fixturePlan(defaultConfig, context), defaultConfig, context, randomUUID);
  expect(kit.questions.find(item => item.category === "VERIFICATION" && item.requirementId === second)).toMatchObject({
    text: "Can you share an example relevant to the requirement below, or explain how you would approach it?", sourceId: null,
  });
});

it("rejects candidate claims, cross-requirement citations and invented references", () => {
  const plan = fixturePlan(defaultConfig, context);
  expect(planSchema.safeParse({ questions: [{ ...plan.questions[0], claim: "Managed a 50-person team" }, ...plan.questions.slice(1)] }).success).toBe(false);
  for (const firstQuestion of [{ ...plan.questions[0], requirement: 2 }, { ...plan.questions[0], source: 99 },
    { ...plan.questions[0], requirement: 98 }, { ...plan.questions[0], intent: "SCENARIO" as const }]) {
    expect(() => groundKit({ questions: [firstQuestion, ...plan.questions.slice(1)] }, defaultConfig, context, randomUUID)).toThrow();
  }
  expect(safeInterviewText("What is your religion?")).toBe(false);
  expect(safeInterviewText("How would you diagnose a race condition?")).toBe(true);
});
