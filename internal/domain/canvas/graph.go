package canvas

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
)

const maxCanvasCoordinate = 1_000_000

type GraphArc struct {
	Source string
	Target string
}

func ValidateDocument(document DocumentV1, limits Limits) *ValidationError {
	if document.SchemaVersion != 1 {
		return graphError("unsupported_schema", "", "", "unsupported canvas schema version")
	}
	if limits.MaxNodes > 0 && len(document.Nodes) > limits.MaxNodes {
		return graphError("too_many_nodes", "", "", "canvas contains too many nodes")
	}
	if limits.MaxEdges > 0 && len(document.Edges) > limits.MaxEdges {
		return graphError("too_many_edges", "", "", "canvas contains too many edges")
	}
	nodes := make(map[string]Node, len(document.Nodes))
	for _, node := range document.Nodes {
		if strings.TrimSpace(node.ID) == "" || len(node.ID) > 64 {
			return graphError("invalid_node_id", node.ID, "", "canvas node ID is invalid")
		}
		if _, ok := nodes[node.ID]; ok {
			return graphError("duplicate_node", node.ID, "", "canvas node ID is duplicated")
		}
		if !isNodeType(node.Type) {
			return graphError("unsupported_node_type", node.ID, "", "canvas node type is unsupported")
		}
		if !isFinite(node.Position.X) || !isFinite(node.Position.Y) || math.Abs(node.Position.X) > maxCanvasCoordinate || math.Abs(node.Position.Y) > maxCanvasCoordinate {
			return graphError("invalid_node_position", node.ID, "", "canvas node position is outside the safety range")
		}
		minimum := minimumNodeSize(node.Type)
		layer, layerErr := validLayerGeometry(node)
		if layerErr != nil {
			return graphError("invalid_layer_geometry", node.ID, "", layerErr.Error())
		}
		if !isFinite(node.Size.Width) || !isFinite(node.Size.Height) || node.Size.Width <= 0 || node.Size.Height <= 0 || (!layer && (node.Size.Width < minimum.Width || node.Size.Height < minimum.Height || (IsIntegrated(node.Type) && math.Max(node.Size.Width, node.Size.Height) < 80))) {
			return graphError("invalid_node_size", node.ID, "", "canvas node size is below the supported minimum")
		}
		if isMediaNode(node.Type) && !IsIntegrated(node.Type) && node.Type != NodeTypeImage && strings.TrimSpace(node.AssetID) == "" {
			return graphError("asset_required", node.ID, "", "media node must reference an asset")
		}
		if limits.MaxNodeBytes > 0 && len(node.Payload) > limits.MaxNodeBytes {
			return graphError("node_too_large", node.ID, "", "canvas node payload exceeds the size limit")
		}
		nodes[node.ID] = node
	}
	if limits.MaxDocumentBytes > 0 {
		raw, err := json.Marshal(document)
		if err != nil {
			return graphError("invalid_document", "", "", "canvas document cannot be encoded")
		}
		if len(raw) > limits.MaxDocumentBytes {
			return graphError("document_too_large", "", "", "canvas document exceeds the size limit")
		}
	}
	edges := make(map[string]struct{}, len(document.Edges))
	arcs := make([]GraphArc, 0, len(document.Edges))
	roleTargets := make(map[string]string)
	integratedInputs := make(map[string]bool)
	for _, edge := range document.Edges {
		if strings.TrimSpace(edge.ID) == "" || len(edge.ID) > 64 {
			return graphError("invalid_edge_id", "", edge.ID, "canvas edge ID is invalid")
		}
		if _, ok := edges[edge.ID]; ok {
			return graphError("duplicate_edge", "", edge.ID, "canvas edge ID is duplicated")
		}
		edges[edge.ID] = struct{}{}
		source, sourceOK := nodes[edge.Source]
		target, targetOK := nodes[edge.Target]
		if !sourceOK || !targetOK {
			return graphError("node_not_found", "", edge.ID, "canvas edge references a missing node")
		}
		if !isLegalConnection(source.Type, target.Type, edge.InputRole) {
			return graphError("illegal_connection", "", edge.ID, "canvas connection is not allowed")
		}
		if IsIntegrated(source.Type) && source.AssetID == "" {
			return graphError("illegal_connection", "", edge.ID, "integrated inputs require filled sources")
		}
		if IsIntegrated(target.Type) {
			sourceIdentity := strings.TrimSpace(source.AssetID)
			if sourceIdentity == "" {
				sourceIdentity = source.ID + ":" + strings.TrimSpace(edge.SourceHandle)
			}
			key := edge.Target + "/" + string(edge.InputRole) + "/" + sourceIdentity
			if edge.Ordinal < 0 || integratedInputs[key] {
				return graphError("input_role_conflict", target.ID, edge.ID, "duplicate media input or invalid ordinal")
			}
			integratedInputs[key] = true
		}
		if edge.InputRole == InputRoleFirstFrame || edge.InputRole == InputRoleLastFrame {
			key := edge.Target + "/" + string(edge.InputRole)
			if previous, ok := roleTargets[key]; ok && previous != edge.ID {
				return graphError("input_role_conflict", edge.Target, edge.ID, "video generation input role is already connected")
			}
			roleTargets[key] = edge.ID
		}
		arcs = append(arcs, GraphArc{Source: edge.Source, Target: edge.Target})
	}
	for _, node := range document.Nodes {
		if node.Type != NodeTypeImage || strings.TrimSpace(node.AssetID) != "" {
			continue
		}
		connectedOutput := false
		for _, edge := range document.Edges {
			if edge.Target == node.ID && edge.InputRole == InputRoleResult {
				connectedOutput = true
				break
			}
		}
		if !connectedOutput {
			return graphError("asset_required", node.ID, "", "empty image node must be connected to an image generation result")
		}
	}
	nodeIDs := make([]string, 0, len(nodes))
	for id := range nodes {
		nodeIDs = append(nodeIDs, id)
	}
	if HasDirectedCycle(nodeIDs, arcs) {
		return graphError("cycle", "", "", "canvas generation relationship cannot contain a cycle")
	}
	if err := validateGroups(document, nodes); err != nil {
		return err
	}
	return nil
}

func validateGroups(document DocumentV1, nodes map[string]Node) *ValidationError {
	const (
		maxGroups      = 50
		maxGroupLabel  = 64
		maxGroupMember = 64
	)
	if len(document.Groups) > maxGroups {
		return graphError("too_many_groups", "", "", "canvas contains too many groups")
	}
	groupIDs := make(map[string]struct{}, len(document.Groups))
	for _, group := range document.Groups {
		if strings.TrimSpace(group.ID) == "" || len(group.ID) > 64 {
			return graphError("invalid_group_id", group.ID, "", "canvas group ID is invalid")
		}
		if _, ok := groupIDs[group.ID]; ok {
			return graphError("duplicate_group", group.ID, "", "canvas group ID is duplicated")
		}
		groupIDs[group.ID] = struct{}{}
		if len([]rune(group.Label)) > maxGroupLabel {
			return graphError("invalid_group_label", group.ID, "", "canvas group label is too long")
		}
		if group.Background != "" && !isHexColor(group.Background) {
			return graphError("invalid_group_background", group.ID, "", "canvas group background must be a hex color")
		}
		if len(group.NodeIDs) < 1 || len(group.NodeIDs) > maxGroupMember {
			return graphError("invalid_group_members", group.ID, "", "canvas group must reference between 1 and 64 nodes")
		}
		seen := make(map[string]struct{}, len(group.NodeIDs))
		for _, nodeID := range group.NodeIDs {
			if _, ok := nodes[nodeID]; !ok {
				return graphError("node_not_found", group.ID, "", "canvas group references a missing node")
			}
			if _, ok := seen[nodeID]; ok {
				return graphError("duplicate_group_member", group.ID, "", "canvas group duplicates a node reference")
			}
			seen[nodeID] = struct{}{}
		}
	}
	return nil
}

func isHexColor(value string) bool {
	if len(value) != 7 || value[0] != '#' {
		return false
	}
	for _, char := range value[1:] {
		if !strings.ContainsRune("0123456789abcdefABCDEF", char) {
			return false
		}
	}
	return true
}

// validLayerGeometry permits small image crops without weakening ordinary media
// node minimums. Raw pixel dimensions and bbox remain bounded and well formed.
func validLayerGeometry(node Node) (bool, error) {
	if node.Type != NodeTypeImageV2 || len(node.Payload) == 0 {
		return false, nil
	}
	var payload struct {
		Layer  *nativeimage.LayerMetadata `json:"layer"`
		Width  int                        `json:"width"`
		Height int                        `json:"height"`
	}
	if json.Unmarshal(node.Payload, &payload) != nil || payload.Layer == nil {
		return false, nil
	}
	if strings.TrimSpace(node.AssetID) == "" || payload.Width <= 0 || payload.Height <= 0 || payload.Width > maxCanvasCoordinate || payload.Height > maxCanvasCoordinate || node.Size.Width > maxCanvasCoordinate || node.Size.Height > maxCanvasCoordinate {
		return false, fmt.Errorf("canvas layer dimensions are outside the safety range")
	}
	if b := payload.Layer.BoundingBox; b != nil {
		for _, coordinate := range b.Absolute {
			if coordinate < 0 || coordinate > maxCanvasCoordinate {
				return false, fmt.Errorf("canvas layer bounding box is outside the safety range")
			}
		}
		for _, coordinate := range b.Normalized {
			if coordinate < 0 || coordinate > 1000 {
				return false, fmt.Errorf("canvas layer normalized bounding box is outside the safety range")
			}
		}
		if b.Absolute[2] <= b.Absolute[0] || b.Absolute[3] <= b.Absolute[1] || b.Normalized[2] < b.Normalized[0] || b.Normalized[3] < b.Normalized[1] {
			return false, fmt.Errorf("canvas layer bounding box ordering is invalid")
		}
	} else if !payload.Layer.IsBase {
		return false, fmt.Errorf("canvas layer requires a bounding box")
	}
	return true, nil
}

func minimumNodeSize(nodeType NodeType) Size {
	switch nodeType {
	case NodeTypeImageV2, NodeTypeVideoV2, NodeTypeAudioV2:
		return Size{Width: 1, Height: 1}
	case NodeTypeScriptV2, NodeTypeClipEditorV2:
		return Size{Width: 220, Height: 140}
	case NodeTypeImage, NodeTypeVideo:
		return Size{Width: 220, Height: 160}
	case NodeTypeAudio:
		return Size{Width: 240, Height: 120}
	case NodeTypeImageGeneration, NodeTypeVideoGeneration:
		return Size{Width: 280, Height: 200}
	default:
		return Size{Width: 220, Height: 140}
	}
}

func isFinite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

func HasDirectedCycle(nodeIDs []string, arcs []GraphArc) bool {
	adjacency := make(map[string][]string, len(nodeIDs))
	for _, id := range nodeIDs {
		adjacency[id] = nil
	}
	for _, arc := range arcs {
		adjacency[arc.Source] = append(adjacency[arc.Source], arc.Target)
		if _, ok := adjacency[arc.Target]; !ok {
			adjacency[arc.Target] = nil
		}
	}
	const (
		unvisited = 0
		visiting  = 1
		visited   = 2
	)
	state := make(map[string]int, len(adjacency))
	var visit func(string) bool
	visit = func(id string) bool {
		switch state[id] {
		case visiting:
			return true
		case visited:
			return false
		}
		state[id] = visiting
		for _, next := range adjacency[id] {
			if visit(next) {
				return true
			}
		}
		state[id] = visited
		return false
	}
	for id := range adjacency {
		if state[id] == unvisited && visit(id) {
			return true
		}
	}
	return false
}

func ExtractAssetReferences(document DocumentV1) []string {
	seen := make(map[string]struct{})
	for _, node := range document.Nodes {
		assetID := strings.TrimSpace(node.AssetID)
		if isMediaNode(node.Type) && assetID != "" {
			seen[assetID] = struct{}{}
		}
	}
	result := make([]string, 0, len(seen))
	for assetID := range seen {
		result = append(result, assetID)
	}
	sort.Strings(result)
	return result
}

func StableResultNodeID(runID, assetID string) string {
	digest := sha256.Sum256([]byte(strings.TrimSpace(runID) + "\x00" + strings.TrimSpace(assetID)))
	return "result-" + hex.EncodeToString(digest[:12])
}

func isNodeType(nodeType NodeType) bool {
	switch nodeType {
	case NodeTypeImageV2, NodeTypeVideoV2, NodeTypeAudioV2, NodeTypeScriptV2, NodeTypeClipEditorV2, NodeTypePrompt, NodeTypeImage, NodeTypeVideo, NodeTypeAudio, NodeTypeImageGeneration, NodeTypeVideoGeneration, NodeTypeNote:
		return true
	default:
		return false
	}
}

func isMediaNode(nodeType NodeType) bool {
	return IsIntegrated(nodeType) || nodeType == NodeTypeImage || nodeType == NodeTypeVideo || nodeType == NodeTypeAudio
}

func isLegalConnection(source, target NodeType, role InputRole) bool {
	switch {
	case (source == NodeTypeImageV2 || source == NodeTypeImage) && target == NodeTypeImageV2:
		return role == InputRoleReference
	case (source == NodeTypeImageV2 || source == NodeTypeImage) && target == NodeTypeVideoV2:
		return role == InputRoleFirstFrame || role == InputRoleLastFrame || role == InputRoleReferenceImage
	case (source == NodeTypeVideoV2 || source == NodeTypeVideo) && target == NodeTypeVideoV2:
		return role == InputRoleReferenceVideo
	case (source == NodeTypeAudio || source == NodeTypeAudioV2) && target == NodeTypeVideoV2:
		return role == InputRoleReferenceAudio
	case source == NodeTypeNote && target == NodeTypeScriptV2:
		return role == InputRolePrompt || role == InputRoleScriptContext
	case (source == NodeTypeImageV2 || source == NodeTypeImage || source == NodeTypeVideoV2 || source == NodeTypeAudioV2 || source == NodeTypeAudio) && target == NodeTypeScriptV2:
		return role == InputRoleReference
	case source == NodeTypeScriptV2 && target == NodeTypeScriptV2:
		return role == InputRoleScriptContext || role == InputRoleReference
	case source == NodeTypeScriptV2 && (target == NodeTypeImageV2 || target == NodeTypeVideoV2):
		return role == InputRoleScriptContext
	case (source == NodeTypeVideoV2 || source == NodeTypeVideo || source == NodeTypeImageV2 || source == NodeTypeImage || source == NodeTypeAudioV2 || source == NodeTypeAudio) && target == NodeTypeClipEditorV2:
		return role == InputRoleClipTrack
	case source == NodeTypeClipEditorV2 && target == NodeTypeVideoV2:
		return role == InputRoleResult || role == InputRoleReferenceVideo
	case source == NodeTypePrompt && (target == NodeTypeImageGeneration || target == NodeTypeVideoGeneration):
		return role == InputRolePrompt
	case source == NodeTypeImage && target == NodeTypeImageGeneration:
		return role == InputRoleReference
	case source == NodeTypeImage && target == NodeTypeVideoGeneration:
		return role == InputRoleFirstFrame || role == InputRoleLastFrame || role == InputRoleReferenceImage
	case source == NodeTypeVideo && target == NodeTypeVideoGeneration:
		return role == InputRoleReferenceVideo
	case source == NodeTypeAudio && target == NodeTypeVideoGeneration:
		return role == InputRoleReferenceAudio
	case (source == NodeTypeImageGeneration && target == NodeTypeImage) || (source == NodeTypeVideoGeneration && target == NodeTypeVideo):
		return role == InputRoleResult
	default:
		return false
	}
}

func graphError(code, nodeID, edgeID, detail string) *ValidationError {
	return &ValidationError{Code: code, NodeID: nodeID, EdgeID: edgeID, Detail: fmt.Sprintf("%s", detail)}
}

// IsIntegrated identifies schema-1 media nodes that can also hold an inline generation draft.
func IsIntegrated(t NodeType) bool {
	return t == NodeTypeImageV2 || t == NodeTypeVideoV2 || t == NodeTypeAudioV2
}

func IsDeprecated(t NodeType) bool {
	return t == NodeTypePrompt || t == NodeTypeImage || t == NodeTypeVideo || t == NodeTypeImageGeneration || t == NodeTypeVideoGeneration
}

// ValidateMutation permits historical nodes to be retained verbatim or deleted.
func ValidateMutation(previous, next DocumentV1) *ValidationError {
	old := make(map[string]Node, len(previous.Nodes))
	for _, n := range previous.Nodes {
		old[n.ID] = n
	}
	for _, n := range next.Nodes {
		prior, exists := old[n.ID]
		if IsDeprecated(n.Type) || (exists && IsDeprecated(prior.Type)) {
			a, _ := json.Marshal(prior)
			b, _ := json.Marshal(n)
			var av, bv any
			_ = json.Unmarshal(a, &av)
			_ = json.Unmarshal(b, &bv)
			a, _ = json.Marshal(av)
			b, _ = json.Marshal(bv)
			if !exists || string(a) != string(b) {
				return graphError("deprecated_node", n.ID, "", "legacy nodes can only be retained unchanged or deleted")
			}
		}
	}
	oldEdges := make(map[string]Edge, len(previous.Edges))
	for _, e := range previous.Edges {
		oldEdges[e.ID] = e
	}
	for _, e := range next.Edges {
		if IsDeprecated(old[e.Source].Type) || IsDeprecated(old[e.Target].Type) {
			if prior, ok := oldEdges[e.ID]; !ok || prior != e {
				return graphError("deprecated_node", "", e.ID, "legacy connections cannot be created or edited")
			}
		}
	}
	return nil
}
