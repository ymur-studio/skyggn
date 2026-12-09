package dashboards

import (
	"slices"

	"github.com/grafana/grafana-foundation-sdk/go/bargauge"
	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/common"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/stat"
	"github.com/grafana/grafana-foundation-sdk/go/timeseries"
	"github.com/grafana/grafana-foundation-sdk/go/units"

	"github.com/ymur-studio/skyggn/internal/queries"
)

// usage is what was spent and on what, in the order a person asks: what was spent and what is in
// it, its price, the cache, spend over time, on what, the big writes, the workflows and agents, and
// the main conversation's context. Grafana's own Changes marks lie over its graphs.
func usage() *dashboardv2.DashboardBuilder {
	d := skyggnDashboard("skyggn usage").
		Links([]cog.Builder[dashboardv2.DashboardLink]{
			boardLink("Overview", "skyggn-overview"),
			pickersLink("Session", "skyggn-session"),
			startLink(),
		}).
		DatasourceVariable(metricsPicker()).
		DatasourceVariable(logsPicker()).
		DatasourceVariable(tracesPicker()).
		QueryVariable(machinePicker()).
		QueryVariable(sessionsPicker()).
		CustomVariable(samplePicker()).
		Annotations([]cog.Builder[dashboardv2.AnnotationQueryKind]{changes()})
	return place(d,
		at(6, 0, 0, 4, 4, costAtAPIPrices()),
		at(5, 4, 0, 4, 4, allTokens()),
		at(1, 8, 0, 4, 4, cacheReads()),
		at(2, 12, 0, 4, 4, cacheWrites()),
		at(15, 16, 0, 4, 4, inTheFigures()),
		at(25, 20, 0, 4, 4, bigWrites()),
		at(16, 0, 4, 8, 4, perMTokens()),
		at(18, 8, 4, 8, 4, perMOutput()),
		at(19, 16, 4, 8, 4, readPerWritten()),
		at(queries.TokensByKindPanel, 0, 8, 16, 8, tokensByKind()),
		at(4, 16, 8, 8, 8, tokenShare()),
		at(7, 0, 16, 8, 8, cacheWritesByWho()),
		at(8, 8, 16, 8, 8, writesBySession()),
		at(queries.WrittenPanel, 16, 16, 8, 8, writtenByKeep()),
		at(10, 0, 24, 12, 8, spendSoFar()),
		at(20, 12, 24, 12, 8, spendAnHour()),
		at(11, 0, 32, 8, 8, costByModelBars()),
		at(22, 8, 32, 8, 8, costBySource()),
		at(23, 16, 32, 8, 8, avoidableSpend()),
		at(queries.ModelAndEffortPanel, 0, 40, 12, 8, modelAndEffort()),
		at(24, 12, 40, 12, 8, bigCacheWrites()),
		at(12, 0, 48, 24, 6, usageWorkflows()),
		at(26, 0, 54, 24, 6, usageWorkflowRuns()),
		at(13, 0, 60, 24, 12, usageAgents()),
		at(14, 0, 72, 24, 9, mainContext()))
}

// changes marks, on the dashboard's graphs, the notes kept in this Grafana and tagged skyggn.
func changes() *dashboardv2.AnnotationQueryBuilder {
	return dashboardv2.NewAnnotationQueryBuilder().
		Name("Changes").
		Enable(true).
		IconColor("orange").
		Query(grafanaTags{"skyggn"})
}

// grafanaTags is the Grafana data source's annotation query by tags. SDK v0.0.22 has no type for
// it, so it is built as a query of the dashboard with a spec of its own.
type grafanaTags []string

var _ cog.Builder[dashboardv2.DataQueryKind] = grafanaTags{}

func (t grafanaTags) Build() (dashboardv2.DataQueryKind, error) {
	name := "-- Grafana --"
	k := dashboardv2.NewDataQueryKind()
	k.Group = "grafana"
	k.Datasource = &dashboardv2.Dashboardv2DataQueryKindDatasource{Name: &name}
	k.Spec = map[string]any{"limit": 100, "matchAny": false, "tags": []string(t), "type": "tags"}
	return *k, nil
}

// --- the figures ---

// cacheShare is a share of the token counter's tokens, colored by the steps given.
func cacheShare(steps *dashboardv2.ThresholdsConfigBuilder) *stat.VisualizationV2Builder {
	return statViz().
		ColorMode(common.BigValueColorModeValue).
		Unit(units.PercentUnit).
		Decimals(1).
		NoValue("No engine export").
		ColorScheme(thresholdColors()).
		Thresholds(steps)
}

func cacheReads() *dashboardv2.PanelBuilder {
	return panel("Cache reads",
		"Share of the token counter's tokens read from the cache. Red under 90%. Needs: usage.",
		data(query("A", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheRead", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`))),
		cacheShare(colorSteps("red", from(0.9, "green"))))
}

func cacheWrites() *dashboardv2.PanelBuilder {
	return panel("Cache writes",
		"Share of the token counter's tokens written to the cache. Orange from 5%, red from 10%. Needs: usage.",
		data(query("A", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`))),
		cacheShare(colorSteps("green", from(0.05, "orange"), from(0.1, "red"))))
}

// requestsFigure is a figure of the api_request records over the range, in whole numbers.
func requestsFigure() *stat.VisualizationV2Builder {
	return statViz().
		Decimals(0).
		NoValue("No engine export")
}

func inTheFigures() *dashboardv2.PanelBuilder {
	return panel("In the figures",
		"Sessions and machines whose api_request records are in the figures, after the Machine and Session pickers; a machine with no label counts as one. Needs: requests. More with sessions.",
		data(
			query("A", lokiInstant(`count(sum by (session_id) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" [$__range])))`).
				LegendFormat("sessions")),
			query("B", lokiInstant(`count(sum by (service_instance_id) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" [$__range])))`).
				LegendFormat("machines")),
		),
		requestsFigure().
			TextMode(common.BigValueTextModeValueAndName).
			Unit(units.NoUnit))
}

func bigWrites() *dashboardv2.PanelBuilder {
	return panel("Big writes",
		"The api_request records that wrote 100,000 tokens or more to the cache. Needs: requests.",
		data(query("A", lokiInstant(`sum(count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | cache_creation_tokens >= 100000 | __error__="" [$__range]))`+
			` or (0 * sum(count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" [$__range])))`))),
		requestsFigure().
			Unit(units.Short))
}

// priceFigure is a price or a ratio of the api_request records' own figures.
func priceFigure() *stat.VisualizationV2Builder {
	return statViz().
		NoValue("No engine export")
}

func perMTokens() *dashboardv2.PanelBuilder {
	return panel("Per M tokens",
		"Cost (cost_usd) a million tokens of the four kinds, from the api_request records: the blended price. Needs: requests.",
		data(query("A", lokiInstant(`1000000 * sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | keep cost_usd`+
			` | unwrap cost_usd`+
			` | __error__="" [$__range])) / (((sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | keep input_tokens`+
			` | unwrap input_tokens | __error__="" [$__range]))`+
			` or vector(0)) + (sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep output_tokens | unwrap output_tokens | __error__="" [$__range]))`+
			` or vector(0)) + (sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep cache_read_tokens | unwrap cache_read_tokens | __error__="" [$__range]))`+
			` or vector(0)) + (sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep cache_creation_tokens | unwrap cache_creation_tokens | __error__="" [$__range]))`+
			` or vector(0))) > 0)`))),
		priceFigure().
			Unit(units.Dollars).
			Decimals(2))
}

func perMOutput() *dashboardv2.PanelBuilder {
	return panel("Per M output",
		"Cost (cost_usd) a million output tokens, from the api_request records. Needs: requests.",
		data(query("A", lokiInstant(`1000000 * sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | keep cost_usd`+
			` | unwrap cost_usd`+
			` | __error__="" [$__range])) / ((sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep output_tokens | unwrap output_tokens | __error__="" [$__range])) or vector(0)) > 0)`))),
		priceFigure().
			Unit(units.Dollars).
			Decimals(2))
}

func readPerWritten() *dashboardv2.PanelBuilder {
	return panel("Read per written",
		"Tokens the model read (input, cache reads, cache writes) for each token it wrote, from the api_request records. Needs: requests.",
		data(query("A", lokiInstant(`((sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample" | keep input_tokens`+
			` | unwrap input_tokens | __error__="" [$__range]))`+
			` or vector(0)) + (sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep cache_read_tokens | unwrap cache_read_tokens | __error__="" [$__range]))`+
			` or vector(0)) + (sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep cache_creation_tokens | unwrap cache_creation_tokens | __error__="" [$__range]))`+
			` or vector(0))) / ((sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep output_tokens | unwrap output_tokens | __error__="" [$__range])) or vector(0)) > 0)`))),
		priceFigure().
			Unit(units.NoUnit).
			Decimals(0))
}

// --- the cache ---

func tokensByKind() *dashboardv2.PanelBuilder {
	return panel("Tokens by kind",
		"Tokens in each interval by kind, from the token counter. Needs: usage.",
		everyMinute(
			query("A", promRange(queries.CacheReadTokens).LegendFormat("cache reads")),
			query("B", promRange(queries.CacheWriteTokens).LegendFormat("cache writes")),
			query("C", promRange(queries.OutputTokens).LegendFormat("output")),
			query("D", promRange(queries.InputTokens).LegendFormat("input")),
		),
		stackedBars().
			PointSize(4).
			Unit(units.Short).
			NoValue("No engine export"))
}

// shareBars is a share of the token counter's tokens as a bar a series.
func shareBars() *bargauge.VisualizationV2Builder {
	return gaugeBars().
		ReduceOptions(lastNotNull()).
		Unit(units.PercentUnit).
		NoValue("No engine export").
		Max(1)
}

func tokenShare() *dashboardv2.PanelBuilder {
	return panel("Token share",
		"Each kind's share of the token counter's tokens. The records carry one cost_usd a request, not one a kind, so no share of cost is drawn. Needs: usage.",
		data(
			query("A", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheRead", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`).LegendFormat("cache reads")),
			query("B", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`).LegendFormat("cache writes")),
			query("C", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="output", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`).LegendFormat("output")),
			query("D", promInstant(`sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="input", session_id!~"$sample"}[$__range] anchored)) / (sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`).LegendFormat("input")),
		),
		shareBars())
}

// lines is a figure each interval as a line a series, with every series in the tooltip from the
// largest down.
func lines() *timeseries.VisualizationV2Builder {
	return timeseries.NewVisualizationV2Builder().
		Legend(shownLegend()).
		Tooltip(common.NewVizTooltipOptionsBuilder().
			Mode(common.TooltipDisplayModeMulti).
			Sort(common.SortOrderDescending)).
		DrawStyle(common.GraphDrawStyleLine).
		FillOpacity(0).
		LineWidth(1).
		BarAlignment(common.BarAlignmentCenter).
		Stacking(common.NewStackingConfigBuilder().
			Mode(common.StackingModeNone).
			Group("A")).
		ShowPoints(common.VisibilityModeNever).
		PointSize(4).
		AxisSoftMin(0).
		SpanNulls(common.BoolOrFloat64{Bool: new(false)}).
		InsertNulls(common.BoolOrFloat64{Bool: new(false)}).
		ColorScheme(paletteColors())
}

func cacheWritesByWho() *dashboardv2.PanelBuilder {
	return panel("Cache writes by who",
		"Tokens written to the cache, from the token counter, by its query_source (main, subagent, auxiliary). Needs: usage.",
		everyInterval("10m", query("A", promRange(`sum by (query_source) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__interval] anchored))`).
			LegendFormat("{{query_source}}"))),
		lines().
			FillOpacity(10).
			ShowPoints(common.VisibilityModeAlways).
			Unit(units.Short).
			NoValue("No engine export"))
}

// writesBySession is each session's cache writes as a share of its tokens, named by its project and
// its id's first eight; a bar opens that session on the session dashboard.
func writesBySession() *dashboardv2.PanelBuilder {
	return panel("Writes by session",
		"Cache writes as a share of the token counter's tokens, by session: project | first eight; shows the id where the name was not sent. Click a bar to open the session. Needs: usage.",
		data(query("A", promInstant(`sort_desc(label_replace(label_join(label_replace((sum by (session_id) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__range] anchored))`+
			` / (sum by (session_id) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0)`+
			` * on(session_id) group_left(project) topk by (session_id) (1, group by (session_id, project) (max_over_time(skyggn_session_info{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range]))))`+
			` or on(session_id) (sum by (session_id) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", type="cacheCreation", session_id!~"$sample"}[$__range] anchored))`+
			` / (sum by (session_id) (increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored)) > 0))`+
			`, "short", "$1", "session_id", "(.{8}).*"), "session", " | ", "project", "short"), "session", "$1", "session", " \\| (.*)"))`).
			LegendFormat("{{session}}"))),
		shareBars().
			DataLinks([]any{fieldLink("Open session",
				"/d/skyggn-session?var-session=${__field.labels.session_id}&var-sample=${sample}&var-machine=${machine}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}&${__url_time_range}")}))
}

func writtenByKeep() *dashboardv2.PanelBuilder {
	return panel("Written: 5 min, 1 h",
		"Tokens written to the cache by how long they are kept, from the api_request records; a kind with no tokens draws no series. No split: a request that did not say. Needs: requests.",
		everyMinute(
			query("A", lokiRange(queries.Written5m).LegendFormat("{{who}}, 5 min")),
			query("B", lokiRange(queries.Written1h).LegendFormat("{{who}}, 1 h")),
			query("C", lokiRange(queries.WrittenNoSplit).LegendFormat("{{who}}, no split")),
		),
		stackedBars().
			PointSize(4).
			Unit(units.Short).
			NoValue("No engine export"))
}

// --- spend over time ---

// spendSoFar adds up each who's cost from the start of the range, drawn in steps.
func spendSoFar() *dashboardv2.PanelBuilder {
	return panel("Spend so far",
		"Each api_request record's cost_usd by who asked (main, subagent, other), added up a step at a time from the range's start, so it can also hold the step just before the range. Claude Code's estimate at API prices. Needs: requests.",
		everyMinute(query("A", lokiRange("sum by (who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`"+
			" | keep who, cost_usd | unwrap cost_usd | __error__=\"\" [$__interval]))").
			LegendFormat("{{who}}"))).
			Transformations(steps(
				labelsToColumns(),
				calculate(calculation{
					Mode:       "cumulativeFunctions",
					Cumulative: &cumulation{Reducer: "sum"},
				}),
				organize(organizeOptions{
					IncludeByName: map[string]bool{"Time": true, "who": true, "cumulative sum": true},
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{},
					RenameByName:  map[string]string{},
				}),
				merge(),
				partitionBy("who"),
			)),
		lines().
			LineInterpolation(common.LineInterpolationStepAfter).
			Unit(units.Dollars).
			NoValue("No engine export").
			DisplayName("${__field.labels.who}"))
}

func spendAnHour() *dashboardv2.PanelBuilder {
	return panel("Spend an hour",
		"The api_request records' cost_usd in the hour before each point, by who asked (main, subagent, other). Needs: requests.",
		everyInterval("5m", query("A", lokiRange("sum by (who) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`"+
			" | keep who, cost_usd | unwrap cost_usd | __error__=\"\" [1h]))").
			LegendFormat("{{who}}"))),
		lines().
			Unit(units.Dollars).
			NoValue("No engine export"))
}

// --- on what ---

// costBarsBy is the cost of each value of a label as a bar, largest first, the label's name first.
func costBarsBy(title, description, label, expr string) *dashboardv2.PanelBuilder {
	return panel(title, description,
		data(query("A", lokiInstant(expr))).
			Transformations(steps(
				sortBy("Value #A", true),
				organize(organizeOptions{
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{label: 0},
					RenameByName:  map[string]string{},
				}),
			)),
		costBars())
}

func costByModelBars() *dashboardv2.PanelBuilder {
	return costBarsBy("Cost by model",
		"Each api_request record's cost_usd by model; the bars add up to Cost at API prices. Needs: requests.",
		"model",
		`sort_desc(sum by (model) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep model, cost_usd | unwrap cost_usd | __error__="" [$__range])))`)
}

func costBySource() *dashboardv2.PanelBuilder {
	return costBarsBy("Cost by source",
		"The api_request records' cost_usd by their query_source as sent (sdk, agent:…, prompt_suggestion and others). Needs: requests.",
		"query_source",
		`sort_desc(sum by (query_source) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
			` | keep query_source, cost_usd | unwrap cost_usd | __error__="" [$__range])))`)
}

func avoidableSpend() *dashboardv2.PanelBuilder {
	return costBarsBy("Avoidable spend",
		"api_request records' cost_usd by cause, each request under one, with skyggn's agent records: main requests that wrote the context again (a session's first counts too), agents whose newest record says failed or stopped, prompt suggestions. Needs: requests. More with agents.",
		"cause",
		"label_replace((sum(sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | query_source=~\"sdk|repl_main_thread.*\" | agent_id=\"\" | cache_creation_tokens >= 100000"+
			" | label_format cold=`{{if lt (add .cache_read_tokens 0) (add .cache_creation_tokens 0)}}yes{{end}}`"+
			" | cold=\"yes\" | keep cost_usd | unwrap cost_usd | __error__=\"\" [$__range])))"+
			" or (0 * sum(count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\""+
			" | session_id!~\"$sample\" [$__range]))), \"cause\", \"context written again\", \"\", \"\")"+
			" or label_replace((sum(sum by (agent_id) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\" | agent_id!=\"\""+
			" | query_source!=\"prompt_suggestion\" | keep agent_id, cost_usd | unwrap cost_usd"+
			" | __error__=\"\" [$__range]))"+
			" and on(agent_id) (max by (agent_id) (max_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\" | state=~\"failed|stopped\""+
			" | unwrap observed_timestamp"+
			" | __error__=\"\" [$__range])) >= max by (agent_id) (max_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | unwrap observed_timestamp | __error__=\"\" [$__range])))))"+
			" or (0 * sum(count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\""+
			" | session_id!~\"$sample\" [$__range]))), \"cause\", \"agents failed or stopped\", \"\", \"\")"+
			" or label_replace((sum(sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | query_source=\"prompt_suggestion\" | keep cost_usd | unwrap cost_usd"+
			" | __error__=\"\" [$__range])))"+
			" or (0 * sum(count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\""+
			" | session_id!~\"$sample\" [$__range]))), \"cause\", \"prompt suggestions\", \"\", \"\")")
}

func modelAndEffort() *dashboardv2.PanelBuilder {
	return panel("Model and effort",
		"Cost (cost_usd) and requests by model, effort and who asked, from the api_request records. Needs: requests.",
		data(
			query("A", lokiInstant(queries.SpendByWho)),
			query("B", lokiInstant("sum by (model, effort, who) (count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
				" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
				" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`"+
				" | keep model, effort, who [$__range]))")),
		).Transformations(steps(
			merge(),
			sortBy("Value #A", true),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{"Time": true},
				IndexByName:   map[string]int{"model": 0, "effort": 1, "who": 2, "Value #A": 3, "Value #B": 4},
				RenameByName:  map[string]string{"model": "Model", "effort": "Effort", "who": "Who", "Value #A": "Cost", "Value #B": "Requests"},
			}),
		)),
		tableViz("No engine export").
			SortBy(sortedBy("Cost", true)).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByName("Requests", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}))
}

// --- the big writes ---

func bigCacheWrites() *dashboardv2.PanelBuilder {
	return panel("Big cache writes",
		"Each api_request record that wrote 100,000 tokens or more to the cache, from the newest 1000 records: when, the thread (session, who, agent by their first eight), tokens written and read, its cost_usd. Needs: requests. More with sessions and agents.",
		data(query("A", lokiNewest("{service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"} | event_name=\"api_request\""+
			" | session_id=~\"$session\" | session_id!~\"$sample\" | cache_creation_tokens >= 100000"+
			" | __error__=\"\""+
			" | label_format who=`{{if hasPrefix \"agent:\" .query_source}}subagent{{else if or (eq .query_source \"sdk\") (hasPrefix \"repl_main_thread\" .query_source)}}main{{else}}other{{end}}`"+
			" | label_format session=`{{substr 0 8 .session_id}}`, agent=`{{substr 0 8 .agent_id}}`", 1000))).
			Transformations(steps(
				labelsWithoutTime(),
				convert(toTime("event_timestamp"), toNumber("cache_creation_tokens"), toNumber("cache_read_tokens"),
					toNumber("cost_usd")),
				sortBy("cache_creation_tokens", true),
				organize(organizeOptions{
					IncludeByName: map[string]bool{
						"event_timestamp": true, "session": true, "who": true, "agent": true,
						"cache_creation_tokens": true, "cache_read_tokens": true, "cost_usd": true,
					},
					ExcludeByName: map[string]bool{},
					IndexByName: map[string]int{
						"event_timestamp":       0,
						"session":               1,
						"who":                   2,
						"agent":                 3,
						"cache_creation_tokens": 4,
						"cache_read_tokens":     5,
						"cost_usd":              6,
					},
					RenameByName: map[string]string{
						"event_timestamp":       "Time",
						"session":               "Session",
						"who":                   "Who",
						"agent":                 "Agent",
						"cache_creation_tokens": "Written",
						"cache_read_tokens":     "Read",
						"cost_usd":              "Cost",
					},
				}),
			)),
		tableViz("No engine export").
			SortBy(sortedBy("Written", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit("time:MMM D, HH:mm")}).
			OverrideByName("Written", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Read", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}))
}

// --- the workflows and agents ---

// ratioBlanks leaves a ratio blank where it is null or not a number, or 1e15 and up, as a division
// by 0 gives. It is an override's value, which is untyped: the range has no end, and is written with
// no "to" key, as Grafana 13.3.1's own conversion of a dashboard writes it, where the SDK's
// dashboardv2.RangeMap writes a null.
var ratioBlanks = dashboardv2.DynamicConfigValue{Id: "mappings", Value: []any{
	specialText(dashboardv2.SpecialValueMatchNullAndNaN, " ", ""),
	map[string]any{
		"type":    dashboardv2.MappingTypeRange,
		"options": map[string]any{"from": 1e15, "result": map[string]any{"text": " ", "index": 1}},
	},
}}

// readShareCells is the share of tokens read from the cache, whole percents, under 90% in red.
var readShareCells = []dashboardv2.DynamicConfigValue{
	unit(units.PercentUnit),
	decimals(0),
	overrideSteps("red", from(0.9, "text")),
	cellDisplay(colorTextCells()),
	ratioBlanks,
}

// perStepCells is the tokens a step.
var perStepCells = []dashboardv2.DynamicConfigValue{unit(units.Short), ratioBlanks}

func usageWorkflows() *dashboardv2.PanelBuilder {
	return panel("Workflows",
		"By workflow, each agent's newest of skyggn's agent records, from the newest 5000 records. Tokens: an agent's whole run, not the range's. Red: a cache read under 90%; shows the id where the name was not sent. Needs: agents.",
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
				" | session_id=~\"$session\" | session_id!~\"$sample\""+
				" | label_format workflow=`{{if .workflow_name}}{{.workflow_name}}{{else if .workflow_run_id}}{{substr 0 8 .workflow_run_id}}{{else}}no workflow{{end}}`", 5000)),
			noRecordsQuery(),
		).Transformations(besideNoRecords(
			extractLabels(),
			sortBy("Time", false),
			groupBy(map[string]grouping{
				"agent_id":          groupKey,
				"workflow":          aggregate("last"),
				"tokens":            aggregate("last"),
				"cache_read_tokens": aggregate("last"),
				"steps":             aggregate("last"),
				"duration_ms":       aggregate("last"),
			}),
			toNumbers("tokens (last)", "cache_read_tokens (last)", "steps (last)", "duration_ms (last)"),
			groupBy(map[string]grouping{
				"workflow (last)":          groupKey,
				"agent_id":                 aggregate("count"),
				"tokens (last)":            aggregate("sum"),
				"cache_read_tokens (last)": aggregate("sum"),
				"steps (last)":             aggregate("sum"),
				"duration_ms (last)":       aggregate("sum"),
			}),
			convert(),
			calculate(calculation{
				Mode:   "binary",
				Binary: &binaryOperation{Left: "cache_read_tokens (last) (sum)", Operator: "/", Right: "tokens (last) (sum)"},
				Alias:  "read share",
			}),
			calculate(calculation{
				Mode:   "binary",
				Binary: &binaryOperation{Left: "tokens (last) (sum)", Operator: "/", Right: "steps (last) (sum)"},
				Alias:  "per step",
			}),
			organize(organizeOptions{
				IndexByName: map[string]int{
					"workflow (last)":          0,
					"agent_id (count)":         1,
					"tokens (last) (sum)":      2,
					"read share":               3,
					"steps (last) (sum)":       4,
					"per step":                 5,
					"duration_ms (last) (sum)": 6,
				},
				ExcludeByName: map[string]bool{"cache_read_tokens (last) (sum)": true},
				RenameByName: map[string]string{
					"workflow (last)":          "Workflow",
					"agent_id (count)":         "Agents",
					"tokens (last) (sum)":      "Tokens",
					"read share":               "Cache read",
					"steps (last) (sum)":       "Steps",
					"per step":                 "A step",
					"duration_ms (last) (sum)": "Agent time",
				},
			}),
		)),
		tableViz("No agents").
			SortBy(sortedBy("Tokens", true)).
			OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Cache read", readShareCells).
			OverrideByName("A step", perStepCells).
			OverrideByName("Agent time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Workflow", []dashboardv2.DynamicConfigValue{columnWidth(220)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noRecordsCell))
}

func usageWorkflowRuns() *dashboardv2.PanelBuilder {
	return panel("Workflow runs",
		"Each workflow run's newest of skyggn's workflow records, from the newest 5000 records, with the cost_usd of the api_request records carrying its workflow_run_id; An agent: that over its agents; shows the id where the name was not sent. Needs: agents. More with requests.",
		data(
			query("A", lokiNewest(queries.WorkflowRecords, 5000)),
			query("B", lokiInstant(`sum by (workflow_run_id) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"`+
				` | workflow_run_id!="" | keep workflow_run_id, cost_usd | unwrap cost_usd`+
				` | __error__="" [$__range]))`)),
			noRecordsQuery(),
		).Transformations(slices.Concat(
			onRefs("A",
				extractLabels(),
				sortBy("Time", false),
				groupBy(map[string]grouping{
					"workflow_run_id": groupKey,
					"workflow_name":   aggregate("last"),
					"state":           aggregate("last"),
					"agents":          aggregate("last"),
					"tokens":          aggregate("last"),
					"duration_ms":     aggregate("last"),
					"started_at":      aggregate("last"),
				}),
				toNumbers("agents (last)", "tokens (last)", "duration_ms (last)", "started_at (last)"),
			),
			onRefs("B", labelsToColumns(), merge()),
			besideNoRecords(
				joinOn("workflow_run_id"),
				withoutEmpty("workflow_name (last)"),
				calculate(calculation{
					Mode:   "binary",
					Binary: &binaryOperation{Left: "Value #B", Operator: "/", Right: "agents (last)"},
					Alias:  "per agent",
				}),
				organize(organizeOptions{
					ExcludeByName: map[string]bool{"workflow_run_id": true, "started_at (last)": true},
					IndexByName: map[string]int{
						"workflow_name (last)": 0,
						"state (last)":         1,
						"agents (last)":        2,
						"Value #B":             3,
						"per agent":            4,
						"tokens (last)":        5,
						"duration_ms (last)":   6,
					},
					RenameByName: map[string]string{
						"workflow_name (last)": "Name",
						"state (last)":         "State",
						"agents (last)":        "Agents",
						"Value #B":             "Cost",
						"per agent":            "An agent",
						"tokens (last)":        "Tokens",
						"duration_ms (last)":   "Time",
					},
				}),
			),
		)),
		tableViz("No workflow runs").
			SortBy(sortedBy("Cost", true)).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByName("An agent", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Name", []dashboardv2.DynamicConfigValue{columnWidth(220)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noRecordsCell))
}

func usageAgents() *dashboardv2.PanelBuilder {
	return panel("Agents",
		"Each agent's newest of skyggn's agent records with the cost_usd of its api_request records, from the newest 5000 records. Tokens: an agent's whole run, not the range's. Red: a cache read under 90%; shows the id where the name was not sent. Needs: agents. More with requests.",
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
				" | session_id=~\"$session\" | session_id!~\"$sample\""+
				" | label_format agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`, workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`", 5000)),
			query("B", lokiInstant(queries.AgentCost)),
			noRecordsQuery(),
		).Transformations(slices.Concat(
			onRefs("A",
				extractLabels(),
				sortBy("Time", false),
				groupBy(map[string]grouping{
					"agent_id":          groupKey,
					"agent_name":        aggregate("last"),
					"workflow_name":     aggregate("last"),
					"tokens":            aggregate("last"),
					"cache_read_tokens": aggregate("last"),
					"steps":             aggregate("last"),
					"duration_ms":       aggregate("last"),
				}),
				toNumbers("tokens (last)", "cache_read_tokens (last)", "steps (last)", "duration_ms (last)"),
			),
			onRefs("B", labelsToColumns(), merge()),
			besideNoRecords(
				joinOn("agent_id"),
				withoutEmpty("agent_name (last)"),
				calculate(calculation{
					Mode:   "binary",
					Binary: &binaryOperation{Left: "cache_read_tokens (last)", Operator: "/", Right: "tokens (last)"},
					Alias:  "read share",
				}),
				calculate(calculation{
					Mode:   "binary",
					Binary: &binaryOperation{Left: "tokens (last)", Operator: "/", Right: "steps (last)"},
					Alias:  "per step",
				}),
				organize(organizeOptions{
					IndexByName: map[string]int{
						"agent_name (last)":    0,
						"workflow_name (last)": 1,
						"Value #B":             2,
						"tokens (last)":        3,
						"read share":           4,
						"steps (last)":         5,
						"per step":             6,
						"duration_ms (last)":   7,
					},
					ExcludeByName: map[string]bool{"agent_id": true, "cache_read_tokens (last)": true},
					RenameByName: map[string]string{
						"agent_name (last)":    "Agent",
						"workflow_name (last)": "Workflow",
						"tokens (last)":        "Tokens",
						"read share":           "Cache read",
						"steps (last)":         "Steps",
						"per step":             "A step",
						"duration_ms (last)":   "Time",
						"Value #B":             "Cost",
					},
				}),
			),
		)),
		tableViz("No agents").
			SortBy(sortedBy("Cost", true)).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Cache read", readShareCells).
			OverrideByName("A step", perStepCells).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Agent", []dashboardv2.DynamicConfigValue{columnWidth(260)}).
			OverrideByName("Workflow", []dashboardv2.DynamicConfigValue{columnWidth(220)}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noRecordsCell))
}

// --- the main context ---

// mainContext is the whole prompt of each main request, the largest in each interval, a line a
// session, with dashed marks at 200,000 and 1,000,000 tokens.
func mainContext() *dashboardv2.PanelBuilder {
	return panel("Main context",
		"The whole prompt (input, cache reads, cache writes) of each main-thread api_request record, the largest in each interval, a line a thread; dashed at 200,000 and 1,000,000 tokens, two window sizes: the records do not say which a thread had. Needs: sessions and requests.",
		everyMinute(query("A", lokiRange("max by (session) (max_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=~\"$session\" | session_id!~\"$sample\""+
			" | query_source=~\"sdk|repl_main_thread.*\""+
			" | label_format session=`{{substr 0 8 .session_id}}`, context=`{{add .input_tokens .cache_read_tokens .cache_creation_tokens}}`"+
			" | keep session, context | unwrap context | __error__=\"\" [$__interval]))").
			LegendFormat("{{session}}"))),
		lines().
			SpanNulls(common.BoolOrFloat64{Bool: new(true)}).
			ThresholdsStyle(common.NewGraphThresholdsStyleConfigBuilder().Mode(common.GraphThresholdsStyleModeDashed)).
			Thresholds(colorSteps("transparent", from(200000, "orange"), from(1000000, "red"))).
			Unit(units.Short).
			NoValue("No engine export"))
}
