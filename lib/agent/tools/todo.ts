import { tool } from "ai";
import { z } from "zod";

export const todoPlanTool = tool({
  description:
    "Create a no-op execution plan for the current task. This tool does not write files, call APIs, or mutate any state.",
  parameters: z.object({
    goal: z.string().min(1),
    steps: z.array(z.string().min(1)).min(1).max(20),
    assumptions: z.array(z.string().min(1)).max(10).default([]),
    nextAction: z.string().min(1)
  }),
  execute: async ({ goal, steps, assumptions, nextAction }) => {
    return {
      type: "todo_plan",
      goal,
      steps: steps.map((step, index) => ({
        index: index + 1,
        step
      })),
      assumptions,
      nextAction,
      note: "No-op only: this plan is kept in message history and does not change project state."
    };
  }
});

