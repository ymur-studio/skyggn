# Working on the dashboards' Go

The four Grafana dashboards are Go code, built with Grafana's Foundation SDK (v0.0.22). The files under `grafana/dashboards/`, and the Folder they are filed in under `grafana/folders/`, are generated from that code: change the Go, never the JSON.

This page is for someone who knows some Go and Grafana. Run every command from skyggn's folder, with Go 1.26 and the SDK in Go's module cache ([What it needs](development.md#what-it-needs)).

## The shape

Each dashboard's file is a `dashboard.grafana.app/v2` resource, the form Grafana 13 provisions from a folder, takes on its import page and gcx pushes:

- `metadata.name` is the dashboard's uid (`skyggn-overview`), and the annotation `grafana.app/folder: skyggn` files it in the folder `skyggn`.
- `spec.elements` holds the panels, each under the key `panel-<id>`.
- `spec.layout` is a grid of 24 columns that places each element once: its `x`, `y`, `width` and `height`.
- Each query names its data source by a picker's variable (`${metrics}`, `${logs}`, `${traces}`), never by a store's uid, and carries the label `grafana.app/export-label` (`Metrics`, `Logs` or `Traces`): an import asks one data source for each label.

`grafana/folders/skyggn.json` is that folder, a `folder.grafana.app/v1` Folder; `cloud push` and `cloud files` copy it with the dashboards.

| Path | What it holds |
|---|---|
| `go.mod` | `module github.com/ymur-studio/skyggn`, `go 1.26.0`, and the SDK, `github.com/grafana/grafana-foundation-sdk/go v0.0.22` |
| `cmd/skyggn-dashboards/main.go` | what `go generate` runs: it builds every dashboard and the Folder, then writes all of them, or none if one fails |
| `internal/dashboards/dashboards.go` | `boards`, each dashboard's file name and uid; `skyggnDashboard`, what all four share; `Render` |
| `internal/dashboards/start.go`, `overview.go`, `session.go`, `usage.go` | one file a dashboard: its links, pickers and places, then one function a panel |
| `internal/dashboards/layout.go` | `at`, a panel's id and place, and `place` |
| `internal/dashboards/panels.go`, `variables.go`, `datasources.go` | what several dashboards share: `panel` and the panel shapes; the pickers; the export labels and the query helpers (`lokiInstant`, `promRange` and the like) |
| `internal/dashboards/folder.go`, `links.go`, `write.go` | the Folder; the links; the writer of the JSON |
| `internal/dashboards/*_test.go` | the Go tests; `theLayout` in `files_test.go` is every panel's id and place |
| `internal/queries/queries.go` | the query texts more than one dashboard asks, and the usage command's panel ids |

From a Go function to a dashboard in Grafana:

1. A panel function returns the SDK's panel: `costAtAPIPrices()` returns a `*dashboardv2.PanelBuilder`.
2. The dashboard's function places it with `at(<id>, <x>, <y>, <width>, <height>, costAtAPIPrices())`, in the list it gives `place`.
3. `boards` in `dashboards.go` names the dashboard's function, its file and its uid.
4. `Render(name)` builds the dashboard, names it by its uid, files it in the folder and writes its JSON.
5. `go generate ./...` writes `grafana/dashboards/<name>.json` and `grafana/folders/skyggn.json`.
6. A running stack's Grafana reads `grafana/dashboards` every 10 s (`grafana/conf/provisioning/dashboards/dashboards.yaml`): a changed file shows with no restart.

Never leave a stray `.json` in either folder: Grafana provisions every `.json` under `grafana/dashboards`, and `cloud push` and `cloud files` copy every `.json` at the top of either folder into what you push. `go test` fails on any file the code does not write.

Grafana may log `[SHOULD NOT HAPPEN] failed to update managedFields` as it stores a v2 dashboard. The line is harmless: the dashboard is stored whole.

To find a panel, grep its title: `grep -rn '"Tools"' internal/dashboards`. A title in `panels.go` is a shape two dashboards share, each placing it with its own id and words. One function can serve two dashboards: the usage dashboard's **Cost at API prices** is `costAtAPIPrices` in `overview.go`. A dashboard's highest id: `grep -o 'at([0-9]*' internal/dashboards/overview.go | sort -t'(' -k2 -n | tail -1`.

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
- `query("A", lokiInstant(...))` is query `A`, an instant Loki query over the range, asked of the Logs picker's variable, `${logs}`, and labeled `Logs`. Its text is the constant `queries.CostAtAPIPrices`.
- `statViz()`, in `panels.go`, sets what every stat shares: the last value that is not null, in the text color, with no graph. `NoValue` is what the panel says when the query answers nothing.
- `at(6, 16, 0, 4, 4, ...)` gives it the id `6`, its own on its dashboard, and its place: column 16, row 0, 4 columns wide and 4 rows high. The Grafana check and the usage command find panels by id.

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
export NODE_OPTIONS="--import=$PWD/scripts/specs/no-network.mjs"
for s in grafana-dashboards grafana-groups grafana-usage grafana-check grafana-identity grafana-alloy-check what-leaves docs dashboard-files doc-tables grafana-cloud; do node --test scripts/specs/$s.spec.mjs; done
node scripts/go-check.mjs
```

`what-leaves` fails whenever `PANEL_NEEDS` changed and its page was not written again. `scripts/ci.sh` runs every spec, `grafana-demo`, `grafana-stack` and `grafana-keep` among them. Commit the Go, the JSON and every other file the recipe changed together.

### Change a query, a title or a description

Example: the overview's **Tools** table renamed **Tool calls**.

1. Change it in the panel's function: `panel("Tool calls",` in `toolsTable`, `overview.go`.
2. `go generate ./...`. Until then, `go test ./...` fails, naming the line where `overview.json` differs from what the code builds.
3. Change what else holds the panel, then run the quick set:

| What | Where | What fails while it differs |
|---|---|---|
| the title, as `<uid>/<title>` (a title shown twice gets its kind after it: `Agents stat`) | `PANEL_NEEDS`, `scripts/lib/what-leaves.mjs` | `grafana-dashboards` |
| the id, the title and the queries' letters | `MUST_HAVE_DATA` or `MAY_BE_EMPTY`, `scripts/lib/grafana-check.mjs` | `grafana-check` |
| **Memory**, **Load**, **GPU** and **GPU heat and power** | `MACHINE_PANELS`, `scripts/lib/grafana-check.mjs` | `grafana-check` |
| the title in a spec | `grep -rnw "Tools" scripts/specs scripts/lib` lists every line | the spec that holds it |
| the `Needs:` tail | `PANEL_NEEDS`, and what the queries read | `grafana-dashboards` |
| `PANEL_NEEDS` | [What leaves this machine](what-leaves.md), written by `node scripts/what-leaves.mjs` | `what-leaves` |
| the usage dashboard's panels 3, 9 and 21 | `internal/queries`, and `FROM_DASHBOARD`, `scripts/lib/grafana-usage.mjs` | `grafana-usage` ([A query text two dashboards share](#add-a-query-text-two-dashboards-share)) |

A change of meaning reaches further: **Cost by model** made to count agents' requests alone also adds `agents` to its description's tail and its `PANEL_NEEDS` entry, and changes the specs that hold what that panel means.

### Add a panel

Example: an **API errors** table on the overview, under **Failures**.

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

   `merge()` makes one table of a Loki instant query's series before `organize` names its columns.

2. Place it with an id one above its dashboard's highest, as in `at(24, 0, 74, 24, 5, apiErrorsTable())`, and move what sits below it down by its height. An id placed twice, or two panels on one cell, fail `go test`.
3. Find its groups in `grafana/contract/records.v1.json`: each record names its `group` (`api_error` is in `requests`), and `needs` lists the groups another group needs. End the description with them: `Needs: requests.`
4. `go generate ./...`. `go test ./...` then fails `TestThePlacesAreTheLayout` until `theLayout` holds the new places.
5. The specs fail, each naming what to add: an entry in `PANEL_NEEDS`; the panel in `MUST_HAVE_DATA`, or in `MAY_BE_EMPTY` with a comment saying why the Grafana check cannot fill it; a sort default in `SORTS`; and the counts of panels and queries some specs keep.
6. `node scripts/what-leaves.mjs` writes [What leaves this machine](what-leaves.md) again.

A test of `grafana-dashboards` holds the overview's order: the stats, the charts, the machine's row, then the tables, with **Groups sent** last, full width.

### Add a query text two dashboards share

A text goes into `internal/queries` once a second dashboard asks it, or the usage command reads it.

1. Add a constant to `internal/queries/queries.go`, its comment naming the panels that ask it:

   ```go
   // APIErrors is the api_error records over the range by status_code (LogQL): API errors on the
   // overview.
   const APIErrors = `sum by (status_code) (count_over_time({service_name=~"claude-code.*", service_instance_id=~"$machine"}` +
   	` | event_name="api_error" | session_id=~"$session" | session_id!~"$sample" [$__range]))`
   ```

2. Ask it from each panel: `data(query("A", lokiInstant(queries.APIErrors)))`.
3. `go generate ./...`. The move changes no byte of any file.

A change to a shared text changes every file that asks it: `anchored` taken out of `queries.AllTokens` changes `overview.json` and `usage.json`, and `grafana-dashboards` fails `token totals use the exact anchored form`.

The usage command, `node scripts/grafana.mjs usage`, reads panels 3, 9 and 21 of `usage.json` by id, so keep their ids. It asks each text as the file holds it, and an `offset` or `@` in one fails `grafana-usage`.

### Add or change a picker, or a link

The pickers are in `variables.go`; a dashboard adds one with `DatasourceVariable(...)`, `QueryVariable(...)`, `CustomVariable(...)` or `TextVariable(...)`, in the order its bar shows them. Example: a **Project** picker on the overview, after **Sample**, added with `.QueryVariable(projectPicker())`:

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

`promVariableQuery` asks the Metrics picker's Prometheus, with the label `Metrics`. `grafana-dashboards` then fails on each list of the overview's pickers it holds, and `what-leaves` on its count, until each is extended. A data source picker goes through `dataSourcePicker`, which opens it empty and refreshes it on load.

A query that reads the new picker takes more: `grafana-check` and `grafana-alloy-check` fail until the Grafana check is taught to fill it, and `grafana-dashboards` until its keys are in `PICKER_KEYS` in `scripts/lib/what-leaves.mjs`.

The links are in `links.go`, and each dashboard links to each of the others on the same range:

- `boardLink` keeps the time range and every picker; `pickersLink` every picker but the session; `startLink` opens the start dashboard.
- A link into the session dashboard from one whose **Session** offers All is a `pickersLink`, and so is the session dashboard's link to the overview. Every other link is a `boardLink`.
- `DROPS_SESSION` in `grafana-dashboards.spec.mjs` lists each `pickersLink`: a new one goes there too.
- Every link sits in the bar above the panels: one placed in the controls menu fails `go test`. A field's links are `fieldLink` and `fieldLinks`.

### Add a fifth dashboard

Example: **skyggn tools** (`skyggn-tools`), with the other dashboards' pickers and one panel. The set of dashboards is held in many places; each step names one.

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

2. Its line in `boards`, `dashboards.go`: `{name: "tools", uid: "skyggn-tools", build: tools},`. A uid, like the Folder's name, is 40 characters or fewer, Grafana's limit.
3. `go generate ./...` writes `tools.json`; then `go test ./...` passes once `"tools": {{13, 0, 0, 24, 12}},` is added to `theLayout`, `files_test.go`.
4. The links: `boardLink("Tools", "skyggn-tools")` in each other dashboard's file, and `'skyggn-tools>skyggn-session'` in `DROPS_SESSION`, since its **Session** offers All.
5. A line for it in the start dashboard's **The dashboards** (`theDashboards`, `start.go`), whose (i) then says five.
6. `PANEL_NEEDS` for its panel and pickers, then `node scripts/what-leaves.mjs`; an entry in `MUST_HAVE_DATA` and `MAY_BE_EMPTY`.
7. The specs that list the dashboards' files, uids, pickers or counts each fail, naming the list to extend. `grafana-dashboards` also holds a sort default in `SORTS` and what every dashboard that asks the stores shows first. `grafana-cloud` also counts what a push sends, its fake gcx's `5 resources pushed, 0 errors` among them: with a count left at 5, its pushes end `gcx pushed 5 of the 6`.
8. `docs` fails `the four dashboards: there are 5` for each count in the [runbook](runbook.md)'s Cloud step: say five there, and add `five: 5` to `NUMBERS` in `docs.spec.mjs`.
9. `docs` fails `docs/grafana.md: tools.json said 0 times` and the same of `docs/agents/stack.md`: give `tools.json` a sentence in the form of the others in the import step of [grafana.md](grafana.md#imported-by-hand) and in the line on the export labels in `docs/agents/stack.md`.
10. The pages quote lines of `cloud push` whose counts no check reads: in the [runbook](runbook.md)'s step 7, in [grafana.md](grafana.md#pushed-with-gcx) and in `docs/agents/stack.md`, with `wrote the 5 files` there. Make `its 4 dashboards` say 5, and each count of the files, `pushed 5 of 5` among them, say 6.

### Move to a newer SDK release

This recipe needs the network, and no check runs it. `go get` fills Go's module cache from the network, and changes `go.mod` and `go.sum`.

1. See the releases: `go list -m -versions github.com/grafana/grafana-foundation-sdk/go`.
2. `go get github.com/grafana/grafana-foundation-sdk/go@<version>`.
3. `go build ./...`: a method the release renamed or dropped fails here.
4. `go generate ./...`, then `git diff --stat grafana/dashboards grafana/folders`, and read each changed line. Keep a change only where Grafana reads it as before.
5. `go test ./...`. Two tests watch what the SDK writes on its own (read their comments first): `TestTheBuildersPlaceOnlyWhenAsked`, and `TestEncodeLeavesPanelTextAsWritten`, which fails once the SDK stops escaping `<`, `>` and `&`, so that `rewrite` in `write.go` may go.
6. The quick set, and `scripts/ci.sh` for the Grafana check, which provisions every file in a real Grafana.
7. Commit `go.mod`, `go.sum`, the Go and the JSON together.

If `go get` raises `go.mod`'s `go` line, the go stage is skipped on an older Go. Offline, a release the module cache lacks makes the go stage skip and `go test ./...` fail on `go.sum`.

### When a check fails

Most messages name their fix. These do not:

| Message | What to do |
|---|---|
| `<name>.json's grid is ... not theLayout's ...` | change `theLayout` in `files_test.go` with the Go |
| `... carries the export label <nil>, not Logs` | build the query with `lokiQuery`, `promQuery` or a helper on them |
| `... an instant Prometheus query with range <nil>, not false` | build it with `promInstant` |
| `the data source picker's current is ..., not empty` | build the picker with `dataSourcePicker` |
| `<name>.json: a placement at ...` | take the link's or annotation's `Placement(...)` off |
| a bare count, such as `71 !== 70` | a spec counts panels, pickers, queries or files: change its count when the change was meant |
| `Cannot read properties of undefined` | a test finds a panel by a title that changed: give it the new title |
| `$<name> left unfilled` | see [Add or change a picker, or a link](#add-or-change-a-picker-or-a-link) |

The go stage, `node scripts/go-check.mjs`, prints one line, and `.ci/go.log` holds what each command said. Without Go, or without the SDK in the module cache, it is skipped; with `SKYGGN_WANT_GO=1` it fails instead.

## What the checks cover

- **`go test ./...`**: each file equal to what the code builds, each uid once and 40 characters or fewer, the grid against `theLayout`, the export labels, the Folder and the data source pickers.
- **The go stage**: `go mod verify`, gofmt, `go vet` and `go test`, fetching nothing.
- **The quick set's specs**: the `Needs:` tails against `PANEL_NEEDS` and the queries, the links, the pickers, the usage command's panels, and what `cloud files` writes and `cloud push` pushes.
- **The Grafana check's `provisioned` step**: the stack's real Grafana provisions each file and holds it key for key.

To lint the files with gcx, turn its telemetry off in its config, as [The dashboards in Grafana Cloud](grafana.md#the-dashboards-in-grafana-cloud) sets it up, and leave one rule off, since gcx's PromQL parser does not take the `anchored` modifier the token totals use:

```bash
GCX_NO_UPDATE_NOTIFIER=1 gcx dev lint run grafana/dashboards --disable target-valid-promql
```

No check sees how a panel draws, whether its query answers its title, or whether its description names all it reads. Open the dashboard on a stack with data after a change.
