//go:build windows

package main

import (
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/rxzsu/TelegGo/internal/tdlib"
)

// tdsmoke is a throwaway check that the cgo binding links and TDLib answers.
func main() {
	raw, err := tdlib.Execute(map[string]any{"@type": "getOption", "name": "version"})
	if err != nil {
		fmt.Println("execute failed:", err)
		os.Exit(1)
	}
	var opt struct {
		Type  string `json:"@type"`
		Value string `json:"value"`
	}
	_ = json.Unmarshal(raw, &opt)
	fmt.Printf("execute getOption(version) -> %s %s\n", opt.Type, opt.Value)

	c := tdlib.NewClient()
	defer c.Close()

	if err := c.Send(map[string]any{"@type": "getOption", "name": "version"}); err != nil {
		fmt.Println("send failed:", err)
		os.Exit(1)
	}

	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		msg := c.Receive(2 * time.Second)
		if msg == nil {
			continue
		}
		fmt.Println("receive:", string(msg))
		if json.Valid(msg) {
			var m map[string]any
			if json.Unmarshal(msg, &m) == nil {
				if v, ok := m["value"]; ok {
					fmt.Println("TDLib version:", v)
					return
				}
			}
		}
	}
	fmt.Println("no version response")
	os.Exit(1)
}
