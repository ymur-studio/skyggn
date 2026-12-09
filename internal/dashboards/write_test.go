package dashboards

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/grafana/grafana-foundation-sdk/go/dashboardv2"
	"github.com/grafana/grafana-foundation-sdk/go/text"
)

func TestEncodeFormat(t *testing.T) {
	type value struct {
		Query  string         `json:"query"`
		Escape string         `json:"escape"`
		Words  []string       `json:"words"`
		Empty  []string       `json:"empty"`
		Object map[string]int `json:"object"`
		None   *string        `json:"none"`
		Float  float64        `json:"float"`
		Whole  float64        `json:"whole"`
		Small  uint32         `json:"small"`
		Yes    bool           `json:"yes"`
	}
	got, err := encode(value{
		Query:  `sum(rate(x[5m])) > 0 && a < b`,
		Escape: `\` + "u003c", // the six characters of an escape, which stay text
		Words:  []string{"a · b", "more…"},
		Empty:  []string{},
		Object: map[string]int{},
		Float:  0.9,
		Whole:  1e15,
		Small:  7,
		Yes:    true,
	})
	if err != nil {
		t.Fatal(err)
	}
	want := `{
  "query": "sum(rate(x[5m])) > 0 && a < b",
  "escape": "\\u003c",
  "words": [
    "a · b",
    "more…"
  ],
  "empty": [],
  "object": {},
  "none": null,
  "float": 0.9,
  "whole": 1000000000000000,
  "small": 7,
  "yes": true
}
`
	if string(got) != want {
		t.Errorf("encode wrote\n%s\nwant\n%s", got, want)
	}
}

// The SDK's dashboardv2 package marshals each element on its own, escaping <, > and &; the file holds
// them as written, and no generated file holds an escape of one, in either case of its hex digits.
func TestEncodeLeavesPanelTextAsWritten(t *testing.T) {
	m, err := dashboardv2.Manifest("t", dashboardv2.NewDashboardBuilder("t").
		Panel("panel-1", dashboardv2.NewPanelBuilder().Id(1).
			Visualization(text.NewVisualizationV2Builder().Content("count > 0 && a < b")))).
		Build()
	if err != nil {
		t.Fatal(err)
	}
	marshaled, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	if !escapes.Match(marshaled) {
		t.Fatal("the SDK no longer escapes a panel's text: this test sees nothing")
	}
	got, err := encode(m)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(got, []byte(`"content": "count > 0 && a < b"`)) || escapes.Match(got) {
		t.Errorf("the panel's text is not as written:\n%s", got)
	}
	for _, f := range generatedFiles() {
		raw, err := os.ReadFile(filepath.Join(f.folder, filepath.Base(f.rel)))
		if err != nil {
			t.Fatal(err)
		}
		if at := escapes.Find(raw); at != nil {
			t.Errorf("%s holds %s", f.rel, at)
		}
	}
}

// escapes finds an escaped <, > or &.
var escapes = regexp.MustCompile(`(?i)\\u00(3c|3e|26)`)

// Each generated file, read as JSON and written again, is the same bytes: the format is the
// writer's own.
func TestGeneratedFilesRewriteToThemselves(t *testing.T) {
	for _, f := range generatedFiles() {
		raw, err := os.ReadFile(filepath.Join(f.folder, filepath.Base(f.rel)))
		if err != nil {
			t.Fatal(err)
		}
		again, err := rewrite(raw)
		if err != nil {
			t.Fatalf("%s: %v", f.rel, err)
		}
		if !bytes.Equal(again, raw) {
			t.Errorf("%s written again differs: %s", f.rel, firstDifference(raw, again))
		}
	}
}

func TestRewriteRefusesTextAfterTheValue(t *testing.T) {
	if _, err := rewrite([]byte(`{"a": 1} {"b": 2}`)); err == nil {
		t.Error("rewrite took two values")
	}
}

// A checkout must leave the generated files as written, or they differ from the code, and must give
// the Go files LF line ends, or gofmt refuses them (git for Windows offers core.autocrlf=true). Read
// line by line as git reads .gitattributes (the root's file alone, macros not expanded), the last
// line that sets a path's text, eol, crlf or binary is, for each generated file, one with -text, and
// for each Go file, go.mod and go.sum, one with text eol=lf; and the last line that sets a generated
// file's linguist-generated sets it true.
func TestGitattributesSetTheLineEnds(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join(root, ".gitattributes"))
	if err != nil {
		t.Fatal(err)
	}
	var lines []attributesLine
	n := 0
	for line := range strings.SplitSeq(string(raw), "\n") {
		n++
		fields := strings.Fields(line)
		if len(fields) == 0 || strings.HasPrefix(fields[0], "#") || strings.HasPrefix(fields[0], "[attr]") {
			continue
		}
		lines = append(lines, attributesLine{n, fields[0], fields[1:]})
	}
	want := map[string][]string{"go.mod": {"text", "eol=lf"}, "go.sum": {"text", "eol=lf"}}
	for _, f := range generatedFiles() {
		want[f.rel] = []string{"-text"}
	}
	for _, folder := range []string{"cmd", "internal"} {
		err := filepath.WalkDir(filepath.Join(root, folder), func(path string, e fs.DirEntry, err error) error {
			if err == nil && !e.IsDir() && strings.HasSuffix(path, ".go") {
				rel, err := filepath.Rel(root, path)
				want[filepath.ToSlash(rel)] = []string{"text", "eol=lf"}
				return err
			}
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	for path, attrs := range want {
		last := lastSetting(lines, path, "text", "eol", "crlf", "binary")
		if last == nil {
			t.Errorf(".gitattributes sets no line ends for %s: want %s", path, strings.Join(attrs, " "))
			continue
		}
		for _, a := range attrs {
			if !slices.Contains(last.attrs, a) {
				t.Errorf(".gitattributes line %d (%s %s) sets the line ends of %s without %s", last.n, last.pattern, strings.Join(last.attrs, " "), path, a)
			}
		}
		if strings.HasPrefix(path, "grafana/") {
			if slices.ContainsFunc(last.attrs, func(a string) bool { return attributeName(a) == "eol" || attributeName(a) == "crlf" }) {
				t.Errorf(".gitattributes line %d (%s %s) sets a line end on %s", last.n, last.pattern, strings.Join(last.attrs, " "), path)
			}
			if g := lastSetting(lines, path, "linguist-generated"); g == nil || !slices.Contains(g.attrs, "linguist-generated=true") {
				t.Errorf(".gitattributes does not mark %s linguist-generated=true", path)
			}
		}
	}
}

// root is the module's folder, seen from this package.
var root = filepath.Join("..", "..")

// A line of .gitattributes: its number, its pattern and its attributes.
type attributesLine struct {
	n       int
	pattern string
	attrs   []string
}

// lastSetting gives the last line whose pattern matches path and that sets one of the attributes
// named (set, unset, unspecified or given a value), or nil.
func lastSetting(lines []attributesLine, path string, names ...string) *attributesLine {
	var last *attributesLine
	for i, l := range lines {
		if matchesPath(l.pattern, path) && slices.ContainsFunc(l.attrs, func(a string) bool { return slices.Contains(names, attributeName(a)) }) {
			last = &lines[i]
		}
	}
	return last
}

// attributeName is an attribute's name, without its -, ! or =value.
func attributeName(a string) string {
	a = strings.TrimLeft(a, "-!")
	name, _, _ := strings.Cut(a, "=")
	return name
}

// matchesPath tells whether a .gitattributes pattern at the module's root matches path (slashed,
// from the root), by gitignore's rules: a pattern with no slash but at its end matches the name at
// any depth, any other is matched from the root; * and ? match within a name, ** across names, and a
// pattern ending in a slash matches folders alone.
func matchesPath(pattern, path string) bool {
	if strings.HasSuffix(pattern, "/") || strings.HasPrefix(pattern, "!") {
		return false
	}
	anchored := strings.Contains(pattern, "/")
	pattern = strings.TrimPrefix(pattern, "/")
	var re strings.Builder
	re.WriteString("^")
	if !anchored {
		re.WriteString("(?:.*/)?")
	}
	for i := 0; i < len(pattern); i++ {
		switch c := pattern[i]; {
		case strings.HasPrefix(pattern[i:], "**/"):
			re.WriteString("(?:.*/)?")
			i += 2
		case strings.HasPrefix(pattern[i:], "**"):
			re.WriteString(".*")
			i++
		case c == '*':
			re.WriteString("[^/]*")
		case c == '?':
			re.WriteString("[^/]")
		case c == '[':
			end := strings.IndexByte(pattern[i+1:], ']')
			if end < 0 {
				re.WriteString(regexp.QuoteMeta("["))
				continue
			}
			class := pattern[i+1 : i+1+end]
			if strings.HasPrefix(class, "!") {
				class = "^" + class[1:]
			}
			re.WriteString("[" + class + "]")
			i += end + 1
		default:
			re.WriteString(regexp.QuoteMeta(string(c)))
		}
	}
	re.WriteString("$")
	ok, err := regexp.MatchString(re.String(), path)
	return err == nil && ok
}
