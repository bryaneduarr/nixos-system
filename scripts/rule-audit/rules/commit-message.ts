const MAXIMUM_TITLE = 50;
const MAXIMUM_BODY_LINE = 72;
const COMMIT_TYPES = "feat|fix|refactor|perf|style|docs|test|build|ci|chore|revert";
const TITLE = new RegExp(`^(${COMMIT_TYPES})(\\([a-z0-9][a-z0-9 ,./-]*\\))?!?: \\S.*[^.\\s]$`);
const GIT_WRITTEN_TITLE = /^(Merge |Revert "|fixup! |squash! )/;
const AI_NAME = String.raw`\b(claude|anthropic|openai|(chat)?gpt|copilot|codex|gemini|ai)\b`;
const ATTRIBUTION = new RegExp(`^[a-z-]+-by:.*${AI_NAME}|\\bgenerated (with|by)\\W+${AI_NAME}`, "im");
const SCISSORS = /^# -+ >8 -+$[\s\S]*/m;
const GIT_COMMENT_LINE = /^#.*\n?/gm;

export function findMessageProblems(message: string): readonly string[] {
  const written = message.replace(SCISSORS, "").replace(GIT_COMMENT_LINE, "").trimEnd();
  const [title, separator, ...body] = written.split("\n");
  if (title === undefined || GIT_WRITTEN_TITLE.test(title)) return [];
  const problems: string[] = [];
  if (!TITLE.test(title))
    problems.push(`title is not "type(scope): summary" with type ${COMMIT_TYPES}, or ends in a period`);
  if (title.length > MAXIMUM_TITLE)
    problems.push(`title has ${title.length} characters, the limit is ${MAXIMUM_TITLE}`);
  if (separator !== undefined && separator !== "") problems.push("line 2 is not blank");
  if (body.every((line) => line.trim() === "")) problems.push("body is missing; say what changed and why");
  body.forEach((line, index) => {
    if (line.length > MAXIMUM_BODY_LINE) {
      problems.push(`line ${index + 3} has ${line.length} characters, the limit is ${MAXIMUM_BODY_LINE}`);
    }
  });
  if (ATTRIBUTION.test(written)) problems.push("message credits an AI tool");
  return problems;
}
