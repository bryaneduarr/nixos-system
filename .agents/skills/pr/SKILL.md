---
name: pr
description: "Write a short, clear pull request body: what it does, how it works, why, where to start the review and what was checked. Use when writing or revising a pull request."
---

# Pull request body

A reviewer who has never seen the code should understand the change in about a minute. Read the diff against the base first, and state only what the diff, the commits and the task show. Writing the body does not allow pushing or publishing.

The title is `<type>(<scope>): <summary>`, at most 70 characters.

```markdown
## What it does

<One or two sentences from the user's point of view, and what happened before.>

## How it works

- <Main decision or behavior. At most five bullets.>

<A small Mermaid diagram, when a flow or structure changed.>

## Why

<The problem this solves, and a trade-off worth knowing.>

## Start the review here

- <Link to the most important file at the head commit, and what to look at.>

## Checked

- <Command or manual check, and its result.>
- Not checked: <what remains unknown, and what could go wrong.>
```

- Keep it under 250 words without the diagram. No file list and no commit log.
- Link files as `https://github.com/<owner>/<repo>/blob/<commit>/<path>#L<line>`. Leave the link out when the commit is not published.
- Never list a check that did not run, and never call evaluation or a type check proof of runtime behavior.
- For a speed change, show the measured numbers before and after in a table.
- Follow the [writing skill](../writing/SKILL.md). No AI attribution.
