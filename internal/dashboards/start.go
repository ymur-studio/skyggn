package dashboards

import (
	"strings"

	"github.com/grafana/grafana-foundation-sdk/go/cog"
	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/text"
)

// start is a dashboard of words: what the other three show and how to read them, and a link to
// each.
func start() *dashboardv2.DashboardBuilder {
	d := skyggnDashboard("skyggn start here").
		Links([]cog.Builder[dashboardv2.DashboardLink]{
			boardLink("Overview", "skyggn-overview"),
			boardLink("Session", "skyggn-session"),
			boardLink("Usage", "skyggn-usage"),
		})
	return place(d,
		at(1, 0, 0, 12, 8, theDashboards()),
		at(2, 12, 0, 12, 8, readingARecord()),
		at(3, 0, 8, 12, 8, doNotDeduplicate()),
		at(4, 12, 8, 12, 8, whatPanelsRead()),
		at(5, 0, 16, 12, 8, whatCostMeans()),
		at(6, 12, 16, 12, 8, machines()),
		at(7, 0, 24, 12, 8, changesMarks()))
}

// notePanel is a panel of Markdown words.
func notePanel(title, description string, paragraphs ...string) *dashboardv2.PanelBuilder {
	return dashboardv2.NewPanelBuilder().
		Title(title).
		Description(description).
		Visualization(text.NewVisualizationV2Builder().
			Code(text.NewCodeOptionsBuilder()).
			Content(strings.Join(paragraphs, "\n\n")))
}

func theDashboards() *dashboardv2.PanelBuilder {
	return notePanel("The dashboards",
		"Words: what the three dashboards show, where to begin, and what each picker picks.",
		"**skyggn overview**: the sessions picked: counts, cost, tokens, the agents at work, the machine's own figures, and tables of sessions, workflows, agents, tasks, tools and failures.",
		"**skyggn session**: one session: its agents over time, its agents, workflow runs, tasks, requests, tool results and failures.",
		"**skyggn usage**: what was spent and on what: cost at API prices, the cache, who spent it, avoidable spend, workflow runs and agents, the main context.",
		"The pickers: **Metrics**, **Logs** and **Traces** are the stores the panels ask; **Machine** is each forwarding machine's label (All by default); **Session** is one session, or All on Overview and Usage; **Sample** shows or hides the made-up sample sessions; **Run**, on the session dashboard, draws one workflow run alone.",
		"Open **skyggn overview** first: a row of its **Sessions** table opens that session on **skyggn session**. How to push these dashboards to another Grafana with gcx (skyggn's `cloud files` writes the files to push) or import them by hand, and how to set the links from a log line to its trace there, is in docs/grafana.md of skyggn's repository (\"The dashboards in Grafana Cloud\").")
}

func readingARecord() *dashboardv2.PanelBuilder {
	return notePanel("Reading a record",
		"Words: how to read a record in a log view, where its fields hold what it says.",
		"A log line's text is its event's name and nothing more (`claude_code.api_request`, `skyggn.agent`). What it says is in its fields: open the line to see them (`session_id`, `agent_id`, `model`, `cost_usd`, the token counts).",
		"Claude Code's records carry no level, so Grafana shows theirs as unknown; skyggn's carry one.",
		"A name shows where it was sent; where it was not, the id's first eight.")
}

func doNotDeduplicate() *dashboardv2.PanelBuilder {
	return notePanel("Do not deduplicate",
		"Words: why a log view must not deduplicate these records.",
		"Grafana's log views can hide a line equal to the one before it. With a line's text the event's name, a record right after one of its kind would be hidden.",
		"Leave **Deduplication** at **None**, in Explore and in log panels.")
}

func whatPanelsRead() *dashboardv2.PanelBuilder {
	return notePanel("What panels read",
		"Words: where each panel says what it reads.",
		"Each panel's description, the (i) beside its title, names the records it reads: Claude Code's api_request, tool_result and api_error records, skyggn's agent, workflow, task and session records, the token counter, skyggn's once-a-minute point (skyggn_session_info), the engine's spans.",
		"The machine's own figures are the `system_`, `node_` and `hw_` series.")
}

func whatCostMeans() *dashboardv2.PanelBuilder {
	return notePanel("What cost means",
		"Words: what the dashboards mean by cost.",
		"Cost is Claude Code's estimate at API prices, summed from each request's api_request record (`cost_usd`): not what a plan bills.",
		"The panels do not read Claude Code's cost counter: its value can alternate between two spellings of one figure, and Prometheus reads each fall as a reset and counts the whole value again. At a remote it is not reliable.")
}

func machines() *dashboardv2.PanelBuilder {
	return notePanel("Machines",
		"Words: how machines are told apart.",
		"Each forwarding machine needs its own label (`start --label <name>`).",
		"One that forwards with none is not listed under Machine, and All takes it in with the others; two machines with one label read as one, and so do two with none.")
}

func changesMarks() *dashboardv2.PanelBuilder {
	return notePanel("Changes",
		"Words: what the usage dashboard's Changes marks are.",
		"The usage dashboard's **Changes** marks are notes kept in the local Grafana. A push or an import carries the dashboard, not the notes, so in another Grafana they show nothing.")
}
