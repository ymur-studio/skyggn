package dashboards

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
)

// marshaled builds b and gives its JSON.
func marshaled[T any](t *testing.T, b cog.Builder[T]) string {
	t.Helper()
	v, err := b.Build()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// The SDK's dashboardv2 link and annotation builders write a placement only when asked, so the links
// in the bar above the panels and the Changes annotation stay out of the dashboard controls menu
// with no wrapper of our own; asked, each writes inControlsMenu, which TestNoPlacementButALegends
// finds in a file.
func TestTheBuildersPlaceOnlyWhenAsked(t *testing.T) {
	const placed = `"placement":"inControlsMenu"`
	for _, c := range []struct {
		what         string
		plain, asked string
	}{
		{"boardLink", marshaled[dashboardv2.DashboardLink](t, boardLink("Overview", "skyggn-overview")),
			marshaled[dashboardv2.DashboardLink](t, boardLink("Overview", "skyggn-overview").Placement(dashboardv2.DashboardLinkPlacementInControlsMenu))},
		{"pickersLink", marshaled[dashboardv2.DashboardLink](t, pickersLink("Session", "skyggn-session")),
			marshaled[dashboardv2.DashboardLink](t, pickersLink("Session", "skyggn-session").Placement(dashboardv2.DashboardLinkPlacementInControlsMenu))},
		{"changes", marshaled[dashboardv2.AnnotationQueryKind](t, changes()),
			marshaled[dashboardv2.AnnotationQueryKind](t, changes().Placement(dashboardv2.AnnotationQueryPlacementInControlsMenu))},
	} {
		if strings.Contains(c.plain, "placement") {
			t.Errorf("%s holds a placement: %s", c.what, c.plain)
		}
		if !strings.Contains(c.asked, placed) {
			t.Errorf("%s, asked for the controls menu, wrote no placement: %s", c.what, c.asked)
		}
	}
}
