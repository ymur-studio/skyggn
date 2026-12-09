package dashboards

import (
	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
)

// The pickers of the overview, session and usage dashboards. Each panel asks the data sources its
// pickers name; a query of sessions' records takes the machines, sessions and sample picked in by
// the matchers it holds ($machine, $session, $sample).

// dataSourcePicker picks the data source of one plugin, again at each load of the dashboard. It holds
// no value chosen, so Grafana opens it on the first data source of its plugin it lists, and a link's
// var-<name> or the person's pick sets it (Grafana 13.3.1's scenes give a data source picker whose
// value matches none of its options its first option).
func dataSourcePicker(p picker) *dashboardv2.DatasourceVariableBuilder {
	return dashboardv2.NewDatasourceVariableBuilder(p.name).
		Label(p.label).
		PluginId(p.pluginID).
		Refresh(dashboardv2.VariableRefreshOnDashboardLoad).
		Current(option("", ""))
}

func metricsPicker() *dashboardv2.DatasourceVariableBuilder {
	return dataSourcePicker(metrics)
}

func logsPicker() *dashboardv2.DatasourceVariableBuilder {
	return dataSourcePicker(logs)
}

func tracesPicker() *dashboardv2.DatasourceVariableBuilder {
	return dataSourcePicker(traces)
}

// The kinds of question a Prometheus variable asks, as Grafana's Prometheus variable editor
// numbers them.
const (
	promLabelValues = 1
	promQueryResult = 3
)

// promVariableQuery is a Prometheus variable's question, as Grafana's Prometheus variable editor
// writes it, asked of the Metrics picker's Prometheus. SDK v0.0.22 types a panel's Prometheus query
// alone, so it is built as a query of the dashboard with a spec of its own.
type promVariableQuery struct {
	kind int
	expr string
}

var _ cog.Builder[dashboardv2.DataQueryKind] = promVariableQuery{}

func (q promVariableQuery) Build() (dashboardv2.DataQueryKind, error) {
	name := "${" + metrics.name + "}"
	k := dashboardv2.NewDataQueryKind()
	k.Group = metrics.pluginID
	k.Labels = metrics.labels()
	k.Datasource = &dashboardv2.Dashboardv2DataQueryKindDatasource{Name: &name}
	k.Spec = map[string]any{
		"qryType": q.kind,
		"query":   q.expr,
		"refId":   "PrometheusVariableQueryEditor-VariableQuery",
	}
	return *k, nil
}

// machinePicker lists each forwarding machine's label; All, the default, takes in every machine,
// one with no label among them.
func machinePicker() *dashboardv2.QueryVariableBuilder {
	query := `label_values(claude_code_token_usage_tokens_total{session_id!~"$sample"}, instance)`
	return dashboardv2.NewQueryVariableBuilder("machine").
		Label("Machine").
		Description("Each forwarding machine's label, from the token counter's instance label; a machine that forwards with no label is not listed and All takes it in. Needs: usage.").
		Refresh(dashboardv2.VariableRefreshOnTimeRangeChanged).
		Sort(dashboardv2.VariableSortAlphabeticalAsc).
		Query(promVariableQuery{promLabelValues, query}).
		Definition(query).
		IncludeAll(true).
		AllValue(".*").
		Current(option("All", "$__all"))
}

// sessionsVariable lists the sessions of the range, the one at work most recently first, each shown
// by its name or its id's first eight.
func sessionsVariable() *dashboardv2.QueryVariableBuilder {
	query := `query_result(sort_desc(topk by (session_id) (1, max by (session_id, pick) (label_replace(label_replace((timestamp(skyggn_session_info{instance=~"$machine", session_id!~"$sample"})` +
		` or max_over_time(timestamp(skyggn_session_info{instance=~"$machine", session_id!~"$sample"})[$__range:1m])) >= time() - $__range_s, "pick", "$1", "session_id", "(.+)"), "pick", "$1", "session_pick", "(.+)")))))`
	return dashboardv2.NewQueryVariableBuilder("session").
		Label("Session").
		Description("Sessions with skyggn's once-a-minute point (skyggn_session_info) in this range, the one at work most recently first; open others from the Overview's Sessions table. Needs: sessions.").
		Refresh(dashboardv2.VariableRefreshOnTimeRangeChanged).
		Sort(dashboardv2.VariableSortDisabled).
		Query(promVariableQuery{promQueryResult, query}).
		Definition(query).
		Regex(`/^(?=.*(?:\{|",)session_id="(?<value>[^"]+)")(?=.*(?:\{|",)pick="(?<text>(?:.* \| )?(?=\k<value>")(?:sample-)?[^"]{1,8}))/`)
}

// sessionsPicker is the overview's and usage's: All, the default, takes in every session.
func sessionsPicker() *dashboardv2.QueryVariableBuilder {
	return sessionsVariable().
		IncludeAll(true).
		AllValue(".*").
		Current(option("All", "$__all"))
}

// sessionPicker is the session dashboard's: one session, with no All. It holds no value chosen, so
// Grafana opens it on the first session offered, and a link's var-session sets it (Grafana 13.3.1's
// scenes MultiValueVariable.js gives a picker of one value with none of its options chosen its first
// option, in getDefaultSingleState).
func sessionPicker() *dashboardv2.QueryVariableBuilder {
	return sessionsVariable()
}

// runPicker is the session dashboard's text box of a workflow run: a run's id, or its first eight,
// draws that run's agents alone on Agents over time; empty, it draws every agent.
func runPicker() *dashboardv2.TextVariableBuilder {
	return dashboardv2.NewTextVariableBuilder("run").
		Label("Run").
		Description("A workflow run's id (or its first eight) to draw alone on Agents over time; empty draws every agent.")
}

// samplePicker hides the made-up sample sessions, or shows them: its value is the pattern of the
// session ids a query of sessions' records leaves out.
func samplePicker() *dashboardv2.CustomVariableBuilder {
	hidden, shown := option("hidden", "sample-.*"), option("shown", "^$")
	hidden.Selected, shown.Selected = new(true), new(false)
	return dashboardv2.NewCustomVariableBuilder("sample").
		Label("Sample").
		Query("hidden : sample-.*, shown : ^$").
		Current(option("hidden", "sample-.*")).
		Options([]dashboardv2.VariableOption{hidden, shown})
}

// option is a picker's value and the text it shows.
func option(text, value string) dashboardv2.VariableOption {
	return dashboardv2.VariableOption{
		Text:  dashboardv2.StringOrArrayOfString{String: &text},
		Value: dashboardv2.StringOrArrayOfString{String: &value},
	}
}
