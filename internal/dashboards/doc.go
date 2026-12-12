// Package dashboards builds skyggn's Grafana dashboards with Grafana's Foundation SDK and writes
// them as the files under grafana/dashboards/, with the Folder they are filed in under
// grafana/folders/.
//
// Each dashboard's file is a dashboard.grafana.app/v2 resource, built with the SDK's dashboardv2
// package: its metadata names its uid and annotates it into the folder skyggn, and its spec holds the
// panels as elements, each keyed panel-<id>, and a grid that places each one. It is the form the
// stack's Grafana 13.3.1 provisions from a folder, the form its import page takes by hand, and the
// form gcx pushes to a Grafana. The Folder's file is a folder.grafana.app/v1 resource, built
// with the SDK's folderv1 package. A push to another Grafana sends copies, not these files: cloud
// push and cloud files (scripts/lib/grafana-cloud.mjs) copy the Folder's file and the dashboards, each
// data source picker set to the source kept for that Grafana, into a push folder, which cloud push
// then pushes and the gcx line cloud files prints pushes.
//
// Every .json file under grafana/dashboards/ and grafana/folders/ is generated: change a dashboard in
// its Go file here and run
//
//	go generate ./...
//
// which runs cmd/skyggn-dashboards and writes each file again. The tests in files_test.go fail while
// a file differs from what the code builds, or while either folder, or a folder under it, holds a
// .json file the code does not write.
package dashboards
