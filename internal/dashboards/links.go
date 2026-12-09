package dashboards

import "github.com/grafana/grafana-foundation-sdk/go/dashboardv2"

// The links between the dashboards: those in the bar above the panels, and those of a panel's
// fields. The SDK's dashboardv2 link builder writes no placement unless asked: Grafana 13.3.1's
// source sorts a link whose placement is inControlsMenu into the dashboard controls menu, not the bar
// above the panels.

// boardLink links to another of the dashboards, keeping the time range and the pickers' values.
func boardLink(title, uid string) *dashboardv2.DashboardLinkBuilder {
	return dashboardv2.NewDashboardLinkBuilder().
		Title(title).
		Type(dashboardv2.DashboardLinkTypeLink).
		Url("/d/" + uid).
		KeepTime(true).
		IncludeVars(true).
		Icon("dashboard")
}

// pickersLink links to another of the dashboards, keeping the time range and the machine, sample
// and data source pickers' values but not the session's.
func pickersLink(title, uid string) *dashboardv2.DashboardLinkBuilder {
	return dashboardv2.NewDashboardLinkBuilder().
		Title(title).
		Type(dashboardv2.DashboardLinkTypeLink).
		Url("/d/" + uid + "?var-machine=${machine}&var-sample=${sample}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}").
		KeepTime(true).
		Icon("dashboard")
}

// startLink links to the start dashboard, keeping the time range and the pickers' values.
func startLink() *dashboardv2.DashboardLinkBuilder {
	return boardLink("Start here", "skyggn-start").Icon("doc")
}

// fieldLink is a link of a panel's fields: its title, and the address it opens. A field's links are
// untyped in SDK v0.0.22's dashboardv2 package; dashboardv2.DataLink holds a title and an address.
func fieldLink(title, url string) dashboardv2.DataLink {
	return dashboardv2.DataLink{Title: title, Url: url}
}

// fieldLinks is an override's value of a field's links, each a fieldLink.
func fieldLinks(links ...dashboardv2.DataLink) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "links", Value: links}
}

// traceLink opens the trace whose id the row's field holds, asked of the Traces picker's data
// source: a link of a field with an internal query, which no SDK type holds, so it is written as a
// map.
func traceLink(field string) dashboardv2.DynamicConfigValue {
	return dashboardv2.DynamicConfigValue{Id: "links", Value: []map[string]any{{
		"title": "Trace",
		"url":   "",
		"internal": map[string]any{
			"datasourceUid": "${" + traces.name + "}",
			"query":         map[string]string{"query": "${__data.fields." + field + "}", "queryType": "traceql"},
		},
	}}}
}
