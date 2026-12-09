# What leaves this machine

<!-- Written by `node scripts/what-leaves.mjs` from `grafana/contract/records.v1.json`, the model of what a list sends in `scripts/lib/grafana-model.mjs` and the panels' needs in `scripts/lib/what-leaves.mjs`; `scripts/specs/what-leaves.spec.mjs` holds this page equal to them. Do not edit it by hand. -->

The local stack keeps what it is sent on this machine. A copy goes to a remote when one is set with `start --to`, and it carries only what the groups you pick carry (`scripts/specs/grafana-groups.spec.mjs`: "every one of the 1,024 lists").

## Three principles

1. **Nothing leaves until you pick.** A remote with no groups chosen runs the collector of a stack with no remote, so nothing goes to it (`scripts/specs/grafana.spec.mjs`: "a remote with no list runs the local template"; the Alloy check's none run). Every key a group carries is read by a shipped panel, a picker or the usage report, or has its reason in the contract (`scripts/specs/grafana-dashboards.spec.mjs`: "every key a group carries is read by a panel, a picker or the usage report, or has its reason").
2. **You are asked once, and an unattended start keeps your choice.** A first `start --to` on a terminal asks which groups to send; `--yes` without `--share` keeps the groups saved, or saves none (`scripts/specs/grafana.spec.mjs`: "a first start --to asks which groups", "an unattended start never changes what goes").
3. **Identity and words never go.** The account, email, organization and install keys, prompt text, project names, commands and tool details are in no group (`scripts/specs/grafana-groups.spec.mjs`: "every one of the 1,024 lists", "agent ids need agents and the conversation id sessions too; the API's ids, words and identity never"; the Alloy check, which sends a marked word and a prompt's text with every group on and looks for them at the remote).

## The groups

`share` alone shows the list, `share <groups>` sets it, `share none` sends nothing (`scripts/specs/grafana.spec.mjs`: "share shows the list and what goes").

Usage needs sessions: its totals add up per session. Productivity needs sessions: its totals add up per session. Names alone sends nothing: it adds the real names to what other groups send (`scripts/specs/grafana-groups.spec.mjs`: "a masked name goes masked unless names is on; needs and names alone are refused").

A record goes when its group, and every group it needs, is on; a key on it goes when its own place lets it, and a key placed with its record goes with it (`scripts/specs/grafana-groups.spec.mjs`: "a record goes only with its group; a key only when its place lets it"). Every span needs `prompts`, and without `prompts` a log's trace and span ids are cleared (`scripts/specs/grafana-contract.spec.mjs`: "every span needs prompts, and no trace or span id goes without prompts"; `scripts/specs/grafana-groups.spec.mjs`: "without prompts every log's trace id and span id are cleared").

What each group sends is this version's: a newer skyggn can add a record or a key to a group you picked.

A panel needs a group to draw when it reads that group's records, filters on its keys or splits its rows by them; it shows more with a group whose keys fill a column, a link or a name. Each group's line is the contract's own.

| group | what it is | panels and pickers that need it to draw | panels that show more with it |
|---|---|---|---|
| `usage` | running totals of tokens and cost by model, effort and what asked for them, so how much went to agents | skyggn-overview/$machine; skyggn-overview/All tokens; skyggn-overview/Tokens by type; skyggn-session/$machine; skyggn-session/All tokens; skyggn-usage/$machine; skyggn-usage/All tokens; skyggn-usage/Cache reads; skyggn-usage/Cache writes; skyggn-usage/Tokens by kind; skyggn-usage/Token share; skyggn-usage/Cache writes by who; skyggn-usage/Writes by session | skyggn-overview/Sessions table |
| `sessions` | each session's id, start and skyggn's version, and a point a minute while it is at work: spend per session, the session picker, and the join back to this machine's transcripts | skyggn-overview/$session; skyggn-overview/Sessions stat; skyggn-overview/Agents at work; skyggn-overview/Agent tokens; skyggn-overview/Sessions table; skyggn-session/$session; skyggn-session/Project; skyggn-session/Started; skyggn-session/Agents stat; skyggn-session/Failed agents; skyggn-session/Cost at API prices; skyggn-session/Agents over time; skyggn-session/Agents table; skyggn-session/Workflow runs; skyggn-session/Cost by agent; skyggn-session/Background tasks; skyggn-session/Requests; skyggn-session/Tool results; skyggn-session/Failures; skyggn-session/Asked you; skyggn-usage/$session; skyggn-usage/Main context | skyggn-overview/Failed agents; skyggn-usage/In the figures; skyggn-usage/Big cache writes |
| `requests` | each model request: its cost (the dashboards' cost), tokens, model, effort, time, errors and retries, and what asked for it: the main thread, a subagent or a built-in agent's type | skyggn-overview/Cost at API prices; skyggn-overview/Cost by model; skyggn-overview/Failures; skyggn-session/Cost at API prices; skyggn-session/Cost by agent; skyggn-session/Requests; skyggn-session/Failures; skyggn-usage/Cost at API prices; skyggn-usage/In the figures; skyggn-usage/Big writes; skyggn-usage/Per M tokens; skyggn-usage/Per M output; skyggn-usage/Read per written; skyggn-usage/Written: 5 min, 1 h; skyggn-usage/Spend so far; skyggn-usage/Spend an hour; skyggn-usage/Cost by model; skyggn-usage/Cost by source; skyggn-usage/Avoidable spend; skyggn-usage/Model and effort; skyggn-usage/Big cache writes; skyggn-usage/Main context | skyggn-overview/Sessions table; skyggn-overview/Agents table; skyggn-session/Agents over time; skyggn-session/Agents table; skyggn-session/Tool results; skyggn-usage/Workflow runs; skyggn-usage/Agents |
| `agents` | skyggn's agents, workflows and tasks, Claude Code's subagents as they end, and which agent each request, tool call and event came from | skyggn-overview/Agents stat; skyggn-overview/Workflow runs stat; skyggn-overview/Failed agents; skyggn-overview/Agents at work; skyggn-overview/Agent tokens; skyggn-overview/Workflows; skyggn-overview/Agent types; skyggn-overview/Agents table; skyggn-overview/Workflow runs table; skyggn-overview/Background tasks; skyggn-overview/Failures; skyggn-session/Agents stat; skyggn-session/Failed agents; skyggn-session/Agents over time; skyggn-session/Agents table; skyggn-session/Workflow runs; skyggn-session/Cost by agent; skyggn-session/Background tasks; skyggn-session/Failures; skyggn-usage/Workflows; skyggn-usage/Workflow runs; skyggn-usage/Agents | skyggn-overview/Sessions table; skyggn-session/Requests; skyggn-session/Tool results; skyggn-usage/Avoidable spend; skyggn-usage/Big cache writes |
| `tools` | each tool call: which tool (others shown as mcp or other), success, time | skyggn-overview/Tools; skyggn-session/Tool results | none |
| `prompts` | when you typed and how much, each reply's length, model and what asked for it, each permission answer and mode, the results of the tools that ask you, and the trace of each prompt; never the text | skyggn-session/Asked you | skyggn-session/Requests; skyggn-session/Tool results |
| `productivity` | active time, lines of code and the model that wrote them, edits accepted or rejected by tool, and sessions started | no shipped panel | none |
| `detail` | Claude Code's own events (hooks, plugins, MCP servers, skills, settings, compaction, cleanup, the survey) and commits; on other records error and shell command kinds, sizes, speeds, event order, exact cost | no shipped panel | none |
| `machine` | the machine: memory, CPU, GPU, OS, terminal, plan, how Claude Code was started and reaches the API, and where plugins and managed settings come from | skyggn-overview/Memory; skyggn-overview/Load; skyggn-overview/GPU; skyggn-overview/GPU heat and power | none |
| `names` | adds the real names to what other groups send: each tool's own name, MCP servers and tools, skills, plugins and their marketplaces, agent types, languages | no shipped panel | skyggn-overview/Agent types; skyggn-overview/Agents table; skyggn-overview/Tools; skyggn-session/Agents table; skyggn-session/Requests; skyggn-session/Tool results |

## What each group sends

Every key is here, read off the model of what a list sends (`scripts/specs/what-leaves.spec.mjs`: "every record and key the model sends"). A record goes with the groups beside it, the least list that sends it. A key marked (tool mask) goes as a built-in tool's own name, and any other tool as mcp or other, unless `names` is on; marked (arn mask), a model named by a cloud provider's resource name (a value that begins `arn:`) goes as what follows its last slash, so the account number before it does not go; the local stores keep it whole (`scripts/specs/grafana-groups.spec.mjs`: "a model's cloud resource name goes as what follows its last slash, in every list that carries its record, masked before its keep"). What a group adds goes on records of the groups named, while they are on.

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

With any record a remote is sent, these go as they are (`scripts/specs/what-leaves.spec.mjs`: "every record and key the model sends"; `scripts/specs/grafana-groups.spec.mjs`: "a resource keeps its service's keys for the list: always keys always, machine keys with machine alone", "a field the contract lets through, no other"):

| it sends | on |
|---|---|
| resource `service.name`, `service.version` | `claude-code` |
| resource `service.name`, `service.version` | `skyggn` |
| resource `service.name` | `machine` |
| field `dropped_attributes_count` | every scope |
| field `timestamp`, `observed_timestamp`, `severity_number`, `severity_text`, `flags`, `dropped_attributes_count`, `body` | every log |
| field `start_time`, `end_time`, `kind`, `status_code`, `flags`, `dropped_attributes_count`, `dropped_events_count`, `dropped_links_count` | every span |
| field `time`, `start_time`, `unit`, `value`, `flags` | every metric |

No list sends these (`scripts/specs/what-leaves.spec.mjs`: "every record and key the model sends"; `scripts/specs/grafana-groups.spec.mjs`: "a field the contract lets through, no other", "every list renders the identity step, the exemplar and link filter and the family's rename"). A resource's entity refs (a type and ids a sender may add beside its attributes) have no path in the collector's statements. So each resource is rebuilt from its attributes alone, which leaves them behind, and the count of attributes the sender dropped with them (`scripts/specs/grafana-groups.spec.mjs`: "every list rebuilds each resource from its attributes right after the identity filter").

| it never sends | on |
|---|---|
| field `dropped_attributes_count`, `entity_refs`, `schema_url` | every resource |
| field `attributes`, `name`, `schema_url`, `version` | every scope |
| field `event_name` | every log |
| field `links`, `trace_state` | every span |
| field `description`, `exemplars`, `metadata` | every metric |

## What any group shows besides

- Any group with records shows when you worked: each record has its time.
- With `requests`, each request's time and duration go, so the gap between one request's end and the next one's start shows how long each tool call, its permission wait and an answer to a question took.
- The session id, in `sessions`, is Claude Code's own: whether Claude Code also sends it to Anthropic's API was not checked.
- A label (`label <name>`, sent as `service.instance.id`), or the sender's name and version (`service.name`, `service.version`), makes the records a person's on a remote that others share.
- On the remote's copy, a running total's point below 1,048,576 is rounded to the nearest 2^-30, so it moves by 2^-31 at most. Points added in any order then give one sum, and by that arithmetic the remote reads no false reset, though no remote has been watched holding it over a day (`scripts/specs/grafana-groups.spec.mjs`: "the counter grid stands once in every list", "the counter grid's arithmetic").
- The remote's copy says which groups it holds: `skyggn.share`, the groups in the contract's order joined by commas, set on every resource sent and never in the local stores (`scripts/specs/grafana-groups.spec.mjs`: "a field the contract lets through, no other; an unknown statement fails the list; the wiring; the mark"; the Alloy check, which asks the local stores for it). That Grafana Cloud keeps such a key on `target_info` and as log metadata is from its docs; the overview's **Groups sent** reads it there.

## What each panel needs

Each panel and picker that reads a store ends its description with the groups it needs to draw, then those it shows more with (`scripts/specs/grafana-dashboards.spec.mjs`: "every panel and picker that reads a store ends its description with the groups it needs").

| panel or picker | needs to draw | more with |
|---|---|---|
| skyggn-overview/$machine | usage | none |
| skyggn-overview/$session | sessions | none |
| skyggn-overview/Sessions stat | sessions | none |
| skyggn-overview/Agents stat | agents | none |
| skyggn-overview/Workflow runs stat | agents | none |
| skyggn-overview/Failed agents | agents | sessions |
| skyggn-overview/Cost at API prices | requests | none |
| skyggn-overview/All tokens | usage | none |
| skyggn-overview/Agents at work | sessions and agents | none |
| skyggn-overview/Agent tokens | sessions and agents | none |
| skyggn-overview/Tokens by type | usage | none |
| skyggn-overview/Cost by model | requests | none |
| skyggn-overview/Memory | machine | none |
| skyggn-overview/Load | machine | none |
| skyggn-overview/GPU | machine | none |
| skyggn-overview/GPU heat and power | machine | none |
| skyggn-overview/Sessions table | sessions | usage, requests and agents |
| skyggn-overview/Workflows | agents | none |
| skyggn-overview/Agent types | agents | names |
| skyggn-overview/Agents table | agents | requests and names |
| skyggn-overview/Workflow runs table | agents | none |
| skyggn-overview/Background tasks | agents | none |
| skyggn-overview/Tools | tools | names |
| skyggn-overview/Failures | any of requests or agents | none |
| skyggn-overview/Groups sent | any group | none |
| skyggn-session/$machine | usage | none |
| skyggn-session/$session | sessions | none |
| skyggn-session/Project | sessions | none |
| skyggn-session/Started | sessions | none |
| skyggn-session/Agents stat | sessions and agents | none |
| skyggn-session/Failed agents | sessions and agents | none |
| skyggn-session/Cost at API prices | sessions and requests | none |
| skyggn-session/All tokens | usage | none |
| skyggn-session/Agents over time | sessions and agents | requests |
| skyggn-session/Agents table | sessions and agents | requests and names |
| skyggn-session/Workflow runs | sessions and agents | none |
| skyggn-session/Cost by agent | sessions, requests and agents | none |
| skyggn-session/Background tasks | sessions and agents | none |
| skyggn-session/Requests | sessions and requests | agents, prompts and names |
| skyggn-session/Tool results | sessions and tools | requests, agents, prompts and names |
| skyggn-session/Failures | sessions and any of requests or agents | none |
| skyggn-session/Asked you | sessions and prompts | none |
| skyggn-usage/$machine | usage | none |
| skyggn-usage/$session | sessions | none |
| skyggn-usage/Cost at API prices | requests | none |
| skyggn-usage/All tokens | usage | none |
| skyggn-usage/Cache reads | usage | none |
| skyggn-usage/Cache writes | usage | none |
| skyggn-usage/In the figures | requests | sessions |
| skyggn-usage/Big writes | requests | none |
| skyggn-usage/Per M tokens | requests | none |
| skyggn-usage/Per M output | requests | none |
| skyggn-usage/Read per written | requests | none |
| skyggn-usage/Tokens by kind | usage | none |
| skyggn-usage/Token share | usage | none |
| skyggn-usage/Cache writes by who | usage | none |
| skyggn-usage/Writes by session | usage | none |
| skyggn-usage/Written: 5 min, 1 h | requests | none |
| skyggn-usage/Spend so far | requests | none |
| skyggn-usage/Spend an hour | requests | none |
| skyggn-usage/Cost by model | requests | none |
| skyggn-usage/Cost by source | requests | none |
| skyggn-usage/Avoidable spend | requests | agents |
| skyggn-usage/Model and effort | requests | none |
| skyggn-usage/Big cache writes | requests | sessions and agents |
| skyggn-usage/Workflows | agents | none |
| skyggn-usage/Workflow runs | agents | requests |
| skyggn-usage/Agents | agents | requests |
| skyggn-usage/Main context | sessions and requests | none |
