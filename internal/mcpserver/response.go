package mcpserver

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"unicode/utf8"

	"github.com/fatballfish/pic-gallery/internal/service/openplatform"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const resultBudget = 40 << 10
const resultPayloadBudget = resultBudget - 2048

var boundedOutputSchema = map[string]any{"type": "object", "properties": map[string]any{
	"data": map[string]any{}, "snapshot_token": map[string]any{"type": "string"}, "type": map[string]any{"type": "string"}, "path": map[string]any{"type": "string"}, "offset": map[string]any{"type": "integer"}, "next_offset": map[string]any{"type": "integer"}, "complete": map[string]any{"type": "boolean"}, "items": map[string]any{}, "value": map[string]any{}, "operation_completed": map[string]any{"type": "boolean"}, "id": map[string]any{}, "status": map[string]any{}, "replayed": map[string]any{}, "query_tool": map[string]any{"type": "string"}, "recovery": map[string]any{"type": "string"}, "details": map[string]any{},
}, "anyOf": []any{map[string]any{"required": []string{"data"}}, map[string]any{"required": []string{"type", "complete"}}, map[string]any{"required": []string{"operation_completed"}}}}

func decodeResult(data []byte) (any, error) {
	var value any
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	err := d.Decode(&value)
	return value, err
}
func envelopeResult(v map[string]any) *mcp.CallToolResult {
	data, err := json.Marshal(v)
	if err != nil {
		return toolError("could not encode result")
	}
	resolved, err := resolveSchema(boundedOutputSchema)
	var validation any
	if json.Unmarshal(data, &validation) != nil || err != nil || resolved.Validate(validation) != nil {
		return toolError("invalid MCP result envelope")
	}
	return &mcp.CallToolResult{StructuredContent: v, Content: []mcp.Content{&mcp.TextContent{Text: string(data)}}}
}
func fitsResult(r *mcp.CallToolResult) bool {
	b, e := json.Marshal(r)
	return e == nil && len(b) < resultPayloadBudget
}
func receipt(value any, operation string) map[string]any {
	out := map[string]any{"operation_completed": true, "recovery": "Do not repeat the write. Query the existing resource by its ID."}
	b, e := json.Marshal(value)
	if e != nil {
		return out
	}
	v, e := decodeResult(b)
	if e != nil {
		return out
	}
	if m, ok := v.(map[string]any); ok {
		if task, ok := m["task"].(map[string]any); ok {
			for _, k := range []string{"id", "status"} {
				if x, ok := task[k]; ok {
					out[k] = x
				}
			}
		}
		for _, k := range []string{"id", "status", "replayed"} {
			if x, ok := m[k]; ok {
				raw, _ := json.Marshal(x)
				if len(raw) < 1024 {
					out[k] = x
				}
			}
		}
	}
	queries := map[string]string{
		"create_image_task":             "get_image_task",
		"cancel_image_task":             "get_image_task",
		"create_video_task":             "get_video_task",
		"cancel_video_task":             "get_video_task",
		"create_upload":                 "get_upload",
		"complete_upload":               "get_asset",
		"create_project":                "get_project",
		"update_project":                "get_project",
		"update_asset":                  "get_asset",
		"create_group":                  "list_groups",
		"update_group":                  "list_groups",
		"create_canvas":                 "get_canvas",
		"update_canvas":                 "get_canvas",
		"duplicate_canvas":              "get_canvas",
		"save_canvas_document":          "get_canvas",
		"generate_canvas_node":          "list_canvas_runs",
		"attach_canvas_run_results":     "get_canvas",
		"cancel_canvas_run":             "list_canvas_runs",
		"generate_storyboard_script":    "get_canvas",
		"extract_storyboard_assets":     "get_canvas",
		"synthesize_storyboard_prompts": "get_canvas",
		"build_storyboard_canvas_nodes": "get_canvas",
	}
	if q := queries[operation]; q != "" {
		out["query_tool"] = q
	}
	return out
}
func boundedResult(p openplatform.Principal, value any, cache *snapshotCache, scope string, readOnly bool, operation string) *mcp.CallToolResult {
	inline := envelopeResult(map[string]any{"data": value})
	if !inline.IsError && fitsResult(inline) {
		return inline
	}
	token, err := cache.put(p, scope, value)
	if err != nil {
		if !readOnly {
			return envelopeResult(receipt(value, operation))
		}
		return toolError("result exceeds snapshot capacity; narrow the original read query")
	}
	out := snapshotEnvelope(token, "json", "", 0, false, nil, nil, nil)
	if !readOnly {
		for k, v := range receipt(value, operation) {
			out[k] = v
		}
	}
	return envelopeResult(out)
}
func snapshotEnvelope(token, typ, path string, offset int, complete bool, items, value any, next *int) map[string]any {
	m := map[string]any{"snapshot_token": token, "type": typ, "path": path, "offset": offset, "complete": complete}
	if items != nil {
		m["items"] = items
	}
	if value != nil {
		m["value"] = value
	}
	if next != nil {
		m["next_offset"] = *next
	}
	return m
}
func utf8Fragment(s string, offset, limit int) (string, int, bool, error) {
	if offset < 0 || offset > len(s) || limit < 1 || (offset < len(s) && !utf8.RuneStart(s[offset])) {
		return "", 0, false, errors.New("invalid UTF-8 byte offset or limit")
	}
	end := offset + min(limit, len(s)-offset)
	for end > offset && end < len(s) && !utf8.RuneStart(s[end]) {
		end--
	}
	if end == offset && offset < len(s) {
		_, n := utf8.DecodeRuneInString(s[offset:])
		end = offset + n
	}
	return s[offset:end], end, end == len(s), nil
}
func modelSummary(value any) any {
	b, e := json.Marshal(value)
	if e != nil {
		return value
	}
	v, e := decodeResult(b)
	if e != nil {
		return value
	}
	root, ok := v.(map[string]any)
	if !ok {
		return value
	}
	out := map[string]any{}
	if rmg, ok := root["route_model_groups"].([]any); ok && len(rmg) > 0 {
		groups := make([]any, 0, len(rmg))
		for _, item := range rmg {
			m, ok := item.(map[string]any)
			if !ok {
				continue
			}
			g := map[string]any{}
			for _, k := range []string{"code", "name", "route_model_codes"} {
				if x, ok := m[k]; ok {
					g[k] = x
				}
			}
			if len(g) > 0 {
				groups = append(groups, g)
			}
		}
		if len(groups) > 0 {
			out["route_model_groups"] = groups
		}
	}
	for _, key := range []string{"model_groups", "groups", "models", "items"} {
		list, ok := root[key].([]any)
		if !ok {
			continue
		}
		items := make([]any, 0, len(list))
		for i, item := range list {
			m, ok := item.(map[string]any)
			if !ok {
				continue
			}
			s := map[string]any{"details_path": fmt.Sprintf("/%s/%d", key, i)}
			for _, k := range []string{"id", "code", "route_model_code", "name", "group_codes", "task_types", "size_modes", "base_resolution", "aspect_ratios", "max_reference_image_count", "max_output_image_count", "max_output_count", "minimum_points", "effective_multiplier", "version", "config_version", "capability_version"} {
				if x, ok := m[k]; ok {
					s[k] = x
				}
			}
			if combos, ok := m["combinations"].([]any); ok && len(combos) > 0 {
				type taskAgg struct {
					res, ratios, audio map[string]struct{}
					minDur, maxDur     int
				}
				resSet, ratioSet, audioSet := map[string]struct{}{}, map[string]struct{}{}, map[string]struct{}{}
				byTask := map[string]*taskAgg{}
				minDur, maxDur := 0, 0
				for _, c := range combos {
					cm, ok := c.(map[string]any)
					if !ok {
						continue
					}
					tt, _ := cm["task_type"].(string)
					var agg *taskAgg
					if tt != "" {
						agg = byTask[tt]
						if agg == nil {
							agg = &taskAgg{res: map[string]struct{}{}, ratios: map[string]struct{}{}, audio: map[string]struct{}{}}
							byTask[tt] = agg
						}
					}
					if r, ok := cm["resolution"].(string); ok && r != "" {
						resSet[r] = struct{}{}
						if agg != nil {
							agg.res[r] = struct{}{}
						}
					}
					if ar, ok := cm["aspect_ratio"].(string); ok && ar != "" {
						ratioSet[ar] = struct{}{}
						if agg != nil {
							agg.ratios[ar] = struct{}{}
						}
					}
					if a, ok := cm["audio_mode"].(string); ok && a != "" {
						audioSet[a] = struct{}{}
						if agg != nil {
							agg.audio[a] = struct{}{}
						}
					}
					if num, ok := cm["duration_seconds"].(json.Number); ok {
						if d, err := num.Int64(); err == nil && d > 0 {
							di := int(d)
							if minDur == 0 || di < minDur {
								minDur = di
							}
							if di > maxDur {
								maxDur = di
							}
							if agg != nil {
								if agg.minDur == 0 || di < agg.minDur {
									agg.minDur = di
								}
								if di > agg.maxDur {
									agg.maxDur = di
								}
							}
						}
					}
				}
				sortedKeys := func(set map[string]struct{}) []string {
					vals := make([]string, 0, len(set))
					for k := range set {
						vals = append(vals, k)
					}
					sort.Strings(vals)
					return vals
				}
				if len(resSet) > 0 {
					s["resolutions"] = sortedKeys(resSet)
				}
				if len(ratioSet) > 0 {
					s["aspect_ratios"] = sortedKeys(ratioSet)
				}
				if len(audioSet) > 0 {
					s["audio_modes"] = sortedKeys(audioSet)
				}
				if minDur > 0 {
					s["duration_seconds_range"] = []int{minDur, maxDur}
				}
				if len(byTask) > 0 {
					taskOut := map[string]any{}
					for tt, agg := range byTask {
						entry := map[string]any{}
						if len(agg.res) > 0 {
							entry["resolutions"] = sortedKeys(agg.res)
						}
						if len(agg.ratios) > 0 {
							entry["aspect_ratios"] = sortedKeys(agg.ratios)
						}
						if len(agg.audio) > 0 {
							entry["audio_modes"] = sortedKeys(agg.audio)
						}
						if agg.minDur > 0 {
							entry["duration_seconds_range"] = []int{agg.minDur, agg.maxDur}
						}
						taskOut[tt] = entry
					}
					s["by_task_type"] = taskOut
				}
			}
			items = append(items, s)
		}
		out[key] = items
	}
	if len(out) == 0 {
		return value
	}
	return out
}

func canvasOverview(value any) any {
	b, e := json.Marshal(value)
	if e != nil {
		return value
	}
	v, e := decodeResult(b)
	if e != nil {
		return value
	}
	root, ok := v.(map[string]any)
	if !ok {
		return value
	}
	out := map[string]any{}
	for _, k := range []string{"id", "project_id", "name", "schema_version", "revision", "metadata_version", "document_bytes", "node_count", "edge_count", "running_task_count", "failed_task_count", "status", "last_saved_at", "created_at", "updated_at"} {
		if x, ok := root[k]; ok {
			out[k] = x
		}
	}
	if doc, ok := root["document"].(map[string]any); ok {
		compactDoc := map[string]any{}
		if sv, ok := doc["schema_version"]; ok {
			compactDoc["schema_version"] = sv
		}
		if vp, ok := doc["viewport"]; ok {
			compactDoc["viewport"] = vp
		}
		if groups, ok := doc["groups"]; ok {
			compactDoc["groups"] = groups
		}
		if edges, ok := doc["edges"]; ok {
			compactDoc["edges"] = edges
		}
		if nodes, ok := doc["nodes"].([]any); ok {
			compactNodes := make([]any, 0, len(nodes))
			for i, rawNode := range nodes {
				nm, ok := rawNode.(map[string]any)
				if !ok {
					continue
				}
				cn := map[string]any{"details_path": fmt.Sprintf("/document/nodes/%d", i)}
				for _, nk := range []string{"id", "type", "asset_id", "position", "size"} {
					if x, ok := nm[nk]; ok {
						cn[nk] = x
					}
				}
				if pm, ok := nm["payload"].(map[string]any); ok {
					for _, pk := range []string{"title", "name", "shot_id", "shot_number", "script_asset_id"} {
						if x, ok := pm[pk]; ok {
							cn[pk] = x
						}
					}
				}
				compactNodes = append(compactNodes, cn)
			}
			compactDoc["nodes"] = compactNodes
		}
		out["document"] = compactDoc
	}
	return out
}
