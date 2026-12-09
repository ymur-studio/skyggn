// Package queries holds the panels' query texts that other code reads: those that more than one of
// skyggn's dashboards asks, and those of the usage dashboard that the usage command reads by panel
// id from usage.json. It imports no SDK, so any Go program of the module can read them.
package queries

// CostAtAPIPrices is each api_request record's cost_usd, summed over the range (LogQL): Cost at API
// prices on the overview and the usage dashboard.
const CostAtAPIPrices = `sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}` +
	` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | keep cost_usd` +
	` | unwrap cost_usd | __error__="" [$__range]))`

// AllTokens is the token counter's tokens of every kind over the range (PromQL): All tokens on the
// overview and the usage dashboard.
const AllTokens = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored))`

// NoSkyggnRecords is 1 when the range holds none of skyggn's records of the sessions picked, and
// nothing when it holds any (LogQL). A table of skyggn's records asks it beside its own query, so an
// empty table can say why.
const NoSkyggnRecords = `absent_over_time({service_name="skyggn", service_instance_id=~"$machine"}` +
	` | session_id=~"$session" | session_id!~"$sample" [$__range])`

// AgentCost is the cost_usd of each agent's api_request records, for the agents skyggn has a record
// of (LogQL): the Agents tables of the overview and the usage dashboard.
const AgentCost = `sum by (agent_id) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}` +
	` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | agent_id!=""` +
	` | unwrap cost_usd | __error__="" [$__range]))` +
	` and on(agent_id) sum by (agent_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}` +
	` | event_name="agent" | session_id=~"$session" | session_id!~"$sample" [$__range]))`

// WorkflowRecords is skyggn's workflow records of the sessions picked, each run named by its
// workflow_name or, where none was sent, its id's first eight (LogQL): the Workflow runs tables of the
// overview and the usage dashboard.
const WorkflowRecords = "{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"workflow\"" +
	" | session_id=~\"$session\" | session_id!~\"$sample\"" +
	" | label_format workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`"

// The usage command (scripts/lib/grafana-usage.mjs) reads these panels of usage.json by id, and their
// targets by refId, and asks each target's text over the whole range it reports on.
const (
	// TokensByKindPanel is Tokens by kind: its targets A to D are the four texts below them.
	TokensByKindPanel = 3
	// ModelAndEffortPanel is Model and effort: its target A is SpendByWho.
	ModelAndEffortPanel = 21
	// WrittenPanel is Written: 5 min, 1 h: its targets A, B and C are Written5m, Written1h and
	// WrittenNoSplit.
	WrittenPanel = 9
)

// The token counter's tokens of one kind in each interval (PromQL): cache reads, cache writes,
// output and input.
const (
	CacheReadTokens  = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheRead", session_id!~"$sample"}[$__interval] anchored))`
	CacheWriteTokens = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__interval] anchored))`
	OutputTokens     = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="output", session_id!~"$sample"}[$__interval] anchored))`
	InputTokens      = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="input", session_id!~"$sample"}[$__interval] anchored))`
)

// SpendByWho is the api_request records' cost_usd over the range by model, effort and who asked: the
// main conversation, a subagent, or other (LogQL).
const SpendByWho = "sum by (model, effort, who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
	" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\"" +
	" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`" +
	" | keep model, effort, who, cost_usd | unwrap cost_usd | __error__=\"\" [$__range]))"

// The api_request records' cache writes in each interval by who asked, kept five minutes, kept an
// hour, or in a record that does not say (LogQL).
const (
	Written5m = "sum by (who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
		" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\"" +
		" | cache_creation_5m_tokens!=\"\" | cache_creation_5m_tokens!=\"0\"" +
		" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`" +
		" | keep who, cache_creation_5m_tokens | unwrap cache_creation_5m_tokens" +
		" | __error__=\"\" [$__interval]))"
	Written1h = "sum by (who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
		" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\"" +
		" | cache_creation_1h_tokens!=\"\" | cache_creation_1h_tokens!=\"0\"" +
		" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`" +
		" | keep who, cache_creation_1h_tokens | unwrap cache_creation_1h_tokens" +
		" | __error__=\"\" [$__interval]))"
	WrittenNoSplit = "sum by (who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
		" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\"" +
		" | cache_creation_5m_tokens=\"\" | cache_creation_1h_tokens=\"\"" +
		" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`" +
		" | keep who, cache_creation_tokens | unwrap cache_creation_tokens | __error__=\"\" [$__interval]))"
)
