package dashboards

import (
	"slices"

	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/common"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/statetimeline"
	"github.com/grafana/grafana-foundation-sdk/go/tempo"
	"github.com/grafana/grafana-foundation-sdk/go/units"
)

// session is one session: its figures, its agents over time, its agents, workflow runs and
// background tasks, its requests and tool results, its failures and what it asked the person.
func session() *dashboardv2.DashboardBuilder {
	d := skyggnDashboard("skyggn session").
		Links([]cog.Builder[dashboardv2.DashboardLink]{
			pickersLink("Overview", "skyggn-overview"),
			boardLink("Usage", "skyggn-usage"),
			startLink(),
		}).
		DatasourceVariable(metricsPicker()).
		DatasourceVariable(logsPicker()).
		DatasourceVariable(tracesPicker()).
		QueryVariable(machinePicker()).
		QueryVariable(sessionPicker()).
		CustomVariable(samplePicker()).
		TextVariable(runPicker())
	return place(d,
		at(1, 0, 0, 4, 4, sessionProject()),
		at(2, 4, 0, 4, 4, sessionStarted()),
		at(3, 8, 0, 4, 4, sessionAgentsCount()),
		at(4, 12, 0, 4, 4, sessionFailedAgents()),
		at(6, 16, 0, 4, 4, sessionCost()),
		at(5, 20, 0, 4, 4, sessionTokens()),
		at(7, 0, 4, 24, 11, agentsOverTime()),
		at(8, 0, 15, 24, 15, sessionAgentsTable()),
		at(10, 0, 30, 16, 5, sessionWorkflowRuns()),
		at(9, 16, 30, 8, 11, costByAgent()),
		at(11, 0, 35, 16, 6, sessionBackgroundTasks()),
		at(12, 0, 41, 15, 9, requestsTable()),
		at(13, 15, 41, 9, 9, toolResultsTable()),
		at(15, 0, 50, 16, 6, sessionFailures()),
		at(16, 16, 50, 8, 6, askedYou()))
}

// --- with no session chosen ---

// noSessionProbe is -1 while no session is chosen (the picker empty, or All or .* from a URL) and
// nothing once one is. Its text is LogQL and PromQL alike: LogQL's grammar takes vector and
// label_replace as PromQL does, and by PromQL's docs it asks this: vector(1) is the value 1 with no labels; label_replace gives it a label c of "x" and the
// picked value, then sets c to "x" alone where that value is All or .*; "and on(c)" keeps it only
// where c is "x", as it is for an empty value too.
const noSessionProbe = `-1 * (label_replace(label_replace(vector(1), "c", "x$session", "", ""), "c", "x", "c", "x(All|[.][*])")` +
	` and on(c) label_replace(vector(1), "c", "x", "", ""))`

// noSessionChosen is the words a figure shows for the probe's -1.
func noSessionChosen() []dashboardv2.ValueMapping {
	return []dashboardv2.ValueMapping{valueTexts(shown{"-1", "No session chosen"})}
}

// noSessionQuery asks the probe as Z, so a table of the engine's records says No session chosen in
// a row of its own while none is.
func noSessionQuery() cog.Builder[dashboardv2.PanelQueryKind] {
	return query(noRecordsRef, lokiInstant(noSessionProbe))
}

// noSessionOrRecordsQuery asks, as Z, the probe or else whether the range holds none of skyggn's
// records of the session: -1 with no session chosen, 1 with no records, and nothing otherwise.
func noSessionOrRecordsQuery() cog.Builder[dashboardv2.PanelQueryKind] {
	return query(noRecordsRef, lokiInstant(noSessionProbe+
		` or on() absent_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
		` | session_id="$session" | session_id!~"$sample" [$__range])`))
}

// noSessionOrRecordsCell says Z's -1 in the words given and its 1 as No skyggn records, centered,
// and leaves its other cells blank.
func noSessionOrRecordsCell(noSession string) []dashboardv2.DynamicConfigValue {
	return []dashboardv2.DynamicConfigValue{
		mappings(valueTexts(shown{"1", "No skyggn records"}, shown{"-1", noSession})),
		{Id: "custom.align", Value: common.FieldTextAlignmentCenter},
		cellDisplay(autoCells()),
		noValue(" "),
	}
}

// noSessionCell says Z's -1 as No session chosen, centered.
var noSessionCell = []dashboardv2.DynamicConfigValue{
	mappings(noSessionChosen()...),
	{Id: "custom.align", Value: common.FieldTextAlignmentCenter},
}

// --- the figures ---

func sessionProject() *dashboardv2.PanelBuilder {
	return panel("Project",
		"The session's project from skyggn's records; No project where none was sent. Needs: sessions.",
		data(query("A", lokiInstant(`label_replace(topk(1, max by (project) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | session_id="$session" | session_id!~"$sample" | unwrap observed_timestamp`+
			` | __error__="" [$__range]))), "project", "No project", "project", "")`+
			` or on() label_replace(`+noSessionProbe+`, "project", "No session chosen", "", "")`))),
		statViz().
			ReduceOptions(fieldsOf("/^project$/")).
			Unit(units.Short).
			NoValue("No skyggn records"))
}

func sessionStarted() *dashboardv2.PanelBuilder {
	return panel("Started",
		"When the session started, from skyggn's records (session_started_at), else from its first record. Needs: sessions.",
		data(query("A", lokiInstant(`(min(min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | session_id="$session" | session_id!~"$sample" | session_started_at!=""`+
			` | unwrap session_started_at | __error__="" [$__range]))`+
			` or min(min_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | event_name="session" | session_id="$session" | session_id!~"$sample" | unwrap started_at`+
			` | __error__="" [$__range]))`+
			` or (min(min_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | session_id="$session" | session_id!~"$sample" | unwrap observed_timestamp`+
			` | __error__="" [$__range])) / 1000000)) or on() `+
			noSessionProbe))),
		statViz().
			Unit(units.DatetimeLocalNotToday).
			NoValue("No skyggn records").
			Mappings(noSessionChosen()))
}

func sessionAgentsCount() *dashboardv2.PanelBuilder {
	return panel("Agents",
		"Agents of the session with any of skyggn's agent records or api_request records, by agent_id. Needs: sessions and agents.",
		data(query("A", lokiInstant(`(count(sum by (agent_id) (count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | event_name=~"agent|api_request" | agent_id!="" | session_id="$session"`+
			` | session_id!~"$sample" [$__range])))`+
			` or (0 * sum(count_over_time({service_name=~"claude-code.*|skyggn", service_instance_id=~"$machine"}`+
			` | session_id="$session" | session_id!~"$sample" [$__range])))) or on() `+
			noSessionProbe))),
		statViz().
			Unit(units.Short).
			NoValue("No skyggn records").
			Mappings(noSessionChosen()))
}

func sessionFailedAgents() *dashboardv2.PanelBuilder {
	return panel("Failed agents",
		"Agents whose newest of skyggn's agent records says failed. Needs: sessions and agents.",
		data(query("A", lokiInstant(`(count(max by (agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | event_name="agent" | state="failed" | session_id="$session" | session_id!~"$sample"`+
			` | unwrap observed_timestamp`+
			` | __error__="" [$__range])) >= max by (agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | event_name="agent" | session_id="$session" | session_id!~"$sample"`+
			` | unwrap observed_timestamp | __error__="" [$__range])))`+
			` or (0 * count(sum by (session_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}`+
			` | session_id="$session" | session_id!~"$sample" [$__range]))))) or on() `+
			noSessionProbe))),
		statViz().
			Unit(units.Short).
			NoValue("No skyggn records").
			Mappings(noSessionChosen()))
}

func sessionCost() *dashboardv2.PanelBuilder {
	return panel("Cost at API prices",
		"Each api_request record's cost_usd of the session, summed. Cost is Claude Code's estimate at API prices, not what a plan bills. Needs: sessions and requests.",
		data(query("A", lokiInstant(`(sum(sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
			` | event_name="api_request" | session_id="$session" | session_id!~"$sample" | keep cost_usd`+
			` | unwrap cost_usd | __error__="" [$__range]))) or on() `+
			noSessionProbe))),
		statViz().
			Unit(units.Dollars).
			Decimals(2).
			NoValue("No engine export").
			Mappings(noSessionChosen()))
}

func sessionTokens() *dashboardv2.PanelBuilder {
	return panel("All tokens",
		"The session's tokens of the four kinds, from the token counter over the range. Needs: usage.",
		data(query("A", promInstant(`(sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id="$session", session_id!~"$sample"}[$__range] anchored)))`+
			` or on() `+
			noSessionProbe))),
		statViz().
			Unit(units.Short).
			NoValue("No engine export").
			Mappings(noSessionChosen()))
}

// --- over time ---

// agentsOverTime draws each agent's states as a row, named by its workflow and name with its cost,
// grouped by workflow, then start; the Run picker draws one run's agents alone.
func agentsOverTime() *dashboardv2.PanelBuilder {
	return panel("Agents over time",
		"Each agent's states from skyggn's agent records (newest 5000 records), a row an agent with the cost_usd of its api_request records; faint once over; a state with no newer one ends after 30 min; shows the id where the name was not sent. Needs: sessions and agents. More with requests.",
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
				" | session_id=\"$session\" | session_id!~\"$sample\" | workflow_run_id=~`${run:regex}.*`"+
				" | label_format row=`{{if .workflow_name}}{{.workflow_name}} · {{else if .workflow_run_id}}{{substr 0 8 .workflow_run_id}} · {{end}}{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`, order=`{{.workflow_name}} {{.workflow_run_id}} {{.started_at}} {{.agent_id}}`", 5000)),
			query("B", lokiInstant(`sum by (agent_id) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
				` | event_name="api_request" | session_id="$session" | session_id!~"$sample" | agent_id!=""`+
				` | keep agent_id, cost_usd | unwrap cost_usd | __error__="" [$__range]))`)),
		).Transformations(slices.Concat(
			onRefs("A",
				labelsBesideLine(),
				organize(organizeOptions{
					IncludeByName: map[string]bool{"Time": true, "state": true, "agent_id": true, "row": true, "order": true, "Line": true},
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{},
					RenameByName:  map[string]string{},
				}),
			),
			onRefs("B",
				labelsToColumns(),
				merge(),
				organize(organizeOptions{
					IncludeByName: map[string]bool{"agent_id": true, "Value #B": true},
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{},
					RenameByName:  map[string]string{"Value #B": "cost"},
				}),
			),
			steps(
				joinTabularOn("agent_id"),
				withoutEmpty("Time"),
				calculate(calculation{
					Mode:   "binary",
					Binary: &binaryOperation{Left: "cost", Operator: "*", Right: "100"},
					Alias:  "cents",
				}),
				calculate(calculation{
					Mode:  "unary",
					Unary: &unaryOperation{Operator: "round", FieldName: "cents"},
					Alias: "whole cents",
				}),
				calculate(calculation{
					Mode:   "binary",
					Binary: &binaryOperation{Left: "whole cents", Operator: "/", Right: "100"},
					Alias:  "dollars",
				}),
				organize(organizeOptions{
					IncludeByName: map[string]bool{"Time": true, "state": true, "agent_id": true, "row": true, "order": true, "Line": true, "dollars": true},
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{},
					RenameByName:  map[string]string{},
				}),
				sortBy("Time", false),
				sortBy("order", false),
				partitionBy("agent_id", "row", "order", "Line", "dollars"),
			),
		)),
		statetimeline.NewVisualizationV2Builder().
			RowHeight(0.8).
			Tooltip(common.NewVizTooltipOptionsBuilder().
				Mode(common.TooltipDisplayModeSingle).
				Sort(common.SortOrderNone)).
			NoValue("No agent records").
			DisplayName("${__field.labels.row} · $${__field.labels.dollars}").
			Mappings([]dashboardv2.ValueMapping{fadedStateColors()}).
			ColorScheme(thresholdColors()).
			Thresholds(oneThreshold("text")).
			InsertNulls(statetimeline.BoolOrUint32{Uint32: new(uint32(1800000))}))
}

// --- the tables ---

func sessionAgentsTable() *dashboardv2.PanelBuilder {
	return agentRows("Each agent's newest of skyggn's agent records, from the newest 5000 records, with the cost_usd of its api_request records; shows the id where the name was not sent, and says type not sent where the type was not sent. Needs: sessions and agents. More with requests and names.",
		sessionAgentCost, chosenSession)
}

// sessionAgentCost is the cost_usd of each agent's api_request records in the session, for the
// agents skyggn has a record of (LogQL).
const sessionAgentCost = `sum by (agent_id) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}` +
	` | event_name="api_request" | session_id="$session" | session_id!~"$sample" | agent_id!=""` +
	` | unwrap cost_usd | __error__="" [$__range]))` +
	` and on(agent_id) sum by (agent_id) (count_over_time({service_name="skyggn", service_instance_id=~"$machine"}` +
	` | event_name="agent" | session_id="$session" | session_id!~"$sample" [$__range]))`

func sessionWorkflowRuns() *dashboardv2.PanelBuilder {
	return runRows("Each workflow run's newest of skyggn's workflow records, from the newest 5000 records; a run's name opens it alone on Agents over time; shows the id where the name was not sent. Needs: sessions and agents.",
		sessionWorkflowRecords, chosenSession)
}

// sessionWorkflowRecords is skyggn's workflow records of the session, each run named by its
// workflow_name or, where none was sent, its id's first eight (LogQL).
const sessionWorkflowRecords = "{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"workflow\"" +
	" | session_id=\"$session\" | session_id!~\"$sample\"" +
	" | label_format workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`"

// costByAgent is a bar an agent of the session's cost, the requests of no agent as main session, so
// the bars add up to Cost at API prices.
func costByAgent() *dashboardv2.PanelBuilder {
	return panel("Cost by agent",
		"The api_request records' cost_usd by agent, the requests of no agent as main session; the bars add up to Cost at API prices; shows the id where the name was not sent. Needs: sessions, requests and agents.",
		data(query("A", lokiInstant("(sum by (agent_id) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=\"$session\" | session_id!~\"$sample\" | unwrap cost_usd"+
			" | __error__=\"\" [$__range]))) * on(agent_id) group_left(agent_name) (0 * (topk by (agent_id) (1, max by (agent_id, agent_name) (max_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"agent\" | session_id=\"$session\" | session_id!~\"$sample\""+
			" | label_format agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`"+
			" | unwrap observed_timestamp | __error__=\"\" [$__range])))) + 1)"+
			" or on(agent_id) label_replace(label_replace(sum by (agent_id) (sum_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}"+
			" | event_name=\"api_request\" | session_id=\"$session\" | session_id!~\"$sample\" | unwrap cost_usd"+
			" | __error__=\"\" [$__range])), \"agent_name\", \"$1\", \"agent_id\", \"(.{8}).*\"), \"agent_name\", \"main session\", \"agent_id\", \"\")"+
			" or on() label_replace("+
			noSessionProbe+
			`, "agent_name", " ", "", "")`))).
			Transformations(steps(
				sortBy("Value #A", true),
				organize(organizeOptions{
					ExcludeByName: map[string]bool{"agent_id": true},
					IndexByName:   map[string]int{},
					RenameByName:  map[string]string{},
				}),
			)),
		costBars().
			Mappings([]dashboardv2.ValueMapping{
				specialText(dashboardv2.SpecialValueMatchNullAndNaN, "No engine export", "none"),
				valueColored("-1", "No session chosen", "none", 1),
			}))
}

func sessionBackgroundTasks() *dashboardv2.PanelBuilder {
	return taskRows("Each background task's newest of skyggn's task records, from the newest 5000 records; shows the id where the name was not sent. Needs: sessions and agents.",
		chosenSession)
}

// agentNames is each agent of the session by name, or by its id's first eight where skyggn sent
// none, for the agents the engine's requests name (LogQL).
const agentNames = "topk by (agent_id) (1, max by (agent_id, agent_name) (max_over_time({service_name=\"skyggn\", service_instance_id=~\"$machine\"}" +
	" | event_name=\"agent\" | session_id=\"$session\" | session_id!~\"$sample\"" +
	" | label_format agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`" +
	" | unwrap observed_timestamp | __error__=\"\" [$__range])))" +
	" and on(agent_id) sum by (agent_id) (count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
	" | event_name=\"api_request\" | session_id=\"$session\" | session_id!~\"$sample\"" +
	" | agent_id!=\"\" [$__range]))" +
	" or on(agent_id) label_replace(sum by (agent_id) (count_over_time({service_name=~\"claude-code.*\", service_instance_id=~\"$machine\"}" +
	" | event_name=\"api_request\" | session_id=\"$session\" | session_id!~\"$sample\"" +
	" | agent_id!=\"\" [$__range])), \"agent_name\", \"$1\", \"agent_id\", \"(.{8}).*\")"

func requestsTable() *dashboardv2.PanelBuilder {
	return panel("Requests",
		"The session's api_request records, the newest 1000 records: model, effort, tokens, cost_usd and time; a row opens its trace; shows the id where the name was not sent. Needs: sessions and requests. More with agents, prompts and names.",
		data(
			query("A", lokiNewest(`{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="api_request"`+
				` | session_id="$session" | session_id!~"$sample"`, 1000)),
			query("B", lokiInstant(agentNames)),
			noSessionQuery(),
		).Transformations(slices.Concat(
			onRefs("A",
				labelsWithoutTime(),
				convert(toTime("event_timestamp"), toNumber("input_tokens"), toNumber("output_tokens"),
					toNumber("cache_read_tokens"), toNumber("cache_creation_tokens"), toNumber("cost_usd"),
					toNumber("duration_ms")),
				organize(organizeOptions{RenameByName: map[string]string{"event_timestamp": "Time"}}),
			),
			agentsByName(),
			besideNoRecords(
				joinTabularOn("agent_id"),
				withoutEmpty("Time"),
				sortBy("Time", true),
				organize(organizeOptions{
					IncludeByName: map[string]bool{
						"Time": true, "model": true, "input_tokens": true, "output_tokens": true,
						"cache_read_tokens": true, "cache_creation_tokens": true, "cost_usd": true,
						"duration_ms": true, "name": true, "trace_id": true, "effort": true,
					},
					ExcludeByName: map[string]bool{},
					IndexByName: map[string]int{
						"Time":                  0,
						"name":                  1,
						"model":                 2,
						"effort":                3,
						"input_tokens":          4,
						"output_tokens":         5,
						"cache_read_tokens":     6,
						"cache_creation_tokens": 7,
						"cost_usd":              8,
						"duration_ms":           9,
						"trace_id":              10,
					},
					RenameByName: map[string]string{
						"Time":                  "Time",
						"model":                 "Model",
						"input_tokens":          "Input",
						"output_tokens":         "Output",
						"cache_read_tokens":     "Cache read",
						"cache_creation_tokens": "Cache write",
						"cost_usd":              "Cost",
						"duration_ms":           "Took",
						"name":                  "Agent",
						"effort":                "Effort",
					},
				}),
			),
		)),
		tableViz("No engine export").
			SortBy(sortedBy("Time", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit("time:MMM D, HH:mm:ss")}).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
			OverrideByName("Took", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Input", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Output", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Cache read", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Cache write", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{columnWidth(130)}).
			OverrideByName("Model", []dashboardv2.DynamicConfigValue{columnWidth(125)}).
			OverrideByName("Effort", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Input", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Output", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Cache read", []dashboardv2.DynamicConfigValue{columnWidth(90)}).
			OverrideByName("Cache write", []dashboardv2.DynamicConfigValue{columnWidth(95)}).
			OverrideByName("Cost", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Took", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Agent", []dashboardv2.DynamicConfigValue{columnWidth(150)}).
			OverrideByName("trace_id", []dashboardv2.DynamicConfigValue{hiddenColumn()}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{traceLink("trace_id")}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noSessionCell))
}

// agentsByName gives B's agents a frame of agent_id and name, to join to the records' agent_id.
func agentsByName() []cog.Builder[dashboardv2.TransformationKind] {
	return onRefs("B",
		labelsToColumns(),
		merge(),
		organize(organizeOptions{
			IncludeByName: map[string]bool{"agent_id": true, "agent_name": true},
			RenameByName:  map[string]string{"agent_name": "name"},
		}),
	)
}

func toolResultsTable() *dashboardv2.PanelBuilder {
	return panel("Tool results",
		"The session's tool_result records, the newest 1000 records; a row opens its trace; shows the id where the name was not sent. Needs: sessions and tools. More with requests, agents, prompts and names.",
		data(
			query("A", lokiNewest(`{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="tool_result"`+
				` | session_id="$session" | session_id!~"$sample"`, 1000)),
			query("B", lokiInstant(agentNames)),
			noSessionQuery(),
		).Transformations(slices.Concat(
			onRefs("A",
				labelsWithoutTime(),
				convert(toTime("event_timestamp"), toNumber("duration_ms")),
				organize(organizeOptions{RenameByName: map[string]string{"event_timestamp": "Time"}}),
			),
			agentsByName(),
			besideNoRecords(
				joinTabularOn("agent_id"),
				withoutEmpty("Time"),
				sortBy("Time", true),
				organize(organizeOptions{
					IncludeByName: map[string]bool{
						"Time": true, "tool_name": true, "success": true, "duration_ms": true,
						"name": true, "trace_id": true,
					},
					ExcludeByName: map[string]bool{},
					IndexByName: map[string]int{
						"Time":        0,
						"name":        1,
						"tool_name":   2,
						"success":     3,
						"duration_ms": 4,
						"trace_id":    5,
					},
					RenameByName: map[string]string{
						"Time":        "Time",
						"tool_name":   "Tool",
						"success":     "Ok",
						"duration_ms": "Took",
						"name":        "Agent",
					},
				}),
			),
		)),
		tableViz("No engine export").
			SortBy(sortedBy("Time", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit("time:MMM D, HH:mm:ss")}).
			OverrideByName("Took", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Ok", []dashboardv2.DynamicConfigValue{
				mappings(valueColorTexts(
					colorText{"true", "yes", "text"},
					colorText{"false", "failed", "red"},
				)),
				cellDisplay(colorTextCells()),
			}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{columnWidth(130)}).
			OverrideByName("Tool", []dashboardv2.DynamicConfigValue{columnWidth(100)}).
			OverrideByName("Ok", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Took", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
			OverrideByName("Agent", []dashboardv2.DynamicConfigValue{columnWidth(170)}).
			OverrideByName("trace_id", []dashboardv2.DynamicConfigValue{hiddenColumn()}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{traceLink("trace_id")}).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, noSessionCell))
}

func sessionFailures() *dashboardv2.PanelBuilder {
	return failures("The session's api_error records and skyggn's agent records that say failed, from the newest 500 records; shows the id where the name was not sent. Needs: sessions and any of requests or agents.",
		"{service_name=~\"claude-code.*|skyggn\", service_instance_id=~\"$machine\"}"+
			" | event_name=~\"agent|api_error\" | session_id=\"$session\" | session_id!~\"$sample\""+
			" | event_name=\"api_error\" or state=\"failed\""+
			" | line_format `{{if eq .event_name \"api_error\"}}{{.model}}  {{.status_code}} {{.error}}{{else}}{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}  {{.why}}{{end}}`")
}

// askedYou is each time the session waited on the person over a second, from the engine's spans.
func askedYou() *dashboardv2.PanelBuilder {
	return panel("Asked you",
		"The engine's spans of a permission prompt (claude_code.tool.blocked_on_user) held over a second. Needs: sessions and prompts.",
		data(query("A", tempo.NewQueryV2Builder().
			Labels(traces.labels()).
			Datasource(traces.source()).
			QueryType(string(tempo.TempoQueryTypeTraceql)).
			TableType(tempo.SearchTableTypeSpans).
			Limit(50).
			Spss(100).
			Query(`{ resource.service.name =~ "claude-code.*" && span.session.id = "$session" && span.session.id !~ "$sample" && name = "claude_code.tool.blocked_on_user" && duration > 1s }`))).
			Transformations(steps(
				organize(organizeOptions{
					IncludeByName: map[string]bool{"Start time": true, "Duration": true, "traceIdHidden": true, "Spans traceIdHidden": true},
					IndexByName:   map[string]int{"Start time": 0, "Duration": 1},
					RenameByName:  map[string]string{"Start time": "Time", "Duration": "Held"},
				}),
				sortBy("Time", true),
			)),
		tableViz("None seen").
			SortBy(sortedBy("Time", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday)}).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{traceLink("traceIdHidden")}).
			OverrideByName("Held", []dashboardv2.DynamicConfigValue{unit(units.Nanoseconds)}).
			OverrideByRegexp(".*traceIdHidden", []dashboardv2.DynamicConfigValue{hiddenColumn()}))
}
