#!/usr/bin/env node
/**
 * HOOKS V2 — Four new email angles for A/B testing
 * These replace the "coordination time" angle with different value props
 */

export const HOOKS = {
  /**
   * Hook 1: Contractor Problem
   * Angle: Stop chasing contractors. Attract them instead.
   */
  contractor_problem: {
    name: "Contractor Problem",
    subject: (companyName) =>
      `Why your best contractors avoid your quick turnovers — and what to do about it`,
    body: (lead) =>
      `You know the frustration: the contractors who can actually do quality work won't touch your "quick turn" projects because they know the timeline is brutal on their team. So you end up with the bottom-tier vendors who promise speed but deliver chaos.

We just worked with another Austin PM to flip that dynamic.

Instead of chasing contractors, they set scope + timeline, get fast approvals, and let us handle the vendor coordination. Quality contractors actually *want* to bid because the project is pre-scoped, pre-budgeted, and they know the end date.

Sounds like a different problem to have?

Happy to share how we're doing it.

—Daniel Watson
Novara Build Group LLC
(210) 810-7476
novarabuildgroup@gmail.com`,
  },

  /**
   * Hook 2: Hidden Margin Drain
   * Angle: Lead with ROI, not efficiency
   */
  margin_drain: {
    name: "Hidden Margin Drain",
    subject: (companyName) => `Your 30-day turn is costing you money (and it's fixable)`,
    body: (lead) =>
      `Most Austin PMs focus on turn speed. Smart ones focus on turn *cost*.

Here's the math nobody talks about:
- Each week a unit sits vacant = ~$1,100 lost rent (Austin avg)
- Each month of slow service = 1-2 emergency repairs during tenancy = $1,200-$3,000 reactive costs

A client managing 200 units calculated this last quarter:
- 2 extra weeks on turnovers = $220K in lost rent
- 18 emergency repairs post-occupancy = $12K in reactive costs
- Total drag = $232K

We helped them eliminate both by controlling the first 72 hours.

Want to run the numbers for your portfolio?

—Daniel Watson
Novara Build Group LLC
(210) 810-7476`,
  },

  /**
   * Hook 3: Competitive Threat
   * Angle: FOMO — your competitor is winning
   */
  competitive_threat: {
    name: "Competitive Threat",
    subject: (companyName) =>
      `Your competitor just cut their turn costs. Here's how.`,
    body: (lead) =>
      `Quick question: Are you trying to compete on turn speed right now?

Because your competitors are. We just worked with another PM to cut their coordination overhead by 60%. They're now turning units 2 weeks faster than they used to — not because their contractors got faster, but because they eliminated the back-and-forth with estimates, approvals, and status updates.

That margin advantage is real.

Worth a 15-minute conversation to see if we can do the same for you?

—Daniel Watson
Novara Build Group LLC
(210) 810-7476`,
  },

  /**
   * Hook 4: Scope Creep Insurance
   * Angle: Stop budget surprises
   */
  scope_creep: {
    name: "Scope Creep Insurance",
    subject: (companyName) => `The $15K problem hiding in your scope creep`,
    body: (lead) =>
      `Here's what every PM tells me: the unit turn that "took 3 weeks" didn't cost 3 weeks. It cost 3 weeks + 12 surprise work orders + $4,200 in scope creep you didn't budget for.

We've built a system that locks scope, locks budget, locks timeline upfront. If something new pops up, you approve it (or don't), and move on. No ambiguity. No surprises at month-end.

It sounds simple because it is. But most PMs have never had it.

Want to see how it works?

—Daniel Watson
Novara Build Group LLC
(210) 810-7476`,
  },
};

/**
 * Get hook by ID
 */
export function getHook(hookId) {
  return HOOKS[hookId] || null;
}

/**
 * Get all hook IDs
 */
export function getHookIds() {
  return Object.keys(HOOKS);
}

/**
 * Generate email for a lead using a specific hook
 */
export function generateEmail(lead, hookId) {
  const hook = getHook(hookId);
  if (!hook) throw new Error(`Unknown hook: ${hookId}`);

  return {
    hookId,
    hookName: hook.name,
    subject: hook.subject(lead.name),
    body: hook.body(lead),
    personalization_note: `Using "${hook.name}" angle — ${lead.name} portfolio`,
    generated_at: new Date().toISOString(),
  };
}
