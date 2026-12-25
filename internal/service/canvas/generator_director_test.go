package canvas

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"

	domaincanvas "github.com/fatballfish/pic-gallery/internal/domain/canvas"
	"github.com/fatballfish/pic-gallery/internal/domain/directorpreset"
)

func TestCanvasSubmissionAssemblesDirectorPresetsWithoutMutatingDraft(t *testing.T) {
	rawPayload := json.RawMessage(`{
		"title": "Image",
		"draft": {
			"route_model_code": "gpt-image-2",
			"task_type": "text_to_image",
			"prompt_template": "清晨阳光洒在海边悬崖灯塔上",
			"director_style_id": "cinema-real",
			"director_palette_id": "glacier-cyan",
			"director_comp_id": "rule-thirds",
			"size_mode": "ratio",
			"aspect_ratio": "16:9",
			"base_resolution": "1k",
			"quality": "auto",
			"output_format": "png",
			"output_image_count": 1
		}
	}`)
	sub := GenerationSubmission{
		UserID:    1,
		ProjectID: uuid.New(),
		CanvasID:  uuid.New(),
		NodeID:    "node_test_1",
		Kind:      TaskKindImage,
		Node: domaincanvas.Node{
			ID:      "node_test_1",
			Type:    domaincanvas.NodeTypeImageV2,
			Payload: rawPayload,
		},
	}

	req, err := imageRequestWithPresets(sub, directorpreset.DefaultPresets())
	if err != nil {
		t.Fatalf("imageRequestWithPresets() error = %v", err)
	}
	if !strings.HasPrefix(req.Prompt, "清晨阳光洒在海边悬崖灯塔上，") {
		t.Fatalf("expected clean user prompt prefix, got %q", req.Prompt)
	}
	if !strings.Contains(req.Prompt, "ARRI Alexa 65") ||
		!strings.Contains(req.Prompt, "冰川青蓝") ||
		!strings.Contains(req.Prompt, "三分法黄金交点构图") {
		t.Fatalf("expected style/palette/composition appended at submission time, got %q", req.Prompt)
	}
}
