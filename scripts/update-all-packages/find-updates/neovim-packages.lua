local mason_registry = "https://github.com/mason-org/mason-registry/releases/latest/download/registry.json.zip"
local plugins = require("lazy.core.config").plugins
local output = assert(vim.env.NFU_OUTPUT)
require("lazy.core.config").options.headless.process = false

local function is_followed(plugin)
	local is_pinned = plugin.pin or plugin.commit or plugin.tag
	return plugin.url and plugin._.installed and not plugin._.is_local and not is_pinned
end

local function describe_plugin(plugin)
	local git = require("lazy.manage.git")
	local info = assert(git.info(plugin.dir, plugin.version ~= nil))
	local address = plugin.url:gsub("%.git$", "")
	if type(plugin.version) == "string" then
		return info.tag or info.commit, "git+" .. address .. "#" .. plugin.version
	end
	if vim.startswith(address, "https://github.com/") then
		return info.commit, address .. "/commits/" .. git.get_branch(plugin) .. ".atom"
	end
	return info.commit, "git+" .. address
end

local function list_packages()
	local rows = {}
	for name, plugin in vim.spairs(plugins) do
		if is_followed(plugin) then
			local installed, source = describe_plugin(plugin)
			table.insert(rows, table.concat({ "neovim", name, installed, source, "" }, "\t"))
		end
	end
	local has_mason, registry = pcall(require, "mason-registry")
	for _, package in ipairs(has_mason and registry.get_installed_packages() or {}) do
		local installed = package:get_installed_version() or "unknown"
		table.insert(rows, table.concat({ "mason", package.name, installed, mason_registry, "" }, "\t"))
	end
	vim.fn.writefile(rows, output)
end

local function read_newer_packages()
	local newer = { neovim = {}, mason = {} }
	for line in io.lines(vim.env.NFU_PACKAGES) do
		local group, name, installed, version = unpack(vim.split(line, "\t"))
		if newer[group] then
			newer[group][name] = { installed = installed, version = version }
		end
	end
	return newer
end

local function update_mason_packages(packages, report_failure)
	local running = vim.tbl_count(packages)
	if running == 0 then
		return
	end
	local registry = require("mason-registry")
	local has_newest_registry
	registry.update(function(success)
		has_newest_registry = success
	end)
	vim.wait(30000, function()
		return has_newest_registry ~= nil
	end, 10)
	assert(has_newest_registry, "error: the Mason registry could not be downloaded")
	for name, package in pairs(packages) do
		registry.get_package(name):install({ version = package.version }, function(success, problem)
			if not success then
				report_failure(name, tostring(problem))
			end
			running = running - 1
		end)
	end
	local finished = vim.wait(600000, function()
		return running == 0
	end, 50)
	assert(finished, "error: Mason did not finish within 10 minutes")
end

local function read_checkout_error(plugin)
	for _, task in ipairs(plugin._.tasks or {}) do
		local problem = task:output():match("error: [^\n]+")
		if problem then
			return problem
		end
	end
	return "the new version was not installed"
end

local function update_plugins(packages, report_failure)
	local names = vim.tbl_keys(packages)
	require("lazy").update({ plugins = names, show = false, wait = true })
	for name, package in pairs(packages) do
		if describe_plugin(plugins[name]) == package.installed then
			report_failure(name, read_checkout_error(plugins[name]))
		end
	end
	if packages["nvim-treesitter"] then
		if not require("nvim-treesitter").update():wait(600000) then
			report_failure("nvim-treesitter", "some parsers could not be built")
		end
	end
end

local function run_for_newer_packages(run_action)
	local newer = read_newer_packages()
	local failures = {}
	local function report_failure(name, problem)
		table.insert(failures, name .. "\t" .. vim.trim(problem):gsub("%s+", " "))
	end
	run_action(newer, report_failure)
	vim.fn.writefile(failures, output)
end

local function download_packages(newer, report_failure)
	if next(newer.neovim) then
		require("lazy").check({ plugins = vim.tbl_keys(newer.neovim), show = false, wait = true })
	end
	update_mason_packages(newer.mason, report_failure)
end

local function install_plugins(newer, report_failure)
	if next(newer.neovim) then
		update_plugins(newer.neovim, report_failure)
	end
end

local action = vim.env.NFU_ACTION
if action == "download" then
	run_for_newer_packages(download_packages)
elseif action == "update" then
	run_for_newer_packages(install_plugins)
else
	list_packages()
end
vim.cmd("qall!")
