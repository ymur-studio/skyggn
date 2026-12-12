// Command skyggn-dashboards writes skyggn's Grafana dashboards, built in internal/dashboards, as
// <dir>/<name>.json, one dashboard.grafana.app/v2 resource a file, and the Folder they are filed in
// as <folders>/<folder>.json, a folder.grafana.app/v1 resource. It builds every file before it writes
// any, so a dashboard or a Folder that fails to build leaves both folders as they were.
//
//	go run ./cmd/skyggn-dashboards [-dir grafana/dashboards] [-folders grafana/folders]
//
// go generate ./... runs it with the folder the stack provisions from and the folder that keeps the
// Folder's file. A push to another Grafana sends copies, not these folders: cloud push and cloud
// files (scripts/lib/grafana-cloud.mjs) copy the Folder's file and the dashboards, each data source
// picker set to the source kept for that Grafana, into a push folder, which cloud push then pushes
// and the gcx line cloud files prints pushes.
package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"github.com/ymur-studio/skyggn/internal/dashboards"
)

func main() {
	dir := flag.String("dir", filepath.Join("grafana", "dashboards"), "the folder the dashboard files are written to")
	folders := flag.String("folders", filepath.Join("grafana", "folders"), "the folder the Folder's file is written to")
	flag.Usage = func() {
		fmt.Fprintln(flag.CommandLine.Output(), "usage: skyggn-dashboards [-dir folder] [-folders folder]")
		flag.PrintDefaults()
	}
	flag.Parse()
	if flag.NArg() > 0 {
		fmt.Fprintf(os.Stderr, "skyggn-dashboards: takes no arguments but -dir and -folders, and was given %q\n", flag.Args())
		flag.Usage()
		os.Exit(2)
	}
	type file struct {
		path  string
		bytes []byte
	}
	var files []file
	for _, name := range dashboards.Names() {
		b, err := dashboards.Render(name)
		if err != nil {
			fail(err)
		}
		files = append(files, file{filepath.Join(*dir, name+".json"), b})
	}
	b, err := dashboards.RenderFolder()
	if err != nil {
		fail(err)
	}
	files = append(files, file{filepath.Join(*folders, dashboards.FolderName()+".json"), b})
	for _, f := range files {
		if err := os.WriteFile(f.path, f.bytes, 0o644); err != nil {
			fail(err)
		}
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "skyggn-dashboards:", err)
	os.Exit(1)
}
