package backup

import (
	"archive/tar"
	"compress/gzip"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestStorageManagement(t *testing.T) {
	// Setup temporary files
	tmpDir, err := os.MkdirTemp("", "backup_test_dir_*")
	if err != nil {
		t.Fatalf("Failed to create temp directory: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	configPath := filepath.Join(tmpDir, "storages_test.json")
	logPath := filepath.Join(tmpDir, "orchestrator_test.log")
	defaultStorePath := filepath.Join(tmpDir, "dbBackup_default")

	// Init orchestrator
	orch := NewOrchestrator(configPath, logPath, defaultStorePath)

	// Test 1: Load initial storages (should create defaults)
	storages, err := orch.LoadStorages()
	if err != nil {
		t.Errorf("Expected no load error, got: %v", err)
	}
	if len(storages) != 1 {
		t.Errorf("Expected exactly 1 default storage, got: %d", len(storages))
	}
	if !storages[0].IsDefault {
		t.Errorf("Expected default storage to be marked as true")
	}

	// Test 2: Add Storage repository
	newPath := filepath.Join(tmpDir, "custom_store")
	added, err := orch.AddStorage("Custom Repository", newPath)
	if err != nil {
		t.Errorf("Expected no add error, got: %v", err)
	}
	if added.Name != "Custom Repository" {
		t.Errorf("Expected name 'Custom Repository', got %s", added.Name)
	}

	// Verify it loaded in the config list
	storages, err = orch.LoadStorages()
	if err != nil {
		t.Errorf("Failed loading storages: %v", err)
	}
	if len(storages) != 2 {
		t.Errorf("Expected 2 storages after add, got: %d", len(storages))
	}

	// Test 3: Remove Storage repository
	err = orch.RemoveStorage(added.ID)
	if err != nil {
		t.Errorf("Expected no remove error, got: %v", err)
	}

	storages, err = orch.LoadStorages()
	if err != nil {
		t.Errorf("Failed loading storages: %v", err)
	}
	if len(storages) != 1 {
		t.Errorf("Expected 1 storage after removal, got: %d", len(storages))
	}

	// Test 4: Cannot remove default storage check
	err = orch.RemoveStorage("default")
	if err == nil {
		t.Errorf("Expected error when trying to remove the default storage, got nil")
	}
}

func TestDatabaseNameExtraction(t *testing.T) {
	tmpDir, err := os.MkdirTemp("", "backup_extract_test_*")
	if err != nil {
		t.Fatalf("Failed creating test dir: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	configPath := filepath.Join(tmpDir, "storages.json")
	logPath := filepath.Join(tmpDir, "orchestrator.log")
	defaultStorePath := filepath.Join(tmpDir, "dbBackup")

	orch := NewOrchestrator(configPath, logPath, defaultStorePath)

	// Construct temporary tar.gz holding a sample SQL dump
	tarGzPath := filepath.Join(tmpDir, "mock_backup.tar.gz")
	
	outFile, err := os.Create(tarGzPath)
	if err != nil {
		t.Fatal(err)
	}
	defer outFile.Close()

	gzipWriter := gzip.NewWriter(outFile)
	tarWriter := tar.NewWriter(gzipWriter)

	sqlDump := `
-- Database dump simulation
-- ------------------------------------------------------
CREATE DATABASE IF NOT EXISTS 'extracted_db_name';
USE 'extracted_db_name';

CREATE TABLE colors (id VARCHAR(50));
`
	header := &tar.Header{
		Name:    "mock_backup.sql",
		Mode:    0600,
		ModTime: time.Now(),
		Size:    int64(len(sqlDump)),
	}

	if err := tarWriter.WriteHeader(header); err != nil {
		t.Fatal(err)
	}

	if _, err := io.Copy(tarWriter, strings.NewReader(sqlDump)); err != nil {
		t.Fatal(err)
	}

	tarWriter.Close()
	gzipWriter.Close()

	// Perform database target name extraction test
	extracted, err := orch.ExtractDatabaseName(tarGzPath)
	if err != nil {
		t.Errorf("Expected no extraction error, got: %v", err)
	}
	if extracted != "extracted_db_name" {
		t.Errorf("Expected database name 'extracted_db_name', got instead: '%s'", extracted)
	}
}

func TestDeleteBackupFile(t *testing.T) {
	tmpDir, err := os.MkdirTemp("", "backup_del_test_*")
	if err != nil {
		t.Fatalf("Failed creating temp dir: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	configPath := filepath.Join(tmpDir, "storages.json")
	logPath := filepath.Join(tmpDir, "orchestrator.log")
	defaultStorePath := filepath.Join(tmpDir, "dbBackup")

	orch := NewOrchestrator(configPath, logPath, defaultStorePath)

	// Create storage config directory
	storagePath := filepath.Join(tmpDir, "storage_data")
	os.MkdirAll(storagePath, 0755)

	storages := []StorageConfig{
		{
			ID:        "specific_storage",
			Name:      "Spec Store",
			Path:      storagePath,
			IsDefault: false,
		},
	}

	// Write storage configuration
	data, _ := json.Marshal(storages)
	os.WriteFile(configPath, data, 0666)

	// Create mock backup file on disk
	filename := "backup_del_file.tar.gz"
	filePath := filepath.Join(storagePath, filename)
	os.WriteFile(filePath, []byte("compress_mock_data"), 0666)

	// Test deleting existing file
	err = orch.DeleteBackup("specific_storage", filename)
	if err != nil {
		t.Errorf("DeleteBackup returned unexpected error: %v", err)
	}

	// Assert physical file removal
	if _, err := os.Stat(filePath); !os.IsNotExist(err) {
		t.Errorf("File should be physically deleted, but it still exists: %s", filePath)
	}

	// Test deleting non-existent files
	err = orch.DeleteBackup("specific_storage", "ghost_file.tar.gz")
	if err == nil {
		t.Errorf("Expected error deleting non-existent file, got nil")
	}
}
