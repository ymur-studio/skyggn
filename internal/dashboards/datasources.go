package dashboards

import (
	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/loki"
	"github.com/grafana/grafana-foundation-sdk/go/prometheus"
)

// The data sources the overview, session and usage dashboards ask. Each is a picker of one plugin,
// and a query names its data source by the picker's variable (${metrics}, ${logs}, ${traces}), never by
// a store's uid, so the person picks the Prometheus, Loki and Tempo the panels ask.
type picker struct {
	// name is the picker's variable.
	name string
	// label is the picker's label, and the export label of every query that names it.
	label string
	// pluginID is the plugin of the data sources it offers.
	pluginID string
}

var (
	metrics = picker{name: "metrics", label: "Metrics", pluginID: "prometheus"}
	logs    = picker{name: "logs", label: "Logs", pluginID: "loki"}
	traces  = picker{name: "traces", label: "Traces", pluginID: "tempo"}
)

// exportLabel is the label of a query that tells an import which data source the query asks: Grafana
// 13.3.1's import page asks the person for one data source for each value of it, and sets the picker
// the query names to the one picked.
const exportLabel = "grafana.app/export-label"

// source names the picker's variable as a query's data source.
func (p picker) source() *dashboardv2.Dashboardv2DataQueryKindDatasourceBuilder {
	return dashboardv2.NewDashboardv2DataQueryKindDatasourceBuilder().Name("${" + p.name + "}")
}

// labels are the labels of a query that names the picker: its export label.
func (p picker) labels() map[string]string {
	return map[string]string{exportLabel: p.label}
}

// query is a panel's query under its refId.
func query(refID string, q cog.Builder[dashboardv2.DataQueryKind]) cog.Builder[dashboardv2.PanelQueryKind] {
	return dashboardv2.NewTargetBuilder().RefId(refID).Query(q)
}

// data is a panel's queries.
func data(queries ...cog.Builder[dashboardv2.PanelQueryKind]) *dashboardv2.QueryGroupBuilder {
	return dashboardv2.NewQueryGroupBuilder().Targets(queries)
}

// lokiQuery asks the Logs picker's Loki the expression.
func lokiQuery(expr string) *loki.QueryV2Builder {
	return loki.NewQueryV2Builder().
		Labels(logs.labels()).
		Datasource(logs.source()).
		Expr(expr)
}

// lokiInstant asks Loki for one figure over the dashboard's range.
func lokiInstant(expr string) *loki.QueryV2Builder {
	return lokiQuery(expr).QueryType(string(loki.LokiQueryTypeInstant))
}

// lokiRange asks Loki for a figure each interval.
func lokiRange(expr string) *loki.QueryV2Builder {
	return lokiQuery(expr).QueryType(string(loki.LokiQueryTypeRange))
}

// lokiNewest asks Loki for the newest records a log query matches, at most maxLines of them.
func lokiNewest(expr string, maxLines int64) *loki.QueryV2Builder {
	return lokiRange(expr).
		MaxLines(maxLines).
		Direction(loki.LokiQueryDirectionBackward)
}

// promQuery asks the Metrics picker's Prometheus the expression.
func promQuery(expr string) *prometheus.QueryV2Builder {
	return prometheus.NewQueryV2Builder().
		Labels(metrics.labels()).
		Datasource(metrics.source()).
		Expr(expr)
}

// promInstant asks Prometheus for one figure over the dashboard's range, as a time series: an
// instant query, and not a range query.
func promInstant(expr string) *prometheus.QueryV2Builder {
	return promQuery(expr).
		Instant(true).
		Range(false).
		Format(prometheus.PromQueryFormatTimeSeries)
}

// promRange asks Prometheus for a figure each interval: a range query, and not an instant query.
func promRange(expr string) *prometheus.QueryV2Builder {
	return promQuery(expr).
		Range(true).
		Instant(false)
}
