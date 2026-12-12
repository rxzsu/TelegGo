package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

func init() {
	application.RegisterEvent[string]("tdlib:update")
}

func main() {
	teleggo := NewTeleggoService()

	app := application.New(application.Options{
		Name:        appName,
		Description: "iOS-style Telegram Desktop Client",
		OnShutdown:  teleggo.Shutdown,
		Services: []application.Service{
			application.NewService(teleggo),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "TelegGo",
		Width:            1120,
		Height:           720,
		MinWidth:         820,
		MinHeight:        560,
		Frameless:        true,
		BackgroundColour: application.NewRGB(13, 13, 17),
		URL:              "/",
	})
	win.Show()

	teleggo.SetApp(app, win)

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
