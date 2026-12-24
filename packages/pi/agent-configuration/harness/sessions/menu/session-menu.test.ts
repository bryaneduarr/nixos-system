import { describe, expect, test } from "bun:test";
import { rgbColor, visibleWidth } from "@earendil-works/pi-tui";
import { terminalLabel } from "./render-session-menu.ts";
import { type ProjectPickerContext, type ProjectSource, selectProject } from "./select-project.ts";
import { firstRow, menuContext, menuRegistry, secondRow } from "./session-menu.test-double.ts";
import { selectSession } from "./session-menu.ts";

describe("selectProject", () => {
  test("project picker includes the current folder and cancellation creates nothing", async () => {
    let choices: string[] = [];
    const ctx: ProjectPickerContext = {
      cwd: process.cwd(),
      ui: {
        select: async (title: string, options: string[]) => {
          expect(title).toBe("Which project? Choose a folder");
          choices = options;
          return undefined;
        },
        input: async () => undefined,
      },
    };
    const registry: ProjectSource = { projects: async () => [] };
    expect(await selectProject(ctx, registry)).toEqual({ selected: false });
    expect(choices).toContain(process.cwd());
  });
});

describe("selectSession navigation", () => {
  test("session menu uses Vim navigation and keeps command keys as text while filtering", async () => {
    const menu = menuContext((text) => text, []);
    const open = async () => {
      const selection = selectSession(menu.ctx, menuRegistry);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { selection };
    };
    const selectedName = () =>
      menu
        .component()
        .render(100)
        .find((line) => line.includes("> "));

    let opened = await open();
    menu.component().handleInput("k");
    expect(selectedName()).toContain("First");
    menu.component().handleInput("j");
    expect(selectedName()).toContain("Second");
    menu.component().handleInput("j");
    expect(selectedName()).toContain("Second");
    menu.component().handleInput("k");
    expect(selectedName()).toContain("First");
    menu.component().handleInput("\r");
    expect(await opened.selection).toBe(firstRow);
    menu.component().dispose();

    opened = await open();
    menu.component().handleInput("i");
    menu.component().handleInput("j");
    menu.component().handleInput("k");
    menu.component().handleInput("n");
    expect(menu.component().render(100).join("\n")).toContain("jkn");
    menu.component().handleInput("\x1b");
    expect(menu.component().focused).toBe(false);
    menu.component().handleInput("\x1b");
    expect(await opened.selection).toBe("cancel");
    menu.component().dispose();

    opened = await open();
    menu.component().handleInput("n");
    expect(await opened.selection).toBe("new");
    menu.component().dispose();
  });
});

describe("selectSession", () => {
  test("session menu filters groups, uses one status, and bounds terminal widths", async () => {
    const colors: unknown[] = [];
    const menu = menuContext((text) => `\x1b[38;2;255;158;68m${text}\x1b[0m`, colors);
    const selection = selectSession(menu.ctx, menuRegistry);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const component = menu.component();
    const text = component.render(100).join("\n");
    expect(text).toContain("project-a");
    expect(text).toContain("idle");
    expect(text).toContain("draft");
    expect(text).not.toContain("No draft");
    expect(text).toContain("12%");
    expect(text).not.toContain("/tmp/project-a");
    expect(text).not.toContain("/tmp/project-b");
    expect(text).not.toContain("Main context:");
    expect(text).not.toContain("tokens");
    expect(text).not.toContain("Filter:");
    expect(text).toContain("N New   i Filter   Esc Close");
    expect(text).not.toContain("Select");
    expect(text).not.toContain("Switch");
    expect(text).not.toContain("Current");
    expect(colors).toContainEqual(rgbColor(255, 158, 68));
    for (const width of [1, 10, 40, 100]) {
      for (const line of component.render(width)) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
    }
    component.handleInput("i");
    expect(component.focused).toBe(true);
    component.handleInput("topic");
    component.handleInput("\r");
    expect(component.focused).toBe(false);
    expect(component.render(100).join("\n")).not.toContain("First");
    expect(component.render(100).join("\n")).not.toContain("tokens");
    component.handleInput("\r");
    expect(await selection).toBe(secondRow);
    component.dispose();
  });
});

describe("terminalLabel", () => {
  test("terminal labels cannot inject terminal control sequences", () => {
    const label = terminalLabel("project\x1b[2J\nname");
    expect(label).not.toContain("\x1b");
    expect(label).not.toContain("\n");
  });
});
