---
name: thinking-distill
description: "Find out what the user really wants through short structured questions, challenge the request where it matters, and save the agreed plan to .agents/plans/<slug>/. Use for any kind of work when the goal, scope or direction is unclear, also without being asked when guessing would risk building the wrong thing."
---

# Thinking distill

Treat the request as a starting point, not a specification. Find the real goal, show what the user did not consider, and agree on a direction. This skill only asks and writes the plan; it changes no code.

## Prepare

1. Read the request, the relevant files, the docs and the Git state. What the project already answers is not a question.
2. If `.agents/plans/<slug>/` exists for this goal, continue from its open points.
3. Note the likely goal, your assumptions and the areas the request touches.

## Ask

- Use the host's question tool, at most 4 questions per call. Without one, print numbered questions in chat with lettered options and wait.
- One decision per question, under about 20 words, in plain words. Order from the goal to the details.
- Give 2 to 4 concrete options, the recommended one first and marked `(Recommended)`. Each option says in one line what it brings or costs.
- Include an option the user likely missed: a smaller version, a safer way, something that already exists, or not doing it.
- Skip questions with one sensible answer. Confirm such assumptions together in one yes or no question.
- After each answer, drop what it settled, and challenge it when it conflicts with the goal or an earlier answer.

## Challenge

Look only at areas the request touches: goal and measure of success, scope, risk and recovery, quality, growth, where it runs and who maintains it, how to verify it, and long-term upkeep. Name the likely trouble and a remedy, and ask when it needs a decision.

Offer a few extensions that serve the goal, each as "add now, later or skip" with its cost. The core goal must work without them.

## Stop and save

Stop when you could do the work without guessing, every touched area has a decision or is out of scope, and no answers conflict. Show a short summary and ask whether to save it.

Write to `.agents/plans/<slug>/`, which Git ignores:

- `goal.md`: what the user wants and why, scope, and the visible conditions that mean it is done.
- `decisions.md`: each decision, its reason and what was rejected; extensions marked now, later or skipped; risks and remedies.
- `next-steps.md`: ordered steps, each with its check.

Then ask whether to start. On yes, begin with the first step.
