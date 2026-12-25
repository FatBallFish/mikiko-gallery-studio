package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	domainadminauth "github.com/fatballfish/pic-gallery/internal/domain/adminauth"
	"github.com/fatballfish/pic-gallery/internal/domain/directorpreset"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

func (a *API) HandlePublicDirectorPresets(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeMethodNotAllowed(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	var items []directorpreset.Preset
	var version int64 = 1
	if a != nil && a.admin != nil {
		loaded, v, err := a.admin.GetDirectorPresets(r.Context())
		if err == nil {
			items = loaded
			version = v
		}
	}
	if len(items) == 0 {
		items = directorpreset.DefaultPresets()
	}
	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"version": version,
		"items":   directorpreset.FilterEnabled(items),
	})
}

func (a *API) HandleAdminDirectorPresets(w http.ResponseWriter, r *http.Request) {
	admin, appErr := a.requireAdminPermission(r, domainadminauth.PermissionManageConfig)
	if appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	if a.admin == nil {
		httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, "SERVICE_UNAVAILABLE", "admin config service unavailable"))
		return
	}

	switch r.Method {
	case http.MethodGet:
		w.Header().Set("Cache-Control", "no-store")
		items, version, err := a.admin.GetDirectorPresets(r.Context())
		if err != nil {
			httpx.WriteError(w, r, normalizeAppError(err))
			return
		}
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"version": version,
			"items":   items,
		})
	case http.MethodPut:
		var body struct {
			Version int64                   `json:"version"`
			Items   []directorpreset.Preset `json:"items"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.WriteError(w, r, errs.BadRequest("invalid json body"))
			return
		}
		if body.Version <= 0 {
			_, currentVer, _ := a.admin.GetDirectorPresets(r.Context())
			body.Version = currentVer
		}
		updated, nextVer, err := a.admin.UpdateDirectorPresets(r.Context(), body.Version, body.Items, admin.AdminID)
		if err != nil {
			httpx.WriteError(w, r, normalizeAppError(err))
			return
		}
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"version": nextVer,
			"items":   updated,
		})
	default:
		writeMethodNotAllowed(w, r)
	}
}

var localStyleArtworkFiles = map[string]struct {
	relPath     string
	contentType string
}{
	"style-cinema-real":    {relPath: "web/user/public/landing/mode-text.webp", contentType: "image/webp"},
	"style-studio-product": {relPath: "web/user/public/art/prism-sculpture.jpg", contentType: "image/jpeg"},
	"style-arch-minimal":   {relPath: "web/user/public/art/fjord-pavilion.jpg", contentType: "image/jpeg"},
	"style-macro-crystal":  {relPath: "web/user/public/art/glass-orchid.jpg", contentType: "image/jpeg"},
	"style-anime-film":     {relPath: "web/user/public/landing/capability-reference.webp", contentType: "image/webp"},
	"style-cyber-scifi":    {relPath: "web/user/public/landing/studio-showcase-1280.webp", contentType: "image/webp"},
	"style-kodak-film":     {relPath: "web/user/public/landing/mode-reference.webp", contentType: "image/webp"},
	"style-3d-octane":      {relPath: "web/user/public/landing/capability-edit.webp", contentType: "image/webp"},
}

func (a *API) HandleDirectorPresetSample(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeMethodNotAllowed(w, r)
		return
	}
	key := strings.TrimPrefix(r.URL.Path, "/api/public/v1/director-presets/samples/")
	key = strings.TrimSuffix(strings.TrimSpace(key), ".svg")
	if key == "" || strings.Contains(key, "/") || strings.Contains(key, "..") {
		httpx.WriteError(w, r, errs.New(http.StatusNotFound, errs.CodeNotFound, "sample not found"))
		return
	}

	if art, ok := localStyleArtworkFiles[key]; ok {
		if data, err := os.ReadFile(filepath.Clean(art.relPath)); err == nil && len(data) > 0 {
			w.Header().Set("Content-Type", art.contentType)
			w.Header().Set("Cache-Control", "public, max-age=3600")
			w.WriteHeader(http.StatusOK)
			if r.Method == http.MethodGet {
				_, _ = w.Write(data)
			}
			return
		}
	}

	svg := renderDirectorSampleSVG(key)
	w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodGet {
		_, _ = w.Write([]byte(svg))
	}
}

func renderDirectorSampleSVG(key string) string {
	// Rich atmospheric visual plates for Palettes, Camera Compositions, and fallback Styles
	paletteMap := map[string][5]string{
		"palette-obsidian-amber": {"#0c0e14", "#26201a", "#92400e", "#f59e0b", "#fef3c7"},
		"palette-glacier-cyan":   {"#081420", "#0e3a53", "#0284c7", "#38bdf8", "#e0f2fe"},
		"palette-teal-orange":    {"#0f2933", "#155e75", "#ea580c", "#fb923c", "#ffedd5"},
		"palette-morandi-mist":   {"#4b5563", "#8b8579", "#b8a99a", "#d6ccc2", "#f5ebe0"},
		"palette-neon-cyber":     {"#120826", "#4c1d95", "#c026d3", "#22d3ee", "#f0abfc"},
		"palette-emerald-forest": {"#071a12", "#064e3b", "#059669", "#34d399", "#d1fae5"},
	}
	if sw, ok := paletteMap[key]; ok {
		return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%%" stop-color="%s"/>
      <stop offset="45%%" stop-color="%s"/>
      <stop offset="100%%" stop-color="%s"/>
    </linearGradient>
    <radialGradient id="sun" cx="68%%" cy="36%%" r="46%%">
      <stop offset="0%%" stop-color="%s" stop-opacity="0.95"/>
      <stop offset="45%%" stop-color="%s" stop-opacity="0.55"/>
      <stop offset="100%%" stop-color="%s" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="220" fill="url(#sky)"/>
  <rect width="360" height="220" fill="url(#sun)"/>
  <circle cx="244" cy="78" r="28" fill="%s" opacity="0.9"/>
  <path d="M0 156 Q95 118 184 148 T360 132 L360 220 L0 220 Z" fill="%s" opacity="0.72"/>
  <path d="M0 176 Q130 146 240 168 T360 158 L360 220 L0 220 Z" fill="%s" opacity="0.92"/>
  <g transform="translate(16, 178)">
    <rect x="0" y="0" width="64" height="26" rx="6" fill="%s" stroke="rgba(255,255,255,0.22)"/>
    <rect x="66" y="0" width="64" height="26" rx="6" fill="%s" stroke="rgba(255,255,255,0.22)"/>
    <rect x="132" y="0" width="64" height="26" rx="6" fill="%s" stroke="rgba(255,255,255,0.22)"/>
    <rect x="198" y="0" width="64" height="26" rx="6" fill="%s" stroke="rgba(255,255,255,0.22)"/>
    <rect x="264" y="0" width="64" height="26" rx="6" fill="%s" stroke="rgba(255,255,255,0.22)"/>
  </g>
</svg>`, sw[0], sw[1], sw[2], sw[4], sw[3], sw[0], sw[4], sw[1], sw[0], sw[0], sw[1], sw[2], sw[3], sw[4])
	}

	// Composition Cinema Viewfinder Plates
	overlay := `<line x1="120" y1="16" x2="120" y2="204" stroke="#f59e0b" stroke-opacity="0.55" stroke-dasharray="4 4"/>
  <line x1="240" y1="16" x2="240" y2="204" stroke="#f59e0b" stroke-opacity="0.55" stroke-dasharray="4 4"/>
  <line x1="16" y1="78" x2="344" y2="78" stroke="#f59e0b" stroke-opacity="0.55" stroke-dasharray="4 4"/>
  <line x1="16" y1="142" x2="344" y2="142" stroke="#f59e0b" stroke-opacity="0.55" stroke-dasharray="4 4"/>
  <circle cx="240" cy="78" r="18" fill="#f59e0b" fill-opacity="0.24" stroke="#fbbf24" stroke-width="2"/>
  <circle cx="240" cy="78" r="4" fill="#fef3c7"/>`

	switch key {
	case "comp-center-sym":
		overlay = `<line x1="180" y1="14" x2="180" y2="206" stroke="#22d3ee" stroke-width="1.6" stroke-dasharray="5 4"/>
  <polygon points="180,44 236,164 124,164" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" stroke-width="2"/>
  <rect x="76" y="76" width="34" height="88" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.28)"/>
  <rect x="250" y="76" width="34" height="88" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.28)"/>`
	case "comp-golden-spiral":
		overlay = `<rect x="28" y="24" width="304" height="172" rx="8" fill="none" stroke="rgba(251,191,36,0.35)"/>
  <path d="M 32 194 C 32 42, 224 28, 322 96 C 350 156, 272 196, 224 162 C 194 136, 222 96, 254 114" fill="none" stroke="#fbbf24" stroke-width="2.4"/>
  <circle cx="250" cy="118" r="14" fill="rgba(245,158,11,0.28)" stroke="#fde68a" stroke-width="2"/>`
	case "comp-low-angle":
		overlay = `<line x1="20" y1="196" x2="164" y2="38" stroke="#38bdf8" stroke-opacity="0.6" stroke-dasharray="4 4"/>
  <line x1="340" y1="196" x2="196" y2="38" stroke="#38bdf8" stroke-opacity="0.6" stroke-dasharray="4 4"/>
  <polygon points="180,32 248,192 112,192" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="2"/>`
	case "comp-macro-dof":
		overlay = `<circle cx="76" cy="64" r="28" fill="#f59e0b" opacity="0.16"/>
  <circle cx="292" cy="154" r="36" fill="#22d3ee" opacity="0.15"/>
  <circle cx="272" cy="58" r="18" fill="#fde68a" opacity="0.18"/>
  <circle cx="180" cy="110" r="44" fill="rgba(245,158,11,0.22)" stroke="#fbbf24" stroke-width="2.4"/>
  <circle cx="180" cy="110" r="18" fill="#fef3c7" opacity="0.85"/>`
	case "comp-frame-in-frame":
		overlay = `<rect x="20" y="18" width="320" height="184" rx="14" fill="none" stroke="rgba(148,163,184,0.45)" stroke-width="16"/>
  <rect x="78" y="48" width="204" height="124" rx="10" fill="rgba(34,211,238,0.12)" stroke="#22d3ee" stroke-width="1.8"/>
  <circle cx="180" cy="110" r="22" fill="rgba(251,191,36,0.35)" stroke="#fde68a" stroke-width="2"/>`
	case "comp-diagonal":
		overlay = `<line x1="28" y1="192" x2="332" y2="28" stroke="#f43f5e" stroke-width="2.5"/>
  <line x1="58" y1="202" x2="344" y2="48" stroke="#fb7185" stroke-opacity="0.45" stroke-dasharray="6 5"/>
  <circle cx="222" cy="87" r="20" fill="rgba(244,63,94,0.26)" stroke="#fda4af" stroke-width="2"/>`
	case "comp-aerial-wide":
		overlay = `<path d="M 0 88 Q 110 66 190 92 T 360 80" fill="none" stroke="#34d399" stroke-width="1.8" opacity="0.7"/>
  <path d="M 0 132 Q 130 108 220 138 T 360 124" fill="none" stroke="#34d399" stroke-width="1.8" opacity="0.85"/>
  <rect x="44" y="38" width="272" height="144" rx="8" fill="none" stroke="rgba(52,211,153,0.5)" stroke-dasharray="6 4"/>`
	}

	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%%" stop-color="#0d111a"/>
      <stop offset="55%%" stop-color="#171d2b"/>
      <stop offset="100%%" stop-color="#0b1320"/>
    </linearGradient>
    <radialGradient id="glow" cx="55%%" cy="42%%" r="55%%">
      <stop offset="0%%" stop-color="#f59e0b" stop-opacity="0.22"/>
      <stop offset="100%%" stop-color="#0d111a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="220" fill="url(#bg)"/>
  <rect width="360" height="220" fill="url(#glow)"/>
  <path d="M0 166 Q100 136 205 156 T360 142 L360 220 L0 220 Z" fill="#111827" opacity="0.85"/>
  %s
  <path d="M16 32 L16 16 L32 16 M328 16 L344 16 L344 32 M16 188 L16 204 L32 204 M328 204 L344 204 L344 188" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.6"/>
</svg>`, overlay)
}
