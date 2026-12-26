package controller

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/nezhahq/nezha/model"
	"github.com/nezhahq/nezha/service/singleton"
)

// The site has one wallpaper for wide screens and optionally another one for
// phones. Each is a picture, plus a video when it is animated; the picture then
// is its still frame. The config only holds the picture's URL, whose query
// says when it was uploaded, which cards suit it and whether there is a video.
//
// Files arrive in parts below the body limit of the API, so neither that limit
// nor those of the proxies in front have to grow for them.
const (
	wallpaperMaxBytes    = 200 << 20
	wallpaperPartMaxAge  = 6 * time.Hour
	wallpaperUploadsOpen = 8
)

var (
	wallpaperUploadID = regexp.MustCompile(`^[0-9a-f]{16}$`)
	wallpaperFile     = regexp.MustCompile(`^(desktop|mobile)(?:\.(mp4|webm))?$`)
)

type wallpaperForm struct {
	Slot  string `json:"slot"`  // desktop | mobile
	URL   string `json:"url"`   // a built-in or remote picture; empty = none
	Image string `json:"image"` // or: upload ID of a picture
	Video string `json:"video"` // and upload ID of a video
	Tone  string `json:"tone"`  // light | dark
}

func wallpaperDir() string {
	return filepath.Join(singleton.Conf.DataDir(), "wallpaper")
}

func wallpaperPart(id string) string {
	return filepath.Join(wallpaperDir(), id+".part")
}

// isPublishedWallpaper accepts only the very URLs the page uses. Any other query
// would be a new entry for the caches in front, and each of those costs this
// host the transfer of a whole video.
func isPublishedWallpaper(slot, ext, uri string) bool {
	appearance := singleton.Conf.SettingsSnapshot().ThemeConfig.Appearance
	published := appearance.BackgroundImage
	if slot == "mobile" {
		published = appearance.MobileBackgroundImage
	}
	if ext == "" {
		return uri == published
	}
	parsed, err := url.Parse(published)
	if err != nil || parsed.Query().Get("video") != ext {
		return false
	}
	return uri == parsed.Path+"."+ext+"?v="+parsed.Query().Get("v")
}

// Get an uploaded wallpaper
// @Summary Get an uploaded wallpaper
// @Tags common
// @Param file path string true "desktop, mobile, or their video: desktop.mp4, mobile.webm, ..."
// @Router /wallpaper/{file} [get]
func getWallpaper(c *gin.Context) {
	name := c.Param("file")
	match := wallpaperFile.FindStringSubmatch(name)
	if match == nil || !isPublishedWallpaper(match[1], match[2], c.Request.URL.RequestURI()) {
		c.JSON(http.StatusNotFound, newErrorResponse(errors.New("no such wallpaper")))
		return
	}
	file, err := os.Open(filepath.Join(wallpaperDir(), name))
	if err != nil {
		c.JSON(http.StatusNotFound, newErrorResponse(errors.New("no such wallpaper")))
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		c.JSON(http.StatusNotFound, newErrorResponse(errors.New("no such wallpaper")))
		return
	}
	if match[2] != "" {
		c.Header("Content-Type", "video/"+match[2])
	}
	// The URL carries the upload time, so a new file has a new URL.
	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	c.Header("X-Content-Type-Options", "nosniff")
	// Safari only plays video from servers that answer range requests.
	http.ServeContent(c.Writer, c.Request, "", info.ModTime(), file)
}

// Upload one part of a wallpaper file
// @Summary Upload one part of a wallpaper file
// @Security BearerAuth
// @Tags admin required
// @Param upload query string true "Upload ID chosen by the client: 16 hex digits"
// @Param offset query int true "Position of this part in the file"
// @Success 200 {object} model.CommonResponse[any]
// @Router /setting/wallpaper/part [post]
func uploadWallpaperPart(c *gin.Context) (any, error) {
	id := c.Query("upload")
	offset, err := strconv.ParseInt(c.Query("offset"), 10, 64)
	if err != nil || offset < 0 || !wallpaperUploadID.MatchString(id) {
		return nil, errors.New("invalid upload")
	}
	data, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return nil, err
	}
	if offset+int64(len(data)) > wallpaperMaxBytes {
		return nil, fmt.Errorf("a wallpaper can have at most %d MB", wallpaperMaxBytes>>20)
	}
	if err := os.MkdirAll(wallpaperDir(), 0750); err != nil {
		return nil, err
	}
	if _, err := os.Stat(wallpaperPart(id)); err != nil {
		if err := pruneWallpaperParts(); err != nil {
			return nil, err
		}
	}
	file, err := os.OpenFile(wallpaperPart(id), os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}
	_, err = file.WriteAt(data, offset)
	return nil, errors.Join(err, file.Close())
}

// pruneWallpaperParts removes abandoned uploads and refuses to collect more.
func pruneWallpaperParts() error {
	parts, err := filepath.Glob(filepath.Join(wallpaperDir(), "*.part"))
	if err != nil {
		return err
	}
	open := 0
	for _, part := range parts {
		if info, err := os.Stat(part); err == nil && time.Since(info.ModTime()) < wallpaperPartMaxAge {
			open++
		} else {
			_ = os.Remove(part)
		}
	}
	if open >= wallpaperUploadsOpen {
		return errors.New("too many unfinished uploads")
	}
	return nil
}

// wallpaperKind goes by content: the client's word must not be able to publish
// HTML or SVG on this origin.
func wallpaperKind(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", errors.New("the upload is missing")
	}
	defer file.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(file, head)
	head = head[:n]
	if len(head) > 8 && bytes.Equal(head[4:8], []byte("ftyp")) {
		return "mp4", nil
	}
	switch http.DetectContentType(head) {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
		return "image", nil
	case "video/webm":
		return "webm", nil
	}
	return "", errors.New("unsupported file: use JPEG, PNG, WebP, GIF, MP4 or WebM")
}

// Set the wallpaper every visitor sees by default
// @Summary Set the default wallpaper of wide screens or phones
// @Security BearerAuth
// @Tags admin required
// @Accept json
// @Param request body wallpaperForm true "Wallpaper"
// @Success 200 {object} model.CommonResponse[any]
// @Router /setting/wallpaper [post]
func setWallpaper(c *gin.Context) (any, error) {
	var form wallpaperForm
	if err := c.ShouldBindJSON(&form); err != nil {
		return nil, err
	}
	if form.Slot != "desktop" && form.Slot != "mobile" {
		return nil, errors.New("slot must be desktop or mobile")
	}
	target := strings.TrimSpace(form.URL)
	files := map[string]string{} // upload -> published name

	if form.Image != "" {
		if !wallpaperUploadID.MatchString(form.Image) || (form.Video != "" && !wallpaperUploadID.MatchString(form.Video)) {
			return nil, errors.New("invalid upload")
		}
		if kind, err := wallpaperKind(wallpaperPart(form.Image)); err != nil {
			return nil, err
		} else if kind != "image" {
			return nil, errors.New("the still frame must be a picture")
		}
		tone := "light"
		if form.Tone == "dark" {
			tone = "dark"
		}
		target = fmt.Sprintf("/api/v1/wallpaper/%s?v=%d&tone=%s", form.Slot, time.Now().UnixMilli(), tone)
		files[wallpaperPart(form.Image)] = form.Slot
		if form.Video != "" {
			kind, err := wallpaperKind(wallpaperPart(form.Video))
			if err != nil {
				return nil, err
			}
			if kind == "image" {
				return nil, errors.New("the video must be MP4 or WebM")
			}
			target += "&video=" + kind
			files[wallpaperPart(form.Video)] = form.Slot + "." + kind
		}
	}

	err := singleton.Conf.WithWriteLock(func(save func() error) error {
		theme := singleton.Conf.SettingsSnapshot().ThemeConfig
		if form.Slot == "mobile" {
			theme.Appearance.MobileBackgroundImage = target
		} else {
			theme.Appearance.BackgroundImage = target
		}
		if err := model.ValidateThemeConfig(theme); err != nil {
			return err
		}
		for from, name := range files {
			if err := os.Rename(from, filepath.Join(wallpaperDir(), name)); err != nil {
				return err
			}
		}
		if err := singleton.Conf.CommitThemeConfig(theme, save); err != nil {
			return err
		}
		// What this slot no longer shows would only take up disk space.
		for _, name := range []string{form.Slot, form.Slot + ".mp4", form.Slot + ".webm"} {
			used := false
			for _, published := range files {
				used = used || published == name
			}
			if !used {
				_ = os.Remove(filepath.Join(wallpaperDir(), name))
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return gin.H{"url": target}, nil
}
