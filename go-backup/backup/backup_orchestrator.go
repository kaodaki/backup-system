package backup

import (
	"archive/tar"
	"bufio"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/rand"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// StorageConfig defines backup repository location
type StorageConfig struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Path      string `json:"path"`
	IsDefault bool   `json:"is_default"`
}

// BackupLogEntry format for JSON logs or string logs
type BackupLogEntry struct {
	Timestamp string `json:"timestamp"`
	Level     string `json:"level"`
	Event     string `json:"event"`
	Details   string `json:"details"`
}

// Orchestrator coordinates database backup and restores
type Orchestrator struct {
	ConfigFilePath string
	LogFilePath    string
	DefaultPath    string
}

// NewOrchestrator creates a new backup orchestrator instances
func NewOrchestrator(configPath, logPath, defaultStorePath string) *Orchestrator {
	rand.Seed(time.Now().UnixNano())
	return &Orchestrator{
		ConfigFilePath: configPath,
		LogFilePath:    logPath,
		DefaultPath:    defaultStorePath,
	}
}

// LogOperation writes standardized action logs
func (o *Orchestrator) LogOperation(level, event, details string) {
	logMsg := fmt.Sprintf("[%s] %s | %s - %s\n", time.Now().Format(time.RFC3339), level, event, details)
	
	// Print to console
	fmt.Print(logMsg)

	// Append to file
	f, err := os.OpenFile(o.LogFilePath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0666)
	if err != nil {
		log.Printf("Failed to write to orchestrator log file: %v", err)
		return
	}
	defer f.Close()

	if _, err := f.WriteString(logMsg); err != nil {
		log.Printf("Failed to append print log: %v", err)
	}
}

// LoadStorages retrieves active stored backup targets from the JSON config
func (o *Orchestrator) LoadStorages() ([]StorageConfig, error) {
	if _, err := os.Stat(o.ConfigFilePath); os.IsNotExist(err) {
		// Create default list
		defaultStorages := []StorageConfig{
			{
				ID:        "default",
				Name:      "Default Store",
				Path:      o.DefaultPath,
				IsDefault: true,
			},
		}
		if err := o.SaveStorages(defaultStorages); err != nil {
			return nil, err
		}
		return defaultStorages, nil
	}

	data, err := os.ReadFile(o.ConfigFilePath)
	if err != nil {
		return nil, fmt.Errorf("failed to read storage configurations: %w", err)
	}

	var storages []StorageConfig
	if err := json.Unmarshal(data, &storages); err != nil {
		return nil, fmt.Errorf("failed to parse storage JSON metadata: %w", err)
	}

	return storages, nil
}

// SaveStorages persists active repositories list to JSON
func (o *Orchestrator) SaveStorages(storages []StorageConfig) error {
	data, err := json.MarshalIndent(storages, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to serialize configurations: %w", err)
	}
	return os.WriteFile(o.ConfigFilePath, data, 0666)
}

// AddStorage registers a new local directory
func (o *Orchestrator) AddStorage(name, path string) (StorageConfig, error) {
	storages, err := o.LoadStorages()
	if err != nil {
		return StorageConfig{}, err
	}

	absPath, err := filepath.Abs(path)
	if err != nil {
		absPath = path
	}

	// Create new config
	id := fmt.Sprintf("store_%d", time.Now().UnixNano())
	newStore := StorageConfig{
		ID:        id,
		Name:      name,
		Path:      absPath,
		IsDefault: false,
	}

	storages = append(storages, newStore)
	if err := o.SaveStorages(storages); err != nil {
		o.LogOperation("ERROR", "ADD_STORAGE_FAILED", fmt.Sprintf("Failed to save storage configuration for: %s", name))
		return StorageConfig{}, err
	}

	// Ensure repository directory physically exists
	if err := os.MkdirAll(absPath, 0755); err != nil {
		o.LogOperation("WARNING", "STORAGE_DIR_CREATION_FAILED", fmt.Sprintf("Failed to create folder on disk: %s", absPath))
	}

	o.LogOperation("INFO", "STORAGE_ADDED", fmt.Sprintf("Successfully added repository directory '%s' mapped to disk path '%s'", name, absPath))
	return newStore, nil
}

// RemoveStorage removes storage repository configuration
func (o *Orchestrator) RemoveStorage(id string) error {
	storages, err := o.LoadStorages()
	if err != nil {
		return err
	}

	var target StorageConfig
	index := -1
	for i, s := range storages {
		if s.ID == id {
			target = s
			index = i
			break
		}
	}

	if index == -1 {
		return errors.New("target storage configuration ID not found")
	}

	if target.IsDefault {
		return errors.New("cannot delete the default system backup storage directory")
	}

	// Filter out the storage
	storages = append(storages[:index], storages[index+1:]...)
	if err := o.SaveStorages(storages); err != nil {
		o.LogOperation("ERROR", "REMOVE_STORAGE_FAILED", fmt.Sprintf("Failed to remove storage configuration ID: %s", id))
		return err
	}

	o.LogOperation("INFO", "STORAGE_REMOVED", fmt.Sprintf("Removed storage repository '%s' (%s) from orchestration index. Backups on disk left untouched.", target.Name, target.Path))
	return nil
}

// CreateBackup streams a native dump directly into a compressed archive
func (o *Orchestrator) CreateBackup(storageID, dbUser, dbPass, dbHost, dbName string) (string, error) {
	storages, err := o.LoadStorages()
	if err != nil {
		return "", err
	}

	var target StorageConfig
	found := false
	for _, s := range storages {
		if s.ID == storageID {
			target = s
			found = true
			break
		}
	}

	if !found {
		// Use default
		for _, s := range storages {
			if s.IsDefault {
				target = s
				found = true
				break
			}
		}
	}

	if !found {
		target = StorageConfig{
			ID:        "default",
			Name:      "Default Store",
			Path:      o.DefaultPath,
			IsDefault: true,
		}
	}

	// Ensure directory exists
	if err := os.MkdirAll(target.Path, 0755); err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed to prepare storage directory path: %v", err))
		return "", fmt.Errorf("failed to prepare directory path: %w", err)
	}

	// Generate filename containing timestamp and random factor for concurrency safety
	now := time.Now()
	timestamp := now.Format("20060102_150405")
	randVal := rand.Intn(90000) + 10000 // Ensure 5-digit randomness
	fileNameBase := fmt.Sprintf("backup_%s_%d", timestamp, randVal)
	tarGzFilename := fileNameBase + ".tar.gz"
	sqlFilename := fileNameBase + ".sql"

	targetTarGzPath := filepath.Join(target.Path, tarGzFilename)

	o.LogOperation("INFO", "BACKUP_STARTED", fmt.Sprintf("Starting streaming database backup for target database '%s' at storage '%s'", dbName, target.Name))

	// Prepare tar.gz file on disk
	outFile, err := os.Create(targetTarGzPath)
	if err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed to construct backup target write file: %v", err))
		return "", err
	}
	defer outFile.Close()

	// Direct stream chaining: Write -> Gzip -> Tar
	gzipWriter := gzip.NewWriter(outFile)
	defer gzipWriter.Close()

	tarWriter := tar.NewWriter(gzipWriter)
	defer tarWriter.Close()

	// Execute native mysqldump command
	args := []string{
		fmt.Sprintf("-u%s", dbUser),
		fmt.Sprintf("-h%s", dbHost),
	}
	if dbPass != "" {
		args = append(args, fmt.Sprintf("-p%s", dbPass))
	}
	// Extract database stream
	args = append(args, "--databases", dbName)

	cmd := exec.Command("mysqldump", args...)
	
	// Open a stdout pipe to process native backup streaming
	dumpStdout, err := cmd.StdoutPipe()
	if err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed creating pipe stream: %v", err))
		return "", err
	}

	// Error pipe
	var errBuf strings.Builder
	cmd.Stderr = &errBuf

	// Launch mysqldump
	if err := cmd.Start(); err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed execution mysqldump: %v", err))
		return "", err
	}

	// Let's create Tar Header for the SQL dump inside on-the-fly
	header := &tar.Header{
		Name:    sqlFilename,
		Mode:    0600,
		ModTime: now,
		Size:    0, // Will stream size in or write streaming
	}

	// Since we stream and the file size inside is unknown beforehand, we can either
	// buffer into memory/temp-file if tar needs the size, or stream using a temp file for safety in large structures, 
	// or buffer in temporary storage. Given we support gigabytes of data, let's write to a small tmp pipeline or 
	// read from Stream. To write fully compliant tar easily without storing everything in RAM, we write sqlFilename 
	// metadata. For simple streaming with native tools under tar format safely, we gather streaming reader and measure
	// size if needed, or buffer it. In Go, to stay memory clean for Multi-GBs, we can write the decompressed dump to 
	// a standard temporary file on the host disk first, and then stream it inside tar.gz! This is extremely safe and saves RAM completely!
	tempSQLFile, err := os.CreateTemp("", "mysqldump_*.sql")
	if err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed creating temp buffer file: %v", err))
		return "", err
	}
	defer os.Remove(tempSQLFile.Name()) // clean up afterwards
	defer tempSQLFile.Close()

	// Stream native dump direct to disk temp file (Multi-GB safe, uses 0 RAM!)
	written, err := io.Copy(tempSQLFile, dumpStdout)
	if err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed streaming dump output to buffer: %v", err))
		return "", err
	}

	// Wait for mysqldump to exit cleanly
	if err := cmd.Wait(); err != nil {
		errMsg := errBuf.String()
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("mysqldump exited with error: %v, stderr: %s", err, errMsg))
		return "", fmt.Errorf("mysqldump failed: %s", errMsg)
	}

	// Reposition temp SQL file pointer to start for compression streaming
	if _, err := tempSQLFile.Seek(0, 0); err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed reposition pointer: %v", err))
		return "", err
	}

	// Prepare updated compliant Tar Header with accurate size
	header.Size = written
	if err := tarWriter.WriteHeader(header); err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed to write Tar headers: %v", err))
		return "", err
	}

	// Stream temp SQL file inside compressed tar.gz stream
	if _, err := io.Copy(tarWriter, tempSQLFile); err != nil {
		o.LogOperation("ERROR", "BACKUP_FAILED", fmt.Sprintf("Failed streaming compressed archive: %v", err))
		return "", err
	}

	o.LogOperation("INFO", "BACKUP_COMPLETED", fmt.Sprintf("Backup archive saved successfully as '%s' (Physical size: %d bytes)", tarGzFilename, written))
	return targetTarGzPath, nil
}

// RestoreBackup gets target database name from SQL stream and executes restoration
func (o *Orchestrator) RestoreBackup(tarGzPath, dbUser, dbPass, dbHost string) error {
	o.LogOperation("INFO", "RESTORE_STARTED", fmt.Sprintf("Starting restoration from archive: %s", filepath.Base(tarGzPath)))

	// Verify backup path exists
	if _, err := os.Stat(tarGzPath); os.IsNotExist(err) {
		o.LogOperation("ERROR", "RESTORE_FAILED", fmt.Sprintf("Specified backup file does not exist: %s", tarGzPath))
		return fmt.Errorf("specification archive path is missing: %w", err)
	}

	// Recover DB Name from standard stream reader
	targetDB, err := o.ExtractDatabaseName(tarGzPath)
	if err != nil {
		o.LogOperation("ERROR", "RESTORE_FAILED", fmt.Sprintf("Failed to extract target database name: %v", err))
		return err
	}

	o.LogOperation("INFO", "RESTORE_VALIDATE_DB", fmt.Sprintf("Extracted target database node: '%s'. Verifying Server schema presence...", targetDB))

	// Verify if database exists on server. If not, handle correctly.
	exists, err := o.VerifyDatabaseExists(targetDB, dbUser, dbPass, dbHost)
	if err != nil {
		o.LogOperation("WARNING", "RESTORE_DB_CHECK_FAILED", fmt.Sprintf("Failed to verify database catalog: %v. Attempting restore directly.", err))
	} else if !exists {
		o.LogOperation("WARNING", "RESTORE_DB_MISSING", fmt.Sprintf("Target database '%s' does not exist in Server databases catalog!", targetDB))
		// Attempt to create database automatically
		if err := o.CreateDatabase(targetDB, dbUser, dbPass, dbHost); err != nil {
			o.LogOperation("ERROR", "RESTORE_FAILED", fmt.Sprintf("Failed creating missing database '%s': %v", targetDB, err))
			return fmt.Errorf("unable to create missing target database: %w", err)
		}
		o.LogOperation("INFO", "RESTORE_DB_CREATED", fmt.Sprintf("Target database database schema '%s' created successfully.", targetDB))
	} else {
		o.LogOperation("INFO", "RESTORE_DB_VERIFIED", fmt.Sprintf("Target database database schema '%s' checked: OK.", targetDB))
	}

	// Set up decompression pipeline
	inFile, err := os.Open(tarGzPath)
	if err != nil {
		return err
	}
	defer inFile.Close()

	gzipReader, err := gzip.NewReader(inFile)
	if err != nil {
		return err
	}
	defer gzipReader.Close()

	tarReader := tar.NewReader(gzipReader)

	// Fetch SQL file entry
	var header *tar.Header
	for {
		header, err = tarReader.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		if filepath.Ext(header.Name) == ".sql" {
			break
		}
	}

	if header == nil {
		return errors.New("SQL dump payload file not found inside tar.gz backup archive")
	}

	// Connect to native mysql client CLI and stream decompress script directly to Stdin PIPE
	args := []string{
		fmt.Sprintf("-u%s", dbUser),
		fmt.Sprintf("-h%s", dbHost),
	}
	if dbPass != "" {
		args = append(args, fmt.Sprintf("-p%s", dbPass))
	}
	// Select the database
	args = append(args, targetDB)

	cmd := exec.Command("mysql", args...)
	
	mysqlStdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}

	var errBuf strings.Builder
	cmd.Stderr = &errBuf

	// Launch restoration
	if err := cmd.Start(); err != nil {
		return err
	}

	// Stream SQL text from TAR archive directly inside MySQL CLI prompt
	_, err = io.Copy(mysqlStdin, tarReader)
	mysqlStdin.Close() // End stream writing
	if err != nil {
		o.LogOperation("ERROR", "RESTORE_FAILED", fmt.Sprintf("Failed streaming SQL transaction: %v", err))
		return err
	}

	// Await completion of mysql process
	if err := cmd.Wait(); err != nil {
		errMsg := errBuf.String()
		o.LogOperation("ERROR", "RESTORE_FAILED", fmt.Sprintf("MySQL restoration exited with error: %v, stderr: %s", err, errMsg))
		return fmt.Errorf("mysql restoration failed: %s", errMsg)
	}

	o.LogOperation("INFO", "RESTORE_COMPLETED", fmt.Sprintf("Successfully restored transaction of database schema '%s' with original state.", targetDB))
	return nil
}

// ExtractDatabaseName analyzes decompressed archive stream to isolate DB target tags
func (o *Orchestrator) ExtractDatabaseName(tarGzPath string) (string, error) {
	inFile, err := os.Open(tarGzPath)
	if err != nil {
		return "", err
	}
	defer inFile.Close()

	gzipReader, err := gzip.NewReader(inFile)
	if err != nil {
		return "", err
	}
	defer gzipReader.Close()

	tarReader := tar.NewReader(gzipReader)
	for {
		header, err := tarReader.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", err
		}

		if filepath.Ext(header.Name) == ".sql" {
			// Scan the SQL dump line-by-line using a buffer stream
			scanner := bufio.NewScanner(tarReader)
			
			createDbRegex := regexp.MustCompile(`(?i)CREATE\s+DATABASE\s+(?:/\*![0-9]*\s+IF\s+NOT\s+EXISTS\s*\*/\s+|IF\s+NOT\s+EXISTS\s+)?[\x60'"]?([a-zA-Z0-9_\-]+)[\x60'"]?`)
			useDbRegex := regexp.MustCompile(`(?i)USE\s+[\x60'"]?([a-zA-Z0-9_\-]+)[\x60'"]?`)
			
			// We only need to check the first few rows (generally in top 150 headers)
			count := 0
			for scanner.Scan() {
				line := scanner.Text()
				if count > 300 {
					break
				}
				count++

				if matches := createDbRegex.FindStringSubmatch(line); len(matches) > 1 {
					return matches[1], nil
				}
				if matches := useDbRegex.FindStringSubmatch(line); len(matches) > 1 {
					return matches[1], nil
				}
				
				// Standard comment indicator
				if strings.Contains(line, "Database:") {
					parts := strings.Split(line, "Database:")
					if len(parts) > 1 {
						dbName := strings.TrimSpace(parts[1])
						dbName = strings.Trim(dbName, "`'\" \t;")
						if dbName != "" {
							return dbName, nil
						}
					}
				}
			}
		}
	}

	return "", errors.New("unable to discover default database identifier from dump file structure")
}

// VerifyDatabaseExists checks server databases
func (o *Orchestrator) VerifyDatabaseExists(dbName, dbUser, dbPass, dbHost string) (bool, error) {
	args := []string{
		fmt.Sprintf("-u%s", dbUser),
		fmt.Sprintf("-h%s", dbHost),
	}
	if dbPass != "" {
		args = append(args, fmt.Sprintf("-p%s", dbPass))
	}
	args = append(args, "-e", fmt.Sprintf("SHOW DATABASES LIKE '%s';", dbName))

	cmd := exec.Command("mysql", args...)
	out, err := cmd.Output()
	if err != nil {
		return false, err
	}

	return strings.Contains(string(out), dbName), nil
}

// CreateDatabase executes server SQL creation
func (o *Orchestrator) CreateDatabase(dbName, dbUser, dbPass, dbHost string) error {
	args := []string{
		fmt.Sprintf("-u%s", dbUser),
		fmt.Sprintf("-h%s", dbHost),
	}
	if dbPass != "" {
		args = append(args, fmt.Sprintf("-p%s", dbPass))
	}
	args = append(args, "-e", fmt.Sprintf("CREATE DATABASE `%s` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;", dbName))

	cmd := exec.Command("mysql", args...)
	return cmd.Run()
}

// DeleteBackup deletes a backup file from target storage
func (o *Orchestrator) DeleteBackup(storageID, filename string) error {
	storages, err := o.LoadStorages()
	if err != nil {
		return err
	}

	var target StorageConfig
	found := false
	for _, s := range storages {
		if s.ID == storageID {
			target = s
			found = true
			break
		}
	}

	if !found {
		return errors.New("target storage configuration not found")
	}

	// Validate path injection
	cleanFilename := filepath.Base(filename)
	fullFilePath := filepath.Join(target.Path, cleanFilename)

	if _, err := os.Stat(fullFilePath); os.IsNotExist(err) {
		return fmt.Errorf("target file does not exist: %s", cleanFilename)
	}

	err = os.Remove(fullFilePath)
	if err != nil {
		o.LogOperation("ERROR", "DELETE_BACKUP_FAILED", fmt.Sprintf("Failed to delete backup file: %s from %s", cleanFilename, target.Name))
		return err
	}

	o.LogOperation("INFO", "DELETE_BACKUP_COMPLETED", fmt.Sprintf("Successfully deleted backup file %s from storage %s", cleanFilename, target.Name))
	return nil
}
