package directorpreset

import (
	"strings"
	"testing"
)

func TestDefaultPresetsValidateAndAssemblePromptAtSubmitTime(t *testing.T) {
	defaults := DefaultPresets()
	normalized, err := ValidateAndNormalize(defaults)
	if err != nil {
		t.Fatalf("ValidateAndNormalize(DefaultPresets) error = %v", err)
	}
	if len(normalized) < 20 {
		t.Fatalf("expected >= 20 built-in presets across 3 categories, got %d", len(normalized))
	}

	userPrompt := "一只金毛幼犬趴在阳光明媚的露台上打盹"
	assembled := AssemblePrompt(userPrompt, "cinema-real", "obsidian-amber", "center-sym", normalized)
	if !strings.HasPrefix(assembled, userPrompt+"，") {
		t.Fatalf("expected assembled prompt to start with clean user prompt, got %q", assembled)
	}
	if !strings.Contains(assembled, "ARRI Alexa 65") ||
		!strings.Contains(assembled, "黑曜石深邃暗调") ||
		!strings.Contains(assembled, "中心对称几何构图") {
		t.Fatalf("expected all 3 fragments appended at submit time, got %q", assembled)
	}

	// Disabled presets must not be appended
	for i := range normalized {
		if normalized[i].ID == "obsidian-amber" {
			normalized[i].Enabled = false
		}
	}
	withoutDisabled := AssemblePrompt(userPrompt, "cinema-real", "obsidian-amber", "center-sym", normalized)
	if strings.Contains(withoutDisabled, "黑曜石深邃暗调") {
		t.Fatalf("disabled preset should not be appended: %q", withoutDisabled)
	}
}
