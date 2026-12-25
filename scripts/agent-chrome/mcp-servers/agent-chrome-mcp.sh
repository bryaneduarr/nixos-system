instance="${AGENT_CHROME_INSTANCE:-default}"
start_arguments=(--background)
if [[ "$instance" == ephemeral ]]; then
  instance="tmp-$(date +%s)-$$"
  start_arguments+=(--ephemeral --owner "$$")
fi
if [[ -n "${AGENT_CHROME_CLONE_FROM:-}" ]]; then
  start_arguments+=(--clone-from "$AGENT_CHROME_CLONE_FROM")
fi

port="$(agent-chrome start "$instance" "${start_arguments[@]}")"

export CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS=1
read -r -a extra_arguments <<<"${AGENT_CHROME_MCP_ARGS:-}"
exec node "$AGENT_CHROME_MCP_ENTRY" \
  "--browser-url=http://127.0.0.1:$port" \
  --no-usage-statistics \
  --no-performance-crux \
  "${extra_arguments[@]}"
