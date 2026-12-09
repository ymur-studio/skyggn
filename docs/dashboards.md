# Working on the dashboards' Go

The four Grafana dashboards are Go code, built with Grafana's Foundation SDK (v0.0.22). The files under `grafana/dashboards/`, and the Folder they are filed in under `grafana/folders/`, are generated from that code: change the Go, never the JSON.

This page is for someone who knows some Go and Grafana: how the code is laid out, how one panel reads, and recipes for changing and extending it. Each recipe but the newer SDK's works through an example change, and quotes the messages the checks give for it.

Run every command from skyggn's folder, with Go 1.26 and the SDK in Go's module cache ([What it needs](development.md#what-it-needs)).

## The shape

Each dashboard's file is a `dashboard.grafana.app/v2` resource, the form Grafana 13 provisions from a folder, takes on its import page and gcx pushes:

- `metadata.name` is the dashboard's uid (`skyggn-overview`), and the annotation `grafana.app/folder: skyggn` files it in the folder `skyggn`.
- `spec.elements` holds the panels, each under the key `panel-<id>`.
- `spec.layout` is a grid of 24 columns that places each element once: its `x`, `y`, `width` and `height`.
- Each query names its data source by a picker's variable (`${metrics}`, `${logs}`, `${traces}`) and carries the label `grafana.app/export-label` (`Metrics`, `Logs` or `Traces`): an import asks one data source for each label.

`grafana/folders/skyggn.json` is a `folder.grafana.app/v1` Folder, `skyggn`: `cloud files` copies it with the dashboards, each picker set, into the push folder that the gcx line it prints pushes, so the folder they name is there.

| Path | What it holds |
|---|---|
| `go.mod` | `module github.com/ymur-studio/skyggn`, `go 1.26.0`, and the SDK, `github.com/grafana/grafana-foundation-sdk/go v0.0.22` |
| `cmd/skyggn-dashboards/main.go` | the command `go generate` runs: it builds every dashboard and the Folder, then writes `<dir>/<name>.json` for each dashboard and `<folders>/skyggn.json`; one that fails to build leaves both folders as they were. It takes no arguments but `-dir` and `-folders` |
| `internal/dashboards/dashboards.go` | `boards`, the list of dashboards, each with its file name and uid; `skyggnDashboard`, the settings all four share; `Render` |
| `internal/dashboards/folder.go` | the folder's name, the annotation that files a dashboard in it, and `RenderFolder` |
| `internal/dashboards/start.go`, `overview.go`, `session.go`, `usage.go` | one file a dashboard: its links, its pickers, then where each panel sits, then one function a panel |
| `internal/dashboards/layout.go` | `at`, a panel's id and place, and `place`, which adds the panels and the grid to a dashboard |
| `internal/dashboards/panels.go` | `panel`, the panel shapes, transformations and field settings the overview, session and usage dashboards share |
| `internal/dashboards/variables.go` | the pickers |
| `internal/dashboards/datasources.go` | the data sources as the pickers' variables, the export labels, and the query helpers `lokiInstant`, `lokiRange`, `lokiNewest`, `promInstant`, `promRange` |
| `internal/dashboards/links.go` | the links between the dashboards, and a field's links |
| `internal/dashboards/write.go` | the writer: two spaces of indent, no HTML escaping, a newline at the end |
| `internal/dashboards/doc.go` | what the package makes, and in what form |
| `internal/dashboards/*_test.go` | the Go tests; `theLayout` in `files_test.go` is every panel's id and place, dashboard by dashboard |
| `internal/queries/queries.go` | the query texts more than one dashboard asks, and the usage command's panel ids and texts; it imports no SDK |

From a Go function to a dashboard in Grafana:

1. A panel function returns the SDK's panel: `costAtAPIPrices()` returns a `*dashboardv2.PanelBuilder`.
2. The dashboard's function places it with `at(<id>, <x>, <y>, <width>, <height>, costAtAPIPrices())`, in the list it gives `place`.
3. `boards` in `dashboards.go` names the dashboard's function, its file and its uid.
4. `Render(name)` builds the dashboard, names it by its uid, files it in the folder, and writes its JSON through `write.go`.
5. `go generate ./...` runs `cmd/skyggn-dashboards`, which writes `grafana/dashboards/<name>.json` and `grafana/folders/skyggn.json`.
6. A running stack's Grafana reads `grafana/dashboards` every 10 s (`updateIntervalSeconds: 10` in `grafana/conf/provisioning/dashboards/dashboards.yaml`): a changed file shows with no restart.

Grafana 13.3.1 may write an error line of its own to its log as it stores a v2 dashboard, `[SHOULD NOT HAPPEN] failed to update managedFields`, followed by fields of the v2 schema: a scratch Grafana 13.3.1 that provisioned the four files and a fifth wrote it once, for one of them. The dashboard is stored whole all the same: the Grafana check reads each one back key for key.

The SDK's `dashboardv2` builders write what these dashboards need, so `links.go` holds no wrapper of its own: a link and an annotation hold a placement only when asked, and a data source picker refreshes on load when `variables.go` says so. A field's link with an internal query, `traceLink` in `links.go`, is written as a map, since no SDK type holds it; its comment says why.

To find a panel, grep its title: `grep -rn '"Tools"' internal/dashboards`. Most panel functions start `panel("<title>"`. A title in `panels.go` is a shape two dashboards share (**Background tasks**, **Workflow runs**, **Agents**): each dashboard's file places it with its own id and words (`at(12, 0, 60, 12, 7, backgroundTasksTable())`), and a change to the shape changes both. One function can serve two dashboards: the usage dashboard's **Cost at API prices** is `costAtAPIPrices` in `overview.go`. A dashboard's highest id: `grep -o 'at([0-9]*' internal/dashboards/overview.go | sort -t'(' -k2 -n | tail -1`.

## One panel, read through

`costAtAPIPrices`, in `overview.go`; the usage dashboard calls it too:

```go
// costAtAPIPrices is on the overview and the usage dashboard alike.
func costAtAPIPrices() *dashboardv2.PanelBuilder {
	return panel("Cost at API prices",
		"Each api_request record's cost_usd, summed. Cost is Claude Code's estimate at API prices, not what a plan bills. Needs: requests.",
		data(query("A", lokiInstant(queries.CostAtAPIPrices))),
		statViz().
			Unit(units.Dollars).
			Decimals(2).
			NoValue("No engine export"))
}
```

and its place, in `overview()`:

```go
		at(6, 16, 0, 4, 4, costAtAPIPrices()),
```

- `"Cost at API prices"` is its title: at most 20 characters, and the panel's key in `PANEL_NEEDS`.
- The description is its (i): one line, at most 240 characters before the tail, naming the records it reads in the contract's words, and ending ` Needs: <groups>.`, the groups a remote must be sent for the panel to draw.
- `query("A", lokiInstant(...))` is query `A`, an instant Loki query over the range, asked of the Logs picker's variable, `${logs}`, never a store's uid, and labeled `Logs`. Its text is the constant `queries.CostAtAPIPrices`.
- `statViz()`, in `panels.go`, sets what every stat shares: the last value that is not null, in the text color, with no graph. `NoValue` is what the panel says when the query answers nothing.
- `at(6, 16, 0, 4, 4, ...)` gives it the id `6`, its own on its dashboard, and its place: column 16, row 0, 4 columns wide and 4 rows high. The Grafana check and the usage command find panels by id. The usage dashboard places the same panel with `at(6, 0, 0, 4, 4, costAtAPIPrices())`.

What `go generate ./...` writes for it in `overview.json`, its first lines:

```json
      "panel-6": {
        "kind": "Panel",
        "spec": {
          "id": 6,
          "title": "Cost at API prices",
          "description": "Each api_request record's cost_usd, summed. Cost is Claude Code's estimate at API prices, not what a plan bills. Needs: requests.",
          "links": [],
          "data": {
            "kind": "QueryGroup",
            "spec": {
              "queries": [
                {
                  "kind": "PanelQuery",
                  "spec": {
                    "query": {
                      "kind": "DataQuery",
                      "group": "loki",
                      "version": "v0",
                      "labels": {
                        "grafana.app/export-label": "Logs"
                      },
                      "datasource": {
                        "name": "${logs}"
                      },
```

and, in `spec.layout`, the grid item `{"x": 16, "y": 0, "width": 4, "height": 4, "element": {"kind": "ElementReference", "name": "panel-6"}}`.

## Recipes

Every recipe ends with the same checks, the quick set:

```bash
go generate ./...
go test ./...
for s in grafana-dashboards grafana-groups grafana-usage grafana-check grafana-identity grafana-alloy-check what-leaves docs dashboard-files grafana-cloud; do node --test scripts/specs/$s.spec.mjs; done
node scripts/go-check.mjs
```

`what-leaves` fails whenever `PANEL_NEEDS` changed and its page was not written again (`node scripts/what-leaves.mjs`). Other specs read the files too, `grafana-demo` and `grafana` among them: `scripts/ci.sh` runs every spec, and it alone is the whole proof. Commit the Go, the JSON and every other file the recipe changed together.

### Change a query, a title or a description

Example: the overview's **Tools** table renamed **Tool calls**.

1. Change it in the panel's function: `panel("Tool calls",` in `toolsTable`, `overview.go`.
2. `go generate ./...`. Before it, `go test ./...` fails: `grafana/dashboards/overview.json differs from what the code builds: line 1764, file "          \"title\": \"Tools\",", code "          \"title\": \"Tool calls\","; run go generate ./...`.
3. Change what else holds the panel (below), then run the checks.

What else holds a panel by its title, id or words:

| What | Where | What fails while it differs |
|---|---|---|
| the title, as `<uid>/<title>` (a title its dashboard shows twice gets the panel's kind after it: `Agents stat`, `Agents table`) | `PANEL_NEEDS`, `scripts/lib/what-leaves.mjs` | `grafana-dashboards`: `skyggn-overview/Tools: in the map, on no dashboard` and `skyggn-overview/Tool calls: not in the map` |
| the id, the title and the queries' letters | `MUST_HAVE_DATA` or `MAY_BE_EMPTY`, `scripts/lib/grafana-check.mjs` | `grafana-check`: `skyggn-overview Tools (panel 13): now titled "Tool calls"` |
| the title, as a string, a key or inside a message | the specs: `grep -rnw "Tools" scripts/specs scripts/lib` lists every line, the maps above among them | the spec that holds it: a TypeError (`Cannot read properties of undefined (reading 'fieldConfig')`), the sort default `Tools:` in `every table opens sorted by its own default, on a column it shows`, the messages in `grafana-check`'s tests |
| the `Needs:` tail | `PANEL_NEEDS`, and what the queries read | `grafana-dashboards`: `skyggn-overview/Cost at API prices: says Needs: requests and tools. where the map says Needs: requests.` |
| `PANEL_NEEDS` | the page [What leaves this machine](what-leaves.md), written by `node scripts/what-leaves.mjs` | `what-leaves`: `the page is what the generator makes of the contract and the map, ...`, with the line that differs |
| the usage dashboard's panels 3, 9 and 21 | their ids and texts in `internal/queries`, and the ids again in `FROM_DASHBOARD`, `scripts/lib/grafana-usage.mjs` | `grafana-usage` ([A query text two dashboards share](#add-a-query-text-two-dashboards-share)) |

Examples:

- **Tools** to **Tool calls**: it takes `overview.go`, `PANEL_NEEDS`, `MUST_HAVE_DATA`, three lines of `grafana-dashboards.spec.mjs` (a list of empty words, the sort default, a panel found by title), four of `grafana-check.spec.mjs`, and the page written again. `what-leaves` fails one more test while the page is not, `readsOf reads the dashboard files by v2's own keys: ...`. The grep's other lines mean something else (a comment, a `--share` word in `grafana.spec.mjs`, an example message in `ci-summary.spec.mjs`, a planted **Tools** in `docs.spec.mjs`) and stay. Then the quick set passes, and `grafana`, the long spec, too. [grafana.md](grafana.md) names **Tools** twice; no check reads those words.
- The overview's **Workflow runs** stat made to count workflow records alone: while its description still says `or api_request records`, `grafana-dashboards` fails `names api_request records, which no target reads`. With the description fixed, the quick set passes.
- **Cost by model** made to count agents' requests alone (`| agent_id!=""`): `grafana-dashboards` fails `skyggn-overview/Cost by model: the map leaves out agents, which its queries need to draw`. `agents` added to its `PANEL_NEEDS` entry and `Needs: requests and agents.` to its description fix that, and `node scripts/what-leaves.mjs` writes the page again. One test goes on failing, `Cost by model is Cost split by model: the same records and filters, so its bars add up to Cost`: some specs hold what a panel means, and a change of meaning changes them too.
- `tool_result` added to the **Agents** stat's records fails nothing: its need stays `agents`, and no check holds that a description names all a panel reads.

### Add a panel

Example: an **API errors** table on the overview, under **Failures** (it does not ship).

1. Write its function in the dashboard's file:

   ```go
   // apiErrorsTable is the api_error records by status code, the most first.
   func apiErrorsTable() *dashboardv2.PanelBuilder {
   	return panel("API errors",
   		"The api_error records over the range, by status_code. Needs: requests.",
   		data(query("A", lokiInstant(`sum by (status_code) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}`+
   			` | event_name="api_error" | session_id=~"$session" | session_id!~"$sample" [$__range]))`))).
   			Transformations(steps(
   				merge(),
   				organize(organizeOptions{
   					ExcludeByName: map[string]bool{"Time": true},
   					IndexByName:   map[string]int{"status_code": 0, "Value": 1},
   					RenameByName:  map[string]string{"status_code": "Status", "Value": "Errors"},
   				}),
   			)),
   		tableViz("No engine export").
   			SortBy(sortedBy("Errors", true)))
   }
   ```

   `merge()` makes the one table of a Loki instant query's series, as `toolsTable` does, before `organize` names its columns. No check looks at the table as Grafana draws it.

2. Place it, with an id no panel of that dashboard has: the overview's highest is 23, so 24. In the example it goes under **Failures**, and **Groups sent**, the last row, moves down by its height: `at(24, 0, 74, 24, 5, apiErrorsTable())` and `at(23, 0, 79, 24, 6, groupsSentTable())`. An id placed twice fails `go test` (`start.json: the element panel-7 is placed 2 times`), and two panels on one cell fail it too (`start.json: panels 1 and 2 overlap ({1 0 0 12 8}, {2 11 0 12 8})`).
3. Find its groups in `grafana/contract/records.v1.json`: each record names its `group` (`api_error` is in `requests`), and `needs` lists the groups another group needs. End the description with them: `Needs: requests.`
4. `go generate ./...`. `go test ./...` then fails `TestThePlacesAreTheLayout`, `overview.json's grid is [...] not theLayout's [...]`: add `{24, 0, 74, 24, 5}` to the overview's list in `theLayout`, `files_test.go`, and change **Groups sent**'s to `{23, 0, 79, 24, 6}`. Then it passes.
5. The specs fail, each naming what to add:

| Spec | Message | Add |
|---|---|---|
| `grafana-dashboards` | `skyggn-overview/API errors: not in the map` | `'skyggn-overview/API errors': { and: ['requests'] }` to `PANEL_NEEDS` |
| `grafana-check` | `skyggn-overview: placed 1,2,...,23, on the dashboard 1,2,...,24` | `[24, 'API errors', ['A']]` to `MUST_HAVE_DATA`: the check's failing worker is refused a request, so it sends an `api_error`; or, for a panel the check's fake model cannot fill, `[24, 'API errors']` to `MAY_BE_EMPTY` with a comment saying why |
| `grafana-dashboards` | `every table opens sorted by its own default, on a column it shows`, listing `API errors` | `'API errors': { displayName: 'Errors', desc: true }` to the overview's sort defaults, `SORTS` |
| `grafana-dashboards` | `71 !== 70` and `70 !== 69` | the overview's term, 23 to 24, in the spec's two sums of panels: `23 + 15 + 7 + 25` and `23 + 15 + 25 + 6` |
| `dashboard-files` | `112 !== 111` | the count of queries the reader finds, `assert.equal(queries, 111)`, to 112 |

6. `node scripts/what-leaves.mjs` writes the page again with the new panel.

The quick set then passes, and `grafana`, the long spec, too. The Grafana check itself, which would fill the panel from a real `claude`, is outside the example.

Where a panel may go is held too. The overview's order is a test of `grafana-dashboards` (`the overview's stats, then the two charts of skyggn's records, then the engine's two, then the machine's row, then the tables, then Groups sent`): tables go from `y` 28 down, with **Groups sent** last, full width, and the same panel placed below **Groups sent** fails it.

### Add a query text two dashboards share

A text goes into `internal/queries` once a second dashboard asks it, or the usage command reads it. The example moves the API errors text, which one dashboard asks, to show what moving a text does.

1. Add a constant to `internal/queries/queries.go`, its comment naming the panels that ask it:

   ```go
   // APIErrors is the api_error records over the range by status_code (LogQL): API errors on the
   // overview.
   const APIErrors = `sum by (status_code) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}` +
   	` | event_name="api_error" | session_id=~"$session" | session_id!~"$sample" [$__range]))`
   ```

2. Ask it from each panel: `data(query("A", lokiInstant(queries.APIErrors)))`.
3. `go generate ./...`. Moving a text into `internal/queries` changes no byte of any file.

A change to a shared text changes every file that asks it: `anchored` taken out of `queries.AllTokens` changes `overview.json` and `usage.json`, and `grafana-dashboards` fails `token totals use the exact anchored form`.

The usage command, `node scripts/grafana.mjs usage`, reads three panels of `usage.json` by id, and their queries by letter:

- **Tokens by kind** (3, A to D), **Written: 5 min, 1 h** (9, A to C) and **Model and effort** (21, A).
- Each id is in two places: `TokensByKindPanel`, `WrittenPanel` and `ModelAndEffortPanel` in `internal/queries`, which `usage.go` places with `at`, and `FROM_DASHBOARD` in `scripts/lib/grafana-usage.mjs`. The specs find these panels by id too. Keep the ids: `WrittenPanel = 31` alone makes `go test` fail `TestThePlacesAreTheLayout`, since `usage.go` places the panel by that id and `theLayout` holds 9, and makes `grafana-usage` fail with `the usage dashboard has no panel 9: the usage command reads its questions there`; with `FROM_DASHBOARD` and `theLayout` changed too, some of its tests still fail, with `grafana-dashboards` and `grafana-check`.
- The command asks each text as the file holds it, so a change to a text changes its report, within the forms `dashboardQuestion` (`scripts/lib/grafana-usage.mjs`) takes: `offset 1h` added to `Written5m` makes `grafana-usage` fail with `usage.json panel 9 (Written: 5 min, 1 h) A moves its span with offset, off the report's range`.

### Add or change a picker, or a link

The pickers are in `variables.go`; a dashboard adds one with `DatasourceVariable(...)`, `QueryVariable(...)`, `CustomVariable(...)` or `TextVariable(...)`, in the order the bar shows them. Example: a **Project** picker on the overview, after **Sample**, added with `.QueryVariable(projectPicker())`:

```go
// projectPicker lists the projects of the sessions in the range, from skyggn's once-a-minute point;
// All, the default, takes in every project.
func projectPicker() *dashboardv2.QueryVariableBuilder {
	query := `label_values(skyggn_session_info{instance=~"$machine", session_id!~"$sample"}, project)`
	return dashboardv2.NewQueryVariableBuilder("project").
		Label("Project").
		Description("Each session's project, from skyggn's once-a-minute point (skyggn_session_info). Needs: sessions.").
		Refresh(dashboardv2.VariableRefreshOnTimeRangeChanged).
		Sort(dashboardv2.VariableSortAlphabeticalAsc).
		Query(promVariableQuery{promLabelValues, query}).
		Definition(query).
		IncludeAll(true).
		AllValue(".*").
		Current(option("All", "$__all"))
}
```

`promVariableQuery` asks the Metrics picker's Prometheus, with the label `Metrics`. `go test` passes. `grafana-dashboards` fails, each time on a list in it to extend:

| Test | What it says | Change |
|---|---|---|
| `every target names the data source variable of its store, ...` | the pickers' names in order, `project` added | the list of names, for the overview |
| `the Session and Machine menus' (i) say in one line what each lists ...` | the pickers' descriptions, `project` added | the descriptions, for the overview |
| `every panel and picker that reads a store ends its description with the groups it needs, ...` | `skyggn-overview/$project: not in the map`, then `70 !== 69` | `'skyggn-overview/$project': { and: ['sessions'] }` in `PANEL_NEEDS`, and the pickers' term of `23 + 15 + 25 + 6`, 6 to 7 |
| `the start-here dashboard is words alone: ...` | its plant, a menu named `Project`, is then a real picker's name, so it fails to fail | another planted name (`Team`, say) |

`what-leaves` fails too, counting the pickers (`63 panels, 7 pickers`): its count, 6 to 7, then `node scripts/what-leaves.mjs`, and the quick set and `grafana` pass. A data source picker goes through `dataSourcePicker` (`variables.go`), which opens it empty and refreshes it on load: `go test` holds both (`overview.json metrics: the data source picker's current is map[text: value:target-prometheus-a], not empty`, `overview.json metrics: the data source picker refreshes onTimeRangeChanged, not onDashboardLoad`).

A query that reads the new picker takes more: with `project=~"$project"` in the **Sessions** stat, `grafana-check` fails `skyggn-overview Sessions A: $project left unfilled` (the check fills only the variables it knows), `grafana-alloy-check` fails its dashboards proof on `$project`, and `grafana-dashboards` fails `skyggn-overview/Sessions stat: the picker $project matches project, not its own key` (each picker's keys are `PICKER_KEYS` in `scripts/lib/what-leaves.mjs`). The example stops there.

The links between the dashboards are in `links.go`, and a dashboard sets its own with `Links(...)`:

- `boardLink` keeps the time range and every picker; `pickersLink` every picker but the session; `startLink` opens the start dashboard.
- Each dashboard links to each of the others on the same range.
- A link into the session dashboard from one whose **Session** offers All is a `pickersLink`, and so is the session dashboard's link to the overview. Every other link is a `boardLink`: the session dashboard's **Usage** link keeps the session.
- `DROPS_SESSION` in `grafana-dashboards.spec.mjs` lists each `pickersLink`: a new one goes there too.

Example: the session dashboard's **Overview** link as a `boardLink`. `grafana-dashboards` fails `skyggn-overview: the session carried` (`titles, range, refresh and the links between them`) and `the Overview the words name is the header link`. A `pickersLink` that `DROPS_SESSION` does not list fails `<uid>: without the variables` and `<uid>: an address of its own`.

Every link sits in the bar above the panels, with no placement. A link told to go to the controls menu, `.Placement(dashboardv2.DashboardLinkPlacementInControlsMenu)` on the start dashboard's, makes `go test` fail `start.json: a placement at $.spec.links[0].placement`. A field's links are `fieldLink` and `fieldLinks`; a link with an internal query is written as a map, as `traceLink` is.

### Add a fifth dashboard

Example: **skyggn tools** (`skyggn-tools`), with the pickers of the other three and one panel, which passes the quick set, `grafana-demo`, `grafana`, the go stage and a scratch Grafana 13.3.1 once every step below is done. The set of dashboards is held in many places; each step names one, with what fails without it.

1. A file of its own, `internal/dashboards/tools.go`:

   ```go
   package dashboards

   import (
   	"github.com/grafana/grafana-foundation-sdk/go/cog"
   	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
   )

   // tools is the tools the sessions picked called: calls, failed calls and time by tool.
   func tools() *dashboardv2.DashboardBuilder {
   	d := skyggnDashboard("skyggn tools").
   		Links([]cog.Builder[dashboardv2.DashboardLink]{
   			boardLink("Overview", "skyggn-overview"),
   			pickersLink("Session", "skyggn-session"),
   			boardLink("Usage", "skyggn-usage"),
   			startLink(),
   		}).
   		DatasourceVariable(metricsPicker()).
   		DatasourceVariable(logsPicker()).
   		DatasourceVariable(tracesPicker()).
   		QueryVariable(machinePicker()).
   		QueryVariable(sessionsPicker()).
   		CustomVariable(samplePicker())
   	return place(d, at(13, 0, 0, 24, 12, toolsTable()))
   }
   ```

2. Its line in `boards`, `dashboards.go`: `{name: "tools", uid: "skyggn-tools", build: tools},`. `Render` names it by its uid and files it in the folder `skyggn`. A uid is 40 characters or fewer, Grafana's limit: `go test` fails a longer one (below).
3. `go test ./...` before generating fails 15 tests, the first `open ../../grafana/dashboards/tools.json: no such file or directory; run go generate ./...`, one `grafana/dashboards/tools.json is missing; run go generate ./...`. After `go generate ./...` one still fails, `theLayout holds 4 dashboards, the list 5`: add `"tools": {{13, 0, 0, 24, 12}},` to `theLayout`, `files_test.go`.
4. The links: `boardLink("Tools", "skyggn-tools")` in `start.go`, `overview.go`, `session.go` and `usage.go` (else `skyggn-tools: 0 links`), and `'skyggn-tools>skyggn-session'` in `DROPS_SESSION`, since its **Session** offers All (else `skyggn-session: without the variables`).
5. The start dashboard: a line for it in **The dashboards** (`theDashboards`, `start.go`; else `The dashboards: skyggn tools not named`), and that panel's (i), `what the four dashboards show`, made five. No check reads that count.
6. `PANEL_NEEDS`: `skyggn-tools/Tools`, `skyggn-tools/$machine` and `skyggn-tools/$session` (else `skyggn-tools/Tools: not in the map`, and the same for each picker); then `node scripts/what-leaves.mjs`, and its count of pickers, 6 to 8 (`64 panels, 8 pickers`).
7. `MUST_HAVE_DATA` and `MAY_BE_EMPTY`: `'skyggn-tools': [[13, 'Tools', ['A', 'C']]]` and `'skyggn-tools': []`, and the uid in the lists of their keys in `grafana-check.spec.mjs`. Without them the check needs none of its panels filled.
8. The lists of the dashboards' files and uids: in `grafana-dashboards` (`the dashboards are the four this repo provisions, and each parses`, `titles, range, refresh and the links between them`), `grafana-check` (`variables are filled as Grafana fills them, ...`), `grafana-identity` (`no panel of any dashboard reads identity`), `grafana-alloy-check` (`the dashboards proof sends every target ...`) and `dashboard-files` (and its count of queries, `114 !== 111`). Each fails with the file or uid list, `tools.json` or `skyggn-tools` added.
9. `grafana-cloud`: the files a push folder holds, `the Folder and 4 dashboards` in the line `cloud files` prints, made 5, the count of pickers it sets, `Array(9)` made `Array(12)`, and the count of names it holds to 40 characters, `assert.equal(names.length, 9)` made 11 (`11 !== 9`).
10. What `grafana-dashboards` holds of each dashboard that asks the stores, met or let off for it by uid in the test (the example lets it off): a cost stat first and **All tokens** as panel 5 (`cost comes first in the row of figures`, `the headline counts every request as All tokens; ...`), and a panel link to the session dashboard (`titles, range, refresh and the links between them`, failing with the uid alone).
11. In `grafana-dashboards`: a sort default for its table in `SORTS`; a term for it in each sum, `+ 1` in `23 + 15 + 7 + 25` (its panel; `71 !== 70`) and `+ 3` in `23 + 15 + 25 + 6` (its panel and its two pickers that read a store); and one more `unwrap`, `assert.equal(count, 64)` made 65 (`65 !== 64`).
12. The docs: the [runbook](runbook.md)'s Cloud step says "every panel of the four dashboards" and its step 7 "Put the four dashboards", and `docs` fails `the four dashboards: there are 5`, once for each. Say five in both, and add `five: 5` to `NUMBERS` in `docs.spec.mjs`. The import step of [grafana.md](grafana.md#imported-by-hand) and the line on the export labels in `docs/agents/stack.md` say how many data sources an import asks of each file, and `docs` fails `docs/grafana.md: tools.json said 0 times` and the same of `docs/agents/stack.md`: give `tools.json` a sentence in the form of the others in each, that it asks two, **Metrics** and **Logs**. [grafana.md](grafana.md) and this page say four elsewhere too: no check reads those.

A scratch Grafana 13.3.1 with the stack's provider config provisions all five files, and the Grafana check's `provisionedWrong` finds nothing wrong in any.

### Move to a newer SDK release

The checks do not run this recipe: it needs the network. `go get` fills Go's module cache from the network, and changes `go.mod` and `go.sum`.

1. See the releases: `go list -m -versions github.com/grafana/grafana-foundation-sdk/go` (it asks the network).
2. `go get github.com/grafana/grafana-foundation-sdk/go@<version>`.
3. `go build ./...`: a method the release renamed or dropped fails here, by file and line.
4. `go generate ./...`, then `git diff --stat grafana/dashboards grafana/folders`, and read each changed line: the release writes a key or a default otherwise. Keep it only where Grafana reads it as before.
5. `go test ./...`. Two of its tests watch what the SDK writes on its own (read their comments first):
   - `TestTheBuildersPlaceOnlyWhenAsked` fails when a link or the Changes annotation holds a placement nobody asked for (`boardLink holds a placement: ...`), or writes none when asked (`... asked for the controls menu, wrote no placement: ...`).
   - `TestEncodeLeavesPanelTextAsWritten` fails `the SDK no longer escapes a panel's text: this test sees nothing` once the SDK stops escaping `<`, `>` and `&`: then the writer's undoing of it, `rewrite` in `write.go`, may go, with the test.
6. The specs, the go stage (`node scripts/go-check.mjs`), and the Grafana check, which provisions every file in a real Grafana.
7. Commit `go.mod`, `go.sum`, the Go and the JSON together.

If `go get` raises `go.mod`'s `go` line, the go stage is skipped on a Go older than that line.

Without the network: with `go.mod` made to name v0.0.23, which the module cache does not hold, the go stage says `skipped	github.com/grafana/grafana-foundation-sdk/go@v0.0.23 is not in the module cache: go mod download fetches it, which needs the network`, and `go test ./...` fails `missing go.sum entry for module providing package github.com/grafana/grafana-foundation-sdk/go/bargauge (imported by github.com/ymur-studio/skyggn/internal/dashboards)`.

### When a check fails

`go test ./...`:

| Message | What it means | What to do |
|---|---|---|
| `grafana/dashboards/<name>.json differs from what the code builds: line N, file "...", code "..."; run go generate ./...` | the file and the Go differ: a hand edit, or no `go generate` after a change | `go generate ./...`; make a hand edit in Go instead |
| `grafana/dashboards/<name>.json is missing; run go generate ./...`, and `open ../../grafana/dashboards/<name>.json: no such file or directory; run go generate ./...` | a dashboard of `boards` has no file | `go generate ./...` |
| `grafana/dashboards/<file> is no file the code writes: build it in Go and add it to the list in dashboards.go, or remove it` | a `.json` file in `grafana/dashboards` or `grafana/folders`, or a folder under one, that the code does not write: Grafana provisions every `.json` under `grafana/dashboards`, and `cloud files` copies every `.json` at the top of either folder into the push folder | remove it, or build it in Go |
| `<a> and <b> both have the uid <uid>` | two dashboards with one uid | give each its own |
| `<what> is <n> bytes long: Grafana takes a name of 40 characters or fewer ("<name>")` | a uid in `boards` or the Folder's name, `folderName` in `folder.go`, is longer than Grafana takes (a scratch Grafana 13.3.1 refused to provision a uid of 41) | shorten it, everywhere it is named |
| `<file>: a placement at $.spec.links[0].placement` | a link or an annotation told to go to the controls menu | take the `Placement(...)` off |
| `<file>: the element panel-<id> is placed 2 times`, or `the grid places <key>, which is no element` | an id given to two panels, or a cell with no panel | give each panel its own id |
| `<file>'s grid item <i> spec holds <key>; it may hold x, y, width, height, element alone`, `... is a "<kind>", not a GridLayoutItem`, `... names a "<kind>", not an ElementReference`, `... element holds no name`, or `...: <key> is <value>, not a whole number` | a grid item made otherwise than by `at` and `place` (a `repeat`, another kind of item, a place not a whole number) | place the panel with `at` in `place` alone |
| `<file>'s grid is [...] not theLayout's [...]`, or `theLayout holds 4 dashboards, the list 5` | a panel placed, moved or added in the Go but not in `theLayout` | change `theLayout` in `files_test.go` with it |
| `<what>: panels <a> and <b> overlap (...)`, or `panel <id> at ... is outside the 24 columns or has no size` | two panels on one cell, or one off the grid | its `at(...)` |
| `<file> $.spec.elements.panel-<id>.spec.data.spec.queries[0].spec.query: the query asks map[name:${logs}] and carries the export label <nil>, not Logs` | a query built without its picker's label | build it with `lokiQuery`, `promQuery` or a helper on them, or give it its picker's `labels()` and `source()` as they do |
| `<file> ...: an instant Prometheus query with range <nil>, not false` | an instant Prometheus query that does not say it is no range query | `promInstant` |
| `<file> is filed in the folder <other>, not "skyggn"` | a dashboard's folder annotation that is not the Folder's name | `Render` files every dashboard; leave its annotation to it |
| `<file> <picker>: the data source picker's current is ..., not empty`, or `refreshes onTimeRangeChanged, not onDashboardLoad` | a data source picker built otherwise than with `dataSourcePicker` | `dataSourcePicker` |

The go stage, `node scripts/go-check.mjs`, prints one line; `.ci/go.log` holds what each command said:

| Line | What it means |
|---|---|
| `passed	go1.26.10: 19 tests passed, gofmt and go vet clean, the module cache verified` | all held |
| `failed	go test: <the first failing test's line>` | as in the table above |
| `failed	go vet: <file:line: what>` | the code does not build, or `go vet` found a fault in it; `go vet` runs before `go test` |
| `failed	gofmt would change internal/dashboards/start.go: run gofmt -w on it` | a file is not gofmt's layout |
| `failed	go mod download changed go.sum, and the stage put back what it found: run go mod download and commit go.sum` | `go.sum` lacks a hash; the go stage leaves `go.mod` and `go.sum` as it found them |
| `skipped	no go on the PATH: the dashboards' code was not checked` | no Go; with `SKYGGN_WANT_GO=1` it fails instead (`...; SKYGGN_WANT_GO=1 wants it run`) |
| `skipped	<module>@<version> is not in the module cache: go mod download fetches it, which needs the network` | the SDK `go.mod` names is not in the cache |

The specs:

| Spec and message | What it means | What to do |
|---|---|---|
| `grafana-dashboards`: `<uid>/<title>: not in the map`, or `in the map, on no dashboard` | a panel or picker with no `PANEL_NEEDS` entry, or an entry with no panel | add or rename the entry |
| `grafana-dashboards`: `says Needs: X. where the map says Needs: Y.`, or `no Needs tail, the map says ...` | the description's tail and `PANEL_NEEDS` differ | make the tail say what the map says |
| `grafana-dashboards`: `the map leaves out <group>, which its queries need to draw` | the queries read a group the map does not name | add it to the map and the tail |
| `grafana-dashboards`: `the map says <group>, which its queries do not read` | the map names a group no query reads | take it off the map and the tail |
| `grafana-dashboards`: `names <records>, which no target reads` | the description names records no query reads | fix the description or the query |
| `grafana-dashboards`: a bare count, `71 !== 70` | the spec counts panels, pickers or `unwrap`s, as sums a term a dashboard (`23 + 15 + 7 + 25`, `23 + 15 + 25 + 6`, whose 6 is the pickers) or as `assert.equal(count, 64)` | change the term when the change was meant |
| `grafana-dashboards`: `Cannot read properties of undefined (reading '...')` | a test looks a panel up by a title that changed | that test's title |
| `grafana-dashboards`: `a variable`, `an annotation` or `<title>: asks a store`, for the start-here dashboard | the start dashboard holds a picker, an annotation or a query | it is words alone: put those on another dashboard |
| `grafana-dashboards`: `<uid>: the session carried` | a link `DROPS_SESSION` lists keeps the session | `pickersLink` |
| `grafana-dashboards`: `<uid>: without the variables`, `<uid>: an address of its own` | a `pickersLink` that `DROPS_SESSION` does not list | `boardLink`, or add the link to `DROPS_SESSION` |
| `grafana-check`: `<uid> <title> (panel <id>): now titled "<new>"` | `MUST_HAVE_DATA` names the panel by a title it does not have | its entry |
| `grafana-check`: `<uid>: placed <ids>, on the dashboard <ids>` | a panel in neither `MUST_HAVE_DATA` nor `MAY_BE_EMPTY` | add it to one |
| `grafana-check`: `<uid> <title> <letter>: $<name> left unfilled` | a query reads a variable the check does not fill | see the picker recipe |
| `grafana-usage`: `the usage dashboard has no panel 9: the usage command reads its questions there` | a panel the usage command reads is gone or has another id | keep its id (the shared-query recipe says where each is held) |
| `dashboard-files`: a bare count, `112 !== 111`, or a list of files | the reader of the files counts the queries and names the files | change the count or the list when the change was meant |
| `dashboard-files`, and every spec that reads the files through it: `<uid>: layout item <n>'s spec holds repeat; it may hold x, y, width, height, element alone`, `<uid>: <part> is "<kind>", not a QueryGroup` (and so for every kind), `... is of version "v1", not v0`, `... is an object, not a list`, `<uid>: layout item <n>'s x is 0.5, not a whole number` | the reader of the files (`scripts/lib/dashboard-files.mjs`) met a part in a form `place` and the SDK's builders do not write, named by the dashboard's uid and the key | build it in Go with `at`, `place` and the helpers; never edit the JSON |
| `dashboard-files` and the reader's other specs: `<uid>: panel-<id>'s data.spec.queries[<j>] is hidden (true): Grafana sends no hidden query, and the reader takes none`, or `... is disabled (true): Grafana runs no disabled transformation, and the reader takes none`; `grafana-dashboards`: `<uid> panel-<id> <letter>: hidden`, or `<uid> panel-<id> <kind>: disabled` | a query hidden or a transformation disabled: Grafana would not send or run it, so what the checks read of the panel would not be what Grafana draws | take it out of the Go: the dashboards hold neither |
| `grafana-cloud`: a list of files, `the Folder and 4 dashboards`, or `11 !== 9` | a dashboard added or removed changes what a push folder holds | the list: [Add a fifth dashboard](#add-a-fifth-dashboard) |
| `grafana-identity`, `grafana-alloy-check`: the list of files, with one added or missing | a dashboard added or removed | the list: [Add a fifth dashboard](#add-a-fifth-dashboard) |
| `what-leaves`: `line N: ...` | the page differs from `PANEL_NEEDS` | `node scripts/what-leaves.mjs` |

## What the checks hold, and what they do not

| Check | What it holds | What it needs |
|---|---|---|
| `go test ./...` | each file equals what the code builds; the two folders hold the listed files alone; each name and uid once; each uid and the Folder's name 40 characters or fewer, counted in bytes; no placement but a legend's; each element keyed by its id and placed once; the grid in the one form `place` writes (no key, kind or `repeat` beyond it, each place a whole number); the places are `theLayout` and fit the grid without overlapping; every query that names a picker carries its label; every instant Prometheus query says it is no range query; every dashboard is filed in the Folder, which is the stack's provisioning folder; data source pickers open empty and refresh on load; the writer's format; `.gitattributes`; that the SDK's links place only when asked | Go |
| the go stage, `node scripts/go-check.mjs` | `go mod verify`, gofmt, `go vet` and `go test`, with nothing fetched and `go.mod` and `go.sum` left as they are | Go and the SDK in the module cache; skipped without them |
| the quick set's specs | the queries, the descriptions and their `Needs:` tails against `PANEL_NEEDS` and the queries, the order and layout where a test holds them, the links and pickers, the usage command's panels, the panels the Grafana check needs filled, the words, the reader of the files (`dashboard-files`) and what `cloud files` writes from them (`grafana-cloud`) | Node |
| the Grafana check's `provisioned` step | a real Grafana 13.3.1 provisions each file from its own file, in the folder `skyggn`, and holds it key for key | `node scripts/grafana-check.mjs`, which starts its own stack and a real `claude` against a fake model, with the stack's programs in the cache |
| `scripts/ci.sh` | all of these, and every other test and spec, `grafana-demo` and `grafana` among them: the whole proof | all of the above |

gcx's linter reads the files too, and is no check of the repo's. Over the dashboards, with one rule off:

```bash
GCX_NO_UPDATE_NOTIFIER=1 gcx dev lint run grafana/dashboards --disable target-valid-promql
```

says `4 files linted. No violations found.`, and over `grafana/folders` `1 file linted. No violations found.` With that rule on it finds 17 violations in 3 files, each `parse error: anchored modifier is experimental and not enabled`: gcx's PromQL parser does not take the `anchored` modifier the token totals use, which the stack's Prometheus answers. Run it with telemetry off in gcx's config, as **The dashboards in Grafana Cloud** in [grafana.md](grafana.md) sets it up.

What no check holds is the drawn page. Whether a panel looks right, its columns read as named, its colors and sizes suit it, and its query answers what its title says is for a person's eye: open the dashboard on a stack with data after a change. No check holds either that a description names all a panel reads.
