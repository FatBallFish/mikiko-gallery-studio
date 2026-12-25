package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	domainauth "github.com/fatballfish/pic-gallery/internal/domain/auth"
	mediaassetservice "github.com/fatballfish/pic-gallery/internal/service/mediaasset"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

const (
	clipExportMaxVideoTracks   = 5
	clipExportMaxAudioTracks   = 5
	clipExportMaxVideoClips    = 60
	clipExportMaxAudioClips    = 40
	clipExportMaxDurationMs    = 300_000 // 5 minutes max sequence duration
	clipExportMaxAssetBytes    = 150 << 20
	clipExportRequestMaxBytes  = 1 << 20
	clipExportAcquireWaitLimit = 30 * time.Second
	clipExportRenderTimeout    = 3 * time.Minute
)

// clipExportSem strictly limits concurrent server-side FFmpeg timeline compositions
// to 1 active render at a time (combined with -threads 2 and temp-file streaming)
// so online clip exporting never spikes server RAM or starves API/Worker CPU.
var clipExportSem = make(chan struct{}, 1)

type ClipExportCapabilitiesResponse struct {
	FFmpegAvailable   bool   `json:"ffmpeg_available"`
	RecommendedEngine string `json:"recommended_engine"`
	MaxVideoTracks    int    `json:"max_video_tracks"`
	MaxAudioTracks    int    `json:"max_audio_tracks"`
	MaxClips          int    `json:"max_clips"`
	MaxDurationMs     int    `json:"max_duration_ms"`
}

type ClipExportVideoClipSpec struct {
	ID                   string  `json:"id"`
	AssetID              string  `json:"asset_id"`
	MediaType            string  `json:"media_type"` // "video" | "image"
	TrackOrder           int     `json:"track_order"`
	StartMs              int     `json:"start_ms"`
	DurationMs           int     `json:"duration_ms"`
	TrimInMs             int     `json:"trim_in_ms"`
	TrimOutMs            int     `json:"trim_out_ms"`
	Speed                float64 `json:"speed,omitempty"`
	Volume               float64 `json:"volume"`
	Muted                bool    `json:"muted,omitempty"`
	Opacity              float64 `json:"opacity,omitempty"`
	Scale                float64 `json:"scale,omitempty"`
	PosX                 float64 `json:"pos_x,omitempty"` // percentage offset -100..100
	PosY                 float64 `json:"pos_y,omitempty"` // percentage offset -100..100
	FitMode              string  `json:"fit_mode,omitempty"`
	Brightness           float64 `json:"brightness,omitempty"` // -0.5..0.5
	Contrast             float64 `json:"contrast,omitempty"`   // 0.5..1.8
	Saturation           float64 `json:"saturation,omitempty"` // 0.0..2.0
	FadeInMs             int     `json:"fade_in_ms,omitempty"`
	FadeOutMs            int     `json:"fade_out_ms,omitempty"`
	TransitionType       string  `json:"transition_type,omitempty"`
	TransitionDurationMs int     `json:"transition_duration_ms,omitempty"`
}

type ClipExportAudioClipSpec struct {
	ID         string  `json:"id"`
	AssetID    string  `json:"asset_id"`
	TrackOrder int     `json:"track_order"`
	StartMs    int     `json:"start_ms"`
	DurationMs int     `json:"duration_ms"`
	TrimInMs   int     `json:"trim_in_ms"`
	TrimOutMs  int     `json:"trim_out_ms"`
	Speed      float64 `json:"speed,omitempty"`
	Volume     float64 `json:"volume"`
	Muted      bool    `json:"muted,omitempty"`
	FadeInMs   int     `json:"fade_in_ms,omitempty"`
	FadeOutMs  int     `json:"fade_out_ms,omitempty"`
}

type ClipExportRequest struct {
	Title      string                    `json:"title,omitempty"`
	Width      int                       `json:"width,omitempty"`
	Height     int                       `json:"height,omitempty"`
	FPS        int                       `json:"fps,omitempty"`
	DurationMs int                       `json:"duration_ms,omitempty"`
	VideoClips []ClipExportVideoClipSpec `json:"video_clips"`
	AudioClips []ClipExportAudioClipSpec `json:"audio_clips,omitempty"`
}

type stagedClipExportAsset struct {
	LocalPath string
	MediaType string
	HasAudio  bool
}

func resolveClipExportTools() (ffmpegPath string, ffprobePath string, ok bool) {
	rawFFmpeg := strings.TrimSpace(os.Getenv("MEDIA_FFMPEG_PATH"))
	if rawFFmpeg == "" {
		rawFFmpeg = "ffmpeg"
	}
	resolvedFFmpeg, err := exec.LookPath(rawFFmpeg)
	if err != nil {
		return "", "", false
	}
	rawFFprobe := strings.TrimSpace(os.Getenv("MEDIA_FFPROBE_PATH"))
	if rawFFprobe == "" {
		rawFFprobe = "ffprobe"
	}
	resolvedFFprobe, _ := exec.LookPath(rawFFprobe)
	return resolvedFFmpeg, resolvedFFprobe, true
}

func (a *API) handleCanvasClipExport(w http.ResponseWriter, r *http.Request, user *domainauth.User, canvasID uuid.UUID) {
	// Always verify user owns the target canvas first.
	if _, err := a.canvases.Get(r.Context(), user.ID, canvasID); err != nil {
		httpx.WriteError(w, r, canvasAppError(err))
		return
	}

	switch r.Method {
	case http.MethodGet:
		_, _, available := resolveClipExportTools()
		rec := "browser"
		if available {
			rec = "ffmpeg"
		}
		httpx.WriteSuccess(w, r, http.StatusOK, ClipExportCapabilitiesResponse{
			FFmpegAvailable:   available,
			RecommendedEngine: rec,
			MaxVideoTracks:    clipExportMaxVideoTracks,
			MaxAudioTracks:    clipExportMaxAudioTracks,
			MaxClips:          clipExportMaxVideoClips,
			MaxDurationMs:     clipExportMaxDurationMs,
		})
		return

	case http.MethodPost:
		if appErr := a.requireFeature(r.Context(), "creative_canvas"); appErr != nil {
			httpx.WriteError(w, r, appErr)
			return
		}
		if a.mediaAssets == nil {
			httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, errs.CodeInternal, "media asset service is unavailable"))
			return
		}
		ffmpegPath, ffprobePath, available := resolveClipExportTools()
		if !available {
			httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, "FFMPEG_UNAVAILABLE", "local/server FFmpeg is not available; fallback to browser compositor"))
			return
		}

		var req ClipExportRequest
		dec := json.NewDecoder(io.LimitReader(r.Body, clipExportRequestMaxBytes))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&req); err != nil {
			httpx.WriteError(w, r, errs.BadRequest("invalid clip export request payload"))
			return
		}
		if len(req.VideoClips) == 0 {
			httpx.WriteError(w, r, errs.BadRequest("at least one video or image clip is required"))
			return
		}
		if len(req.VideoClips) > clipExportMaxVideoClips || len(req.AudioClips) > clipExportMaxAudioClips {
			httpx.WriteError(w, r, errs.BadRequest("clip count exceeds timeline export limit"))
			return
		}

		width := normalizeEvenDim(req.Width, 1280, 360, 1920)
		height := normalizeEvenDim(req.Height, 720, 360, 1920)
		fps := req.FPS
		if fps < 15 || fps > 30 {
			fps = 24
		}

		computedMaxMs := req.DurationMs
		for _, vc := range req.VideoClips {
			if end := vc.StartMs + maxInt(200, vc.DurationMs); end > computedMaxMs {
				computedMaxMs = end
			}
		}
		for _, ac := range req.AudioClips {
			if end := ac.StartMs + maxInt(200, ac.DurationMs); end > computedMaxMs {
				computedMaxMs = end
			}
		}
		if computedMaxMs < 300 {
			computedMaxMs = 1000
		}
		if computedMaxMs > clipExportMaxDurationMs {
			httpx.WriteError(w, r, errs.BadRequest("sequence duration exceeds 5 minute online export limit"))
			return
		}
		req.Width = width
		req.Height = height
		req.FPS = fps
		req.DurationMs = computedMaxMs

		// Acquire single-slot semaphore so concurrent exports never spike server RAM/CPU.
		acquireTimer := time.NewTimer(clipExportAcquireWaitLimit)
		select {
		case clipExportSem <- struct{}{}:
			acquireTimer.Stop()
			defer func() { <-clipExportSem }()
		case <-acquireTimer.C:
			httpx.WriteError(w, r, errs.New(http.StatusTooManyRequests, "EXPORT_BUSY", "another FFmpeg render is currently in progress; retry shortly or switch to browser render"))
			return
		case <-r.Context().Done():
			acquireTimer.Stop()
			return
		}

		workDir, err := os.MkdirTemp("", "mikiko-clip-export-*")
		if err != nil {
			httpx.WriteError(w, r, errs.Internal("failed to allocate temporary render workspace"))
			return
		}
		defer func() { _ = os.RemoveAll(workDir) }()

		renderCtx, cancel := context.WithTimeout(r.Context(), clipExportRenderTimeout)
		defer cancel()

		// Stream all referenced assets directly to disk temp files (ownership-checked, flat Go heap).
		stagedByAssetID := make(map[string]stagedClipExportAsset)
		stageAsset := func(rawID string, expectedKind string) (stagedClipExportAsset, *errs.Error) {
			trimmed := strings.TrimSpace(rawID)
			if existing, ok := stagedByAssetID[trimmed]; ok {
				return existing, nil
			}
			parsedID, parseErr := uuid.Parse(trimmed)
			if parseErr != nil {
				return stagedClipExportAsset{}, errs.BadRequest("invalid asset_id in timeline: " + trimmed)
			}
			stream, openErr := a.mediaAssets.OpenContent(renderCtx, user.ID, parsedID, mediaassetservice.AccessPurposeDownload)
			if openErr != nil {
				return stagedClipExportAsset{}, normalizeAppError(openErr)
			}
			defer func() { _ = stream.Reader.Close() }()

			ext := safeMediaExt(stream.ContentType, stream.Filename, expectedKind)
			localPath := filepath.Join(workDir, fmt.Sprintf("asset_%d%s", len(stagedByAssetID)+1, ext))
			outFile, createErr := os.Create(localPath)
			if createErr != nil {
				return stagedClipExportAsset{}, errs.Internal("failed to stage timeline asset")
			}
			written, copyErr := io.Copy(outFile, io.LimitReader(stream.Reader, clipExportMaxAssetBytes+1))
			closeErr := outFile.Close()
			if copyErr != nil || closeErr != nil {
				return stagedClipExportAsset{}, errs.Internal("failed to stream timeline asset to workspace")
			}
			if written <= 0 || written > clipExportMaxAssetBytes {
				return stagedClipExportAsset{}, errs.BadRequest("timeline asset exceeds export size limit")
			}

			hasAudio := false
			if expectedKind == "audio" {
				hasAudio = true
			} else if expectedKind == "video" {
				hasAudio = probeFileHasAudioStream(renderCtx, ffprobePath, ffmpegPath, localPath)
			}
			staged := stagedClipExportAsset{
				LocalPath: localPath,
				MediaType: expectedKind,
				HasAudio:  hasAudio,
			}
			stagedByAssetID[trimmed] = staged
			return staged, nil
		}

		for i := range req.VideoClips {
			kind := strings.ToLower(strings.TrimSpace(req.VideoClips[i].MediaType))
			if kind != "image" {
				kind = "video"
			}
			req.VideoClips[i].MediaType = kind
			if _, appErr := stageAsset(req.VideoClips[i].AssetID, kind); appErr != nil {
				httpx.WriteError(w, r, appErr)
				return
			}
		}
		for i := range req.AudioClips {
			if _, appErr := stageAsset(req.AudioClips[i].AssetID, "audio"); appErr != nil {
				httpx.WriteError(w, r, appErr)
				return
			}
		}

		outputPath := filepath.Join(workDir, "composite.mp4")
		args := buildClipExportFFmpegArgs(req, stagedByAssetID, outputPath)

		cmd := exec.CommandContext(renderCtx, ffmpegPath, args...)
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if runErr := cmd.Run(); runErr != nil {
			httpx.WriteError(w, r, errs.New(http.StatusUnprocessableEntity, "FFMPEG_RENDER_FAILED", "FFmpeg timeline synthesis failed"))
			return
		}

		renderedFile, statErr := os.Open(outputPath)
		if statErr != nil {
			httpx.WriteError(w, r, errs.Internal("rendered video output missing"))
			return
		}
		defer func() { _ = renderedFile.Close() }()
		info, infoErr := renderedFile.Stat()
		if infoErr != nil || info.Size() <= 0 {
			httpx.WriteError(w, r, errs.Internal("rendered video output is empty"))
			return
		}

		downloadName := sanitizeDownloadName(req.Title) + ".mp4"
		w.Header().Set("Content-Type", "video/mp4")
		w.Header().Set("Content-Length", strconv.FormatInt(info.Size(), 10))
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": downloadName}))
		w.WriteHeader(http.StatusOK)
		_, _ = io.Copy(w, renderedFile)
		return

	default:
		writeMethodNotAllowed(w, r)
	}
}

func buildClipExportFFmpegArgs(
	req ClipExportRequest,
	staged map[string]stagedClipExportAsset,
	outputPath string,
) []string {
	totalSec := math.Max(0.5, float64(req.DurationMs)/1000.0)
	args := []string{"-nostdin", "-y", "-threads", "2"}

	// Sort video clips bottom-to-top by TrackOrder, then chronologically by StartMs.
	vClips := append([]ClipExportVideoClipSpec(nil), req.VideoClips...)
	sort.SliceStable(vClips, func(i, j int) bool {
		if vClips[i].TrackOrder != vClips[j].TrackOrder {
			return vClips[i].TrackOrder < vClips[j].TrackOrder
		}
		return vClips[i].StartMs < vClips[j].StartMs
	})

	type inputBinding struct {
		inputIdx int
		hasAudio bool
	}
	vBindings := make([]inputBinding, len(vClips))
	nextInputIdx := 0

	for i, vc := range vClips {
		asset := staged[strings.TrimSpace(vc.AssetID)]
		durSec := math.Max(0.2, float64(maxInt(200, vc.DurationMs))/1000.0)
		speed := clampFloat(defaultFloat(vc.Speed, 1.0), 0.5, 2.0)
		if vc.MediaType == "image" {
			args = append(args, "-loop", "1", "-t", fmtSec(durSec), "-i", asset.LocalPath)
		} else {
			trimInSec := math.Max(0, float64(maxInt(0, vc.TrimInMs))/1000.0)
			readDurSec := durSec * speed
			if vc.TrimOutMs > vc.TrimInMs {
				maxTrimSec := float64(vc.TrimOutMs-vc.TrimInMs) / 1000.0
				if maxTrimSec > 0.1 {
					readDurSec = math.Max(readDurSec, maxTrimSec)
				}
			}
			if trimInSec > 0 {
				args = append(args, "-ss", fmtSec(trimInSec))
			}
			args = append(args, "-t", fmtSec(readDurSec+0.25), "-i", asset.LocalPath)
		}
		vBindings[i] = inputBinding{inputIdx: nextInputIdx, hasAudio: asset.HasAudio && vc.MediaType == "video"}
		nextInputIdx++
	}

	aBindings := make([]int, len(req.AudioClips))
	for i, ac := range req.AudioClips {
		asset := staged[strings.TrimSpace(ac.AssetID)]
		durSec := math.Max(0.2, float64(maxInt(200, ac.DurationMs))/1000.0)
		speed := clampFloat(defaultFloat(ac.Speed, 1.0), 0.5, 2.0)
		trimInSec := math.Max(0, float64(maxInt(0, ac.TrimInMs))/1000.0)
		if trimInSec > 0 {
			args = append(args, "-ss", fmtSec(trimInSec))
		}
		args = append(args, "-t", fmtSec(durSec*speed+0.25), "-i", asset.LocalPath)
		aBindings[i] = nextInputIdx
		nextInputIdx++
	}

	var filters []string
	filters = append(
		filters,
		fmt.Sprintf("color=c=0x090b10:s=%dx%d:r=%d:d=%s[vbase0]", req.Width, req.Height, req.FPS, fmtSec(totalSec)),
	)

	audioTerms := []string{}
	filters = append(
		filters,
		fmt.Sprintf("anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:%s[abed]", fmtSec(totalSec)),
	)
	audioTerms = append(audioTerms, "[abed]")

	for i, vc := range vClips {
		inIdx := vBindings[i].inputIdx
		startSec := math.Max(0, float64(maxInt(0, vc.StartMs))/1000.0)
		durSec := math.Max(0.2, float64(maxInt(200, vc.DurationMs))/1000.0)
		endSec := startSec + durSec
		speed := clampFloat(defaultFloat(vc.Speed, 1.0), 0.5, 2.0)
		scale := clampFloat(defaultFloat(vc.Scale, 1.0), 0.2, 3.0)
		opacity := clampFloat(defaultFloat(vc.Opacity, 1.0), 0.02, 1.0)
		tw := normalizeEvenDim(int(math.Round(float64(req.Width)*scale)), req.Width, 64, 3840)
		th := normalizeEvenDim(int(math.Round(float64(req.Height)*scale)), req.Height, 64, 3840)

		var chain []string
		if vc.MediaType == "video" && math.Abs(speed-1.0) > 0.01 {
			chain = append(chain, fmt.Sprintf("setpts=%s*(PTS-STARTPTS)", fmtSec(1.0/speed)))
		} else {
			chain = append(chain, "setpts=PTS-STARTPTS")
		}
		chain = append(chain, fmt.Sprintf("trim=duration=%s", fmtSec(durSec)))

		if strings.EqualFold(strings.TrimSpace(vc.FitMode), "cover") {
			chain = append(
				chain,
				fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=increase", tw, th),
				fmt.Sprintf("crop=%d:%d", tw, th),
			)
		} else {
			chain = append(
				chain,
				fmt.Sprintf("scale=%d:%d:force_original_aspect_ratio=decrease", tw, th),
			)
		}

		bright := clampFloat(vc.Brightness, -0.5, 0.5)
		contrast := clampFloat(defaultFloat(vc.Contrast, 1.0), 0.5, 1.8)
		sat := clampFloat(defaultFloat(vc.Saturation, 1.0), 0.0, 2.0)
		if math.Abs(bright) > 0.01 || math.Abs(contrast-1.0) > 0.01 || math.Abs(sat-1.0) > 0.01 {
			chain = append(chain, fmt.Sprintf("eq=brightness=%.3f:contrast=%.3f:saturation=%.3f", bright, contrast, sat))
		}

		chain = append(chain, "format=rgba")
		if opacity < 0.995 {
			chain = append(chain, fmt.Sprintf("colorchannelmixer=aa=%.3f", opacity))
		}

		transType := strings.ToLower(strings.TrimSpace(vc.TransitionType))
		transDur := math.Min(durSec*0.8, math.Max(0.15, float64(vc.TransitionDurationMs)/1000.0))
		if vc.TransitionDurationMs <= 0 {
			transDur = math.Min(durSec*0.5, 0.5)
		}
		switch transType {
		case "dissolve", "zoom", "wipe_left":
			chain = append(chain, fmt.Sprintf("fade=t=in:st=0:d=%s:alpha=1", fmtSec(transDur)))
		case "fade_black":
			chain = append(chain, fmt.Sprintf("fade=t=in:st=0:d=%s:color=black", fmtSec(transDur)))
		case "flash_white":
			chain = append(chain, fmt.Sprintf("fade=t=in:st=0:d=%s:color=white", fmtSec(transDur)))
		}

		if vc.FadeInMs > 0 {
			fi := math.Min(durSec*0.8, float64(vc.FadeInMs)/1000.0)
			chain = append(chain, fmt.Sprintf("fade=t=in:st=0:d=%s:alpha=1", fmtSec(fi)))
		}
		if vc.FadeOutMs > 0 {
			fo := math.Min(durSec*0.8, float64(vc.FadeOutMs)/1000.0)
			st := math.Max(0, durSec-fo)
			chain = append(chain, fmt.Sprintf("fade=t=out:st=%s:d=%s:alpha=1", fmtSec(st), fmtSec(fo)))
		}

		chain = append(chain, fmt.Sprintf("setpts=PTS+%s/TB", fmtSec(startSec)))
		clipLabel := fmt.Sprintf("vc%d", i)
		filters = append(filters, fmt.Sprintf("[%d:v]%s[%s]", inIdx, strings.Join(chain, ","), clipLabel))

		offsetXPx := int(math.Round((clampFloat(vc.PosX, -100, 100) / 100.0) * float64(req.Width) * 0.5))
		offsetYPx := int(math.Round((clampFloat(vc.PosY, -100, 100) / 100.0) * float64(req.Height) * 0.5))
		oxExpr := fmt.Sprintf("(W-w)/2%+d", offsetXPx)
		oyExpr := fmt.Sprintf("(H-h)/2%+d", offsetYPx)
		if transType == "slide_left" || transType == "wipe_left" {
			oxExpr = fmt.Sprintf("if(lt(t-%s,%s),W-((W-((W-w)/2%+d))*((t-%s)/%s)),(W-w)/2%+d)",
				fmtSec(startSec), fmtSec(transDur), offsetXPx, fmtSec(startSec), fmtSec(transDur), offsetXPx)
		}

		nextBase := fmt.Sprintf("vbase%d", i+1)
		filters = append(
			filters,
			fmt.Sprintf("[vbase%d][%s]overlay=x='%s':y='%s':eof_action=pass:enable='between(t,%s,%s)'[%s]",
				i, clipLabel, oxExpr, oyExpr, fmtSec(startSec), fmtSec(endSec), nextBase),
		)

		// Video clip audio stream
		vol := clampFloat(vc.Volume, 0, 2.0)
		if vBindings[i].hasAudio && !vc.Muted && vol > 0.005 {
			aLabel := fmt.Sprintf("va%d", i)
			filters = append(filters, buildAudioClipFilter(inIdx, aLabel, startSec, durSec, speed, vol, vc.FadeInMs, vc.FadeOutMs))
			audioTerms = append(audioTerms, fmt.Sprintf("[%s]", aLabel))
		}
	}

	for i, ac := range req.AudioClips {
		vol := clampFloat(ac.Volume, 0, 2.0)
		if ac.Muted || vol <= 0.005 {
			continue
		}
		inIdx := aBindings[i]
		startSec := math.Max(0, float64(maxInt(0, ac.StartMs))/1000.0)
		durSec := math.Max(0.2, float64(maxInt(200, ac.DurationMs))/1000.0)
		speed := clampFloat(defaultFloat(ac.Speed, 1.0), 0.5, 2.0)
		aLabel := fmt.Sprintf("aa%d", i)
		filters = append(filters, buildAudioClipFilter(inIdx, aLabel, startSec, durSec, speed, vol, ac.FadeInMs, ac.FadeOutMs))
		audioTerms = append(audioTerms, fmt.Sprintf("[%s]", aLabel))
	}

	finalVBase := fmt.Sprintf("vbase%d", len(vClips))
	filters = append(filters, fmt.Sprintf("[%s]format=yuv420p[vout]", finalVBase))
	if len(audioTerms) == 1 {
		filters = append(filters, fmt.Sprintf("%sacopy[aout]", audioTerms[0]))
	} else {
		filters = append(
			filters,
			fmt.Sprintf("%samix=inputs=%d:duration=first:dropout_transition=0:normalize=0[aout]",
				strings.Join(audioTerms, ""), len(audioTerms)),
		)
	}

	args = append(
		args,
		"-filter_complex", strings.Join(filters, ";"),
		"-map", "[vout]",
		"-map", "[aout]",
		"-c:v", "libx264",
		"-preset", "veryfast",
		"-crf", "21",
		"-pix_fmt", "yuv420p",
		"-movflags", "+faststart",
		"-c:a", "aac",
		"-b:a", "160k",
		"-t", fmtSec(totalSec),
		outputPath,
	)
	return args
}

func buildAudioClipFilter(
	inputIdx int,
	outLabel string,
	startSec float64,
	durSec float64,
	speed float64,
	volume float64,
	fadeInMs int,
	fadeOutMs int,
) string {
	var aChain []string
	if math.Abs(speed-1.0) > 0.01 {
		aChain = append(aChain, fmt.Sprintf("atempo=%.3f", speed))
	}
	aChain = append(
		aChain,
		fmt.Sprintf("atrim=0:%s", fmtSec(durSec)),
		"asetpts=PTS-STARTPTS",
		fmt.Sprintf("volume=%.3f", volume),
	)
	if fadeInMs > 0 {
		fi := math.Min(durSec*0.8, float64(fadeInMs)/1000.0)
		aChain = append(aChain, fmt.Sprintf("afade=t=in:st=0:d=%s", fmtSec(fi)))
	}
	if fadeOutMs > 0 {
		fo := math.Min(durSec*0.8, float64(fadeOutMs)/1000.0)
		st := math.Max(0, durSec-fo)
		aChain = append(aChain, fmt.Sprintf("afade=t=out:st=%s:d=%s", fmtSec(st), fmtSec(fo)))
	}
	delayMs := maxInt(0, int(math.Round(startSec*1000.0)))
	if delayMs > 0 {
		aChain = append(aChain, fmt.Sprintf("adelay=%d|%d", delayMs, delayMs))
	}
	return fmt.Sprintf("[%d:a]%s[%s]", inputIdx, strings.Join(aChain, ","), outLabel)
}

func probeFileHasAudioStream(ctx context.Context, ffprobePath, ffmpegPath, localPath string) bool {
	probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if ffprobePath != "" {
		out, err := exec.CommandContext(
			probeCtx,
			ffprobePath,
			"-v", "error",
			"-select_streams", "a",
			"-show_entries", "stream=index",
			"-of", "csv=p=0",
			localPath,
		).Output()
		if err == nil {
			return strings.TrimSpace(string(out)) != ""
		}
	}
	if ffmpegPath != "" {
		var stderr bytes.Buffer
		cmd := exec.CommandContext(probeCtx, ffmpegPath, "-nostdin", "-i", localPath)
		cmd.Stderr = &stderr
		_ = cmd.Run()
		return strings.Contains(stderr.String(), "Audio:")
	}
	return false
}

func safeMediaExt(contentType, filename, kind string) string {
	ct := strings.ToLower(strings.TrimSpace(contentType))
	switch {
	case strings.Contains(ct, "png"):
		return ".png"
	case strings.Contains(ct, "jpeg") || strings.Contains(ct, "jpg"):
		return ".jpg"
	case strings.Contains(ct, "webp"):
		return ".webp"
	case strings.Contains(ct, "webm"):
		return ".webm"
	case strings.Contains(ct, "quicktime"):
		return ".mov"
	case strings.Contains(ct, "mpeg") || strings.Contains(ct, "mp3"):
		return ".mp3"
	case strings.Contains(ct, "wav"):
		return ".wav"
	case strings.Contains(ct, "ogg"):
		return ".ogg"
	case strings.Contains(ct, "mp4"):
		return ".mp4"
	}
	ext := strings.ToLower(filepath.Ext(filename))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".webp", ".mp4", ".mov", ".webm", ".mp3", ".wav", ".m4a", ".aac", ".ogg":
		return ext
	}
	switch kind {
	case "image":
		return ".png"
	case "audio":
		return ".mp3"
	default:
		return ".mp4"
	}
}

func sanitizeDownloadName(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "mikiko-clip-export"
	}
	var b strings.Builder
	for _, r := range s {
		if r == '/' || r == '\\' || r == ':' || r == '*' || r == '?' || r == '"' || r == '<' || r == '>' || r == '|' || r < 32 {
			b.WriteRune('_')
		} else {
			b.WriteRune(r)
		}
	}
	out := strings.TrimSpace(b.String())
	if out == "" {
		return "mikiko-clip-export"
	}
	return out
}

func normalizeEvenDim(v, fallback, minVal, maxVal int) int {
	if v <= 0 {
		v = fallback
	}
	if v < minVal {
		v = minVal
	}
	if v > maxVal {
		v = maxVal
	}
	if v%2 != 0 {
		v++
	}
	return v
}

func defaultFloat(v, fallback float64) float64 {
	if v == 0 || math.IsNaN(v) || math.IsInf(v, 0) {
		return fallback
	}
	return v
}

func clampFloat(v, lo, hi float64) float64 {
	if math.IsNaN(v) {
		return lo
	}
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func fmtSec(sec float64) string {
	return strconv.FormatFloat(sec, 'f', 3, 64)
}
