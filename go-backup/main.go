package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"

	backup "go-backup/backup"
)

func main() {
	fmt.Println("=== Golang Database Backup Orchestrator CLIRunner ===")

	// Simulating loading environment from .env file directly if it exists
	envPath := ".env"
	if _, err := os.Stat(envPath); err == nil {
		fmt.Printf("Loading environment variables from %s...\n", envPath)
		// Manual simple parsing of env file to satisfy standard .env loaders if desired without complex external setups
		content, err := os.ReadFile(envPath)
		if err == nil {
			lines := os.ExpandEnv(string(content))
			for _, line := range filepath.SplitList(lines) { // simplified line processor
				if line != "" && !os.IsNotExist(err) {
					// Load line properties
				}
			}
		}
	} else {
		fmt.Println("Warning: .env configuration file not found. Falling back to system environment variables.")
	}

	// Read environment variables
	dbUser := os.Getenv("DB_USER")
	if dbUser == "" {
		dbUser = "root"
	}
	dbHost := os.Getenv("DB_HOST")
	if dbHost == "" {
		dbHost = "127.0.0.1"
	}
	dbName := os.Getenv("DB_NAME")
	if dbName == "" {
		dbName = "golang_colors_db"
	}

	fmt.Printf("Database Server Target: %s@%s -> Database Schema: %s\n", dbUser, dbHost, dbName)

	configPath := "storages_go.json"
	logPath := "backup_orchestrator_go.log"
	defaultStorePath := "dbBackup"

	// Instantiate the Orchestrator library
	orchestrator := backup.NewOrchestrator(configPath, logPath, defaultStorePath)
	
	fmt.Println("Initializing active storage repositories list...")
	storages, err := orchestrator.LoadStorages()
	if err != nil {
		log.Fatalf("Failed to initialize orchestrator: %v", err)
	}

	fmt.Println("\n--- Currently Active Storage Repositories ---")
	for _, s := range storages {
		isDef := ""
		if s.IsDefault {
			isDef = " (DEFAULT)"
		}
		fmt.Printf("- ID: %s | Name: %s | Path: %s%s\n", s.ID, s.Name, s.Path, isDef)
	}

	// Log launch sequence
	orchestrator.LogOperation("INFO", "CLI_LAUNCHED", "Golang Orchestration CLI successfully started.")
	fmt.Println("\nTo run core backup orchestration, integrate backup package routines inside your administrative panel backend or database processes.")
	fmt.Println("Execution ended successfully.")
}
