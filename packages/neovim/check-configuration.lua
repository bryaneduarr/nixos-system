local function expect(condition, problem)
	if not condition then
		io.stderr:write(problem, "\n", vim.api.nvim_exec2("messages", { output = true }).output, "\n")
		vim.cmd("cquit 1")
	end
end

local function render_statusline()
	return vim.api.nvim_eval_statusline(vim.o.statusline, {}).str
end

local plugins = require("lazy.core.config").plugins
require("lazy").load({ plugins = vim.tbl_keys(plugins) })
for name, plugin in pairs(plugins) do
	expect(plugin._.loaded, "the plugin does not load: " .. name)
end

vim.cmd.edit("sample.lua")
vim.wait(200)
expect(vim.bo.filetype == "lua", "the file type of a Lua file is " .. vim.bo.filetype)
expect(vim.g.colors_name == "gruvbox-material", "the color scheme is " .. tostring(vim.g.colors_name))
local statusline = render_statusline()
expect(statusline:find("NORMAL", 1, true), "the status line shows no mode: " .. statusline)
expect(statusline:find("sample.lua", 1, true), "the status line shows no file name: " .. statusline)

vim.diagnostic.set(vim.api.nvim_create_namespace("check"), 0, {
	{ lnum = 0, col = 0, message = "an error", severity = vim.diagnostic.severity.ERROR },
})
statusline = render_statusline()
expect(statusline:find("E:1", 1, true), "the status line shows no error count: " .. statusline)

for message in vim.gsplit(vim.api.nvim_exec2("messages", { output = true }).output, "\n") do
	local needs_network = message:find("Error during download", 1, true)
	local is_error = message:find("[Ee]rror") or message:find("[Ff]ailed") or message:find("E%d+:")
	expect(needs_network or not is_error, "Neovim reports an error: " .. message)
end
vim.fn.writefile({ "passed" }, assert(vim.env.out))
vim.cmd("qall!")
