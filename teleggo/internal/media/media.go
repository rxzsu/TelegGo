// Package media keeps decoded media small before it is handed to the webview
// as a base64 data URL. The frontend caches these URLs, so an unbounded image
// would hold the full-resolution file in memory for every cached message.
package media

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	_ "image/gif"
	"image/jpeg"
	"image/png"
	"math"
	"net/http"
	"os"
	"strings"
)

// MaxSide is the default longest side of a cached image, in pixels.
const MaxSide = 900

// DataURL reads a local file and returns a data URL. Raster images are
// downscaled first; other formats are passed through unchanged.
func DataURL(path string, maxSide int) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	mime := http.DetectContentType(data)
	if strings.HasPrefix(mime, "image/") {
		if resized, resizedMime, ok := Downscale(data, mime, maxSide); ok {
			data, mime = resized, resizedMime
		}
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

// Downscale shrinks a JPEG or PNG to at most maxSide pixels on its longest
// side. GIF and unknown formats are left alone so animations stay intact.
func Downscale(data []byte, mime string, maxSide int) ([]byte, string, bool) {
	if maxSide <= 0 || (mime != "image/jpeg" && mime != "image/png") {
		return data, mime, false
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return data, mime, false
	}
	bounds := src.Bounds()
	sw, sh := bounds.Dx(), bounds.Dy()
	if sw <= maxSide && sh <= maxSide {
		return data, mime, false
	}
	ratio := float64(maxSide) / math.Max(float64(sw), float64(sh))
	dw := int(math.Round(float64(sw) * ratio))
	dh := int(math.Round(float64(sh) * ratio))
	if dw < 1 {
		dw = 1
	}
	if dh < 1 {
		dh = 1
	}

	dst := resize(src, bounds, dw, dh)
	var buf bytes.Buffer
	if mime == "image/jpeg" {
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 80}); err != nil {
			return data, mime, false
		}
		return buf.Bytes(), mime, true
	}
	if err := png.Encode(&buf, dst); err != nil {
		return data, mime, false
	}
	return buf.Bytes(), mime, true
}

// resize performs bilinear interpolation on alpha-premultiplied 16-bit
// channels, using only the standard library.
func resize(src image.Image, bounds image.Rectangle, dw, dh int) *image.RGBA64 {
	dst := image.NewRGBA64(image.Rect(0, 0, dw, dh))
	sw, sh := bounds.Dx(), bounds.Dy()

	clamp := func(v, max float64) float64 {
		if v < 0 {
			return 0
		}
		if v > max {
			return max
		}
		return v
	}
	lerp := func(a, b uint32, t float64) uint32 {
		v := float64(a)*(1-t) + float64(b)*t
		if v < 0 {
			return 0
		}
		if v > 0xffff {
			return 0xffff
		}
		return uint32(v)
	}

	for y := 0; y < dh; y++ {
		fy := (float64(y)+0.5)*float64(sh)/float64(dh) - 0.5
		fy = clamp(fy, float64(sh-1))
		y0 := int(math.Floor(fy))
		y1 := y0 + 1
		if y1 > sh-1 {
			y1 = sh - 1
		}
		wy := fy - float64(y0)

		for x := 0; x < dw; x++ {
			fx := (float64(x)+0.5)*float64(sw)/float64(dw) - 0.5
			fx = clamp(fx, float64(sw-1))
			x0 := int(math.Floor(fx))
			x1 := x0 + 1
			if x1 > sw-1 {
				x1 = sw - 1
			}
			wx := fx - float64(x0)

			r0, g0, b0, a0 := src.At(bounds.Min.X+x0, bounds.Min.Y+y0).RGBA()
			r1, g1, b1, a1 := src.At(bounds.Min.X+x1, bounds.Min.Y+y0).RGBA()
			r2, g2, b2, a2 := src.At(bounds.Min.X+x0, bounds.Min.Y+y1).RGBA()
			r3, g3, b3, a3 := src.At(bounds.Min.X+x1, bounds.Min.Y+y1).RGBA()

			dst.SetRGBA64(x, y, color.RGBA64{
				R: uint16(lerp(lerp(r0, r1, wx), lerp(r2, r3, wx), wy)),
				G: uint16(lerp(lerp(g0, g1, wx), lerp(g2, g3, wx), wy)),
				B: uint16(lerp(lerp(b0, b1, wx), lerp(b2, b3, wx), wy)),
				A: uint16(lerp(lerp(a0, a1, wx), lerp(a2, a3, wx), wy)),
			})
		}
	}
	return dst
}
