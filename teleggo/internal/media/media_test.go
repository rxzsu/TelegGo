package media

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testJPEG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{R: uint8(x % 256), G: uint8(y % 256), B: 90, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestDownscaleJPEG(t *testing.T) {
	original := testJPEG(t, 1600, 800)
	resized, mime, ok := Downscale(original, "image/jpeg", 800)
	if !ok {
		t.Fatal("expected image to be downscaled")
	}
	if mime != "image/jpeg" {
		t.Fatalf("mime = %q, want image/jpeg", mime)
	}
	img, _, err := image.Decode(bytes.NewReader(resized))
	if err != nil {
		t.Fatal(err)
	}
	if got := img.Bounds().Dx(); got != 800 {
		t.Errorf("width = %d, want 800", got)
	}
	if got := img.Bounds().Dy(); got != 400 {
		t.Errorf("height = %d, want 400", got)
	}
	if len(resized) >= len(original) {
		t.Errorf("resized size %d is not smaller than original %d", len(resized), len(original))
	}
}

func TestDownscaleLeavesSmallAndUnsupportedImagesAlone(t *testing.T) {
	small := testJPEG(t, 100, 50)
	got, mime, ok := Downscale(small, "image/jpeg", 800)
	if ok || mime != "image/jpeg" || !bytes.Equal(got, small) {
		t.Fatal("small JPEG should be returned unchanged")
	}

	got, mime, ok = Downscale(small, "image/gif", 800)
	if ok || mime != "image/gif" || !bytes.Equal(got, small) {
		t.Fatal("GIF should be returned unchanged to preserve animation")
	}
}

func TestDataURL(t *testing.T) {
	path := filepath.Join(t.TempDir(), "photo.jpg")
	if err := os.WriteFile(path, testJPEG(t, 1200, 600), 0600); err != nil {
		t.Fatal(err)
	}
	url, err := DataURL(path, 600)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(url, "data:image/jpeg;base64,") {
		t.Fatalf("unexpected data URL prefix: %s", url[:min(len(url), 40)])
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(url, "data:image/jpeg;base64,"))
	if err != nil {
		t.Fatal(err)
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if img.Bounds().Dx() > 600 || img.Bounds().Dy() > 600 {
		t.Fatalf("image not downscaled: %v", img.Bounds())
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
