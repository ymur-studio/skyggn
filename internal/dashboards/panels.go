package dashboards

import (
	"slices"

	"github.com/grafana/grafana-foundation-sdk/go/bargauge"
	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/common"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/stat"
	"github.com/grafana/grafana-foundation-sdk/go/table"
	"github.com/grafana/grafana-foundation-sdk/go/timeseries"
	"github.com/grafana/grafana-foundation-sdk/go/units"

	"github.com/ymur-studio/skyggn/internal/queries"
)

// The panel shapes, transformations and field settings the overview, session and usage dashboards
// share.

// panel is a panel's title, description, queries and how it draws them. Its id and its place are
// given by at.
func panel(title, description string, queries *dashboardv2.QueryGroupBuilder, viz cog.Builder[dashboardv2.VizConfigKind]) *dashboardv2.PanelBuilder {
	return dashboardv2.NewPanelBuilder().
		Title(title).
		Description(description).
		Data(queries).
		Visualization(viz)
}

// everyMinute asks the queries a figure each minute, at most 1440 points over the range.
func everyMinute(queries ...cog.Builder[dashboardv2.PanelQueryKind]) *dashboardv2.QueryGroupBuilder {
	return everyInterval("1m", queries...)
}

// everyInterval asks the queries a figure each interval, at most 1440 points over the range.
func everyInterval(interval string, queries ...cog.Builder[dashboardv2.PanelQueryKind]) *dashboardv2.QueryGroupBuilder {
	return data(queries...).QueryOptions(dashboardv2.NewQueryOptionsSpecBuilder().
		MaxDataPoints(1440).
		Interval(interval))
}

// statViz is one figure over the range, in the text color, with no graph behind it.
func statViz() *stat.VisualizationV2Builder {
	return stat.NewVisualizationV2Builder().
		ReduceOptions(lastNotNull()).
		ColorMode(common.BigValueColorModeNone).
		GraphMode(common.BigValueGraphModeNone).
		TextMode(common.BigValueTextModeValue).
		JustifyMode(common.BigValueJustifyModeCenter).
		Orientation(common.VizOrientationAuto).
		ColorScheme(fixedColor("text")).
		Thresholds(oneThreshold("text"))
}

// tableViz is a table with noValue in place of an empty one.
func tableViz(noValue string) *table.VisualizationV2Builder {
	return table.NewVisualizationV2Builder().
		Footer(common.NewTableFooterOptionsBuilder().Reducer([]string{"sum"})).
		CellOptions(autoCells()).
		NoValue(noValue)
}

// stackedBars is a figure each interval, as bars stacked by series, with every series in the
// tooltip from the largest down.
func stackedBars() *timeseries.VisualizationV2Builder {
	return timeseries.NewVisualizationV2Builder().
		Legend(shownLegend()).
		Tooltip(common.NewVizTooltipOptionsBuilder().
			Mode(common.TooltipDisplayModeMulti).
			Sort(common.SortOrderDescending)).
		DrawStyle(common.GraphDrawStyleBars).
		FillOpacity(80).
		LineWidth(1).
		BarAlignment(common.BarAlignmentCenter).
		Stacking(common.NewStackingConfigBuilder().
			Mode(common.StackingModeNormal).
			Group("A")).
		ShowPoints(common.VisibilityModeNever).
		AxisSoftMin(0).
		SpanNulls(common.BoolOrFloat64{Bool: new(false)}).
		InsertNulls(common.BoolOrFloat64{Bool: new(false)}).
		ColorScheme(paletteColors())
}

// lastNotNull reduces each series to its last value that is not null.
func lastNotNull() *common.ReduceDataOptionsBuilder {
	return common.NewReduceDataOptionsBuilder().
		Values(false).
		Calcs([]string{"lastNotNull"}).
		Fields("")
}

// fieldsOf shows every row of the fields whose name matches pattern, one value a row: a Loki
// instant answer is one row a series.
func fieldsOf(pattern string) *common.ReduceDataOptionsBuilder {
	return common.NewReduceDataOptionsBuilder().
		Values(true).
		Fields(pattern)
}

// gaugeBars is a horizontal bar a row, named on its left and its value written beside it, in blue,
// from 0.
func gaugeBars() *bargauge.VisualizationV2Builder {
	return bargauge.NewVisualizationV2Builder().
		Orientation(common.VizOrientationHorizontal).
		DisplayMode(common.BarGaugeDisplayModeBasic).
		ValueMode(common.BarGaugeValueModeText).
		NamePlacement(common.BarGaugeNamePlacementLeft).
		ShowUnfilled(false).
		MinVizHeight(10).
		MinVizWidth(0).
		Text(common.NewVizTextDisplayOptionsBuilder().TitleSize(12).ValueSize(14)).
		Min(0).
		ColorScheme(fixedColor("blue")).
		Thresholds(oneThreshold("blue"))
}

// costBars is the cost of each row of a Loki instant answer as a bar.
func costBars() *bargauge.VisualizationV2Builder {
	return gaugeBars().
		ReduceOptions(fieldsOf("/^Value/")).
		Unit(units.Dollars).
		NoValue("No engine export")
}

// failures is a table of failure lines, newest first, each in red beside its time.
func failures(description, expr string) *dashboardv2.PanelBuilder {
	return panel("Failures", description,
		data(query("A", lokiNewest(expr, 500))).
			Transformations(steps(
				sortBy("Time", true),
				organize(organizeOptions{
					IncludeByName: map[string]bool{"Time": true, "Line": true},
					ExcludeByName: map[string]bool{},
					IndexByName:   map[string]int{"Time": 0, "Line": 1},
					RenameByName:  map[string]string{"Line": "Failure"},
				}),
			)),
		tableViz("No failures").
			SortBy(sortedBy("Time", true)).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday), columnWidth(175)}).
			OverrideByName("Failure", []dashboardv2.DynamicConfigValue{
				cellDisplay(colorTextCells()),
				{Id: "color", Value: dashboardv2.FieldColor{Mode: dashboardv2.FieldColorModeIdFixed, FixedColor: new("red")}},
			}))
}

// shownLegend is the list of series under a graph.
func shownLegend() *common.VizLegendOptionsBuilder {
	return common.NewVizLegendOptionsBuilder().ShowLegend(true)
}

func fixedColor(color string) *dashboardv2.FieldColorBuilder {
	return dashboardv2.NewFieldColorBuilder().
		Mode(dashboardv2.FieldColorModeIdFixed).
		FixedColor(color)
}

func paletteColors() *dashboardv2.FieldColorBuilder {
	return dashboardv2.NewFieldColorBuilder().Mode(dashboardv2.FieldColorModeIdPaletteClassic)
}

func thresholdColors() *dashboardv2.FieldColorBuilder {
	return dashboardv2.NewFieldColorBuilder().Mode(dashboardv2.FieldColorModeIdThresholds)
}

// oneThreshold draws every value in one color.
func oneThreshold(color string) *dashboardv2.ThresholdsConfigBuilder {
	return colorSteps(color)
}

// colorSteps draws a value in base, and from each step's value up in that step's color.
func colorSteps(base string, steps ...dashboardv2.Threshold) *dashboardv2.ThresholdsConfigBuilder {
	return dashboardv2.NewThresholdsConfigBuilder().
		Mode(dashboardv2.ThresholdsModeAbsolute).
		Steps(append([]dashboardv2.Threshold{{Color: base}}, steps...))
}

// from is a step of colorSteps: color from value up.
func from(value float64, color string) dashboardv2.Threshold {
	return dashboardv2.Threshold{Value: &value, Color: color}
}

// sortedBy sorts a table's rows by one of its columns.
func sortedBy(column string, desc bool) []cog.Builder[common.TableSortByFieldState] {
	return []cog.Builder[common.TableSortByFieldState]{
		common.NewTableSortByFieldStateBuilder().DisplayName(column).Desc(desc),
	}
}

func autoCells() common.TableCellOptions {
	return common.TableCellOptions{TableAutoCellOptions: &common.TableAutoCellOptions{
		Type: common.TableCellDisplayModeAuto,
	}}
}

// colorTextCells draws a cell's text in the color its value maps or its thresholds give.
func colorTextCells() common.TableCellOptions {
	return common.TableCellOptions{TableColorTextCellOptions: &common.TableColorTextCellOptions{
		Type: common.TableCellDisplayModeColorText,
	}}
}

// --- the tables of skyggn's records ---

// The sessions a table of skyggn's records reads: those the Session picker picks (the overview's
// tables), or the one session it holds (the session dashboard's).
type sessions int

const (
	pickedSessions sessions = iota
	chosenSession
)

// matcher is the LogQL matcher of the sessions' records.
func (s sessions) matcher() string {
	if s == chosenSession {
		return `session_id="$session"`
	}
	return `session_id=~"$session"`
}

// whyEmpty asks, as Z, why the table is empty: noRecordsQuery for the sessions picked, and
// noSessionOrRecordsQuery for the session chosen.
func (s sessions) whyEmpty() cog.Builder[dashboardv2.PanelQueryKind] {
	if s == chosenSession {
		return noSessionOrRecordsQuery()
	}
	return noRecordsQuery()
}

// whyEmptyCell draws Z's answer; noSession is what the session dashboard's table says while no
// session is chosen.
func (s sessions) whyEmptyCell(noSession string) []dashboardv2.DynamicConfigValue {
	if s == chosenSession {
		return noSessionOrRecordsCell(noSession)
	}
	return noRecordsCell
}

// stateCells colors the State column by the state.
var stateCells = []dashboardv2.DynamicConfigValue{
	mappings(stateColors()),
	cellDisplay(colorTextCells()),
}

// taskRows is a row for each background task of the sessions, from its newest of skyggn's task
// records among the newest 5000: name, kind, state, time and start, the newest first.
func taskRows(description string, s sessions) *dashboardv2.PanelBuilder {
	return panel("Background tasks", description,
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"task\""+
				" | "+s.matcher()+" | session_id!~\"$sample\""+
				" | label_format task_name=`{{if .task_name}}{{.task_name}}{{else}}{{substr 0 8 .task_id}}{{end}}`", 5000)),
			s.whyEmpty(),
		).Transformations(besideNoRecords(
			extractLabels(),
			sortBy("Time", false),
			groupBy(map[string]grouping{
				"task_id":     groupKey,
				"task_name":   aggregate("last"),
				"task_kind":   aggregate("last"),
				"state":       aggregate("last"),
				"duration_ms": aggregate("last"),
				"started_at":  aggregate("last"),
			}),
			toNumbers("duration_ms (last)", "started_at (last)"),
			sortBy("started_at (last)", s == pickedSessions),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{"task_id": true},
				IndexByName: map[string]int{
					"task_name (last)":   0,
					"task_kind (last)":   1,
					"state (last)":       2,
					"duration_ms (last)": 3,
					"started_at (last)":  4,
				},
				RenameByName: map[string]string{
					"task_name (last)":   "Name",
					"task_kind (last)":   "Kind",
					"state (last)":       "State",
					"duration_ms (last)": "Time",
					"started_at (last)":  "Started",
				},
			}),
		)),
		tableViz("No background tasks").
			SortBy(sortedBy("Started", true)).
			Thresholds(oneThreshold("text")).
			OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
			OverrideByName("Started", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday)}).
			OverrideByName("State", stateCells).
			OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, s.whyEmptyCell("No session chosen")).
			OverrideByName("Started", []dashboardv2.DynamicConfigValue{columnWidth(165)}))
}

// runRows is a row for each workflow run of records (skyggn's workflow records of the sessions), from
// its newest record among the newest 5000: name, state, agents, ended, failed, tokens and time, the
// most tokens first. The overview's table adds when each run started. The session dashboard's keeps
// each run's id, hidden, for the link on its name, which opens the run alone on Agents over time.
func runRows(description, records string, s sessions) *dashboardv2.PanelBuilder {
	last, dropped := "started_at (last)", "workflow_run_id"
	names := map[string]string{
		"workflow_name (last)": "Name",
		"state (last)":         "State",
		"agents (last)":        "Agents",
		"agents_ended (last)":  "Ended",
		"agents_failed (last)": "Failed",
		"tokens (last)":        "Tokens",
		"duration_ms (last)":   "Time",
	}
	if s == chosenSession {
		last, dropped = "workflow_run_id", "started_at (last)"
	} else {
		names["started_at (last)"] = "Started"
	}
	t := tableViz("No workflow runs").
		SortBy(sortedBy("Tokens", true)).
		Thresholds(oneThreshold("text")).
		OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
		OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)})
	if s == pickedSessions {
		t = t.OverrideByName("Started", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday)})
	}
	t = t.OverrideByName("State", stateCells)
	if s == chosenSession {
		t = t.OverrideByName("Name", []dashboardv2.DynamicConfigValue{columnWidth(170)}).
			OverrideByName("State", []dashboardv2.DynamicConfigValue{columnWidth(90)}).
			OverrideByName("Agents", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Ended", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("Failed", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
			OverrideByName("workflow_run_id", []dashboardv2.DynamicConfigValue{hiddenColumn()}).
			OverrideByName("Name", []dashboardv2.DynamicConfigValue{fieldLinks(fieldLink("This run alone",
				"/d/skyggn-session?var-session=${session}&var-run=${__data.fields.workflow_run_id}&var-sample=${sample}&var-machine=${machine}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}&${__url_time_range}"))})
	}
	return panel("Workflow runs", description,
		data(
			query("A", lokiNewest(records, 5000)),
			s.whyEmpty(),
		).Transformations(besideNoRecords(
			extractLabels(),
			sortBy("Time", false),
			groupBy(map[string]grouping{
				"workflow_run_id": groupKey,
				"workflow_name":   aggregate("last"),
				"state":           aggregate("last"),
				"agents":          aggregate("last"),
				"agents_ended":    aggregate("last"),
				"agents_failed":   aggregate("last"),
				"tokens":          aggregate("last"),
				"duration_ms":     aggregate("last"),
				"started_at":      aggregate("last"),
			}),
			toNumbers("agents (last)", "agents_ended (last)", "agents_failed (last)", "tokens (last)",
				"duration_ms (last)", "started_at (last)"),
			sortBy("started_at (last)", s == pickedSessions),
			organize(organizeOptions{
				ExcludeByName: map[string]bool{dropped: true},
				IndexByName: map[string]int{
					"workflow_name (last)": 0,
					"state (last)":         1,
					"agents (last)":        2,
					"agents_ended (last)":  3,
					"agents_failed (last)": 4,
					"tokens (last)":        5,
					"duration_ms (last)":   6,
					last:                   7,
				},
				RenameByName: names,
			}),
		)),
		t.OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, s.whyEmptyCell("No session chosen")))
}

// A column of a table: the field it shows, and the name it is shown under.
type column struct{ field, name string }

// agentRows is a row for each agent of the sessions, from its newest of skyggn's agent records among
// the newest 5000, with the cost_usd of its api_request records that cost asks: name, type, model,
// state, cost, tokens, output, steps, tools, time, workflow and start, the newest first. The
// overview's table adds the newest record's why after the state; the session dashboard's adds what
// the agent found, last.
func agentRows(description, cost string, s sessions) *dashboardv2.PanelBuilder {
	newest := map[string]grouping{
		"agent_id":      groupKey,
		"agent_name":    aggregate("last"),
		"agent_type":    aggregate("last"),
		"model":         aggregate("last"),
		"state":         aggregate("last"),
		"tokens":        aggregate("last"),
		"output_tokens": aggregate("last"),
		"steps":         aggregate("last"),
		"tool_calls":    aggregate("last"),
		"duration_ms":   aggregate("last"),
		"workflow_name": aggregate("last"),
		"started_at":    aggregate("last"),
	}
	numbers := []string{"tokens (last)", "steps (last)", "tool_calls (last)", "duration_ms (last)", "started_at (last)"}
	order := sortBy("started_at (last)", false)
	dropped := map[string]bool{"agent_id": true, "Time": true}
	columns := []column{{"agent_name (last)", "Name"}, {"agent_type (last)", "Type"}, {"model (last)", "Model"}, {"state (last)", "State"}}
	if s == pickedSessions {
		newest["why"], newest["severity_number"] = aggregate("last"), aggregate("last")
		numbers = append(numbers, "severity_number (last)")
		order = sortBy("severity_number (last)", true)
		dropped["severity_number (last)"] = true
		columns = append(columns, column{"why (last)", "Why"})
	} else {
		newest["found"] = aggregate("last")
	}
	numbers = append(numbers, "output_tokens (last)")
	columns = append(columns,
		column{"Value #B", "Cost"},
		column{"tokens (last)", "Tokens"},
		column{"output_tokens (last)", "Output"},
		column{"steps (last)", "Steps"},
		column{"tool_calls (last)", "Tools"},
		column{"duration_ms (last)", "Time"},
		column{"workflow_name (last)", "Workflow"},
		column{"started_at (last)", "Started"},
	)
	if s == chosenSession {
		columns = append(columns, column{"found (last)", "Found"})
	}
	index, names := make(map[string]int, len(columns)), make(map[string]string, len(columns))
	for i, c := range columns {
		index[c.field], names[c.field] = i, c.name
	}
	t := tableViz("No agents").
		SortBy(sortedBy("Started", true)).
		Thresholds(oneThreshold("text")).
		OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
		OverrideByName("Time", []dashboardv2.DynamicConfigValue{unit(units.Milliseconds)}).
		OverrideByName("Started", []dashboardv2.DynamicConfigValue{unit(units.DatetimeLocalNotToday)}).
		OverrideByName("State", stateCells).
		OverrideByName("Name", []dashboardv2.DynamicConfigValue{columnWidth(190)}).
		OverrideByName("Type", []dashboardv2.DynamicConfigValue{columnWidth(140)}).
		OverrideByName("Model", []dashboardv2.DynamicConfigValue{columnWidth(140)}).
		OverrideByName("State", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
		OverrideByName("Tokens", []dashboardv2.DynamicConfigValue{columnWidth(80)}).
		OverrideByName("Steps", []dashboardv2.DynamicConfigValue{columnWidth(60)}).
		OverrideByName("Tools", []dashboardv2.DynamicConfigValue{columnWidth(60)}).
		OverrideByName("Time", []dashboardv2.DynamicConfigValue{columnWidth(90)}).
		OverrideByName("Started", []dashboardv2.DynamicConfigValue{columnWidth(165)}).
		OverrideByName("Cost", []dashboardv2.DynamicConfigValue{unit(units.Dollars)}).
		OverrideByName("Output", []dashboardv2.DynamicConfigValue{unit(units.Short)}).
		OverrideByName("Cost", []dashboardv2.DynamicConfigValue{columnWidth(70)}).
		OverrideByName("Output", []dashboardv2.DynamicConfigValue{columnWidth(70)})
	if s == chosenSession {
		t = t.OverrideByName("Workflow", []dashboardv2.DynamicConfigValue{columnWidth(130)}).
			OverrideByName("Found", []dashboardv2.DynamicConfigValue{
				{Id: "custom.inspect", Value: true},
				{Id: "custom.minWidth", Value: 200},
			})
	}
	return panel("Agents", description,
		data(
			query("A", lokiNewest("{service_name=\"skyggn\", service_instance_id=~\"$machine\"} | event_name=\"agent\""+
				" | "+s.matcher()+" | session_id!~\"$sample\""+
				" | label_format agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`, agent_type=`{{if .agent_type}}{{.agent_type}}{{else}}type not sent{{end}}`, workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`", 5000)),
			query("B", lokiInstant(cost)),
			s.whyEmpty(),
		).Transformations(slices.Concat(
			onRefs("A", extractLabels(), sortBy("Time", false), groupBy(newest), toNumbers(numbers...)),
			onRefs("B", labelsToColumns(), merge()),
			besideNoRecords(
				joinOn("agent_id"),
				withoutEmpty("agent_name (last)"),
				order,
				organize(organizeOptions{ExcludeByName: dropped, IndexByName: index, RenameByName: names}),
			),
		)),
		t.OverrideByRegexp(".*", []dashboardv2.DynamicConfigValue{noValue(" ")}).
			OverrideByQuery(noRecordsRef, s.whyEmptyCell("No session chosen: choose one in the Session menu, or open one from the Overview's Sessions table")))
}

// --- the no-records row ---

// A table of skyggn's records also asks, as Z, whether the range holds any of skyggn's records of
// the sessions picked. Where it holds none, the table shows "No skyggn records" in a row of its
// own; where it holds some, Z answers nothing and the table shows only its rows.

// noRecordsRef is the refId of the query that asks why a table is empty, and of its frame.
const noRecordsRef = "Z"

const exceptNoRecords = "/^(?!Z$)/"

func noRecordsQuery() cog.Builder[dashboardv2.PanelQueryKind] {
	return query(noRecordsRef, lokiInstant(queries.NoSkyggnRecords))
}

// besideNoRecords runs steps on every frame but Z's, gives Z's answer a column of its own, and
// merges the two.
func besideNoRecords(ts ...*dashboardv2.TransformationBuilder) []cog.Builder[dashboardv2.TransformationKind] {
	return slices.Concat(onRefs(exceptNoRecords, ts...), onRefs(noRecordsRef, organize(organizeOptions{
		IncludeByName: map[string]bool{"Value #Z": true},
		RenameByName:  map[string]string{"Value #Z": " "},
	})), steps(merge()))
}

// noRecordsCell says "No skyggn records" in Z's cell, centered, and leaves its other cells blank.
var noRecordsCell = []dashboardv2.DynamicConfigValue{
	mappings(valueTexts(shown{"1", "No skyggn records"})),
	{Id: "custom.align", Value: common.FieldTextAlignmentCenter},
	cellDisplay(autoCells()),
	noValue(" "),
}

// --- transformations ---

// A transformation's options are untyped in SDK v0.0.22, which has no type for any transformation's
// options, so the structs below write them.

func transformation(id string, options any) *dashboardv2.TransformationBuilder {
	return dashboardv2.NewTransformationBuilder().Group(id).Options(options)
}

// steps lists transformations, run in the order given on every frame.
func steps(ts ...*dashboardv2.TransformationBuilder) []cog.Builder[dashboardv2.TransformationKind] {
	out := make([]cog.Builder[dashboardv2.TransformationKind], len(ts))
	for i, t := range ts {
		out[i] = t
	}
	return out
}

// onRefs runs transformations on the frames whose refId matches: a refId, or a regular expression
// between slashes.
func onRefs(match string, ts ...*dashboardv2.TransformationBuilder) []cog.Builder[dashboardv2.TransformationKind] {
	out := make([]cog.Builder[dashboardv2.TransformationKind], len(ts))
	for i, t := range ts {
		out[i] = t.Filter(dashboardv2.MatcherConfig{Id: "byRefId", Options: match})
	}
	return out
}

func merge() *dashboardv2.TransformationBuilder {
	return transformation("merge", struct{}{})
}

type sortField struct {
	Field string `json:"field"`
	Desc  bool   `json:"desc"`
}

func sortBy(field string, desc bool) *dashboardv2.TransformationBuilder {
	return transformation("sortBy", struct {
		Fields struct{}    `json:"fields"`
		Sort   []sortField `json:"sort"`
	}{Sort: []sortField{{Field: field, Desc: desc}}})
}

// organizeOptions picks, orders and renames the columns. A map left nil is not written; an empty
// one is written as {}.
type organizeOptions struct {
	ExcludeByName map[string]bool   `json:"excludeByName,omitzero"`
	IncludeByName map[string]bool   `json:"includeByName,omitzero"`
	IndexByName   map[string]int    `json:"indexByName,omitzero"`
	RenameByName  map[string]string `json:"renameByName,omitzero"`
}

func organize(options organizeOptions) *dashboardv2.TransformationBuilder {
	return transformation("organize", options)
}

type labelFields struct {
	Source   string `json:"source"`
	Format   string `json:"format"`
	Replace  bool   `json:"replace"`
	KeepTime bool   `json:"keepTime"`
}

// extractLabels turns each log line's labels into fields, keeping its time.
func extractLabels() *dashboardv2.TransformationBuilder {
	return transformation("extractFields", labelFields{"labels", "json", true, true})
}

// labelsBesideLine adds each log line's labels as fields, keeping the line and its time.
func labelsBesideLine() *dashboardv2.TransformationBuilder {
	return transformation("extractFields", labelFields{"labels", "json", false, true})
}

// labelsWithoutTime turns each log line's labels into fields and drops the time Loki gives it, so a
// field of the record's own can be its time.
func labelsWithoutTime() *dashboardv2.TransformationBuilder {
	return transformation("extractFields", labelFields{"labels", "json", true, false})
}

// labelsToColumns turns each series' labels into columns.
func labelsToColumns() *dashboardv2.TransformationBuilder {
	return transformation("labelsToFields", struct {
		Mode string `json:"mode"`
	}{"columns"})
}

type binaryOperation struct {
	Left     string `json:"left"`
	Operator string `json:"operator"`
	Right    string `json:"right"`
}

type rowReduction struct {
	Reducer string   `json:"reducer"`
	Include []string `json:"include"`
}

type unaryOperation struct {
	Operator  string `json:"operator"`
	FieldName string `json:"fieldName"`
}

type cumulation struct {
	Reducer string `json:"reducer"`
}

// A calculation adds a field computed from others; with no alias, Grafana names it.
type calculation struct {
	Mode          string           `json:"mode"`
	Binary        *binaryOperation `json:"binary,omitempty"`
	Unary         *unaryOperation  `json:"unary,omitempty"`
	Reduce        *rowReduction    `json:"reduce,omitempty"`
	Cumulative    *cumulation      `json:"cumulative,omitempty"`
	Alias         string           `json:"alias,omitempty"`
	ReplaceFields bool             `json:"replaceFields"`
}

func calculate(c calculation) *dashboardv2.TransformationBuilder {
	return transformation("calculateField", c)
}

// valueColumn names the value of ref's series "Value #<ref>", with its labels as columns, so a
// table of several data sources can merge it with its other queries' answers.
func valueColumn(ref string) []cog.Builder[dashboardv2.TransformationKind] {
	return onRefs(ref,
		labelsToColumns(),
		calculate(calculation{
			Mode:   "binary",
			Binary: &binaryOperation{Left: "Value", Operator: "*", Right: "1"},
			Alias:  "Value #" + ref,
		}),
		organize(organizeOptions{
			ExcludeByName: map[string]bool{"Value": true},
			IndexByName:   map[string]int{},
			RenameByName:  map[string]string{},
		}),
	)
}

type grouping struct {
	Operation    string   `json:"operation"`
	Aggregations []string `json:"aggregations"`
}

// groupKey groups the rows by a field.
var groupKey = grouping{Operation: "groupby", Aggregations: []string{}}

// aggregate takes the calculations of a field over each group.
func aggregate(calculations ...string) grouping {
	return grouping{Operation: "aggregate", Aggregations: calculations}
}

func groupBy(fields map[string]grouping) *dashboardv2.TransformationBuilder {
	return transformation("groupBy", struct {
		Fields map[string]grouping `json:"fields"`
	}{fields})
}

type conversion struct {
	TargetField     string `json:"targetField"`
	DestinationType string `json:"destinationType"`
}

func toNumber(field string) conversion {
	return conversion{TargetField: field, DestinationType: "number"}
}

func toTime(field string) conversion {
	return conversion{TargetField: field, DestinationType: "time"}
}

// convert reads each field's text as the type its conversion names. With none, it changes nothing.
func convert(conversions ...conversion) *dashboardv2.TransformationBuilder {
	if conversions == nil {
		conversions = []conversion{}
	}
	return transformation("convertFieldType", struct {
		Conversions []conversion `json:"conversions"`
		Fields      struct{}     `json:"fields"`
	}{Conversions: conversions})
}

// toNumbers reads the fields' text as numbers.
func toNumbers(fields ...string) *dashboardv2.TransformationBuilder {
	conversions := make([]conversion, len(fields))
	for i, f := range fields {
		conversions[i] = toNumber(f)
	}
	return convert(conversions...)
}

func join(field, mode string) *dashboardv2.TransformationBuilder {
	return transformation("joinByField", struct {
		ByField string `json:"byField"`
		Mode    string `json:"mode"`
	}{field, mode})
}

// joinOn joins the frames into one by a field, keeping the rows of each.
func joinOn(field string) *dashboardv2.TransformationBuilder {
	return join(field, "outer")
}

// joinTabularOn joins the frames into one by a field, keeping every row of each, though two rows
// hold one value of the field.
func joinTabularOn(field string) *dashboardv2.TransformationBuilder {
	return join(field, "outerTabular")
}

// partitionBy splits the frame into one frame for each value of the fields, named by them as
// labels.
func partitionBy(fields ...string) *dashboardv2.TransformationBuilder {
	type naming struct {
		AsLabels bool `json:"asLabels"`
	}
	return transformation("partitionByValues", struct {
		Fields     []string `json:"fields"`
		KeepFields bool     `json:"keepFields"`
		Naming     naming   `json:"naming"`
	}{fields, false, naming{true}})
}

type valueFilter struct {
	FieldName string                    `json:"fieldName"`
	Config    dashboardv2.MatcherConfig `json:"config"`
}

// withoutEmpty leaves out the rows whose field is empty.
func withoutEmpty(field string) *dashboardv2.TransformationBuilder {
	return transformation("filterByValue", struct {
		Type    string        `json:"type"`
		Match   string        `json:"match"`
		Filters []valueFilter `json:"filters"`
	}{"exclude", "any", []valueFilter{{
		FieldName: field,
		Config:    dashboardv2.MatcherConfig{Id: "isNull", Options: struct{}{}},
	}}})
}

// --- field settings, for overrides ---

func unit(name string) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "unit", Value: name}
}

func decimals(n float64) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "decimals", Value: n}
}

func noValue(text string) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "noValue", Value: text}
}

func columnWidth(width float64) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "custom.width", Value: width}
}

func hiddenColumn() dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "custom.hidden", Value: true}
}

func cellDisplay(cells common.TableCellOptions) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "custom.cellOptions", Value: cells}
}

func mappings(m ...dashboardv2.ValueMapping) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "mappings", Value: m}
}

// textOverThreshold draws a value in the text color, and from over in red.
func textOverThreshold(over float64) dashboardv2.DynamicConfigValue {
	return overrideSteps("text", from(over, "red"))
}

// overrideSteps is an override's thresholds: a value in base, and from each step's value up in that
// step's color. An override's value is untyped, and Grafana 13.3.1's own conversion of a dashboard
// writes the base step of one with no value key; so does this, where the SDK's dashboardv2.Threshold
// writes a null.
func overrideSteps(base string, steps ...dashboardv2.Threshold) dashboardv2.DynamicConfigValue {
	written := []map[string]any{{"color": base}}
	for _, step := range steps {
		written = append(written, map[string]any{"value": *step.Value, "color": step.Color})
	}
	return dashboardv2.DynamicConfigValue{Id: "thresholds", Value: map[string]any{
		"mode":  dashboardv2.ThresholdsModeAbsolute,
		"steps": written,
	}}
}

// shown is a value and the text it is shown as.
type shown struct{ value, text string }

// valueTexts shows each value as its text, in the order given.
func valueTexts(texts ...shown) dashboardv2.ValueMapping {
	options := make(map[string]dashboardv2.ValueMappingResult, len(texts))
	for i, t := range texts {
		options[t.value] = dashboardv2.ValueMappingResult{Text: new(t.text), Index: new(int32(i))}
	}
	return dashboardv2.ValueMapping{ValueMap: &dashboardv2.ValueMap{Type: dashboardv2.MappingTypeValue, Options: options}}
}

// colorText is a value and the text and color it is shown in.
type colorText struct{ value, text, color string }

// valueColorTexts shows each value as its text in its color, in the order given.
func valueColorTexts(texts ...colorText) dashboardv2.ValueMapping {
	options := make(map[string]dashboardv2.ValueMappingResult, len(texts))
	for i, t := range texts {
		options[t.value] = dashboardv2.ValueMappingResult{Text: new(t.text), Color: new(t.color), Index: new(int32(i))}
	}
	return dashboardv2.ValueMapping{ValueMap: &dashboardv2.ValueMap{Type: dashboardv2.MappingTypeValue, Options: options}}
}

// valueColored shows a value as text in a color, at index among the mappings.
func valueColored(value, text, color string, index int32) dashboardv2.ValueMapping {
	return dashboardv2.ValueMapping{ValueMap: &dashboardv2.ValueMap{
		Type: dashboardv2.MappingTypeValue,
		Options: map[string]dashboardv2.ValueMappingResult{
			value: {Text: &text, Color: &color, Index: &index},
		},
	}}
}

// specialText shows the values match names (a null, a value that is not a number, or either) as
// text, in color where one is given ("" for none).
func specialText(match dashboardv2.SpecialValueMatch, text, color string) dashboardv2.ValueMapping {
	result := dashboardv2.ValueMappingResult{Text: &text, Index: new(int32(0))}
	if color != "" {
		result.Color = &color
	}
	return dashboardv2.ValueMapping{SpecialValueMap: &dashboardv2.SpecialValueMap{
		Type:    dashboardv2.MappingTypeSpecial,
		Options: dashboardv2.Dashboardv2SpecialValueMapOptions{Match: match, Result: result},
	}}
}

// The colors of the states skyggn's records say an agent, a run or a task is in: at work, and over.
var (
	atWorkColors = []stateColor{{"running", "green"}, {"quiet", "orange"}, {"waiting", "blue"}, {"stopping", "purple"}}
	overColors   = []stateColor{{"done", "text"}, {"failed", "red"}, {"stopped", "purple"}, {"ended", "text"}}
	// fadedOverColors draw an agent's time after it is over faint on a timeline, so the time at work
	// stands out.
	fadedOverColors = []stateColor{
		{"done", "rgba(128, 128, 128, 0.3)"},
		{"failed", "rgba(242, 73, 92, 0.3)"},
		{"stopped", "rgba(163, 82, 204, 0.3)"},
		{"ended", "rgba(128, 128, 128, 0.3)"},
	}
)

type stateColor struct{ state, color string }

// stateColors colors each state skyggn's records say an agent, a run or a task is in.
func stateColors() dashboardv2.ValueMapping {
	return colorByState(slices.Concat(atWorkColors, overColors))
}

// fadedStateColors colors the states as stateColors does, those of an agent that is over faint.
func fadedStateColors() dashboardv2.ValueMapping {
	return colorByState(slices.Concat(atWorkColors, fadedOverColors))
}

func colorByState(colors []stateColor) dashboardv2.ValueMapping {
	options := make(map[string]dashboardv2.ValueMappingResult, len(colors))
	for i, s := range colors {
		options[s.state] = dashboardv2.ValueMappingResult{Color: new(s.color), Index: new(int32(i))}
	}
	return dashboardv2.ValueMapping{ValueMap: &dashboardv2.ValueMap{
		Type:    dashboardv2.MappingTypeValue,
		Options: options,
	}}
}
