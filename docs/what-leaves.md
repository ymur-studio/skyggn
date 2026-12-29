# What leaves this machine

<!-- Written by `node scripts/what-leaves.mjs` from `grafana/contract/records.v1.json`, the model of what a list sends in `scripts/lib/grafana-model.mjs` and the panels' needs in `scripts/lib/what-leaves.mjs`; `scripts/specs/what-leaves.spec.mjs` holds this page equal to them. Do not edit it by hand. -->

The local stack keeps what it is sent on this machine. A copy goes to a remote when one is set with `start --to`, and it carries only what the groups you pick carry. The mod itself takes only an address on this machine; a program of your own at that address sends on what its own config says, and the groups do not apply to it.

With Alloy alone (`start --stores off`) no store runs here: what those groups carry waits only in Alloy's queue on disk until the remote takes it, and the remote alone keeps it.

## Three principles

1. **Nothing leaves until you pick.** With no groups picked, a remote gets nothing. Every key a group carries is read by a panel, a picker or the usage report, or has its reason in the contract.
2. **You are asked once, and an unattended start keeps your choice.** A first `start --to` in a terminal asks which groups to send; `--yes` without `--share` keeps the groups saved, or saves none.
3. **Identity and words never go.** The account, email, organization and install keys, prompt text, project names, commands and tool details are in no group.

## The groups

`share` alone shows the list, `share <groups>` sets it, `share none` sends nothing.

Usage and productivity need sessions: their totals add up per session. Names alone sends nothing: it adds the real names to what other groups send.

What each group sends is this version's: a newer skyggn can add a record or a key to a group you picked.

Each group's line is the one `share` and a first `start --to` show. The last column says whether a dashboard reads the group, to draw a panel or to show more in one; [What each panel needs](#what-each-panel-needs) names the panels.

| group | what it is | a dashboard reads it |
|---|---|---|
| `usage` | running totals of tokens and cost by model, effort and what asked for them, so how much went to agents | to draw |
| `sessions` | each session's id, start and skyggn's version, and a point a minute while it is at work: spend per session, the session picker, and the join back to this machine's transcripts | to draw |
| `requests` | each model request: its cost (the dashboards' cost), tokens, model, effort, time, errors and retries, and what asked for it: the main thread, a subagent or a built-in agent's type | to draw |
| `agents` | skyggn's agents, workflows and tasks, Claude Code's subagents as they end, and which agent each request, tool call and event came from | to draw |
| `tools` | each tool call: which tool (others shown as mcp or other), success, time | to draw |
| `prompts` | when you typed and how much, each reply's length, model and what asked for it, each permission answer and mode, the results of the tools that ask you, and the trace of each prompt; never the text | to draw |
| `productivity` | active time, lines of code and the model that wrote them, edits accepted or rejected by tool, and sessions started | no |
| `detail` | Claude Code's own events (hooks, plugins, MCP servers, skills, settings, compaction, cleanup, the survey) and commits; on other records error and shell command kinds, sizes, speeds, event order, exact cost | no |
| `machine` | the machine: memory, CPU, GPU, OS, terminal, plan, how Claude Code was started and reaches the API, and where plugins and managed settings come from | to draw |
| `names` | adds the real names to what other groups send: each tool's own name, MCP servers and tools, skills, plugins and their marketplaces, agent types, languages | to show more |

## What each group sends

The tables hold every record and key a remote can be sent. To read them:

- A record goes when its group, and every group it needs, is on (its "goes with" cell, the least list that sends it); a key on it goes when its own place lets it, and a key placed with its record goes with it.
- What a group adds goes on records of the groups named, while they are on.
- Every span needs `prompts`, and without `prompts` a log's trace and span ids are cleared.
- A key marked (tool mask) goes as a built-in tool's own name, and any other tool as mcp or other, unless `names` is on.
- A key marked (arn mask): a model named by a cloud provider's resource name (a value that begins `arn:`) goes as what follows its last slash, so the account number before it does not go; the local stores keep it whole.

### `usage`

| record | goes with | its keys |
|---|---|---|
| `claude_code.cost.usage`, a metric of `claude-code` | `usage`, `sessions` | `effort`, `model` (arn mask), `query_source`, `session.id` |
| `claude_code.token.usage`, a metric of `claude-code` | `usage`, `sessions` | `effort`, `model` (arn mask), `query_source`, `session.id`, `type` |

### `sessions`

| record | goes with | its keys |
|---|---|---|
| `skyggn.session.info`, a metric of `skyggn` | `sessions` | `session.id`, `session.started_at` |
| `session`, a log of `skyggn` | `sessions` | `event.name`, `session.id`, `session.started_at`, `skyggn.version`, `started_at` |

| it adds | to |
|---|---|
| the record `claude_code.cost.usage`, `claude_code.token.usage` | `usage` |
| the record `claude_code.active_time.total`, `claude_code.session.count`, `claude_code.lines_of_code.count`, `claude_code.code_edit_tool.decision` | `productivity` |
| the record `claude_code.commit.count` | `detail` |
| `session.id` | every log of `claude-code`, every span of `claude-code`, `agent`, `workflow`, `task` |
| `session.started_at` | `agent`, `workflow`, `task` |
| `gen_ai.conversation.id`, with `agents` too | every span of `claude-code` |

### `requests`

| record | goes with | its keys |
|---|---|---|
| `api_request`, a log of `claude-code` | `requests` | `cache_creation_1h_tokens`, `cache_creation_5m_tokens`, `cache_creation_tokens`, `cache_read_tokens`, `cost_usd`, `duration_ms`, `effort`, `event.name`, `event.timestamp`, `input_tokens`, `model` (arn mask), `output_tokens`, `query_source` |
| `api_error`, a log of `claude-code` | `requests` | `attempt`, `duration_ms`, `effort`, `event.name`, `event.timestamp`, `model` (arn mask), `query_source`, `status_code` |
| `claude_code.llm_request`, a span of `claude-code` | `requests`, `prompts` | `attempt`, `cache_creation_tokens`, `cache_read_tokens`, `duration_ms`, `effort`, `first_content_ms`, `gen_ai.provider.name`, `gen_ai.request.model` (arn mask), `gen_ai.response.finish_reasons`, `gen_ai.system`, `input_tokens`, `llm_request.context`, `model` (arn mask), `output_tokens`, `query_source_safe`, `span.type`, `status_code`, `stop_reason`, `success`; its event `gen_ai.request.attempt`: `attempt` |

### `agents`

| record | goes with | its keys |
|---|---|---|
| `subagent_completed`, a log of `claude-code` | `agents` | `agent.source`, `agent_id`, `duration_ms`, `event.name`, `event.timestamp`, `final_model` (arn mask), `is_async`, `is_built_in`, `model` (arn mask), `model_swapped`, `parent_agent_id`, `total_tokens`, `total_tool_uses`, `workflow.run_id` |
| `agent`, a log of `skyggn` | `agents` | `agent_id`, `background`, `cache_creation_tokens`, `cache_read_tokens`, `duration_ms`, `ended_at`, `event.name`, `input_tokens`, `model` (arn mask), `output_tokens`, `parent_agent_id`, `presumed`, `started_at`, `state`, `steps`, `tokens`, `tool_calls`, `workflow.run_id` |
| `workflow`, a log of `skyggn` | `agents` | `agents`, `agents_ended`, `agents_failed`, `duration_ms`, `ended_at`, `event.name`, `halted`, `started_at`, `state`, `tokens`, `workflow.run_id` |
| `task`, a log of `skyggn` | `agents` | `agent_id`, `duration_ms`, `ended_at`, `event.name`, `started_at`, `state`, `task_id`, `task_kind` |

| it adds | to |
|---|---|
| `agent_id`, `workflow.run_id` | `api_request`, `api_error`, `assistant_response`, `user_prompt`, `tool_decision`, `tool_result`, `hook_registered`, `hook_execution_start`, `hook_execution_complete`, `plugin_loaded`, `managed_settings_resolved`, `compaction`, `mcp_server_connection`, `skill_activated`, `retention_sweep`, `feedback_survey`, `claude_code.llm_request`, `claude_code.tool` |
| `parent_agent_id` | `api_request`, `api_error`, `assistant_response`, `user_prompt`, `tool_decision`, `tool_result`, `hook_registered`, `hook_execution_start`, `hook_execution_complete`, `plugin_loaded`, `managed_settings_resolved`, `compaction`, `mcp_server_connection`, `skill_activated`, `retention_sweep`, `feedback_survey` |
| `gen_ai.conversation.id`, with `sessions` too | every span of `claude-code` |

### `tools`

| record | goes with | its keys |
|---|---|---|
| `tool_result`, a log of `claude-code` | `tools`; with `prompts` too when `tool_name` is `AskUserQuestion` or `ExitPlanMode` | `duration_ms`, `event.name`, `event.timestamp`, `success`, `tool_name` (tool mask) |
| `claude_code.tool`, a span of `claude-code` | `tools`, `prompts` | `duration_ms`, `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.tool.name` (tool mask), `span.type`, `tool_name` (tool mask), `tool_name_safe` (tool mask) |
| `claude_code.tool.execution`, a span of `claude-code` | `tools`, `prompts` | `duration_ms`, `gen_ai.provider.name`, `span.type`, `success` |

### `prompts`

| record | goes with | its keys |
|---|---|---|
| `assistant_response`, a log of `claude-code` | `prompts` | `event.name`, `event.timestamp`, `model` (arn mask), `prompt.id`, `query_source`, `response_length` |
| `user_prompt`, a log of `claude-code` | `prompts` | `command_source`, `delivery_mode`, `event.name`, `event.timestamp`, `prompt.id`, `prompt_length` |
| `tool_decision`, a log of `claude-code` | `prompts` | `classifier_verdict`, `decision`, `event.name`, `event.timestamp`, `permission_mode`, `prompt.id`, `source`, `tool_name` (tool mask), `tool_source` |
| `claude_code.interaction`, a span of `claude-code` | `prompts` | `duration_ms`, `gen_ai.operation.name`, `gen_ai.provider.name`, `interaction.duration_ms`, `interaction.sequence`, `parent.source`, `queued_sends`, `span.type`, `user_prompt_length` |
| `claude_code.tool.blocked_on_user`, a span of `claude-code` | `prompts` | `decision`, `duration_ms`, `gen_ai.provider.name`, `source`, `span.type` |

| it adds | to |
|---|---|
| `prompt.id` | `api_request`, `api_error`, `tool_result`, `subagent_completed`, `hook_registered`, `hook_execution_start`, `hook_execution_complete`, `plugin_loaded`, `managed_settings_resolved`, `compaction`, `mcp_server_connection`, `skill_activated`, `retention_sweep`, `feedback_survey` |
| `decision_source`, `decision_type` | `tool_result` |
| the record `claude_code.llm_request` | `requests` |
| the record `claude_code.tool`, `claude_code.tool.execution` | `tools` |
| field `span_id`, `trace_id` | every log |
| field `parent_span_id`, `span_id`, `trace_id` | every span |

### `productivity`

| record | goes with | its keys |
|---|---|---|
| `claude_code.active_time.total`, a metric of `claude-code` | `sessions`, `productivity` | `session.id`, `type` |
| `claude_code.session.count`, a metric of `claude-code` | `sessions`, `productivity` | `session.id`, `start_type` |
| `claude_code.lines_of_code.count`, a metric of `claude-code` | `sessions`, `productivity` | `model` (arn mask), `session.id`, `type` |
| `claude_code.code_edit_tool.decision`, a metric of `claude-code` | `sessions`, `productivity` | `decision`, `session.id`, `source`, `tool_name` (tool mask) |

### `detail`

| record | goes with | its keys |
|---|---|---|
| `claude_code.commit.count`, a metric of `claude-code` | `sessions`, `detail` | `session.id` |
| `hook_registered`, a log of `claude-code` | `detail` | `event.name`, `event.sequence`, `event.timestamp`, `hook_event`, `hook_source`, `hook_type`, `safe_mode` |
| `hook_execution_start`, a log of `claude-code` | `detail` | `event.name`, `event.sequence`, `event.timestamp`, `hook_event`, `hook_source`, `managed_only`, `num_hooks`, `safe_mode` |
| `hook_execution_complete`, a log of `claude-code` | `detail` | `additional_context_chars`, `event.name`, `event.sequence`, `event.timestamp`, `hook_event`, `hook_source`, `initial_user_message_chars`, `managed_only`, `num_blocking`, `num_cancelled`, `num_hooks`, `num_non_blocking_error`, `num_outputs_persisted`, `num_success`, `safe_mode`, `stdout_chars`, `system_message_chars`, `total_duration_ms` |
| `plugin_loaded`, a log of `claude-code` | `detail` | `agent_path_count`, `command_path_count`, `enabled_via`, `event.name`, `event.sequence`, `event.timestamp`, `has_hooks`, `has_mcp`, `host_owned_mcp`, `safe_mode`, `skill_path_count` |
| `managed_settings_resolved`, a log of `claude-code` | `detail` | `event.name`, `event.sequence`, `event.timestamp`, `managed_settings.helper.applied`, `managed_settings.helper.state`, `managed_settings.source_behavior`, `managed_settings.trigger` |
| `compaction`, a log of `claude-code` | `detail` | `duration_ms`, `event.name`, `event.sequence`, `event.timestamp`, `post_tokens`, `pre_tokens`, `success`, `trigger` |
| `mcp_server_connection`, a log of `claude-code` | `detail` | `duration_ms`, `event.name`, `event.sequence`, `event.timestamp`, `is_plugin`, `server_scope`, `status`, `transport_type` |
| `skill_activated`, a log of `claude-code` | `detail` | `event.name`, `event.sequence`, `event.timestamp`, `invocation_trigger`, `skill_source` |
| `retention_sweep`, a log of `claude-code` | `detail` | `artifacts_deleted`, `error_count`, `event.name`, `event.sequence`, `event.timestamp`, `files_past_cutoff`, `files_retained_fresh`, `history_entries_pruned`, `period_days`, `result`, `session_files_deleted`, `transcripts_deleted`, `transcripts_exempted_desktop`, `used_default` |
| `feedback_survey`, a log of `claude-code` | `detail` | `appearance_id`, `enabled_via_override`, `event.name`, `event.sequence`, `event.timestamp`, `event_type`, `flags`, `survey_type` |

| it adds | to |
|---|---|
| `cost_usd_micros` | `api_request` |
| `event.sequence` | `api_request`, `api_error`, `assistant_response`, `user_prompt`, `tool_decision`, `tool_result`, `subagent_completed` |
| `speed` | `api_request`, `api_error`, `claude_code.llm_request` |
| `ttft_ms` | `api_request`, `claude_code.llm_request` |
| `error_type`, `mcp_server_scope`, `tool_input_size_bytes`, `tool_result_size_bytes` | `tool_result` |
| `error_class` | `claude_code.llm_request`, `claude_code.tool.execution` |
| `bash_command_class` | `claude_code.tool` |
| `error.type` | `claude_code.tool.execution` |

### `machine`

| record | goes with | its keys |
|---|---|---|
| `system.memory.limit`, a metric of `machine` | `machine` | none |
| `system.linux.memory.available`, a metric of `machine` | `machine` | none |
| `system.memory.usage`, a metric of `machine` | `machine` | `state` |
| `system.paging.usage`, a metric of `machine` | `machine` | `device`, `state` |
| `system.cpu.load_average.1m`, a metric of `machine` | `machine` | none |
| `system.cpu.load_average.5m`, a metric of `machine` | `machine` | none |
| `system.cpu.load_average.15m`, a metric of `machine` | `machine` | none |
| `system.cpu.time`, a metric of `machine` | `machine` | `state` |
| `system.cpu.logical.count`, a metric of `machine` | `machine` | none |
| `node_memory_MemTotal_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_MemAvailable_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_SwapTotal_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_SwapFree_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_total_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_free_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_inactive_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_swap_total_bytes`, a metric of `machine` | `machine` | none |
| `node_memory_swap_used_bytes`, a metric of `machine` | `machine` | none |
| `node_load1`, a metric of `machine` | `machine` | none |
| `node_load5`, a metric of `machine` | `machine` | none |
| `node_load15`, a metric of `machine` | `machine` | none |
| `node_cpu_seconds_total`, a metric of `machine` | `machine` | `mode` |
| `hw.gpu.utilization`, a metric of `machine` | `machine` | `hw.id`, `hw.model`, `hw.type` |
| `hw.gpu.memory.usage`, a metric of `machine` | `machine` | `hw.id`, `hw.model`, `hw.type` |
| `hw.gpu.memory.limit`, a metric of `machine` | `machine` | `hw.id`, `hw.model`, `hw.type` |
| `hw.temperature`, a metric of `machine` | `machine` | `hw.id`, `hw.model`, `hw.type` |
| `hw.power`, a metric of `machine` | `machine` | `hw.id`, `hw.model`, `hw.type` |

| it adds | to |
|---|---|
| `anthropic.custom_base_url`, `anthropic.plan`, `anthropic.provider`, `app.entrypoint`, `terminal.type` | every metric of `claude-code`, every log of `claude-code`, every span of `claude-code` |
| `plugin.scope` | `plugin_loaded` |
| `managed_settings.sources` | `managed_settings_resolved` |
| `surface` | `session` |
| resource `host.arch`, `os.type`, `os.version`, `wsl.version` | `claude-code` |

### `names`

No records of its own.

| it adds | to |
|---|---|
| `agent.name` | `claude_code.cost.usage`, `claude_code.token.usage`, `api_request`, `api_error` |
| `mcp_server_name`, `mcp_tool_name` | `claude_code.cost.usage`, `claude_code.token.usage`, `api_request` |
| `skill_name` | `claude_code.cost.usage`, `claude_code.token.usage`, `api_request`, `skill_activated` |
| `language` | `claude_code.code_edit_tool.decision` |
| `tool_name` whole | `claude_code.code_edit_tool.decision`, `tool_decision`, `tool_result`, `claude_code.tool` |
| `agent_type` | `subagent_completed`, `agent` |
| `marketplace.name`, `plugin.name`, `plugin_id_hash` | `plugin_loaded` |
| `gen_ai.tool.name`, `tool_name_safe` whole | `claude_code.tool` |

## Outside the groups

With any record a remote is sent, these go as they are:

| it sends | on |
|---|---|
| resource `service.name`, `service.version` | `claude-code` |
| resource `service.name`, `service.version` | `skyggn` |
| resource `service.name` | `machine` |
| field `dropped_attributes_count` | every scope |
| field `timestamp`, `observed_timestamp`, `severity_number`, `severity_text`, `flags`, `dropped_attributes_count`, `body` | every log |
| field `start_time`, `end_time`, `kind`, `status_code`, `flags`, `dropped_attributes_count`, `dropped_events_count`, `dropped_links_count` | every span |
| field `time`, `start_time`, `unit`, `value`, `flags` | every metric |

No list sends these:

| it never sends | on |
|---|---|
| field `dropped_attributes_count`, `entity_refs`, `schema_url` | every resource |
| field `attributes`, `name`, `schema_url`, `version` | every scope |
| field `event_name` | every log |
| field `links`, `trace_state` | every span |
| field `description`, `exemplars`, `metadata` | every metric |

Each resource is rebuilt from its attributes alone, so a sender's entity refs (a type and ids beside the attributes) and its count of dropped attributes stay behind.

## What any group shows besides

- Any group with records shows when you worked: each record has its time.
- With `requests`, each request's time and duration go, so the gap between one request's end and the next one's start shows how long each tool call, its permission wait and an answer to a question took.
- The session id, in `sessions`, is Claude Code's own id for the session.
- A label (`label <name>`, sent as `service.instance.id`), or the sender's name and version (`service.name`, `service.version`), makes the records a person's on a remote that others share.
- On the remote's copy, a running total's point below 1,048,576 is rounded to the nearest 2^-30, so it moves by 2^-31 at most, and points added in any order give one sum while it stays below 8,388,608.
- The remote's copy says which groups it holds: skyggn sets `skyggn.share`, the groups in the contract's order joined by commas, on every resource it sends, and never in the local stores. The overview's **Groups sent** reads it.

## What each panel needs

A panel needs a group to draw when it reads that group's records, filters on its keys or splits its rows by them; it shows more with a group whose keys fill a column, a link or a name. In Grafana, each panel and picker that reads a store ends its description with the groups it needs to draw, then those it shows more with.

| dashboard | panels and pickers | need to draw | more with |
|---|---|---|---|
| skyggn-overview | $machine; All tokens; Tokens by type | usage | none |
| skyggn-overview | $session; Sessions stat | sessions | none |
| skyggn-overview | Agents stat; Workflow runs stat; Workflows; Workflow runs table; Background tasks | agents | none |
| skyggn-overview | Failed agents | agents | sessions |
| skyggn-overview | Cost at API prices; Cost by model | requests | none |
| skyggn-overview | Agents at work; Agent tokens | sessions and agents | none |
| skyggn-overview | Memory; Load; GPU; GPU heat and power | machine | none |
| skyggn-overview | Sessions table | sessions | usage, requests and agents |
| skyggn-overview | Agent types | agents | names |
| skyggn-overview | Agents table | agents | requests and names |
| skyggn-overview | Tools | tools | names |
| skyggn-overview | Failures | any of requests or agents | none |
| skyggn-overview | Groups sent | any group | none |
| skyggn-session | $machine; All tokens | usage | none |
| skyggn-session | $session; Project; Started | sessions | none |
| skyggn-session | Agents stat; Failed agents; Workflow runs; Background tasks | sessions and agents | none |
| skyggn-session | Cost at API prices | sessions and requests | none |
| skyggn-session | Agents over time | sessions and agents | requests |
| skyggn-session | Agents table | sessions and agents | requests and names |
| skyggn-session | Cost by agent | sessions, requests and agents | none |
| skyggn-session | Requests | sessions and requests | agents, prompts and names |
| skyggn-session | Tool results | sessions and tools | requests, agents, prompts and names |
| skyggn-session | Failures | sessions and any of requests or agents | none |
| skyggn-session | Asked you | sessions and prompts | none |
| skyggn-usage | $machine; All tokens; Cache reads; Cache writes; Tokens by kind; Token share; Cache writes by who; Writes by session | usage | none |
| skyggn-usage | $session | sessions | none |
| skyggn-usage | Cost at API prices; Big writes; Per M tokens; Per M output; Read per written; Written: 5 min, 1 h; Spend so far; Spend an hour; Cost by model; Cost by source; Model and effort | requests | none |
| skyggn-usage | In the figures | requests | sessions |
| skyggn-usage | Avoidable spend | requests | agents |
| skyggn-usage | Big cache writes | requests | sessions and agents |
| skyggn-usage | Workflows | agents | none |
| skyggn-usage | Workflow runs; Agents | agents | requests |
| skyggn-usage | Main context | sessions and requests | none |
