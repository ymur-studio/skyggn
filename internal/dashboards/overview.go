package dashboards

import (
	"slices"

	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/common"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/stat"
	"github.com/grafana/grafana-foundation-sdk/go/table"
	"github.com/grafana/grafana-foundation-sdk/go/timeseries"
	"github.com/grafana/grafana-foundation-sdk/go/units"

	"github.com/ymur-studio/skyggn/internal/queries"
)

// overview is the sessions picked: their counts, cost and tokens, the agents at work, the
// machine's own figures, and tables of sessions, workflows, agents, tasks, tools and failures.
func overview() *dashboardv2.DashboardBuilder {
	d := skyggnDashboard("skyggn overview").
		Links([]cog.Builder[dashboardv2.DashboardLink]{
			pickersLink("Session", "skyggn-session"),
			boardLink("Usage", "skyggn-usage"),
			startLink(),
		}).
		DatasourceVariable(metricsPicker()).
		DatasourceVariable(logsPicker()).
		DatasourceVariable(tracesPicker()).
		QueryVariable(machinePicker()).
		QueryVariable(sessionsPicker()).
		CustomVariable(samplePicker())
	return place(d,
		at(1, 0, 0, 4, 4, sessionsCount()),
		at(2, 4, 0, 4, 4, agentsCount()),
		at(3, 8, 0, 4, 4, workflowRunsCount()),
		at(4, 12, 0, 4, 4, failedAgentsCount()),
		at(6, 16, 0, 4, 4, costAtAPIPrices()),
		at(5, 20, 0, 4, 4, allTokens()),
		at(17, 0, 4, 12, 8, agentsAtWork()),
		at(18, 12, 4, 12, 8, agentTokens()),
		at(7, 0, 12, 12, 8, tokensByType()),
		at(8, 12, 12, 12, 8, costByModel()),
		at(19, 0, 20, 6, 8, memory()),
		at(20, 6, 20, 6, 8, load()),
		at(21, 12, 20, 6, 8, gpu()),
		at(22, 18, 20, 6, 8, gpuHeatAndPower()),
		at(9, 0, 28, 24, 6, sessionsTable()),
		at(15, 0, 34, 12, 6, workflowsTable()),
		at(16, 12, 34, 12, 6, agentTypesTable()),
		at(10, 0, 40, 24, 15, agentsTable()),
		at(11, 0, 55, 24, 5, workflowRunsTable()),
		at(12, 0, 60, 12, 7, backgroundTasksTable()),
		at(13, 12, 60, 12, 7, toolsTable()),
		at(14, 0, 67, 24, 7, failuresTable()),
		at(23, 0, 74, 24, 6, groupsSentTable()))
}

// --- the figures ---

// countStat is a figure over the range in the short unit (a count, or All tokens), with noValue
// where there is none.
func countStat(noValue string) *stat.VisualizationV2Builder {
	return statViz().
		Unit(units.Short).
		NoValue(noValue)
}

func sessionsCount() *dashboardv2.PanelBuilder {
	return panel("Sessions",
		"Sessions with any of skyggn's records or Claude Code's records in the range, by session_id. Needs: sessions.",
		data(query("A", lokiInstant(`count(sum by (session_id) (count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | session_id=~"$session" | session_id!~"$sample" [$__range])))`))),
		countStat("0"))
}

func agentsCount() *dashboardv2.PanelBuilder {
	return panel("Agents",
		"Agents with any of skyggn's agent records or api_request records in the range, by agent_id. Needs: agents.",
		data(query("A", lokiInstant(`count(sum by (agent_id) (count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | event_name=~"agent|api_request" | session_id=~"$session" | agent_id!=""`+
			` | session_id!~"$sample" [$__range])))`))),
		countStat("0"))
}

func workflowRunsCount() *dashboardv2.PanelBuilder {
	return panel("Workflow runs",
		"Workflow runs with any of skyggn's workflow records or api_request records in the range, by workflow_run_id. Needs: agents.",
		data(query("A", lokiInstant(`count(sum by (workflow_run_id) (count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | event_name=~"workflow|api_request" | session_id=~"$session" | workflow_run_id!=""`+
			` | session_id!~"$sample" [$__range])))`))),
		countStat("0"))
}

func failedAgentsCount() *dashboardv2.PanelBuilder {
	return panel("Failed agents",
		"Agents whose newest of skyggn's agent records in the range says failed. Needs: agents. More with sessions.",
		data(query("A", lokiInstant(`count(max by (agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | event_name="agent" | session_id=~"$session" | state="failed" | session_id!~"$sample"`+
			` | unwrap observed_timestamp`+
			` | __error__="" [$__range])) >= max by (agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | event_name="agent" | session_id=~"$session" | session_id!~"$sample"`+
			` | unwrap observed_timestamp | __error__="" [$__range])))`+
			` or (0 * count(sum by (session_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | session_id=~"$session" | session_id!~"$sample" [$__range]))))`))),
		countStat("No skyggn records"))
}

// costAtAPIPrices is on the overview and the usage dashboard alike.
func costAtAPIPrices() *dashboardv2.PanelBuilder {
	return panel("Cost at API prices",
		"Each api_request record's cost_usd, summed. Cost is Claude Code's estimate at API prices, not what a plan bills. Needs: requests.",
		data(query("A", lokiInstant(queries.CostAtAPIPrices))),
		statViz().
			Unit(units.Dollars).
			Decimals(2).
			NoValue("No engine export"))
}

// allTokens is on the overview and the usage dashboard alike.
func allTokens() *dashboardv2.PanelBuilder {
	return panel("All tokens",
		"Tokens of the four kinds (input, output, cache reads, cache writes), from the token counter over the range. Needs: usage.",
		data(query("A", promInstant(queries.AllTokens))),
		countStat("No engine export"))
}

// --- over time ---

func agentsAtWork() *dashboardv2.PanelBuilder {
	return panel("Agents at work",
		"Agents not yet over in each interval, by project, from skyggn's agent records of the sessions picked; a session with no project shows as its id's first eight. Needs: sessions and agents.",
		everyMinute(query("A", lokiRange("count by (project) (sum by (project, session_id, agent_id) (count_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}` [30m]))"+
			" unless sum by (project, session_id, agent_id) (count_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}`"+
			" | state=~\"done|failed|stopped\" [30m] offset $__interval)))").
			LegendFormat("{{project}}"))),
		stackedBars().
			Unit(units.NoUnit).
			Decimals(0).
			NoValue("No skyggn records"))
}

func agentTokens() *dashboardv2.PanelBuilder {
	return panel("Agent tokens",
		"Tokens the agents used in each interval, as the pane counts, by project, from skyggn's agent records of the sessions picked; a session with no project shows as its id's first eight. Needs: sessions and agents.",
		everyMinute(query("A", lokiRange("sum by (project) ((last_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}`"+
			" | unwrap tokens"+
			" | __error__=\"\" [$__interval]) by (project, session_id, agent_id) - last_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}`"+
			" | unwrap tokens | __error__=\"\" [24h] offset $__interval) by (project, session_id, agent_id))"+
			" or last_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
			" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}`"+
			" | unwrap tokens | __error__=\"\" [$__interval]) by (project, session_id, agent_id))").
			LegendFormat("{{project}}"))),
		stackedBars().
			Unit(units.Short).
			NoValue("No skyggn records"))
}

func tokensByType() *dashboardv2.PanelBuilder {
	return panel("Tokens by type",
		"Tokens in each interval by its type (input, output, cacheRead, cacheCreation), from the token counter. Needs: usage.",
		everyMinute(query("A", promRange(`sum by (type) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__interval] anchored))`).
			LegendFormat("{{type}}"))),
		stackedBars().
			Unit(units.Short).
			NoValue("No engine export"))
}

func costByModel() *dashboardv2.PanelBuilder {
	return panel("Cost by model",
		"Each api_request record's cost_usd in each interval, by model: Claude Code's estimate at API prices. Needs: requests.",
		everyMinute(query("A", lokiRange(`sum by (model) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep model, cost_usd | unwrap cost_usd | __error__="" [$__interval]))`).
			LegendFormat("{{model}}"))),
		stackedBars().
			Unit(units.Dollars).
			NoValue("No engine export"))
}

// machineLines is the machine's own figures as lines; a gap of up to 90 s between points is drawn
// joined.
func machineLines(noValue string) *timeseries.VisualizationV2Builder {
	return timeseries.NewVisualizationV2Builder().
		Legend(shownLegend()).
		Tooltip(common.NewVizTooltipOptionsBuilder().
			Mode(common.TooltipDisplayModeMulti).
			Sort(common.SortOrderNone)).
		DrawStyle(common.GraphDrawStyleLine).
		FillOpacity(10).
		LineWidth(1).
		ShowPoints(common.VisibilityModeNever).
		AxisSoftMin(0).
		SpanNulls(common.BoolOrFloat64{Float64: new(90000.0)}).
		InsertNulls(common.BoolOrFloat64{Bool: new(false)}).
		ColorScheme(paletteColors()).
		NoValue(noValue)
}

// every30s asks the machine's own figures every 30 s.
func every30s(queries ...cog.Builder[dashboardv2.PanelQueryKind]) *dashboardv2.QueryGroupBuilder {
	return everyInterval("30s", queries...)
}

// onRightAxis draws the matched series against an axis of their own on the right, in unitName.
func onRightAxis(unitName string) []dashboardv2.DynamicConfigValue {
	return []dashboardv2.DynamicConfigValue{
		unit(unitName),
		{Id: "custom.axisPlacement", Value: common.AxisPlacementRight},
	}
}

// The machine's own panels read the machine picked: a remote has a forwarding machine's figures under
// its label as instance, and a series with no instance (every machine series in the local stores)
// matches All alone. Each figure is kept apart by instance, so at All each label draws its own lines,
// the label at the end of each line's name. Machines with no label send one series alike, so at a
// remote their points land on one line.
func memory() *dashboardv2.PanelBuilder {
	return panel("Memory",
		"The machine's own figures, of the machine picked (at All, each label its own lines): memory used (as free says), available, swap used. Natively on a Mac, available is free plus inactive; swap with Alloy. Off with start --machine off. Needs: machine.",
		every30s(
			// Linux's plain collector, Linux's Alloy, then a Mac's: the plain collector's memory by state, and Alloy's
			query("A", promRange(`(sum by (instance) (last_over_time(system_memory_limit_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(system_linux_memory_available_bytes{instance=~"$machine", job="machine"}[1m])))`+
				` or (sum by (instance) (last_over_time(node_memory_MemTotal_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_MemAvailable_bytes{instance=~"$machine", job="machine"}[1m])))`+
				` or (sum by (instance) (last_over_time(system_memory_limit_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(system_memory_usage_bytes{instance=~"$machine", job="machine", state=~"free|inactive"}[1m])))`+
				` or (sum by (instance) (last_over_time(node_memory_total_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_free_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_inactive_bytes{instance=~"$machine", job="machine"}[1m])))`).
				LegendFormat("used {{instance}}")),
			query("B", promRange(`sum by (instance) (last_over_time(system_linux_memory_available_bytes{instance=~"$machine", job="machine"}[1m]))`+
				` or sum by (instance) (last_over_time(node_memory_MemAvailable_bytes{instance=~"$machine", job="machine"}[1m]))`+
				` or sum by (instance) (last_over_time(system_memory_usage_bytes{instance=~"$machine", job="machine", state=~"free|inactive"}[1m]))`+
				` or (sum by (instance) (last_over_time(node_memory_free_bytes{instance=~"$machine", job="machine"}[1m])) + sum by (instance) (last_over_time(node_memory_inactive_bytes{instance=~"$machine", job="machine"}[1m])))`).
				LegendFormat("available {{instance}}")),
			// a Mac's plain collector sends no swap figure: a Mac's swap line is Alloy's alone
			query("C", promRange(`sum by (instance) (last_over_time(system_paging_usage_bytes{instance=~"$machine", job="machine", state="used"}[1m]))`+
				` or (sum by (instance) (last_over_time(node_memory_SwapTotal_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_SwapFree_bytes{instance=~"$machine", job="machine"}[1m])))`+
				` or sum by (instance) (last_over_time(node_memory_swap_used_bytes{instance=~"$machine", job="machine"}[1m]))`).
				LegendFormat("swap used {{instance}}")),
		),
		machineLines("No machine figures").
			Unit(units.BytesIEC))
}

func load() *dashboardv2.PanelBuilder {
	return panel("Load",
		"The machine's own figures every 30 s, of the machine picked (at All, each label its own lines): the load averages, as uptime says them. Off with start --machine off. Needs: machine.",
		every30s(
			query("A", promRange(`max by (instance) (last_over_time(system_cpu_load_average_1m{instance=~"$machine", job="machine"}[1m]))`+
				` or max by (instance) (last_over_time(node_load1{instance=~"$machine", job="machine"}[1m]))`).
				LegendFormat("1 min {{instance}}")),
			query("B", promRange(`max by (instance) (last_over_time(system_cpu_load_average_5m{instance=~"$machine", job="machine"}[1m]))`+
				` or max by (instance) (last_over_time(node_load5{instance=~"$machine", job="machine"}[1m]))`).
				LegendFormat("5 min {{instance}}")),
			query("C", promRange(`max by (instance) (last_over_time(system_cpu_load_average_15m{instance=~"$machine", job="machine"}[1m]))`+
				` or max by (instance) (last_over_time(node_load15{instance=~"$machine", job="machine"}[1m]))`).
				LegendFormat("15 min {{instance}}")),
		),
		machineLines("No machine figures").
			Unit(units.Short))
}

func gpu() *dashboardv2.PanelBuilder {
	return panel("GPU",
		"The machine's own figures every 30 s, of the machine picked (at All, each label its own lines): the graphics card's use (left) and memory (right), every app together. Only with start --gpu on. Needs: machine.",
		every30s(
			query("A", promRange(`last_over_time(hw_gpu_utilization_ratio{instance=~"$machine", job="machine"}[1m])`).
				LegendFormat("use, card {{hw_id}} {{instance}}")),
			query("B", promRange(`last_over_time(hw_gpu_memory_usage_bytes{instance=~"$machine", job="machine"}[1m])`).
				LegendFormat("memory used, card {{hw_id}} {{instance}}")),
			query("C", promRange(`last_over_time(hw_gpu_memory_limit_bytes{instance=~"$machine", job="machine"}[1m])`).
				LegendFormat("memory in all, card {{hw_id}} {{instance}}")),
		),
		machineLines("No GPU figures").
			Unit(units.PercentUnit).
			OverrideByRegexp("^memory", onRightAxis(units.BytesIEC)))
}

func gpuHeatAndPower() *dashboardv2.PanelBuilder {
	return panel("GPU heat and power",
		"The machine's own figures every 30 s, of the machine picked (at All, each label its own lines): the graphics card's temperature (left) and power draw (right), from nvidia-smi. Only with start --gpu on. Needs: machine.",
		every30s(
			query("A", promRange(`last_over_time(hw_temperature_celsius{instance=~"$machine", job="machine", hw_type="gpu"}[1m])`).
				LegendFormat("temperature, card {{hw_id}} {{instance}}")),
			query("B", promRange(`last_over_time(hw_power_watts{instance=~"$machine", job="machine", hw_type="gpu"}[1m])`).
				LegendFormat("power, card {{hw_id}} {{instance}}")),
		),
		machineLines("No GPU figures").
			Unit(units.Celsius).
			OverrideByRegexp("^power", onRightAxis(units.Watt)))
}

// --- the tables ---

// sessionsTable is one row a session; its Session cell opens the session dashboard on that session,
// over the span from its first record to two minutes after its last.
func sessionsTable() *dashboardv2.PanelBuilder {
	return panel("Sessions",
		"Each session: start and last record from any of its records, project from skyggn's records, agents, failed, tokens from the token counter, cost_usd from its api_request records; shows the id where the name was not sent. Needs: sessions. More with usage, requests and agents.",
		data(
			query("A", lokiInstant(`min by (session_id) (min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | session_started_at!=""`+
				` | unwrap session_started_at | __error__="" [$__range]))`+
				` or min by (session_id) (min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | event_name="session" | session_id=~"$session" | session_id!~"$sample" | unwrap started_at`+
				` | __error__="" [$__range]))`+
				` or (min by (session_id) (min_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | unwrap observed_timestamp`+
				` | __error__="" [$__range])) / 1000000)`)),
			query("B", lokiInstant(`topk by (session_id) (1, max by (session_id, project) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | project!="" | unwrap observed_timestamp`+
				` | __error__="" [$__range])))`)),
			query("C", lokiInstant(`count by (session_id) (sum by (session_id, agent_id) (count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | event_name=~"agent|api_request" | session_id=~"$session" | agent_id!=""`+
				` | session_id!~"$sample" [$__range])))`)),
			query("D", lokiInstant(`count by (session_id) (max by (session_id, agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | event_name="agent" | session_id=~"$session" | state="failed" | session_id!~"$sample"`+
				` | unwrap observed_timestamp`+
				` | __error__="" [$__range])) >= max by (session_id, agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | event_name="agent" | session_id=~"$session" | session_id!~"$sample"`+
				` | unwrap observed_timestamp | __error__="" [$__range])))`+
				` or (0 * count by (session_id) (sum by (session_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" [$__range]))))`)),
			query("E", promInstant(`sum by (session_id) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored))`+
				` or (NaN * group by (session_id) (max_over_time(skyggn_session_info{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range])))`)),
			query("G", lokiInstant(`max by (session_id) (max_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | unwrap observed_timestamp`+
				` | __error__="" [$__range])) / 1000000`)),
			query("H", lokiInstant(`(min by (session_id) (min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | session_started_at!=""`+
				` | unwrap session_started_at | __error__="" [$__range]))`+
				` or min by (session_id) (min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | event_name="session" | session_id=~"$session" | session_id!~"$sample" | unwrap started_at`+
				` | __error__="" [$__range]))`+
				` or (min by (session_id) (min_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | unwrap observed_timestamp`+
				` | __error__="" [$__range])) / 1000000)) - 60000`)),
			query("I", lokiInstant(`max by (session_id) (max_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" | unwrap observed_timestamp`+
				` | __error__="" [$__range])) / 1000000 + 120000`)),
			query("F", lokiInstant(`sum by (session_id) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
				` | keep session_id, cost_usd | unwrap cost_usd | __error__="" [$__range]))`+
				` or on(session_id) (0 * sum by (session_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
				` | session_id=~"$session" | session_id!~"$sample" [$__range])) / 0)`)),
		).Transformations(slices.Concat(valueColumn("E"), valueColumn("F"), steps(
			merge(),
			sortBy("Value #A", true),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{"Time": true, "Value #B": true},
				IndexByName: map[string]int{
					"project":    0,
					"Value #A":   1,
					"Value #G":   2,
					"Value #C":   3,
					"Value #D":   4,
					"Value #F":   5,
					"Value #E":   6,
					"session_id": 7,
				},
				RenameByName: map[string]string{
					"project":    "Project",
					"Value #A":   "Started",
					"Value #G":   "Last",
					"Value #H":   "from",
					"Value #I":   "to",
					"Value #C":   "Agents",
					"Value #D":   "Failed",
					"Value #E":   "Tokens",
					"Value #F":   "Cost",
					"session_id": "Session",
				},
			}),
		))),
		tableViz("No sessions").
			SortBy(sortedBy("Last", true)).
			OverrideByRegexp("^(from|to)$", []dashboardv2.DynamicConfigValue{hiddenColumn()}).
			OverrideByRegexp("^(Started|Last)$", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday)}).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars), decimals(2)}).
			OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Session", []dashboardv2.DynamicConfigValue{
				columnWidth(330),
				fieldLinks(fieldLink("Open session",
					"/d/skyggn-session?var-session=${__value.raw}&var-sample=${sample}&var-machine=${machine}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}&from=${__data.fields.from}&to=${__data.fields.to}")),
			}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByRegexp("^(Cost|Tokens)$", []dashboardv2.DynamicConfigValue{
				noValue("No engine export"),
				mappings(specialText(dashboardv2.SpecialValueMatchNaN, "No engine export", "")),
			}))
}

// statsOfRuns are the median time and tokens of a table of runs, and its failed in red.
func statsOfRuns(t *table.VisualizationV2Builder) *table.VisualizationV2Builder {
	return t.
		OverrideByName("Median time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
		OverrideByName("Median tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
		OverrideByName("Failed", []dashboardv2.DynamicConfigValue{
			textOverThreshold(1),
			cellDisplay(colorTextCells()),
		})
}

func workflowsTable() *dashboardv2.PanelBuilder {
	return panel("Workflows",
		"Workflows by name, from each run's newest of skyggn's workflow records, from the newest 5000 records: runs, failed, median time and tokens; shows the id where the name was not sent. Needs: agents.",
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"workflow\""+
				" | session_id=~\"$session\" | session_id!~\"$sample\""+
				" | label_format failed=`{{if eq .state \"failed\"}}1{{else}}0{{end}}`"+
				" | label_format workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`", 5000)),
			noRecordsQuery(),
		).Transformations(besideNoRecords(
			extractLabels(),
			sortBy("Time", false),
			groupBy(map[string]grouping{
				"workflow_run_id": groupKey,
				"workflow_name":   aggregate("last"),
				"failed":          aggregate("last"),
				"tokens":          aggregate("last"),
				"duration_ms":     aggregate("last"),
			}),
			toNumbers("failed (last)", "tokens (last)", "duration_ms (last)"),
			groupBy(map[string]grouping{
				"workflow_name (last)": groupKey,
				"workflow_run_id":      aggregate("count"),
				"failed (last)":        aggregate("sum"),
				"duration_ms (last)":   aggregate("median"),
				"tokens (last)":        aggregate("median"),
			}),
			sortBy("workflow_run_id (count)", true),
			organize(organizeOptions{
				IndexByName: map[string]int{
					"workflow_name (last)":        0,
					"workflow_run_id (count)":     1,
					"failed (last) (sum)":         2,
					"duration_ms (last) (median)": 3,
					"tokens (last) (median)":      4,
				},
				RenameByName: map[string]string{
					"workflow_name (last)":        "Name",
					"workflow_run_id (count)":     "Runs",
					"failed (last) (sum)":         "Failed",
					"duration_ms (last) (median)": "Median time",
					"tokens (last) (median)":      "Median tokens",
				},
			}),
		)),
		statsOfRuns(tableViz("No workflows").SortBy(sortedBy("Median tokens", true))).
			OverrideByName("Name", []dashboardv2.DynamicConfigValue{columnWidth(180)}).
			OverrideByName("Runs", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Failed", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Median time", []dashboardv2.DynamicConfigValue{columnWidth(120)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noRecordsCell))
}

func agentTypesTable() *dashboardv2.PanelBuilder {
	return panel("Agent types",
		"Agents by type, from each agent's newest of skyggn's agent records, from the newest 5000 records: agents, failed, median time and tokens; says type not sent where the type was not sent. Needs: agents. More with names.",
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
				" | session_id=~\"$session\" | session_id!~\"$sample\""+
				" | label_format failed=`{{if eq .state \"failed\"}}1{{else}}0{{end}}`"+
				" | label_format agent_type=`{{if .agent_type}}{{.agent_type}}{{else}}type not sent{{end}}`", 5000)),
			noRecordsQuery(),
		).Transformations(besideNoRecords(
			extractLabels(),
			sortBy("Time", false),
			groupBy(map[string]grouping{
				"agent_id":    groupKey,
				"agent_type":  aggregate("last"),
				"failed":      aggregate("last"),
				"tokens":      aggregate("last"),
				"duration_ms": aggregate("last"),
			}),
			toNumbers("failed (last)", "tokens (last)", "duration_ms (last)"),
			groupBy(map[string]grouping{
				"agent_type (last)":  groupKey,
				"agent_id":           aggregate("count"),
				"failed (last)":      aggregate("sum"),
				"duration_ms (last)": aggregate("median"),
				"tokens (last)":      aggregate("median"),
			}),
			sortBy("agent_id (count)", true),
			organize(organizeOptions{
				IndexByName: map[string]int{
					"agent_type (last)":           0,
					"agent_id (count)":            1,
					"failed (last) (sum)":         2,
					"duration_ms (last) (median)": 3,
					"tokens (last) (median)":      4,
				},
				RenameByName: map[string]string{
					"agent_type (last)":           "Type",
					"agent_id (count)":            "Agents",
					"failed (last) (sum)":         "Failed",
					"duration_ms (last) (median)": "Median time",
					"tokens (last) (median)":      "Median tokens",
				},
			}),
		)),
		statsOfRuns(tableViz("No agents").SortBy(sortedBy("Agents", true))).
			OverrideByName("Type", []dashboardv2.DynamicConfigValue{columnWidth(180)}).
			OverrideByName("Agents", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Failed", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Median time", []dashboardv2.DynamicConfigValue{columnWidth(120)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noRecordsCell))
}

func agentsTable() *dashboardv2.PanelBuilder {
	return agentRows("Each agent's newest of skyggn's agent records, from the newest 5000 records, with the cost_usd of its api_request records; shows the id where the name was not sent, and says type not sent where the type was not sent. Needs: agents. More with requests and names.",
		queries.AgentCost, pickedSessions)
}

func workflowRunsTable() *dashboardv2.PanelBuilder {
	return runRows("Each workflow run's newest of skyggn's workflow records, from the newest 5000 records; shows the id where the name was not sent. Needs: agents.",
		queries.WorkflowRecords, pickedSessions)
}

func backgroundTasksTable() *dashboardv2.PanelBuilder {
	return taskRows("Each background task's newest of skyggn's task records, from the newest 5000 records; shows the id where the name was not sent. Needs: agents.",
		pickedSessions)
}

func toolsTable() *dashboardv2.PanelBuilder {
	return panel("Tools",
		"Calls, failed calls and time by tool, from the tool_result records. Needs: tools. More with names.",
		data(
			query("A", lokiInstant(`sum by (tool_name) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="tool_result" | session_id=~"$session" | session_id!~"$sample" [$__range]))`)),
			query("B", lokiInstant(`sum by (tool_name) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="tool_result" | session_id=~"$session" | session_id!~"$sample"`+
				` | success="false" [$__range]))`+
				` or (0 * sum by (tool_name) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="tool_result" | session_id=~"$session" | session_id!~"$sample" [$__range])))`)),
			query("C", lokiInstant(`sum by (tool_name) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="tool_result" | session_id=~"$session" | session_id!~"$sample"`+
				` | unwrap duration_ms | __error__="" [$__range]))`)),
		).Transformations(steps(
			merge(),
			sortBy("Value #A", true),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{"Time": true},
				IndexByName:   map[string]int{"tool_name": 0, "Value #A": 1, "Value #B": 2, "Value #C": 3},
				RenameByName:  map[string]string{"tool_name": "Tool", "Value #A": "Calls", "Value #B": "Failed", "Value #C": "Time"},
			}),
		)),
		tableViz("No engine export").
			SortBy(sortedBy("Calls", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}))
}

func failuresTable() *dashboardv2.PanelBuilder {
	return failures("The api_error records and skyggn's agent records that say failed, from the newest 500 records; shows the id where the name was not sent. Needs: any of requests or agents.",
		"{service_name=~\"claude-code.*|skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=~\"agent|api_error\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | event_name=\"api_error\" or state=\"failed\""+
			" | line_format `{{if eq .event_name \"api_error\"}}{{.model}}  {{.status_code}} {{.error}}{{else}}{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}  {{.why}}{{end}}`")
}

// groupsSentTable is each forwarding machine's newest list of groups, from the metrics or the logs,
// whichever it sent last.
func groupsSentTable() *dashboardv2.PanelBuilder {
	return panel("Groups sent",
		"Each forwarding machine's newest list of groups, read off the mark skyggn_share, and when it last sent with it. Only a remote's copy carries the mark. Needs: any group.",
		data(
			query("A", promInstant(`topk by (machine) (1, label_replace(max by (instance, skyggn_share) (max_over_time(timestamp(target_info{instance=~"$machine", skyggn_share!=""})[$__range:1m])), "machine", "$1", "instance", "(.*)")) * 1000`)),
			query("B", lokiInstant(`topk by (machine) (1, label_replace(max by (service_instance_id, skyggn_share) (max_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
				` | skyggn_share!="" | session_id!~"$sample" | unwrap observed_timestamp`+
				` | __error__="" [$__range])), "machine", "$1", "service_instance_id", "(.*)")) / 1000000`)),
		).Transformations(slices.Concat(valueColumn("A"), valueColumn("B"), steps(
			merge(),
			calculate(calculation{
				Mode:   "reduceRow",
				Reduce: &rowReduction{Reducer: "max", Include: []string{"Value #A", "Value #B"}},
				Alias:  "seen",
			}),
			sortBy("seen", false),
			groupBy(map[string]grouping{
				"machine":      groupKey,
				"skyggn_share": aggregate("last"),
				"seen":         aggregate("max"),
			}),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{},
				IndexByName:   map[string]int{"machine": 0, "skyggn_share (last)": 1, "seen (max)": 2},
				RenameByName:  map[string]string{"machine": "Machine", "skyggn_share (last)": "Groups", "seen (max)": "Last sent"},
			}),
		))),
		tableViz("No mark in these stores: a remote's copy carries it, the local stores never do").
			SortBy(sortedBy("Last sent", true)).
			OverrideByName("Last sent", []dashboardv2.DynamicConfigValue{unit(units.DateTimeFromNow)}))
}
