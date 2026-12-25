local M = {}

local spinner_frames = {
  "\u{280b}",
  "\u{2819}",
  "\u{2839}",
  "\u{2838}",
  "\u{283c}",
  "\u{2834}",
  "\u{2826}",
  "\u{2827}",
  "\u{2807}",
  "\u{280f}",
}
local spinner_index = 1
local spinner_timer = nil
local tasks = {}

local function start_spinner()
  if spinner_timer then
    return
  end
  local timer = vim.uv.new_timer()
  if not timer then
    return
  end
  spinner_timer = timer
  timer:start(
    0,
    100,
    vim.schedule_wrap(function()
      spinner_index = spinner_index % #spinner_frames + 1
      vim.cmd.redrawstatus()
    end)
  )
end

local function stop_spinner()
  if spinner_timer then
    spinner_timer:stop()
    spinner_timer:close()
    spinner_timer = nil
  end
end

local function remove_tasks(is_finished)
  tasks = vim.tbl_filter(function(task)
    return not is_finished(task)
  end, tasks)
  if #tasks == 0 then
    stop_spinner()
  end
end

local group = vim.api.nvim_create_augroup("statusline_lsp_progress", { clear = true })

vim.api.nvim_create_autocmd("LspProgress", {
  group = group,
  desc = "Update LSP progress in statusline",
  pattern = { "begin", "end" },
  callback = function(args)
    if not args.data then
      return
    end

    local client = vim.lsp.get_client_by_id(args.data.client_id)
    if not client then
      return
    end

    local token = args.data.params.token
    local value = args.data.params.value
    if value.kind == "end" then
      remove_tasks(function(task)
        return task.client_id == client.id and task.token == token
      end)
      vim.defer_fn(vim.cmd.redrawstatus, 3000)
    else
      table.insert(tasks, { client_id = client.id, client = client.name, token = token, title = value.title })
      start_spinner()
      vim.cmd.redrawstatus()
    end
  end,
})

vim.api.nvim_create_autocmd("LspDetach", {
  group = group,
  desc = "Forget the progress of a client that leaves its last buffer",
  callback = function(args)
    local client = vim.lsp.get_client_by_id(args.data.client_id)
    if client and vim.tbl_count(client.attached_buffers) > 1 then
      return
    end
    remove_tasks(function(task)
      return task.client_id == args.data.client_id
    end)
  end,
})

---@return string
function M.render()
  local task = tasks[#tasks]
  if not task or vim.startswith(vim.api.nvim_get_mode().mode, "i") then
    return ""
  end
  return string.format("%s \u{f048b} %s %s", spinner_frames[spinner_index], task.client, task.title)
end

return M
