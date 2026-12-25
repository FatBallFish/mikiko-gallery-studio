package canvas

import "encoding/json"

type NodeType string

const (
	NodeTypeImageV2         NodeType = "image_v2"
	NodeTypeVideoV2         NodeType = "video_v2"
	NodeTypeAudioV2         NodeType = "audio_v2"
	NodeTypeScriptV2        NodeType = "script_v2"
	NodeTypeClipEditorV2    NodeType = "clip_editor_v2"
	NodeTypePrompt          NodeType = "prompt"
	NodeTypeImage           NodeType = "image"
	NodeTypeVideo           NodeType = "video"
	NodeTypeAudio           NodeType = "audio"
	NodeTypeImageGeneration NodeType = "image_generation"
	NodeTypeVideoGeneration NodeType = "video_generation"
	NodeTypeNote            NodeType = "note"
)

type InputRole string

const (
	InputRolePrompt         InputRole = "prompt"
	InputRoleReference      InputRole = "reference"
	InputRoleFirstFrame     InputRole = "first_frame"
	InputRoleLastFrame      InputRole = "last_frame"
	InputRoleReferenceImage InputRole = "reference_image"
	InputRoleReferenceVideo InputRole = "reference_video"
	InputRoleReferenceAudio InputRole = "reference_audio"
	InputRoleResult         InputRole = "result"
	InputRoleScriptContext  InputRole = "script_context"
	InputRoleClipTrack      InputRole = "clip_track"
)

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type Size struct {
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type Viewport struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Zoom float64 `json:"zoom"`
}

type Node struct {
	ID       string          `json:"id"`
	Type     NodeType        `json:"type"`
	AssetID  string          `json:"asset_id,omitempty"`
	Position Point           `json:"position"`
	Size     Size            `json:"size"`
	Payload  json.RawMessage `json:"payload,omitempty"`
}

type Edge struct {
	ID           string    `json:"id"`
	Source       string    `json:"source"`
	Target       string    `json:"target"`
	SourceHandle string    `json:"source_handle,omitempty"`
	TargetHandle string    `json:"target_handle,omitempty"`
	InputRole    InputRole `json:"input_role"`
	Ordinal      int       `json:"ordinal,omitempty"`
}

type DocumentV1 struct {
	SchemaVersion int      `json:"schema_version"`
	Viewport      Viewport `json:"viewport"`
	Nodes         []Node   `json:"nodes"`
	Edges         []Edge   `json:"edges"`
	// Groups is optional so pre-grouping documents keep loading unchanged;
	// a missing/nil slice normalizes to an empty slice before validation.
	Groups []Group `json:"groups,omitempty"`
}

type Group struct {
	ID         string   `json:"id"`
	Label      string   `json:"label"`
	Background string   `json:"background,omitempty"`
	NodeIDs    []string `json:"node_ids"`
}

func NormalizeCollections(document DocumentV1) DocumentV1 {
	if document.Nodes == nil {
		document.Nodes = make([]Node, 0)
	}
	if document.Edges == nil {
		document.Edges = make([]Edge, 0)
	}
	if document.Groups == nil {
		document.Groups = make([]Group, 0)
	}
	return document
}

type Limits struct {
	MaxNodes         int
	MaxEdges         int
	MaxDocumentBytes int
	MaxNodeBytes     int
}

func DefaultLimits() Limits {
	return Limits{MaxNodes: 500, MaxEdges: 1000, MaxDocumentBytes: 2 << 20, MaxNodeBytes: 256 << 10}
}

type ValidationError struct {
	Code   string
	NodeID string
	EdgeID string
	Detail string
}

func (err *ValidationError) Error() string {
	if err == nil {
		return ""
	}
	return err.Detail
}
