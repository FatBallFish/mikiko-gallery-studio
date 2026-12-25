package handlers

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuildClipExportFFmpegArgsSynthesizesMultiTrackMP4(t *testing.T) {
	ffmpegPath, ffprobePath, ok := resolveClipExportTools()
	if !ok {
		t.Skip("ffmpeg not installed in test environment")
	}

	tmp := t.TempDir()
	imgPath := filepath.Join(tmp, "shot1.png")
	vidSilentPath := filepath.Join(tmp, "shot2_silent.mp4")
	audPath := filepath.Join(tmp, "bgm.wav")
	outPath := filepath.Join(tmp, "composite.mp4")

	mustRun := func(args ...string) {
		t.Helper()
		cmd := exec.CommandContext(t.Context(), ffmpegPath, args...)
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("ffmpeg %v failed: %v\n%s", args, err, string(out))
		}
	}

	// 1. Create a 320x180 PNG image, a 1.5s silent MP4 video, and a 2.5s WAV tone
	mustRun("-nostdin", "-y", "-f", "lavfi", "-i", "color=c=royalblue:s=320x180:d=0.1", "-frames:v", "1", imgPath)
	mustRun("-nostdin", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=1.5", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", vidSilentPath)
	mustRun("-nostdin", "-y", "-f", "lavfi", "-i", "sine=frequency=520:duration=2.5", "-c:a", "pcm_s16le", audPath)

	if probeFileHasAudioStream(t.Context(), ffprobePath, ffmpegPath, vidSilentPath) {
		t.Fatal("silent video should probe HasAudio=false")
	}
	if !probeFileHasAudioStream(t.Context(), ffprobePath, ffmpegPath, audPath) {
		t.Fatal("audio file should probe HasAudio=true")
	}

	staged := map[string]stagedClipExportAsset{
		"asset-img": {LocalPath: imgPath, MediaType: "image", HasAudio: false},
		"asset-vid": {LocalPath: vidSilentPath, MediaType: "video", HasAudio: false},
		"asset-aud": {LocalPath: audPath, MediaType: "audio", HasAudio: true},
	}

	req := ClipExportRequest{
		Title:      "多轨混剪测试",
		Width:      640,
		Height:     360,
		FPS:        24,
		DurationMs: 2500,
		VideoClips: []ClipExportVideoClipSpec{
			{
				ID:         "v1_img",
				AssetID:    "asset-img",
				MediaType:  "image",
				TrackOrder: 0,
				StartMs:    0,
				DurationMs: 1300,
				Volume:     1.0,
				FitMode:    "contain",
				Brightness: 0.05,
				Contrast:   1.05,
				Saturation: 1.1,
			},
			{
				ID:                   "v1_vid",
				AssetID:              "asset-vid",
				MediaType:            "video",
				TrackOrder:           0,
				StartMs:              1000,
				DurationMs:           1500,
				TrimInMs:             0,
				TrimOutMs:            1500,
				Volume:               1.0, // Even with Volume=1.0 on a silent MP4, HasAudio=false prevents ':a' crash!
				TransitionType:       "dissolve",
				TransitionDurationMs: 300,
			},
			{
				ID:         "v2_pip",
				AssetID:    "asset-img",
				MediaType:  "image",
				TrackOrder: 1, // Track V2 PiP overlay
				StartMs:    500,
				DurationMs: 1200,
				Scale:      0.4,
				PosX:       50,
				PosY:       -40,
				Opacity:    0.9,
			},
		},
		AudioClips: []ClipExportAudioClipSpec{
			{
				ID:         "a1_bgm",
				AssetID:    "asset-aud",
				TrackOrder: 0,
				StartMs:    200,
				DurationMs: 2000,
				Volume:     0.8,
				FadeInMs:   200,
				FadeOutMs:  300,
			},
		},
	}

	args := buildClipExportFFmpegArgs(req, staged, outPath)
	mustRun(args...)

	info, err := os.Stat(outPath)
	if err != nil || info.Size() < 1024 {
		t.Fatalf("expected non-empty MP4 output, stat=%v err=%v", info, err)
	}

	if ffprobePath != "" {
		probeOut, err := exec.CommandContext(
			t.Context(),
			ffprobePath,
			"-v", "error",
			"-show_entries", "stream=codec_name,width,height",
			"-of", "csv=p=0",
			outPath,
		).Output()
		if err != nil {
			t.Fatalf("ffprobe output mp4: %v", err)
		}
		summary := string(probeOut)
		if !strings.Contains(summary, "h264") || !strings.Contains(summary, "aac") {
			t.Fatalf("expected h264 + aac streams in rendered MP4, got:\n%s", summary)
		}
	}
}
