package controller

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"github.com/nezhahq/nezha/model"
	"github.com/nezhahq/nezha/service/singleton"
)

func TestWallpaper(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previous := singleton.Conf
	t.Cleanup(func() { singleton.Conf = previous })
	conf := &singleton.ConfigClass{Config: &model.Config{}}
	require.NoError(t, conf.Read(filepath.Join(t.TempDir(), "config.yaml"), nil))
	singleton.Conf = conf

	r := gin.New()
	r.GET("/api/v1/wallpaper/:file", getWallpaper)
	r.POST("/set", commonHandler(setWallpaper))
	r.POST("/part", commonHandler(uploadWallpaperPart))
	send := func(method, path, body string, headers ...string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		for i := 0; i+1 < len(headers); i += 2 {
			req.Header.Set(headers[i], headers[i+1])
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	ok := func(w *httptest.ResponseRecorder) bool {
		var resp model.CommonResponse[any]
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &resp))
		return resp.Success
	}
	set := func(body string) bool { return ok(send(http.MethodPost, "/set", body)) }
	part := func(id string, offset int, body string) bool {
		return ok(send(http.MethodPost, fmt.Sprintf("/part?upload=%s&offset=%d", id, offset), body))
	}
	theme := func() model.ThemeAppearanceConfig { return conf.SettingsSnapshot().ThemeConfig.Appearance }
	const a, b, bad = "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb", "cccccccccccccccc"
	png := "\x89PNG\x0D\x0A\x1A\x0A" + strings.Repeat("p", 32)
	mp4 := "\x00\x00\x00\x18ftypisom" + strings.Repeat("v", 600)

	// Built-in pictures: each kind of screen has its own.
	require.True(t, set(`{"slot":"desktop","url":"/wallpapers/a.svg"}`))
	require.True(t, set(`{"slot":"mobile","url":"/wallpapers/b.svg"}`))
	require.Equal(t, "/wallpapers/a.svg", theme().BackgroundImage)
	require.Equal(t, "/wallpapers/b.svg", theme().MobileBackgroundImage)
	require.False(t, set(`{"slot":"desktop","url":"javascript:alert(1)"}`))
	require.False(t, set(`{"slot":"../x","url":""}`))

	// Parts may arrive in any order.
	require.True(t, part(b, 300, mp4[300:]))
	require.True(t, part(b, 0, mp4[:300]))
	require.True(t, part(a, 0, png))
	require.False(t, part("../../config", 0, "x"))
	require.False(t, part(a, wallpaperMaxBytes, "x"))

	// Neither a script nor a video passes for a picture, and the old one stays.
	require.True(t, part(bad, 0, "<html><script>1</script></html>"))
	require.False(t, set(`{"slot":"desktop","image":"`+bad+`"}`))
	require.False(t, set(`{"slot":"desktop","image":"`+b+`"}`))
	require.False(t, set(`{"slot":"desktop","image":"`+a+`","video":"`+bad+`"}`))
	require.Equal(t, "/wallpapers/a.svg", theme().BackgroundImage)

	require.True(t, set(`{"slot":"desktop","image":"`+a+`","video":"`+b+`","tone":"dark"}`))
	require.Regexp(t, `^/api/v1/wallpaper/desktop\?v=\d+&tone=dark&video=mp4$`, theme().BackgroundImage)
	require.Equal(t, "/wallpapers/b.svg", theme().MobileBackgroundImage)
	published := theme().BackgroundImage
	still := send(http.MethodGet, published, "")
	require.Equal(t, png, still.Body.String())
	require.Equal(t, "image/png", still.Header().Get("Content-Type"))
	videoURL := strings.Replace(strings.Split(published, "&")[0], "desktop?", "desktop.mp4?", 1)
	video := send(http.MethodGet, videoURL, "", "Range", "bytes=4-7")
	require.Equal(t, http.StatusPartialContent, video.Code)
	require.Equal(t, "ftyp", video.Body.String())
	require.Equal(t, "video/mp4", video.Header().Get("Content-Type"))
	require.Equal(t, http.StatusNotFound, send(http.MethodGet, "/api/v1/wallpaper/"+bad+".part", "").Code)
	// Variations would get past the cache in front of the dashboard.
	for _, other := range []string{videoURL + "1", videoURL + "&x=1", published + "&x=1", "/api/v1/wallpaper/desktop.mp4", "/api/v1/wallpaper/desktop"} {
		require.Equal(t, http.StatusNotFound, send(http.MethodGet, other, "").Code, other)
	}

	// Replacing it frees the files.
	require.True(t, set(`{"slot":"desktop","url":""}`))
	require.Equal(t, http.StatusNotFound, send(http.MethodGet, published, "").Code)
	require.Equal(t, http.StatusNotFound, send(http.MethodGet, videoURL, "").Code)
	_, err := os.Stat(filepath.Join(wallpaperDir(), "desktop.mp4"))
	require.ErrorIs(t, err, os.ErrNotExist)
}
func TestRedactInspectionKeepsCacheIntact(t *testing.T) {
	original := &model.ServerInspectionPayload{
		ServerID:  1,
		LastError: "dial 203.0.113.9: timeout",
		IPQuality: &model.IPQualityReport{IP: "203.0.113.9", ASN: "AS1"},
		Backhaul:  &model.BackhaulReport{Routes: []model.BackhaulRouteItem{{ISP: "ct", Hops: []string{"203.0.113.1"}}}},
	}
	raw, err := json.Marshal(redactInspection(original))
	require.NoError(t, err)
	require.NotContains(t, string(raw), "203.0.113")
	require.Contains(t, string(raw), "AS1")
	require.Equal(t, "203.0.113.9", original.IPQuality.IP)
	require.Equal(t, []string{"203.0.113.1"}, original.Backhaul.Routes[0].Hops)
}
