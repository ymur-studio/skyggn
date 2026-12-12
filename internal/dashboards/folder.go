package dashboards

import (
	"fmt"

	"github.com/grafana/grafana-foundation-sdk/go/folderv1"
)

// The folder every dashboard is filed in. Its name is the Folder's uid and title alike, and the
// folderUid of the stack's provisioning (grafana/conf/provisioning/dashboards/dashboards.yaml):
// Grafana 13.3.1 refuses to provision a dashboard whose folder annotation names another folder.
const folderName = "skyggn"

// folderAnnotation is the annotation of a dashboard resource that names its folder.
const folderAnnotation = "grafana.app/folder"

// FolderName gives the name of the Folder's file under grafana/folders/ (<name>.json).
func FolderName() string {
	return folderName
}

// RenderFolder builds the Folder the dashboards are filed in and gives the bytes of its file: a
// folder.grafana.app/v1 resource. cloud push and cloud files (scripts/lib/grafana-cloud.mjs) copy it
// beside the dashboards into the push folder, which goes in one push, cloud push's or the gcx line
// cloud files prints, so that the folder they name is in the Grafana they go to.
func RenderFolder() ([]byte, error) {
	m, err := folderv1.Manifest(folderName, folderv1.NewFolderBuilder(folderName)).Build()
	if err != nil {
		return nil, fmt.Errorf("folder %s: %w", folderName, err)
	}
	return encode(m)
}
