package dashboards

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// dir is the folder the stack provisions the dashboards from, and folders the folder of the Folder
// they are filed in, seen from this package.
var (
	dir     = filepath.Join("..", "..", "grafana", "dashboards")
	folders = filepath.Join("..", "..", "grafana", "folders")
)

// providerFile is the stack's provisioning file for the dashboards' folder.
var providerFile = filepath.Join("..", "..", "grafana", "conf", "provisioning", "dashboards", "dashboards.yaml")

// generated is a file the code writes: its folder, its path from the module's root, and what the
// code renders into it.
type generated struct {
	folder, rel string
	render      func() ([]byte, error)
}

// generatedFiles gives every file the code writes, the dashboards' and the Folder's.
func generatedFiles() []generated {
	var files []generated
	for _, name := range Names() {
		files = append(files, generated{dir, "grafana/dashboards/" + name + ".json", func() ([]byte, error) { return Render(name) }})
	}
	return append(files, generated{folders, "grafana/folders/" + FolderName() + ".json", RenderFolder})
}

// Each listed dashboard's file, and the Folder's, holds exactly the bytes the code renders.
func TestFilesEqualTheCode(t *testing.T) {
	for _, f := range generatedFiles() {
		want, err := f.render()
		if err != nil {
			t.Fatal(err)
		}
		got, err := os.ReadFile(filepath.Join(f.folder, filepath.Base(f.rel)))
		if err != nil {
			t.Fatalf("%v; run go generate ./...", err)
		}
		if !bytes.Equal(got, want) {
			t.Errorf("%s differs from what the code builds: %s; run go generate ./...", f.rel, firstDifference(got, want))
		}
	}
}

// The .json files of the dashboards' folder are the files of the listed dashboards, so every file
// Grafana provisions from it is one the code writes, and the folder of Folders holds the one Folder's
// file alone. Grafana 13.3.1 provisions each file of the folder, or of a folder under it, whose name
// ends in .json, and no other: provisioning this folder with a .DS_Store, a .txt, an upper-case
// .JSON, a file with no extension and a .json.bak beside the four files, each holding a dashboard of
// its own, provisioned none of them, and a subfolder's .json was provisioned.
func TestTheFolderHoldsTheListedDashboardsAlone(t *testing.T) {
	listed := map[string]map[string]bool{dir: {}, folders: {}}
	for _, f := range generatedFiles() {
		listed[f.folder][filepath.Base(f.rel)] = true
	}
	for _, folder := range []string{dir, folders} {
		shown := "grafana/" + filepath.Base(folder)
		held := make(map[string]bool)
		err := filepath.WalkDir(folder, func(path string, e fs.DirEntry, err error) error {
			if err != nil || e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				return err
			}
			rel, err := filepath.Rel(folder, path)
			if err != nil {
				return err
			}
			rel = filepath.ToSlash(rel)
			held[rel] = true
			if !listed[folder][rel] {
				t.Errorf("%s/%s is no file the code writes: build it in Go and add it to the list in dashboards.go, or remove it", shown, rel)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
		for name := range listed[folder] {
			if !held[name] {
				t.Errorf("%s/%s is missing; run go generate ./...", shown, name)
			}
		}
	}
}

// maxNameLength is the longest name Grafana takes for a dashboard's uid or a Folder's: Grafana
// 13.3.1 refused to provision a dashboard whose uid was 41 characters long ("uid too long, max 40
// characters") and provisioned one of 40. The test counts bytes: as many as the characters in a
// name of ASCII characters alone, more in a name holding any other.
const maxNameLength = 40

// Each dashboard of the list has a name and a uid of its own, so each file is one dashboard and
// Grafana provisions each; each dashboard's uid, in the list and in its file, and the Folder's name,
// in folder.go and in its file, is maxNameLength bytes or fewer.
func TestNamesAndUidsAreEachOnce(t *testing.T) {
	long := func(what, name string) {
		if len(name) > maxNameLength {
			t.Errorf("%s is %d bytes long: Grafana takes a name of %d characters or fewer (%q)", what, len(name), maxNameLength, name)
		}
	}
	long("the folder's name in folder.go", folderName)
	raw, err := os.ReadFile(filepath.Join(folders, FolderName()+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var folder struct {
		Metadata struct {
			Name string `json:"name"`
		} `json:"metadata"`
	}
	if err := json.Unmarshal(raw, &folder); err != nil {
		t.Fatal(err)
	}
	long("grafana/folders/"+FolderName()+".json's name", folder.Metadata.Name)
	names, uids := make(map[string]bool), make(map[string]string)
	for _, b := range boards {
		long(b.name+"'s uid in dashboards.go", b.uid)
		if names[b.name] {
			t.Errorf("dashboards.go lists %s twice", b.name)
		}
		names[b.name] = true
		if b.uid == "" {
			t.Errorf("%s has no uid", b.name)
			continue
		}
		if other, ok := uids[b.uid]; ok {
			t.Errorf("%s and %s both have the uid %s", other, b.name, b.uid)
		}
		uids[b.uid] = b.name
		got, _ := readDashboard(t, b.name)["metadata"].(map[string]any)["name"].(string)
		if got != b.uid {
			t.Errorf("%s.json is named %v, not its uid %s", b.name, got, b.uid)
		}
		long(b.name+".json's uid", got)
	}
}

// No dashboard file places a link, an annotation or anything else but a legend: Grafana 13.3.1's
// source sorts a link or an annotation whose placement is inControlsMenu into the dashboard
// controls menu, not the bar above the panels. A legend's placement says where the legend sits
// beside its panel.
func TestNoPlacementButALegends(t *testing.T) {
	for _, name := range Names() {
		for _, at := range placements(readDashboard(t, name), "$", "") {
			t.Errorf("%s.json: a placement at %s", name, at)
		}
	}
}

// placements gives the path of every "placement" key in v that is not a legend's.
func placements(v any, path, key string) []string {
	var found []string
	switch t := v.(type) {
	case map[string]any:
		for k, child := range t {
			if k == "placement" && key != "legend" {
				found = append(found, path+".placement")
			}
			found = append(found, placements(child, path+"."+k, k)...)
		}
	case []any:
		for i, child := range t {
			found = append(found, placements(child, fmt.Sprintf("%s[%d]", path, i), key)...)
		}
	}
	return found
}

// Every element of every file is a panel keyed panel-<its id>, the key Grafana's own conversion of a
// v1 dashboard gives it, so a link or a test that names a panel by its id finds it.
func TestElementsAreKeyedByTheirIds(t *testing.T) {
	for _, name := range Names() {
		elements := spec(t, name)["elements"].(map[string]any)
		if len(elements) == 0 {
			t.Errorf("%s.json has no element", name)
		}
		for key, e := range elements {
			element := e.(map[string]any)
			id, _ := element["spec"].(map[string]any)["id"].(float64)
			if element["kind"] != "Panel" || key != fmt.Sprintf("panel-%v", id) {
				t.Errorf("%s.json: the element %s is a %v with the id %v, not keyed panel-<its id>", name, key, element["kind"], id)
			}
		}
	}
}

// Every element of every file is placed in the grid once, and the grid places nothing else.
func TestEveryElementIsPlacedOnce(t *testing.T) {
	for _, name := range Names() {
		elements := spec(t, name)["elements"].(map[string]any)
		placed := make(map[string]int)
		for _, item := range gridItems(t, name) {
			placed[item.element]++
			if _, ok := elements[item.element]; !ok {
				t.Errorf("%s.json: the grid places %s, which is no element", name, item.element)
			}
		}
		for key := range elements {
			if placed[key] != 1 {
				t.Errorf("%s.json: the element %s is placed %d times", name, key, placed[key])
			}
		}
	}
}

// A gridPlace is a place in the grid: the panel's id, its column and row, and its width and height in cells.
type gridPlace struct{ id, x, y, width, height int }

// theLayout is each dashboard's grid, item by item in the grid's order: the places the panels have
// in the dashboards Grafana provisions from the stack's folder.
var theLayout = map[string][]gridPlace{
	"start": {
		{1, 0, 0, 12, 8}, {2, 12, 0, 12, 8}, {3, 0, 8, 12, 8}, {4, 12, 8, 12, 8},
		{5, 0, 16, 12, 8}, {6, 12, 16, 12, 8}, {7, 0, 24, 12, 8},
	},
	"overview": {
		{1, 0, 0, 4, 4}, {2, 4, 0, 4, 4}, {3, 8, 0, 4, 4}, {4, 12, 0, 4, 4},
		{6, 16, 0, 4, 4}, {5, 20, 0, 4, 4}, {17, 0, 4, 12, 8}, {18, 12, 4, 12, 8},
		{7, 0, 12, 12, 8}, {8, 12, 12, 12, 8}, {19, 0, 20, 6, 8}, {20, 6, 20, 6, 8},
		{21, 12, 20, 6, 8}, {22, 18, 20, 6, 8}, {9, 0, 28, 24, 6}, {15, 0, 34, 12, 6},
		{16, 12, 34, 12, 6}, {10, 0, 40, 24, 15}, {11, 0, 55, 24, 5}, {12, 0, 60, 12, 7},
		{13, 12, 60, 12, 7}, {14, 0, 67, 24, 7}, {23, 0, 74, 24, 6},
	},
	"session": {
		{1, 0, 0, 4, 4}, {2, 4, 0, 4, 4}, {3, 8, 0, 4, 4}, {4, 12, 0, 4, 4},
		{6, 16, 0, 4, 4}, {5, 20, 0, 4, 4}, {7, 0, 4, 24, 11}, {8, 0, 15, 24, 15},
		{10, 0, 30, 16, 5}, {9, 16, 30, 8, 11}, {11, 0, 35, 16, 6}, {12, 0, 41, 15, 9},
		{13, 15, 41, 9, 9}, {15, 0, 50, 16, 6}, {16, 16, 50, 8, 6},
	},
	"usage": {
		{6, 0, 0, 4, 4}, {5, 4, 0, 4, 4}, {1, 8, 0, 4, 4}, {2, 12, 0, 4, 4},
		{15, 16, 0, 4, 4}, {25, 20, 0, 4, 4}, {16, 0, 4, 8, 4}, {18, 8, 4, 8, 4},
		{19, 16, 4, 8, 4}, {3, 0, 8, 16, 8}, {4, 16, 8, 8, 8}, {7, 0, 16, 8, 8},
		{8, 8, 16, 8, 8}, {9, 16, 16, 8, 8}, {10, 0, 24, 12, 8}, {20, 12, 24, 12, 8},
		{11, 0, 32, 8, 8}, {22, 8, 32, 8, 8}, {23, 16, 32, 8, 8}, {21, 0, 40, 12, 8},
		{24, 12, 40, 12, 8}, {12, 0, 48, 24, 6}, {26, 0, 54, 24, 6}, {13, 0, 60, 24, 12},
		{14, 0, 72, 24, 9},
	},
}

// Each file's grid is theLayout's, item by item.
func TestThePlacesAreTheLayout(t *testing.T) {
	if len(theLayout) != len(Names()) {
		t.Errorf("theLayout holds %d dashboards, the list %d", len(theLayout), len(Names()))
	}
	for _, name := range Names() {
		var got []gridPlace
		for _, item := range gridItems(t, name) {
			got = append(got, item.gridPlace)
		}
		if !slices.Equal(got, theLayout[name]) {
			t.Errorf("%s.json's grid is\n%v\nnot theLayout's\n%v", name, got, theLayout[name])
		}
	}
}

// No two items of a file's grid overlap, and each lies inside the grid's 24 columns, has a width and
// a height, and starts at a column and row of 0 or more; theLayout is held to the same.
func TestTheLayoutFitsTheGrid(t *testing.T) {
	check := func(what string, places []gridPlace) {
		for i, a := range places {
			if a.x < 0 || a.y < 0 || a.width < 1 || a.height < 1 || a.x+a.width > 24 {
				t.Errorf("%s: panel %d at %v is outside the 24 columns or has no size", what, a.id, a)
			}
			for _, b := range places[:i] {
				if a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height {
					t.Errorf("%s: panels %d and %d overlap (%v, %v)", what, b.id, a.id, b, a)
				}
			}
		}
	}
	for _, name := range Names() {
		var places []gridPlace
		for _, item := range gridItems(t, name) {
			places = append(places, item.gridPlace)
		}
		check(name+".json", places)
		check("theLayout's "+name, theLayout[name])
	}
}

// The data source pickers and the export label each names, as Grafana 13.3.1 reads them: an import by
// hand asks one data source for each label, and sets the queries that carry it to the one chosen.
// They are written out here, not read from the code, so a change to either side shows.
var pickerLabels = map[string]string{"metrics": "Metrics", "logs": "Logs", "traces": "Traces"}

// The keys of a query's export label and of a dashboard's folder, as Grafana 13.3.1 reads them.
const (
	exportLabelKey = "grafana.app/export-label"
	folderKey      = "grafana.app/folder"
)

// pickerReference reads a data source name that refers to a variable, in each spelling Grafana takes:
// ${name}, ${name:format}, $name and [[name]] or [[name:format]].
var pickerReference = regexp.MustCompile(`^(?:\$\{(\w+)(?::[^}]*)?\}|\$(\w+)|\[\[(\w+)(?::[^\]]*)?\]\])$`)

// Every query of every file that asks a data source picker's choice carries that picker's export
// label, and every other query carries none. A query is each object of kind DataQuery: a panel's, a
// variable's and an annotation's.
func TestQueriesNamingAPickerCarryItsLabel(t *testing.T) {
	labeled := 0
	for _, name := range Names() {
		for _, q := range dataQueries(readDashboard(t, name), "$") {
			want := ""
			for _, source := range []string{q.datasource["name"], q.datasource["uid"]} {
				if m := pickerReference.FindStringSubmatch(source); m != nil {
					if label, ok := pickerLabels[m[1]+m[2]+m[3]]; ok {
						want = label
					}
				}
			}
			labels, _ := q.fields["labels"].(map[string]any)
			got, has := labels[exportLabelKey]
			switch {
			case want != "" && got != want:
				t.Errorf("%s.json %s: the query asks %v and carries the export label %v, not %s", name, q.at, q.datasource, got, want)
			case want == "" && has:
				t.Errorf("%s.json %s: the query asks %v, no picker, and carries the export label %v", name, q.at, q.datasource, got)
			case want != "":
				labeled++
			}
		}
	}
	if labeled == 0 {
		t.Error("no query of any file carries an export label")
	}
}

// Every Prometheus query of every file that asks for an instant asks for no range, as Grafana 13.3.1's
// own conversion of a v1 dashboard writes it: the SDK's prometheus query writes no range unless told.
func TestInstantPrometheusQueriesAreNoRange(t *testing.T) {
	instants := 0
	for _, name := range Names() {
		for _, q := range dataQueries(readDashboard(t, name), "$") {
			s, _ := q.fields["spec"].(map[string]any)
			if q.fields["group"] != "prometheus" || s["instant"] != true {
				continue
			}
			instants++
			if r, ok := s["range"]; !ok || r != false {
				t.Errorf("%s.json %s: an instant Prometheus query with range %v, not false", name, q.at, r)
			}
		}
	}
	if instants == 0 {
		t.Error("no Prometheus query of any file asks for an instant")
	}
}

// Every dashboard file is annotated into the Folder the code writes, and that Folder is the one the
// stack's provisioning file files the dashboards in: Grafana 13.3.1 refuses to provision a dashboard
// whose folder annotation names another folder than its provider's.
func TestDashboardsAreFiledInTheFolder(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join(folders, FolderName()+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var folder struct {
		APIVersion string `json:"apiVersion"`
		Kind       string `json:"kind"`
		Metadata   struct {
			Name string `json:"name"`
		} `json:"metadata"`
		Spec struct {
			Title string `json:"title"`
		} `json:"spec"`
	}
	if err := json.Unmarshal(raw, &folder); err != nil {
		t.Fatal(err)
	}
	if folder.APIVersion != "folder.grafana.app/v1" || folder.Kind != "Folder" || folder.Metadata.Name == "" {
		t.Fatalf("the Folder's file is a %s %s named %q, not a folder.grafana.app/v1 Folder with a name", folder.APIVersion, folder.Kind, folder.Metadata.Name)
	}
	uid, title := providerSetting(t, "folderUid"), providerSetting(t, "folder")
	if folder.Metadata.Name != uid || folder.Spec.Title != title {
		t.Errorf("the Folder is %q titled %q; dashboards.yaml files the dashboards in %q titled %q", folder.Metadata.Name, folder.Spec.Title, uid, title)
	}
	for _, name := range Names() {
		annotations, _ := readDashboard(t, name)["metadata"].(map[string]any)["annotations"].(map[string]any)
		if got := annotations[folderKey]; got != folder.Metadata.Name {
			t.Errorf("%s.json is filed in the folder %v, not %q", name, got, folder.Metadata.Name)
		}
	}
}

// providerSetting gives a setting of the stack's one dashboard provider, unquoted; it fails while
// the file holds no provider, more than one, or the setting other than once.
func providerSetting(t *testing.T, key string) string {
	t.Helper()
	raw, err := os.ReadFile(providerFile)
	if err != nil {
		t.Fatal(err)
	}
	if n := len(regexp.MustCompile(`(?m)^\s*-\s*name:`).FindAll(raw, -1)); n != 1 {
		t.Fatalf("dashboards.yaml holds %d providers, not one", n)
	}
	found := regexp.MustCompile(`(?m)^\s+`+regexp.QuoteMeta(key)+`:\s*(.*?)\s*$`).FindAllSubmatch(raw, -1)
	if len(found) != 1 {
		t.Fatalf("dashboards.yaml sets %s %d times, not once", key, len(found))
	}
	return strings.Trim(string(found[0][1]), `"'`)
}

// Every data source picker of every file is written with no choice of its own, so the Grafana it
// lands in picks its own data source of the picker's type: Grafana's own export writes a picker's
// current as {text: "", value: ""} too.
func TestDataSourcePickersStartEmpty(t *testing.T) {
	for _, v := range variablesOfKind(t, "DatasourceVariable") {
		current, _ := v.spec["current"].(map[string]any)
		if len(current) != 2 || current["text"] != "" || current["value"] != "" {
			t.Errorf("%s: the data source picker's current is %v, not empty", v.at, v.spec["current"])
		}
	}
}

// Every data source picker of every file refreshes on dashboard load, so it lists the data sources
// of the Grafana it is opened in.
func TestDataSourcePickersRefreshOnLoad(t *testing.T) {
	for _, v := range variablesOfKind(t, "DatasourceVariable") {
		if v.spec["refresh"] != "onDashboardLoad" {
			t.Errorf("%s: the data source picker refreshes %v, not onDashboardLoad", v.at, v.spec["refresh"])
		}
	}
}

// readDashboard reads a listed dashboard's file as JSON.
func readDashboard(t *testing.T, name string) map[string]any {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(dir, name+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var v map[string]any
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatalf("%s.json: %v", name, err)
	}
	return v
}

// spec is a listed dashboard's spec.
func spec(t *testing.T, name string) map[string]any {
	t.Helper()
	return readDashboard(t, name)["spec"].(map[string]any)
}

// A grid item of a dashboard file: the element it places, and where.
type gridItem struct {
	element string
	gridPlace
}

// gridItems gives the items of a listed dashboard's grid, in order. It reads the grid strictly and
// fails on anything but the one form place (layout.go) writes: a layout of kind GridLayout whose
// spec holds items alone, each item of kind GridLayoutItem whose spec holds exactly x, y, width,
// height and element, each a whole number (null is none) but the element, an ElementReference
// holding its kind and name alone, the name a string (null is none). So a repeat, a place of
// another kind, a null or an item naming no element fails every test that reads the grid.
func gridItems(t *testing.T, name string) []gridItem {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(dir, name+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Spec struct {
			Layout json.RawMessage
		}
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatalf("%s.json: %v", name, err)
	}
	layout := exactly(t, name+".json's layout", file.Spec.Layout, "kind", "spec")
	if kind := jsonString(t, name+".json's layout kind", layout["kind"]); kind != "GridLayout" {
		t.Fatalf("%s.json's layout is a %q, not a GridLayout", name, kind)
	}
	var list []json.RawMessage
	if err := json.Unmarshal(exactly(t, name+".json's grid", layout["spec"], "items")["items"], &list); err != nil || list == nil {
		t.Fatalf("%s.json's grid items are no list: %v", name, err)
	}
	elements := spec(t, name)["elements"].(map[string]any)
	var items []gridItem
	for i, raw := range list {
		at := fmt.Sprintf("%s.json's grid item %d", name, i)
		item := exactly(t, at, raw, "kind", "spec")
		if kind := jsonString(t, at+" kind", item["kind"]); kind != "GridLayoutItem" {
			t.Fatalf("%s is a %q, not a GridLayoutItem", at, kind)
		}
		s := exactly(t, at+" spec", item["spec"], "x", "y", "width", "height", "element")
		element := exactly(t, at+" element", s["element"], "kind", "name")
		if kind := jsonString(t, at+" element kind", element["kind"]); kind != "ElementReference" {
			t.Fatalf("%s names a %q, not an ElementReference", at, kind)
		}
		key := jsonString(t, at+" element name", element["name"])
		id := -1
		if e, ok := elements[key].(map[string]any); ok {
			if n, ok := e["spec"].(map[string]any)["id"].(float64); ok {
				id = int(n)
			}
		}
		whole := func(k string) int {
			var n int
			if isNull(s[k]) || json.Unmarshal(s[k], &n) != nil {
				t.Fatalf("%s: %s is %s, not a whole number", at, k, s[k])
			}
			return n
		}
		items = append(items, gridItem{key, gridPlace{id, whole("x"), whole("y"), whole("width"), whole("height")}})
	}
	return items
}

// exactly reads raw as a JSON object and fails unless its keys are the keys given, each once.
func exactly(t *testing.T, what string, raw json.RawMessage, keys ...string) map[string]json.RawMessage {
	t.Helper()
	dec := json.NewDecoder(bytes.NewReader(raw))
	if tok, err := dec.Token(); err != nil || tok != json.Delim('{') {
		t.Fatalf("%s is %s, not an object", what, raw)
	}
	got := make(map[string]json.RawMessage)
	for dec.More() {
		tok, err := dec.Token()
		if err != nil {
			t.Fatalf("%s: %v", what, err)
		}
		k := tok.(string)
		var v json.RawMessage
		if err := dec.Decode(&v); err != nil {
			t.Fatalf("%s: %v", what, err)
		}
		if _, twice := got[k]; twice {
			t.Fatalf("%s holds %s twice", what, k)
		}
		if !slices.Contains(keys, k) {
			t.Fatalf("%s holds %s; it may hold %s alone", what, k, strings.Join(keys, ", "))
		}
		got[k] = v
	}
	for _, k := range keys {
		if _, ok := got[k]; !ok {
			t.Fatalf("%s holds no %s", what, k)
		}
	}
	return got
}

// jsonString reads raw as a JSON string, and fails on anything else, null among them.
func jsonString(t *testing.T, what string, raw json.RawMessage) string {
	t.Helper()
	var s string
	if isNull(raw) || json.Unmarshal(raw, &s) != nil {
		t.Fatalf("%s is %s, not a string", what, raw)
	}
	return s
}

// isNull tells whether raw is JSON's null, which json.Unmarshal takes into a number or a string as
// no value at all, with no error.
func isNull(raw json.RawMessage) bool {
	return bytes.Equal(bytes.TrimSpace(raw), []byte("null"))
}

// A query of a dashboard file: where it is, its data source's name and uid, and its fields.
type dataQuery struct {
	at         string
	datasource map[string]string
	fields     map[string]any
}

// dataQueries gives every object of kind DataQuery in v.
func dataQueries(v any, path string) []dataQuery {
	var found []dataQuery
	switch t := v.(type) {
	case map[string]any:
		if t["kind"] == "DataQuery" {
			source := map[string]string{}
			if d, ok := t["datasource"].(map[string]any); ok {
				for k, s := range d {
					source[k], _ = s.(string)
				}
			}
			found = append(found, dataQuery{path, source, t})
		}
		for k, child := range t {
			found = append(found, dataQueries(child, path+"."+k)...)
		}
	case []any:
		for i, child := range t {
			found = append(found, dataQueries(child, fmt.Sprintf("%s[%d]", path, i))...)
		}
	}
	return found
}

// A variable of a dashboard file, and where it is ("usage.json metrics").
type fileVariable struct {
	at   string
	spec map[string]any
}

// variablesOfKind gives each variable of the given kind in the listed dashboards' files; it fails
// while none of them holds one.
func variablesOfKind(t *testing.T, kind string) []fileVariable {
	t.Helper()
	var found []fileVariable
	for _, name := range Names() {
		variables, _ := spec(t, name)["variables"].([]any)
		for _, v := range variables {
			variable := v.(map[string]any)
			if variable["kind"] == kind {
				s := variable["spec"].(map[string]any)
				found = append(found, fileVariable{fmt.Sprintf("%s.json %v", name, s["name"]), s})
			}
		}
	}
	if len(found) == 0 {
		t.Fatalf("no dashboard file holds a %s", kind)
	}
	return found
}

// firstDifference names the first line where the file and the code differ, with both lines as
// written ("no line" past the end of one, where the other ends with a newline it lacks).
func firstDifference(file, code []byte) string {
	a, b := strings.Split(string(file), "\n"), strings.Split(string(code), "\n")
	line := func(lines []string, i int) string {
		if i < len(lines) {
			return fmt.Sprintf("%q", lines[i])
		}
		return "no line"
	}
	for i := 0; i < len(a) || i < len(b); i++ {
		if i >= len(a) || i >= len(b) || a[i] != b[i] {
			return fmt.Sprintf("line %d, file %s, code %s", i+1, line(a, i), line(b, i))
		}
	}
	return "the same lines"
}
