package dashboards

import (
	"fmt"

	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
)

// A cell is a panel and its place on the dashboard's grid of 24 columns: x and width in columns, y and
// height in rows.
type cell struct {
	id                  int
	x, y, width, height int64
	panel               *dashboardv2.PanelBuilder
}

// at gives the panel its id and its place: column x, row y, width columns wide and height rows high.
// The id is the panel's own on its dashboard; the Grafana check and the usage command find panels by
// it.
func at(id int, x, y, width, height int64, panel *dashboardv2.PanelBuilder) cell {
	return cell{id: id, x: x, y: y, width: width, height: height, panel: panel.Id(float64(id))}
}

// elementKey is the key of a panel among the dashboard's elements, as Grafana's own conversion of a
// classic dashboard keys it: panel-<id>.
func elementKey(id int) string {
	return fmt.Sprintf("panel-%d", id)
}

// place adds the cells' panels to the dashboard, each under its key, and lays them out on a grid at
// their places, in the order given, which is the order Grafana reads them in.
func place(d *dashboardv2.DashboardBuilder, cells ...cell) *dashboardv2.DashboardBuilder {
	grid := dashboardv2.NewGridBuilder()
	for _, c := range cells {
		key := elementKey(c.id)
		d.Panel(key, c.panel)
		grid.Item(dashboardv2.GridItem(key).X(c.x).Y(c.y).Width(c.width).Height(c.height))
	}
	return d.GridLayout(grid)
}
