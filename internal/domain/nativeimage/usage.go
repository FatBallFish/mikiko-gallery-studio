package nativeimage

import "encoding/json"

// MeteringUsage exposes numeric metering only; the complete wire usage remains
// in the private encrypted provider snapshot.
func MeteringUsage(raw json.RawMessage) json.RawMessage {
	var values map[string]json.RawMessage
	if json.Unmarshal(raw, &values) != nil {
		return nil
	}
	out := map[string]int64{}
	for _, key := range []string{"output_width", "output_height", "input_image_count", "output_image_count", "image_count", "width", "height", "input_images", "generated_images", "prompt_tokens", "output_tokens", "thoughts_tokens", "image_tokens", "total_tokens"} {
		if v, ok := values[key]; ok {
			var n int64
			if json.Unmarshal(v, &n) == nil && n >= 0 {
				out[key] = n
			}
		}
	}
	if out["width"] == 0 && out["height"] == 0 && out["output_width"] == 0 && out["output_height"] == 0 {
		if rawSize, ok := values["size"]; ok {
			var sizeText string
			if json.Unmarshal(rawSize, &sizeText) == nil {
				if w, h, err := ParseDimensions(sizeText); err == nil && w > 0 && h > 0 {
					out["width"] = int64(w)
					out["height"] = int64(h)
				}
			}
		}
	}
	if len(out) == 0 {
		return nil
	}
	b, _ := json.Marshal(out)
	return b
}
