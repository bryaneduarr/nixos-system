import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { type Component, Input, type KeybindingsManager, type TUI } from "@earendil-works/pi-tui";
import {
  OVERLAY_ANCHOR,
  OVERLAY_MARGIN,
  OVERLAY_MAX_HEIGHT,
  OVERLAY_WIDTH,
} from "../../split-view/split-view-layout.ts";
import type { ValueState } from "../../values/value-state.ts";
import { SESSION_REFRESH_INTERVAL_MS } from "../monitor/monitor-state.ts";
import type { LiveSession, SessionListing } from "../registry/session-row.ts";
import {
  chooseSelectedSession,
  classifyMenuKey,
  filterSessionRows,
  keepOrChooseSelection,
  MENU_FILTER_PROMPT,
  type MenuSelection,
  moveSessionSelection,
  renderFilterLines,
  renderSessionMenu,
  type SessionMenuTheme,
} from "./render-session-menu.ts";

export interface SessionMenuComponent extends Component {
  focused: boolean;
  handleInput(data: string): void;
  dispose(): void;
}

interface SessionMenuTerminal {
  readonly terminal: { readonly rows: number };
  readonly requestRender: TUI["requestRender"];
}

interface SessionMenuUi {
  readonly custom: (
    factory: (
      tui: SessionMenuTerminal,
      theme: SessionMenuTheme,
      keybindings: KeybindingsManager,
      done: (selection: MenuSelection) => void,
    ) => SessionMenuComponent,
    options: NonNullable<Parameters<ExtensionUIContext["custom"]>[1]>,
  ) => Promise<MenuSelection>;
}

export interface SessionMenuContext {
  readonly ui: SessionMenuUi;
}

interface SessionMenuInput {
  readonly tui: SessionMenuTerminal;
  readonly theme: SessionMenuTheme;
  readonly registry: SessionListing;
  readonly done: (selection: MenuSelection) => void;
}

function createSessionMenuComponent(input: SessionMenuInput): SessionMenuComponent {
  let rows: readonly LiveSession[] = [];
  let selection: ValueState<string> = { state: "absent" };
  let refreshError: ValueState<string> = { state: "absent" };
  let refreshing = false;
  let disposed = false;
  let filtering = false;
  const filter = new Input({ prompt: MENU_FILTER_PROMPT });
  const visibleRows = (): LiveSession[] => filterSessionRows(rows, filter.getValue());
  const refresh = async (): Promise<void> => {
    if (refreshing || disposed) return;
    refreshing = true;
    try {
      const updated = await input.registry.list();
      if (!disposed) {
        rows = updated;
        selection = keepOrChooseSelection(visibleRows(), selection, process.pid);
        refreshError = { state: "absent" };
      }
    } catch (failure) {
      refreshError = { state: "present", value: String(failure) };
    } finally {
      refreshing = false;
      if (!disposed) input.tui.requestRender();
    }
  };
  void refresh();
  const timer = setInterval(() => void refresh(), SESSION_REFRESH_INTERVAL_MS);
  return {
    dispose() {
      disposed = true;
      clearInterval(timer);
    },
    get focused() {
      return filter.focused;
    },
    set focused(isFocused: boolean) {
      filter.focused = isFocused && filtering;
    },
    invalidate() {
      filter.invalidate();
    },
    handleInput(data: string) {
      const action = classifyMenuKey(data, filtering);
      switch (action) {
        case "stop-filtering":
          filtering = false;
          filter.focused = false;
          break;
        case "edit-filter":
          filter.handleInput(data);
          selection = keepOrChooseSelection(visibleRows(), selection, process.pid);
          break;
        case "cancel":
          input.done("cancel");
          break;
        case "new-session":
          input.done("new");
          break;
        case "start-filtering":
          filtering = true;
          filter.focused = true;
          break;
        case "choose":
          input.done(chooseSelectedSession(visibleRows(), selection));
          break;
        case "move-selection":
          selection = moveSessionSelection(visibleRows(), selection, data);
          break;
        default:
          return action satisfies never;
      }
      input.tui.requestRender();
    },
    render(width: number) {
      const filterLines = renderFilterLines(filter, filtering, width);
      return renderSessionMenu({
        width,
        terminalRows: input.tui.terminal.rows,
        theme: input.theme,
        rows: visibleRows(),
        selection,
        pid: process.pid,
        filterLines,
        refreshError,
      });
    },
  };
}

export function selectSession(ctx: SessionMenuContext, registry: SessionListing): Promise<MenuSelection> {
  return ctx.ui.custom((tui, theme, _keys, done) => createSessionMenuComponent({ tui, theme, registry, done }), {
    overlay: true,
    overlayOptions: {
      anchor: OVERLAY_ANCHOR,
      width: OVERLAY_WIDTH,
      maxHeight: OVERLAY_MAX_HEIGHT,
      margin: OVERLAY_MARGIN,
    },
  });
}
