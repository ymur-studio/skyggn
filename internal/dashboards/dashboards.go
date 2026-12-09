package dashboards

import (
	"fmt"

	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/resource"
)

//go:generate go run ../../cmd/skyggn-dashboards -dir ../../grafana/dashboards -folders ../../grafana/folders

// A board is one file under grafana/dashboards/: its name (the file is <name>.json), its uid (the
// resource's metadata.name, which Grafana keeps as the dashboard's uid), and the function that builds
// the dashboard.
type board struct {
	name  string
	uid   string
	build func() *dashboardv2.DashboardBuilder
}

// boards lists every dashboard, in the order cmd/skyggn-dashboards writes them.
var boards = []board{
	{name: "start", uid: "skyggn-start", build: start},
	{name: "overview", uid: "skyggn-overview", build: overview},
	{name: "session", uid: "skyggn-session", build: session},
	{name: "usage", uid: "skyggn-usage", build: usage},
}

// skyggnDashboard is a dashboard with the settings skyggn's dashboards share: tagged skyggn,
// read-only, the last six hours, drawn again every 30 s, and one crosshair across all its graphs.
func skyggnDashboard(title string) *dashboardv2.DashboardBuilder {
	return dashboardv2.NewDashboardBuilder(title).
		Tags([]string{"skyggn"}).
		Editable(false).
		CursorSync(dashboardv2.DashboardCursorSyncCrosshair).
		TimeSettings(dashboardv2.NewTimeSettingsBuilder().
			From("now-6h").
			To("now").
			AutoRefresh("30s"))
}

// Names gives the name of every dashboard, in the order they are written.
func Names() []string {
	names := make([]string, len(boards))
	for i, b := range boards {
		names[i] = b.name
	}
	return names
}

// Render builds the named dashboard and gives the bytes of its file: a dashboard.grafana.app/v2
// resource named by its uid and annotated into the folder of folder.go.
func Render(name string) ([]byte, error) {
	for _, b := range boards {
		if b.name != name {
			continue
		}
		m, err := dashboardv2.Manifest(b.uid, b.build()).
			Metadata(resource.Named(b.uid).Annotations(map[string]string{folderAnnotation: folderName})).
			Build()
		if err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		return encode(m)
	}
	return nil, fmt.Errorf("no dashboard named %q", name)
}
