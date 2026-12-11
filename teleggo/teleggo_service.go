package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"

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
	app    *application.App
	window *application.WebviewWindow
	client *tdlib.Client
	config TDLibConfig
	mu     sync.Mutex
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

// HasCredentials checks if tdlib.config.json has a valid api_id and api_hash.
func (s *TeleggoService) HasCredentials() bool {
	cfg, err := s.loadConfig()
	if err != nil {
		return false
	}
	return cfg.APIID > 0 && cfg.APIHash != ""
}

func (s *TeleggoService) loadConfig() (TDLibConfig, error) {
	candidates := []string{
		"tdlib.config.json",
		filepath.Join("..", "tdlib.config.json"),
	}
	for _, p := range candidates {
		data, err := os.ReadFile(p)
		if err == nil {
			var cfg TDLibConfig
			if err := json.Unmarshal(data, &cfg); err != nil {
				return TDLibConfig{}, err
			}
			if cfg.DatabaseDirectory == "" {
				cfg.DatabaseDirectory = "tdlib_data"
			}
			if cfg.FilesDirectory == "" {
				cfg.FilesDirectory = "tdlib_files"
			}
			return cfg, nil
		}
	}
	return TDLibConfig{}, fmt.Errorf("tdlib.config.json not found")
}

// Start initializes TDLib and starts the update loop.
func (s *TeleggoService) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.client != nil {
		return nil
	}

	cfg, err := s.loadConfig()
	if err != nil {
		return err
	}
	if cfg.APIID <= 0 || cfg.APIHash == "" {
		return fmt.Errorf("api_id or api_hash is empty in tdlib.config.json")
	}
	s.config = cfg

	_, _ = tdlib.Execute(map[string]any{
		"@type":           "setLogVerbosityLevel",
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

func (s *TeleggoService) SetPhoneNumber(phone string) error {
	return s.SendRaw(fmt.Sprintf(`{"@type":"setAuthenticationPhoneNumber","phone_number":%q}`, phone))
}

func (s *TeleggoService) CheckAuthCode(code string) error {
	return s.SendRaw(fmt.Sprintf(`{"@type":"checkAuthenticationCode","code":%q}`, code))
}

func (s *TeleggoService) CheckPassword(password string) error {
	return s.SendRaw(fmt.Sprintf(`{"@type":"checkAuthenticationPassword","password":%q}`, password))
}

func (s *TeleggoService) LoadChats(limit int) error {
	if limit <= 0 {
		limit = 30
	}
	return s.SendRaw(fmt.Sprintf(`{"@type":"loadChats","chat_list":{"@type":"chatListMain"},"limit":%d}`, limit))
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
