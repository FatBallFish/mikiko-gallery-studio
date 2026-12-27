package openplatform

import (
	"encoding/json"
	"reflect"
	"strings"

	"github.com/fatballfish/pic-gallery/internal/storage"
)

func stringProperty() map[string]any { return map[string]any{"type": "string"} }
func objectSchema(properties map[string]any, required ...string) map[string]any {
	s := map[string]any{"type": "object", "properties": properties, "additionalProperties": false}
	if len(required) > 0 {
		s["required"] = required
	}
	return s
}
func Specs() []OperationSpec {
	specs := []OperationSpec{}
	add := func(name, scope string, props map[string]any, required ...string) {
		// Preflight/create and CRUD callers share property maps. Each spec must
		// own its schema before operation-specific constraints are applied.
		raw, _ := json.Marshal(props)
		_ = json.Unmarshal(raw, &props)
		read := strings.HasPrefix(name, "get_") || strings.HasPrefix(name, "list_") || strings.HasPrefix(name, "preflight_") || strings.HasPrefix(name, "estimate_") || strings.HasPrefix(name, "refresh_")
		specs = append(specs, OperationSpec{Name: name, Description: strings.ReplaceAll(name, "_", " "), Scope: scope, InputSchema: objectSchema(props, required...), OutputSchema: map[string]any{"type": "object"}, ReadOnly: read, Destructive: strings.HasPrefix(name, "delete_") || strings.HasPrefix(name, "abort_") || strings.HasPrefix(name, "cancel_"), Idempotent: read || name == "create_image_task" || name == "create_video_task" || name == "create_upload" || name == "create_project" || name == "generate_canvas_node"})
	}
	for _, name := range []string{"get_current_user", "get_balance"} {
		add(name, "account:read", map[string]any{})
	}
	add("list_director_presets", "models:read", map[string]any{})
	add("list_text_agents", "models:read", map[string]any{})
	for _, kind := range []string{"image", "video"} {
		add("list_"+kind+"_models", "models:read", map[string]any{})
		plural := kind + "s"
		add("list_"+kind+"_tasks", plural+":read", map[string]any{"project_id": stringProperty(), "cursor": stringProperty(), "limit": map[string]any{"type": "integer", "description": "Page size; omitted or non-positive uses the server default, values above 100 are clamped to 100."}, "status": stringProperty()})
		add("get_"+kind+"_task", plural+":read", map[string]any{"id": stringProperty()}, "id")
		props := taskProperties(kind)
		add("preflight_"+kind+"_task", plural+":write", props, "project_id", "route_model_code")
		add("create_"+kind+"_task", plural+":write", props, "project_id", "route_model_code", "idempotency_key")
	}
	add("cancel_image_task", "images:delete", map[string]any{"id": stringProperty()}, "id")
	add("get_image_task_layers", "images:read", map[string]any{"id": stringProperty()}, "id")
	add("get_image_result_access", "images:read", map[string]any{"task_id": stringProperty(), "image_id": stringProperty(), "purpose": stringProperty()}, "task_id", "image_id")
	add("get_video_result_access", "videos:read", map[string]any{"task_id": stringProperty(), "asset_id": stringProperty(), "purpose": stringProperty()}, "task_id", "asset_id")
	add("cancel_video_task", "videos:delete", map[string]any{"id": stringProperty(), "idempotency_key": stringProperty()}, "id", "idempotency_key")
	for _, kind := range []string{"asset", "project", "group", "upload"} {
		plural := kind + "s"
		props := map[string]any{"id": stringProperty(), "project_id": stringProperty(), "name": stringProperty(), "expected_version": map[string]any{"type": "integer"}, "group_name": stringProperty(), "group_id": stringProperty(), "target_project_id": stringProperty(), "idempotency_key": stringProperty()}
		add("get_"+kind, plural+":read", map[string]any{"id": stringProperty(), "project_id": stringProperty()}, "id")
		if kind != "upload" {
			add("list_"+plural, plural+":read", listProperties())
		}
		if kind != "asset" && kind != "upload" {
			add("create_"+kind, plural+":write", props, "name")
		}
		if kind != "upload" {
			add("update_"+kind, plural+":write", props, "id")
			add("delete_"+kind, plural+":delete", props, "id")
		}
	}
	add("get_asset_access", "assets:read", map[string]any{"id": stringProperty(), "purpose": stringProperty()}, "id")
	add("create_upload", "uploads:write", map[string]any{"project_id": stringProperty(), "group_name": stringProperty(), "group_id": stringProperty(), "filename": stringProperty(), "media_type": stringProperty(), "mime_type": stringProperty(), "size_bytes": map[string]any{"type": "integer"}, "checksum": stringProperty(), "idempotency_key": stringProperty()}, "project_id", "filename", "media_type", "mime_type", "size_bytes", "idempotency_key")
	add("get_upload_part_url", "uploads:write", map[string]any{"id": stringProperty(), "part_number": map[string]any{"type": "integer"}, "checksum": stringProperty()}, "id", "part_number")
	add("complete_upload", "uploads:write", map[string]any{"id": stringProperty(), "parts": map[string]any{"type": "array", "items": map[string]any{"type": "object"}}}, "id", "parts")
	add("abort_upload", "uploads:delete", map[string]any{"id": stringProperty()}, "id")
	add("list_canvases", "canvases:read", map[string]any{"project_id": stringProperty(), "search": stringProperty()})
	add("get_canvas", "canvases:read", map[string]any{"canvas_id": stringProperty()}, "canvas_id")
	add("create_canvas", "canvases:write", map[string]any{"project_id": stringProperty(), "name": stringProperty(), "template": map[string]any{"type": "string", "enum": []string{"", "blank", "image_exploration", "image_to_video"}}, "document": canvasDocumentSchema()}, "project_id")
	add("update_canvas", "canvases:write", map[string]any{"canvas_id": stringProperty(), "name": stringProperty(), "expected_metadata_version": map[string]any{"type": "integer", "minimum": 1}}, "canvas_id", "name", "expected_metadata_version")
	add("duplicate_canvas", "canvases:write", map[string]any{"canvas_id": stringProperty(), "name": stringProperty(), "project_id": stringProperty()}, "canvas_id")
	add("delete_canvas", "canvases:delete", map[string]any{"canvas_id": stringProperty(), "expected_metadata_version": map[string]any{"type": "integer", "minimum": 1}}, "canvas_id", "expected_metadata_version")
	add("save_canvas_document", "canvases:write", map[string]any{"canvas_id": stringProperty(), "expected_revision": map[string]any{"type": "integer", "minimum": 1}, "document": canvasDocumentSchema()}, "canvas_id", "expected_revision", "document")
	add("estimate_canvas_node", "canvases:read", map[string]any{"canvas_id": stringProperty(), "node_id": stringProperty()}, "canvas_id", "node_id")
	add("generate_canvas_node", "canvases:write", map[string]any{"canvas_id": stringProperty(), "node_id": stringProperty(), "idempotency_key": stringProperty()}, "canvas_id", "node_id", "idempotency_key")
	add("list_canvas_runs", "canvases:read", map[string]any{"canvas_id": stringProperty(), "refresh": map[string]any{"type": "boolean"}}, "canvas_id")
	add("refresh_canvas_run", "canvases:read", map[string]any{"canvas_id": stringProperty(), "run_id": stringProperty()}, "canvas_id", "run_id")
	add("attach_canvas_run_results", "canvases:write", map[string]any{"canvas_id": stringProperty(), "run_id": stringProperty(), "recovery_position": map[string]any{"anyOf": []any{objectSchema(map[string]any{"x": map[string]any{"type": "number"}, "y": map[string]any{"type": "number"}}, "x", "y"), map[string]any{"type": "null"}}}}, "canvas_id", "run_id")
	add("cancel_canvas_run", "canvases:delete", map[string]any{"canvas_id": stringProperty(), "run_id": stringProperty()}, "canvas_id", "run_id")
	add("generate_storyboard_script", "canvases:write", map[string]any{"story_text": stringProperty(), "connected_context": stringProperty(), "template_id": stringProperty(), "target_shot_count": map[string]any{"type": "integer", "minimum": 1, "maximum": 30}, "agent_code": stringProperty(), "canvas_id": stringProperty(), "script_node_id": stringProperty()})
	add("extract_storyboard_assets", "canvases:write", map[string]any{"shots": map[string]any{"type": "array", "items": storyboardShotSchema()}, "existing_assets": map[string]any{"type": "array", "items": storyboardAssetSchema()}, "canvas_id": stringProperty(), "script_node_id": stringProperty()})
	add("synthesize_storyboard_prompts", "canvases:write", map[string]any{"mode": map[string]any{"type": "string", "enum": []string{"", "template", "ai"}}, "shots": map[string]any{"type": "array", "items": storyboardShotSchema()}, "assets": map[string]any{"type": "array", "items": storyboardAssetSchema()}, "style_hint": stringProperty(), "canvas_id": stringProperty(), "script_node_id": stringProperty()})
	add("build_storyboard_canvas_nodes", "canvases:write", map[string]any{"canvas_id": stringProperty(), "script_node_id": stringProperty(), "stage": map[string]any{"type": "string", "enum": []string{"assets", "keyframes", "videos"}}, "route_model_code": stringProperty(), "aspect_ratio": stringProperty(), "base_resolution": stringProperty(), "size_mode": stringProperty(), "resolution": stringProperty(), "audio_mode": map[string]any{"type": "string", "enum": []string{"", "generated", "silent"}}, "video_chain_mode": map[string]any{"type": "string", "enum": []string{"", "from_keyframe", "direct_text"}}, "director_style_id": stringProperty(), "director_palette_id": stringProperty(), "director_comp_id": stringProperty(), "shot_ids": map[string]any{"type": "array", "items": stringProperty()}, "asset_ids": map[string]any{"type": "array", "items": stringProperty()}, "auto_generate": map[string]any{"type": "boolean"}, "idempotency_key": stringProperty()}, "canvas_id", "stage")
	outputs := OutputSchemas()
	for i := range specs {
		spec := &specs[i]
		spec.OutputSchema = outputs[spec.Name]
		if spec.OutputSchema == nil {
			panic("missing output schema: " + spec.Name)
		}
		constrainInput(spec)
	}
	return specs
}
func (s *Service) Specs() []OperationSpec { return Specs() }
func listProperties() map[string]any {
	p := map[string]any{}
	for _, k := range []string{"project_id", "media_type", "source_type", "group_name", "status", "keyword", "sort_by", "sort_order", "cursor"} {
		p[k] = stringProperty()
	}
	p["limit"] = map[string]any{"type": "integer"}
	return p
}
func nativeImageOptionsSchema() map[string]any {
	nullable := func(s map[string]any) map[string]any {
		return map[string]any{"anyOf": []any{s, map[string]any{"type": "null"}}}
	}
	boolean := func() map[string]any { return nullable(map[string]any{"type": "boolean"}) }
	coords := func(n int) map[string]any {
		return map[string]any{"type": "array", "minItems": n, "maxItems": n, "items": map[string]any{"type": "integer", "minimum": 0, "maximum": 999}}
	}
	properties := map[string]any{
		"seed": map[string]any{"type": "integer", "minimum": 0, "maximum": 2147483647}, "negative_prompt": stringProperty(), "watermark": boolean(),
		"qwen":        objectSchema(map[string]any{"prompt_extend": boolean(), "prompt_extend_mode": map[string]any{"type": "string", "enum": []string{"direct", "agent"}}, "enable_thinking": boolean()}),
		"seedream":    objectSchema(map[string]any{"optimize_prompt_mode": map[string]any{"type": "string", "enum": []string{"standard", "fast"}}}),
		"banana":      objectSchema(map[string]any{"temperature": nullable(map[string]any{"type": "number", "minimum": 0, "maximum": 2}), "response_modalities": nullable(map[string]any{"type": "array", "items": map[string]any{"type": "string", "enum": []string{"TEXT", "IMAGE"}}}), "route_mode": map[string]any{"type": "string", "enum": []string{"", "auto", "antigravity", "gemini_v1beta"}}, "auth_mode": map[string]any{"type": "string", "enum": []string{"", "x-goog-api-key", "bearer", "query"}}}),
		"annotations": map[string]any{"type": "array", "items": objectSchema(map[string]any{"reference_index": map[string]any{"type": "integer", "minimum": 1, "maximum": 10}, "label": stringProperty(), "point": nullable(coords(2)), "bbox": nullable(coords(4))}, "reference_index")},
	}
	for _, key := range []string{"seed", "qwen", "seedream", "banana", "annotations"} {
		properties[key] = nullable(properties[key].(map[string]any))
	}
	return objectSchema(properties)
}

func canvasDocumentSchema() map[string]any {
	return map[string]any{
		"type":        "object",
		"description": "Canvas DocumentV1 ({schema_version:1, viewport:{x,y,zoom}, nodes:[{id,type,asset_id?,position:{x,y},size:{width,height},payload?}], edges:[{id,source,target,input_role,ordinal?}], groups?:[{id,label,background?,node_ids}]}). Node types: image_v2, video_v2, audio_v2, script_v2, clip_editor_v2, note.",
		"properties": map[string]any{
			"schema_version": map[string]any{"type": "integer", "minimum": 1},
			"viewport":       objectSchema(map[string]any{"x": map[string]any{"type": "number"}, "y": map[string]any{"type": "number"}, "zoom": map[string]any{"type": "number"}}),
			"nodes":          map[string]any{"type": "array", "items": map[string]any{"type": "object"}},
			"edges":          map[string]any{"type": "array", "items": map[string]any{"type": "object"}},
			"groups":         map[string]any{"anyOf": []any{map[string]any{"type": "array", "items": map[string]any{"type": "object"}}, map[string]any{"type": "null"}}},
		},
		"required":             []string{"schema_version", "nodes", "edges"},
		"additionalProperties": false,
	}
}

func storyboardShotSchema() map[string]any {
	return objectSchema(map[string]any{
		"id":                 stringProperty(),
		"shot_number":        map[string]any{"type": "integer", "minimum": 1},
		"duration_sec":       map[string]any{"type": "integer", "minimum": 1, "maximum": 45},
		"visual_description": stringProperty(),
		"shot_size":          stringProperty(),
		"lighting_mood":      stringProperty(),
		"dialogue_voiceover": stringProperty(),
		"sound_effects":      stringProperty(),
		"camera_movement":    stringProperty(),
		"final_prompt":       stringProperty(),
		"video_motion_prompt": stringProperty(),
		"mentioned_assets":   map[string]any{"anyOf": []any{map[string]any{"type": "array", "items": stringProperty()}, map[string]any{"type": "null"}}},
	})
}

func storyboardAssetSchema() map[string]any {
	return objectSchema(map[string]any{
		"id":             stringProperty(),
		"name":           stringProperty(),
		"category":       map[string]any{"type": "string", "enum": []string{"character", "scene", "prop"}},
		"description":    stringProperty(),
		"asset_id":       stringProperty(),
		"canvas_node_id": stringProperty(),
	})
}

func taskProperties(kind string) map[string]any {
	p := map[string]any{}
	keys := []string{"project_id", "route_model_code", "task_type", "quote_token", "idempotency_key"}
	if kind == "image" {
		keys = append(keys, "abstract_model", "prompt", "negative_prompt", "size_mode", "requested_size", "base_resolution", "quality", "output_format", "background", "moderation", "aspect_ratio", "capability_version", "mask_asset_id")
	} else {
		keys = append(keys, "prompt_template", "resolution", "aspect_ratio", "audio_mode")
	}
	for _, k := range keys {
		p[k] = stringProperty()
	}
	ints := []string{"output_image_count", "output_compression", "reference_strength", "seed"}
	if kind == "video" {
		ints = []string{"duration_seconds", "output_count"}
	}
	for _, k := range ints {
		p[k] = map[string]any{"type": "integer"}
	}
	p["prompt_variables"] = map[string]any{"type": "array", "items": objectSchema(map[string]any{"name": stringProperty(), "value": stringProperty()}, "name", "value")}
	p["reference_bindings"] = map[string]any{"type": "array", "description": "Named bindings use the same unified asset IDs returned by complete_upload/list_assets. Poll get_asset until ready or ready_original; no alias conversion is required.", "items": objectSchema(map[string]any{"name": stringProperty(), "asset_id": stringProperty()}, "name", "asset_id")}
	if kind == "image" {
		p["operation"] = map[string]any{"type": "string", "enum": []string{"", "generate", "edit", "layer_decomposition"}}
		p["native_options"] = nativeImageOptionsSchema()
		p["mask_asset_id"] = map[string]any{"type": "string", "description": "Unified image asset ID for the mask; must belong to you and be ready or ready_original. No alias conversion is required."}
		p["reference_asset_ids"] = map[string]any{"type": "array", "description": "Unified image asset IDs from complete_upload/list_assets, used directly. Poll get_asset until ready or ready_original before preflight; check max_reference_image_count in list_image_models first.", "items": stringProperty()}
		p["capability_version"] = map[string]any{"type": "string", "description": "Omit on the first preflight. Echo the capability_version from the previous preflight/estimate response (or capabilities_by_task_type.<task>.capability_version from list_image_models) to detect model changes. Never use native_image_profile.version — it is an unrelated schema date and will always return capability_changed."}
		p["size_mode"] = map[string]any{"type": "string", "description": "auto, pixel, or ratio depending on the model catalogue size_modes. Gemini Banana models use ratio with explicit base_resolution (1k/2k/4k) and aspect_ratio; Qwen/Wan/Seedream native models use auto or pixel (omitting size fields is also valid)."}
		p["base_resolution"] = map[string]any{"type": "string", "description": "Resolution tier (e.g. 1k/1.5k/2k/4k) listed in the model catalogue base_resolution. Required when size_mode=ratio (including Gemini Banana); never combine with size_mode=auto on generic models."}
		p["requested_size"] = map[string]any{"type": "string", "description": "Explicit pixels like 1024x1024; required with size_mode=pixel and replaces base_resolution/aspect_ratio."}
		p["aspect_ratio"] = map[string]any{"type": "string", "description": "Like 16:9 or 1:1; only for models that list aspect_ratios in the catalogue (e.g. OpenAI GPT Image and Gemini Banana). Qwen/Wan/Seedream models without aspect_ratios reject it — use requested_size or base_resolution instead."}
	} else {
		p["task_type"] = map[string]any{"type": "string", "description": "Video task type from list_video_models: text_to_video, image_to_video, first_last_frame_to_video, reference_to_video, video_edit, or video_extend."}
		p["duration_seconds"] = map[string]any{"type": "integer", "description": "Clip duration in seconds supported by the chosen model combinations (e.g. 2..45s on HappyWan, 5..10s on Wan/Seedance/MiniMax)."}
		p["resolution"] = map[string]any{"type": "string", "description": "Output resolution supported by the model combinations (e.g. 480p, 720p, 768p, 1080p, 2k, 4k)."}
		p["aspect_ratio"] = map[string]any{"type": "string", "description": "Output aspect ratio supported by the model combinations (21:9, 16:9, 4:3, 1:1, 3:4, 9:16, or adaptive)."}
		p["audio_mode"] = map[string]any{"type": "string", "description": "Audio mode: generated (native sound/dialogue/SFX when supported) or silent."}
		p["inputs"] = map[string]any{"type": "array", "description": "Use unified asset IDs directly (roles: first_frame, last_frame, reference_image, reference_video, reference_audio). Poll get_asset until ready or ready_original and follow input_capabilities_by_task_type.", "items": objectSchema(map[string]any{"asset_id": stringProperty(), "role": stringProperty(), "ordinal": map[string]any{"type": "integer"}}, "asset_id", "role", "ordinal")}
	}
	return p
}

// Constraints here are unconditional. Model-dependent limits come from the
// model catalogue and are checked by preflight rather than hardcoded globally.
func constrainInput(spec *OperationSpec) {
	p := spec.InputSchema["properties"].(map[string]any)
	require := func(keys ...string) { spec.InputSchema["required"] = keys }
	integer := func(min int) map[string]any { return map[string]any{"type": "integer", "minimum": min} }
	nullable := func(schema map[string]any) map[string]any {
		return map[string]any{"anyOf": []any{schema, map[string]any{"type": "null"}}}
	}
	if _, ok := p["idempotency_key"]; ok {
		p["idempotency_key"] = map[string]any{"type": "string", "maxLength": 128}
	}
	if _, ok := p["expected_version"]; ok {
		p["expected_version"] = integer(1)
	}
	if strings.HasSuffix(spec.Name, "_task") && (strings.HasPrefix(spec.Name, "create_") || strings.HasPrefix(spec.Name, "preflight_")) {
		if strings.HasPrefix(spec.Name, "create_") {
			require("project_id", "route_model_code", "idempotency_key")
			p["quote_token"] = map[string]any{"type": "string", "description": "Required for new creation; obtain from preflight. A persisted idempotent replay does not require a live quote."}
			p["idempotency_key"] = map[string]any{"type": "string", "minLength": 1, "maxLength": 128}
		}
		if seed, ok := p["seed"]; ok {
			p["seed"] = nullable(seed.(map[string]any))
		}
		if options, ok := p["native_options"]; ok {
			p["native_options"] = nullable(options.(map[string]any))
		}
	}
	switch spec.Name {
	case "list_director_presets":
		spec.Description = "List enabled Style, Palette, and Composition director presets (director_style_id, director_palette_id, director_comp_id) for prompt styling and canvas generation nodes."
	case "list_text_agents":
		spec.Description = "List enabled text agents, built-in short-drama script templates (cinema-narrative, anime-drama, scifi-suspense, luxury-commercial), and standard cinematographic shot sizes."
	case "cancel_image_task":
		spec.Description = "Cancel a queued or pending image generation task and release reserved points when eligible."
	case "list_canvases":
		spec.Description = "List Infinite Canvases owned by the current user with compact metadata summaries (call get_canvas to inspect full nodes, edges, and groups)."
	case "get_canvas":
		spec.Description = "Fetch an Infinite Canvas including its full DocumentV1 graph (nodes, edges, groups, viewport), revision, and metadata_version."
	case "create_canvas":
		spec.Description = "Create a new Infinite Canvas in a project (template: blank, image_exploration, or image_to_video, or an optional custom DocumentV1)."
		p["document"] = nullable(p["document"].(map[string]any))
	case "update_canvas":
		spec.Description = "Rename an Infinite Canvas using optimistic expected_metadata_version."
	case "duplicate_canvas":
		spec.Description = "Duplicate an Infinite Canvas (optionally into another owned project)."
	case "delete_canvas":
		spec.Description = "Delete an Infinite Canvas (blocked while active generation runs exist)."
	case "save_canvas_document":
		spec.Description = "Save an Infinite Canvas DocumentV1 (nodes, edges, groups, viewport) with optimistic expected_revision and full DAG graph validation."
	case "estimate_canvas_node":
		spec.Description = "Estimate points for an image_v2 or video_v2 canvas node, resolving connected upstream prompt, reference, frame, and director preset inputs."
	case "generate_canvas_node":
		spec.Description = "Trigger durable image or video generation for a canvas node (image_v2 or video_v2) with an idempotency_key. Poll refresh_canvas_run and call attach_canvas_run_results when succeeded."
		p["idempotency_key"] = map[string]any{"type": "string", "minLength": 1, "maxLength": 128}
	case "list_canvas_runs":
		spec.Description = "List generation runs on an Infinite Canvas; pass refresh=true to sync latest task statuses and result_asset_ids."
	case "refresh_canvas_run":
		spec.Description = "Refresh and return the latest status and result_asset_ids of a single canvas generation run."
	case "attach_canvas_run_results":
		spec.Description = "Attach a succeeded canvas run's generated asset(s) onto the canvas node (filling asset_id and bumping canvas revision) so downstream nodes and the Web UI see the outputs."
	case "cancel_canvas_run":
		spec.Description = "Cancel a queued or active canvas generation run."
	case "generate_storyboard_script":
		spec.Description = "Generate a structured short-drama storyboard script (shots + @character/@scene/@prop visual assets) using the platform's AI Storyboard Agent. Pass canvas_id to automatically create/update a Web-compatible script_v2 node on an Infinite Canvas."
	case "extract_storyboard_assets":
		spec.Description = "Extract and deduplicate @character/@scene/@prop visual asset definitions from storyboard shots (or directly from a canvas script_v2 node when canvas_id is provided)."
	case "synthesize_storyboard_prompts":
		spec.Description = "Synthesize per-shot keyframe image prompts, video motion prompts, and @asset reference bindings in template or AI mode (and optionally sync directly back to a canvas script_v2 node)."
	case "build_storyboard_canvas_nodes":
		spec.Description = "Materialize a short-drama storyboard stage (assets, keyframes, or videos) from a canvas script_v2 node into grouped, wired image_v2/video_v2 nodes on the Infinite Canvas. Automatically syncs ready asset_ids, wires reference/first_frame/script_context edges, and optionally triggers auto_generate."
	case "list_assets":
		p["visibility_status"] = map[string]any{"type": "string", "description": "Visibility filter; empty/all, private, pending/pending_review/reviewing, public/approved, rejected, offline/unpublished. Case-insensitive; surrounding whitespace is ignored."}
	case "update_project":
		require("id", "name", "expected_version")
	case "delete_project":
		require("id", "expected_version")
	case "get_group":
		require("id")
	case "create_group":
		require("name")
	case "update_group":
		require("id", "name", "expected_version")
	case "delete_group":
		require("id", "expected_version")
	case "update_asset", "delete_asset":
		require("id", "expected_version")
	case "get_upload_part_url":
		p["part_number"] = integer(1)
	case "create_upload":
		spec.Description = "Create a unified media upload session, shared with canvas and workbench. Complete the upload, then poll get_asset until ready or ready_original before using the same asset ID in image edits or video inputs."
		p["idempotency_key"] = map[string]any{"type": "string", "minLength": 1, "maxLength": 128}
		p["size_bytes"] = map[string]any{"type": "integer", "minimum": 1, "maximum": 1 << 30}
	case "get_asset":
		spec.Description = "Get a unified media asset and its current processing status. After complete_upload, poll this operation until ready or ready_original before referencing its unchanged ID in image or video tasks. Failed assets must be uploaded again."
	case "complete_upload":
		spec.Description = "Complete a unified media upload and return its asset ID. Completion may still mean processing: poll get_asset until ready or ready_original before image edits or video references. Use the same ID directly without alias conversion."
		p["parts"] = map[string]any{"type": "array", "items": jsonTypeSchema(reflect.TypeFor[storage.CompletedPart]())}
		item := p["parts"].(map[string]any)["items"].(map[string]any)["properties"].(map[string]any)
		item["part_number"] = integer(1)
	}
	for key, property := range p {
		if schema, ok := property.(map[string]any); ok && schema["type"] == "array" {
			p[key] = nullable(schema)
		}
	}
	reqSet := map[string]bool{}
	if reqs, ok := spec.InputSchema["required"].([]string); ok {
		for _, k := range reqs {
			reqSet[k] = true
		}
	}
	// resourceInput uses pointers; null has the same effect as omission.
	for _, key := range []string{"project_id", "group_id", "group_name", "name"} {
		if !strings.Contains(spec.Name, "_task") && !(strings.Contains(spec.Name, "canvas") && reqSet[key]) {
			if property, ok := p[key]; ok {
				p[key] = nullable(property.(map[string]any))
			}
		}
	}
}
