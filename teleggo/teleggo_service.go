package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"teleggo/internal/tdlib"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type TDLibConfig struct {
	APIID             int    `json:"api_id"`
	APIHash           string `json:"api_hash"`
	UseTestDC         bool   `json:"use_test_dc"`
	DatabaseDirectory string `json:"database_directory"`
	FilesDirectory    string `json:"files_directory"`
}

type TeleggoService struct {
	app        *application.App
	window     *application.WebviewWindow
	client     *tdlib.Client
	config     TDLibConfig
	configPath string
	filesDir   string
	mu         sync.Mutex
}

func NewTeleggoService() *TeleggoService {
	return &TeleggoService{}
}

func (s *TeleggoService) SetApp(app *application.App, win *application.WebviewWindow) {
	s.app = app
	s.window = win
}

// Window controls (for frameless iOS-style UI without traffic lights)
func (s *TeleggoService) MinimizeWindow() {
	if s.window != nil {
		s.window.Minimise()
	}
}

func (s *TeleggoService) ToggleMaximizeWindow() {
	if s.window == nil {
		return
	}
	if s.window.IsMaximised() {
		s.window.UnMaximise()
	} else {
		s.window.Maximise()
	}
}

func (s *TeleggoService) CloseWindow() {
	if s.window != nil {
		s.window.Close()
	}
}

// userDataRoot returns a per-user writable directory for config/session data.
func userDataRoot() string {
	if dir, err := os.UserConfigDir(); err == nil && dir != "" {
		return filepath.Join(dir, "TelegGo")
	}
	return filepath.Join(os.TempDir(), "TelegGo")
}

// executableDir returns the directory of the running binary.
func executableDir() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	return filepath.Dir(exe)
}

func (s *TeleggoService) configCandidates() []string {
	var candidates []string
	if env := os.Getenv("TELEGGO_CONFIG"); env != "" {
		candidates = append(candidates, env)
	}
	if exeDir := executableDir(); exeDir != "" {
		candidates = append(candidates, filepath.Join(exeDir, "tdlib.config.json"))
	}
	candidates = append(candidates,
		"tdlib.config.json",
		filepath.Join("..", "tdlib.config.json"),
		filepath.Join(userDataRoot(), "tdlib.config.json"),
	)

	seen := make(map[string]struct{}, len(candidates))
	unique := candidates[:0]
	for _, p := range candidates {
		abs, err := filepath.Abs(p)
		if err != nil {
			abs = p
		}
		if _, ok := seen[abs]; ok {
			continue
		}
		seen[abs] = struct{}{}
		unique = append(unique, abs)
	}
	return unique
}

// ensureWritable creates dir and verifies that files can be written there.
func ensureWritable(dir string) error {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".write-test-*")
	if err != nil {
		return err
	}
	name := f.Name()
	_ = f.Close()
	_ = os.Remove(name)
	return nil
}

// resolveWritableDir resolves a (possibly relative) data directory. Relative
// paths are kept next to the config file when that location is writable
// (development), otherwise they fall back to the per-user data directory
// (installed apps, where the install dir may be read-only).
func resolveWritableDir(baseDir, dir string) string {
	if filepath.IsAbs(dir) {
		if err := ensureWritable(dir); err != nil {
			log.Printf("cannot use data directory %s: %v", dir, err)
		}
		return dir
	}
	preferred := filepath.Join(baseDir, dir)
	if err := ensureWritable(preferred); err == nil {
		return preferred
	}
	fallback := filepath.Join(userDataRoot(), dir)
	if err := ensureWritable(fallback); err != nil {
		log.Printf("cannot create fallback data directory %s: %v", fallback, err)
	}
	return fallback
}

func (s *TeleggoService) applyPaths(cfg TDLibConfig, configPath string) TDLibConfig {
	if cfg.DatabaseDirectory == "" {
		cfg.DatabaseDirectory = "tdlib_data"
	}
	if cfg.FilesDirectory == "" {
		cfg.FilesDirectory = "tdlib_files"
	}
	base := filepath.Dir(configPath)
	cfg.DatabaseDirectory = resolveWritableDir(base, cfg.DatabaseDirectory)
	cfg.FilesDirectory = resolveWritableDir(base, cfg.FilesDirectory)
	s.configPath = configPath
	s.filesDir = cfg.FilesDirectory
	return cfg
}

func (s *TeleggoService) loadConfig() (TDLibConfig, string, error) {
	for _, p := range s.configCandidates() {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var cfg TDLibConfig
		if err := json.Unmarshal(data, &cfg); err != nil {
			return TDLibConfig{}, p, fmt.Errorf("invalid %s: %w", p, err)
		}
		return cfg, p, nil
	}
	return TDLibConfig{}, "", fmt.Errorf("tdlib.config.json not found (searched next to the executable, in the working directory and in %s)", userDataRoot())
}

// HasCredentials checks if tdlib.config.json has a valid api_id and api_hash.
func (s *TeleggoService) HasCredentials() bool {
	cfg, _, err := s.loadConfig()
	if err != nil {
		return false
	}
	return cfg.APIID > 0 && cfg.APIHash != ""
}

// Start initializes TDLib and starts the update loop.
func (s *TeleggoService) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.client != nil {
		return nil
	}

	cfg, path, err := s.loadConfig()
	if err != nil {
		return err
	}
	if cfg.APIID <= 0 || cfg.APIHash == "" {
		return fmt.Errorf("api_id or api_hash is empty in %s", path)
	}
	s.config = s.applyPaths(cfg, path)

	_, _ = tdlib.Execute(map[string]any{
		"@type":               "setLogVerbosityLevel",
		"new_verbosity_level": 1,
	})

	s.client = tdlib.NewClient()
	go s.client.ReceiveLoop(func(rawJSON string) {
		if s.app != nil {
			s.app.Event.Emit("tdlib:update", rawJSON)
		}
	})

	// Trigger initial authorizationStateWaitTdlibParameters
	return s.client.Send(map[string]any{
		"@type": "getAuthorizationState",
	})
}

// SendTdlibParameters sends the configured api_id/api_hash to TDLib.
func (s *TeleggoService) SendTdlibParameters() error {
	if s.client == nil {
		return fmt.Errorf("tdlib client not started")
	}
	return s.client.Send(map[string]any{
		"@type":                  "setTdlibParameters",
		"use_test_dc":            s.config.UseTestDC,
		"database_directory":     s.config.DatabaseDirectory,
		"files_directory":        s.config.FilesDirectory,
		"use_file_database":      true,
		"use_chat_info_database": true,
		"use_message_database":   true,
		"use_secret_chats":       false,
		"api_id":                 s.config.APIID,
		"api_hash":               s.config.APIHash,
		"system_language_code":   "ru",
		"device_model":           "TelegGo Desktop",
		"system_version":         "Windows",
		"application_version":    "0.1.0",
	})
}

// SendRaw forwards any JSON request from the frontend to TDLib.
func (s *TeleggoService) SendRaw(rawJSON string) error {
	if s.client == nil {
		return fmt.Errorf("tdlib client not started")
	}
	s.client.SendRaw(rawJSON)
	return nil
}

// AddProxy configures and enables a proxy in TDLib (socks5, http, mtproto).
func (s *TeleggoService) AddProxy(server string, port int, proxyType string, username string, password string, secret string) error {
	if s.client == nil {
		return fmt.Errorf("tdlib client not started")
	}
	var typeObj map[string]any
	switch proxyType {
	case "http":
		typeObj = map[string]any{
			"@type":     "proxyTypeHttp",
			"username":  username,
			"password":  password,
			"http_only": false,
		}
	case "mtproto":
		typeObj = map[string]any{
			"@type":  "proxyTypeMtproto",
			"secret": secret,
		}
	default:
		typeObj = map[string]any{
			"@type":    "proxyTypeSocks5",
			"username": username,
			"password": password,
		}
	}
	return s.client.Send(map[string]any{
		"@type": "addProxy",
		"proxy": map[string]any{
			"@type":  "proxy",
			"server": server,
			"port":   port,
			"type":   typeObj,
		},
		"enable": true,
	})
}

// ReadLocalFileDataURL reads a downloaded TDLib file and returns a base64 data URL.
func (s *TeleggoService) ReadLocalFileDataURL(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	mime := http.DetectContentType(data)
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

func (s *TeleggoService) ensureFilesDir() string {
	if s.filesDir != "" {
		_ = os.MkdirAll(s.filesDir, 0755)
		return s.filesDir
	}
	dir := filepath.Join(userDataRoot(), "tdlib_files")
	_ = os.MkdirAll(dir, 0755)
	return dir
}

// SaveTempFileBase64 writes base64 file bytes into the TDLib files directory
// and returns an absolute path usable as inputFileLocal.
func (s *TeleggoService) SaveTempFileBase64(name string, base64Data string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(base64Data)
	if err != nil {
		return "", err
	}
	base := filepath.Base(name)
	if base == "." || base == string(filepath.Separator) || base == "" {
		base = "upload.bin"
	}
	path := filepath.Join(s.ensureFilesDir(), fmt.Sprintf("upload_%d_%s", time.Now().UnixNano(), base))
	if err := os.WriteFile(path, raw, 0600); err != nil {
		return "", err
	}
	if abs, err := filepath.Abs(path); err == nil {
		return abs, nil
	}
	return path, nil
}

const clipboardScript = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$files = [System.Windows.Forms.Clipboard]::GetFileDropList()
if ($files -ne $null -and $files.Count -gt 0) {
  foreach ($f in $files) { Write-Output $f }
  exit 0
}
$img = [System.Windows.Forms.Clipboard]::GetImage()
if ($img -ne $null) {
  $img.Save($env:TELEGGO_CLIP_IMAGE, [System.Drawing.Imaging.ImageFormat]::Png)
  Write-Output $env:TELEGGO_CLIP_IMAGE
  exit 0
}
exit 0
`

// ReadClipboardFiles returns absolute paths of files (or of an image saved
// from the clipboard) currently copied in Explorer / another app. It returns
// an error when the clipboard contains neither files nor an image.
func (s *TeleggoService) ReadClipboardFiles() ([]string, error) {
	imagePath := filepath.Join(s.ensureFilesDir(), fmt.Sprintf("clip_%d.png", time.Now().UnixNano()))

	cmd := exec.Command("powershell", "-NoProfile", "-STA", "-Command", clipboardScript)
	cmd.Env = append(os.Environ(), "TELEGGO_CLIP_IMAGE="+imagePath)
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}

	seen := make(map[string]struct{})
	var paths []string
	for _, line := range strings.Split(string(out), "\n") {
		p := strings.TrimRight(line, "\r")
		if p == "" {
			continue
		}
		abs, absErr := filepath.Abs(p)
		if absErr != nil {
			abs = p
		}
		if _, ok := seen[abs]; ok {
			continue
		}
		if _, statErr := os.Stat(abs); statErr != nil {
			continue
		}
		seen[abs] = struct{}{}
		paths = append(paths, abs)
	}
	if len(paths) == 0 {
		return nil, fmt.Errorf("clipboard has no files")
	}
	return paths, nil
}

// SendPhoto sends a local image file to a chat (or forum topic) from Go.
func (s *TeleggoService) SendPhoto(chatID int64, filePath string, caption string, topicID int32) error {
	if s.client == nil {
		return fmt.Errorf("tdlib client not started")
	}
	content := map[string]any{
		"@type": "inputMessagePhoto",
		"photo": map[string]any{
			"@type": "inputFileLocal",
			"path":  filePath,
		},
	}
	if caption != "" {
		content["caption"] = map[string]any{
			"@type": "formattedText",
			"text":  caption,
		}
	}
	req := map[string]any{
		"@type":                 "sendMessage",
		"chat_id":               chatID,
		"input_message_content": content,
	}
	if topicID > 0 {
		req["topic_id"] = map[string]any{
			"@type":          "messageTopicForum",
			"forum_topic_id": topicID,
		}
	}
	return s.client.Send(req)
}
