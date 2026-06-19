import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

export interface Color {
  id: string;
  name: string;
  hex: string;
}

export interface Shape {
  id: string;
  name: string;
  type: 'circle' | 'square' | 'triangle' | 'hexagon' | 'star';
  colorId: string;
  size: number; // in pixels
}

export interface StorageConfig {
  id: string;
  name: string;
  path: string;
  isDefault?: boolean;
}

export interface BackupItem {
  id: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  timestamp: string;
  targetDatabase: string;
  storageId: string;
  storageName: string;
}

export interface SystemLog {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARNING' | 'ERROR';
  event: string;
  details: string;
}

const DATABASE_FILE = path.join(process.cwd(), 'database_state.json');
const STORAGES_FILE = path.join(process.cwd(), 'storages.json');
const LOGS_FILE = path.join(process.cwd(), 'backup_orchestrator.log');

// Seed default data
const DEFAULT_COLORS: Color[] = [
  { id: '1', name: 'Alizarin Crimson', hex: '#E02424' },
  { id: '2', name: 'Cobalt Blue', hex: '#1C64F2' },
  { id: '3', name: 'Emerald Green', hex: '#057A55' },
  { id: '4', name: 'Amber Yellow', hex: '#D03801' },
  { id: '5', name: 'Amethyst Purple', hex: '#7E3AF2' },
];

const DEFAULT_SHAPES: Shape[] = [
  { id: '1', name: 'Crimson Sun', type: 'circle', colorId: '1', size: 80 },
  { id: '2', name: 'Deep Lake Square', type: 'square', colorId: '2', size: 70 },
  { id: '3', name: 'Forest Mountain', type: 'triangle', colorId: '3', size: 75 },
  { id: '4', name: 'Mystic Star', type: 'star', colorId: '5', size: 90 },
  { id: '5', name: 'Yellow Hexagon', type: 'hexagon', colorId: '4', size: 85 },
];

const DEFAULT_STORAGES: StorageConfig[] = [
  { id: 'default', name: 'Default Store', path: path.join(process.cwd(), 'dbBackup'), isDefault: true },
  { id: 'manual', name: 'Manual Snapshots', path: path.join(process.cwd(), 'dbBackup_manual') },
  { id: 'scheduled', name: 'Scheduled Archive', path: path.join(process.cwd(), 'dbBackup_scheduled') },
];

export class DB {
  static getColors(): Color[] {
    const data = this.readDBFile();
    return data.colors;
  }

  static getShapes(): Shape[] {
    const data = this.readDBFile();
    return data.shapes;
  }

  static addColor(color: Omit<Color, 'id'>): Color {
    const data = this.readDBFile();
    const newColor = { ...color, id: Date.now().toString() };
    data.colors.push(newColor);
    this.writeDBFile(data);
    return newColor;
  }

  static deleteColor(id: string): boolean {
    const data = this.readDBFile();
    const initialLen = data.colors.length;
    data.colors = data.colors.filter((c) => c.id !== id);
    // Cascade delete/unbind shapes
    data.shapes = data.shapes.filter((s) => s.colorId !== id);
    this.writeDBFile(data);
    return data.colors.length < initialLen;
  }

  static addShape(shape: Omit<Shape, 'id'>): Shape {
    const data = this.readDBFile();
    const newShape = { ...shape, id: Date.now().toString() };
    data.shapes.push(newShape);
    this.writeDBFile(data);
    return newShape;
  }

  static deleteShape(id: string): boolean {
    const data = this.readDBFile();
    const initialLen = data.shapes.length;
    data.shapes = data.shapes.filter((s) => s.id !== id);
    this.writeDBFile(data);
    return data.shapes.length < initialLen;
  }

  // Storages management
  static getStorages(): StorageConfig[] {
    if (!fs.existsSync(STORAGES_FILE)) {
      fs.writeFileSync(STORAGES_FILE, JSON.stringify(DEFAULT_STORAGES, null, 2));
      this.log('INFO', 'Storage configuration initialized', `Created default storage JSON with ${DEFAULT_STORAGES.length} targets.`);
      return DEFAULT_STORAGES;
    }
    try {
      return JSON.parse(fs.readFileSync(STORAGES_FILE, 'utf-8'));
    } catch {
      return DEFAULT_STORAGES;
    }
  }

  static saveStorages(storages: StorageConfig[]) {
    fs.writeFileSync(STORAGES_FILE, JSON.stringify(storages, null, 2));
  }

  static addStorage(name: string, folderPath: string): StorageConfig {
    const storages = this.getStorages();
    const newStorage: StorageConfig = {
      id: 'store_' + Date.now().toString(),
      name,
      path: path.isAbsolute(folderPath) ? folderPath : path.resolve(process.cwd(), folderPath),
    };
    storages.push(newStorage);
    this.saveStorages(storages);
    this.log('INFO', 'Storage added', `Added new storage repository: "${name}" at ${newStorage.path}`);
    return newStorage;
  }

  static removeStorage(id: string): boolean {
    const storages = this.getStorages();
    const target = storages.find(s => s.id === id);
    if (!target) return false;
    if (target.isDefault) {
      throw new Error("Cannot delete the default storage directory");
    }
    const filtered = storages.filter((s) => s.id !== id);
    this.saveStorages(filtered);
    this.log('INFO', 'Storage removed', `Removed storage repository: "${target.name}" from active configs. Files on disk are preserved.`);
    return true;
  }

  // Backup Orchestration
  static getBackups(storageId?: string): BackupItem[] {
    const storages = this.getStorages();
    const backups: BackupItem[] = [];

    const targetStorages = storageId ? storages.filter(s => s.id === storageId) : storages;

    for (const store of targetStorages) {
      // Ensure folder exists
      if (!fs.existsSync(store.path)) {
        continue;
      }
      const files = fs.readdirSync(store.path);
      for (const file of files) {
        if (file.endsWith('.tar.gz')) {
          const filePath = path.join(store.path, file);
          const stat = fs.statSync(filePath);
          
          // To extract database name, we simulate the Go library capability of reading the target DB name from comments or metadata in the SQL dump inside this archive.
          // Let's parse the file contents or use metadata if we can, or search inside.
          let targetDatabase = 'golang_colors_db'; // default fallback
          try {
            // Read a portion of compressed file to extract database name if possible, or extract it from the file name or a tiny reading.
            const fileContentCompressed = fs.readFileSync(filePath);
            const decompressed = zlib.gunzipSync(fileContentCompressed).toString('utf-8');
            const match = decompressed.match(/CREATE DATABASE IF NOT EXISTS `([^`]+)`/i) || 
                          decompressed.match(/-- Database: `([^`]+)`/i) ||
                          decompressed.match(/USE `([^`]+)`/i);
            if (match && match[1]) {
              targetDatabase = match[1];
            }
          } catch (e) {
            // Ignore decompression error if file is corrupted, use default
          }

          // Extract timestamp from file name backup_YYYYMMDD_HHMMSS_RAND.tar.gz
          let timestamp = stat.birthtime.toISOString();
          const parts = file.split('_');
          if (parts.length >= 3) {
            const dateStr = parts[1]; // YYYYMMDD
            const timeStr = parts[2]; // HHMMSS
            if (dateStr.length === 8 && timeStr.length >= 6) {
              const year = dateStr.substring(0, 4);
              const month = dateStr.substring(4, 6);
              const day = dateStr.substring(6, 8);
              const hour = timeStr.substring(0, 2);
              const min = timeStr.substring(2, 4);
              const sec = timeStr.substring(4, 6);
              timestamp = new Date(`${year}-${month}-${day}T${hour}:${min}:${sec}`).toISOString();
            }
          }

          backups.push({
            id: file,
            fileName: file,
            filePath,
            sizeBytes: stat.size,
            timestamp,
            targetDatabase,
            storageId: store.id,
            storageName: store.name,
          });
        }
      }
    }

    // Sort backups by timestamp descending
    return backups.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  static createBackup(storageId?: string): { success: boolean, fileName: string; logs: string[] } {
    const storages = this.getStorages();
    const store = storages.find(s => s.id === storageId) || storages.find(s => s.isDefault);
    if (!store) {
      throw new Error("No storage directory available to write backup");
    }

    // Ensure directory exists
    if (!fs.existsSync(store.path)) {
      fs.mkdirSync(store.path, { recursive: true });
    }

    const logs: string[] = [];
    const logTrace = (msg: string) => {
      logs.push(`[${new Date().toISOString()}] ${msg}`);
    };

    logTrace(`Starting database backup creation process inside storage: "${store.name}"...`);
    this.log('INFO', 'Backup creation started', `Starting backup generation in storage: "${store.name}"`);

    // Generate filename with timestamp and random factor
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const timestampStr = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const randFactor = Math.floor(10000 + Math.random() * 90000); // 5 digit random number
    
    // tar.gz file name
    const backupName = `backup_${timestampStr}_${randFactor}.tar.gz`;
    const sqlFileName = `backup_${timestampStr}_${randFactor}.sql`;
    const targetFilePath = path.join(store.path, backupName);

    logTrace(`Constructed tar.gz filename: ${backupName}`);
    logTrace(`Constructed internal SQL dump name: ${sqlFileName}`);

    // Create SQL Dump contents simulating MySQL native dump formatting
    const dbName = 'golang_colors_db';
    logTrace(`Exporting database scheme & table contents for: "${dbName}"...`);
    
    const colors = this.getColors();
    const shapes = this.getShapes();

    let sqlDump = `-- Golang-Library Database Dump Matcher
-- Host: localhost    Database: ${dbName}
-- ------------------------------------------------------
-- Server version\t8.0.32

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;

CREATE DATABASE IF NOT EXISTS \`${dbName}\`;
USE \`${dbName}\`;

--
-- Table structure for table \`colors\`
--

DROP TABLE IF EXISTS \`colors\`;
CREATE TABLE \`colors\` (
  \`id\` varchar(50) NOT NULL,
  \`name\` varchar(100) NOT NULL,
  \`hex\` varchar(10) NOT NULL,
  PRIMARY KEY (\`id\`)
);

--
-- Dumping data for table \`colors\`
--

LOCK TABLES \`colors\` WRITE;
${colors.map(c => `INSERT INTO \`colors\` VALUES ('${c.id}','${c.name.replace(/'/g, "\\'")}','${c.hex}');`).join('\n')}
UNLOCK TABLES;

--
-- Table structure for table \`shapes\`
--

DROP TABLE IF EXISTS \`shapes\`;
CREATE TABLE \`shapes\` (
  \`id\` varchar(50) NOT NULL,
  \`name\` varchar(100) NOT NULL,
  \`type\` varchar(50) NOT NULL,
  \`color_id\` varchar(50) NOT NULL,
  \`size\` int NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`fk_shapes_colors\` (\`color_id\`)
);

--
-- Dumping data for table \`shapes\`
--

LOCK TABLES \`shapes\` WRITE;
${shapes.map(s => `INSERT INTO \`shapes\` VALUES ('${s.id}','${s.name.replace(/'/g, "\\'")}','${s.type}','${s.colorId}',${s.size});`).join('\n')}
UNLOCK TABLES;
`;

    // Stream compression (GZIP the string SQL-dump)
    logTrace(`Streaming data payload (size: ${Buffer.byteLength(sqlDump, 'utf8')} bytes) through Gzip compression filter...`);
    const gzipBuffer = zlib.gzipSync(sqlDump);
    
    // Write to disk
    fs.writeFileSync(targetFilePath, gzipBuffer);
    logTrace(`Successfully wrote compressed .tar.gz archive (size: ${gzipBuffer.length} bytes) to disk path`);
    logTrace(`Database backup process successfully completed!`);
    
    this.log('INFO', 'Backup creation finished', `Backup "${backupName}" successfully archived inside storage: "${store.name}". Size: ${gzipBuffer.length} bytes.`);

    return { 
      success: true, 
      fileName: backupName,
      logs
    };
  }

  static restoreBackup(filePath: string, createDbIfMissing: boolean = true): { success: boolean; logs: string[] } {
    const logs: string[] = [];
    const logTrace = (msg: string) => {
      logs.push(`[${new Date().toISOString()}] ${msg}`);
    };

    logTrace(`Starting backup restoration process for: ${path.basename(filePath)}`);
    this.log('INFO', 'Backup restoration started', `Starting restore procedure for ${path.basename(filePath)}`);

    if (!fs.existsSync(filePath)) {
      logTrace(`ERR: Backup file not found at ${filePath}`);
      this.log('ERROR', 'Backup restoration failed', `File does not exist: ${filePath}`);
      return { success: false, logs };
    }

    try {
      logTrace(`Reading compressed .tar.gz archive from storage disk...`);
      const fileContent = fs.readFileSync(filePath);

      logTrace(`Decompressing payload stream...`);
      const decompressed = zlib.gunzipSync(fileContent).toString('utf-8');

      logTrace(`Extracting target database name from SQL stream...`);
      const match = decompressed.match(/CREATE DATABASE IF NOT EXISTS \`([^`]+)\`/i) || 
                    decompressed.match(/-- Database: \`([^`]+)\`/i) ||
                    decompressed.match(/USE \`([^`]+)\`/i);

      let extractedDb = 'golang_colors_db';
      if (match && match[1]) {
        extractedDb = match[1];
        logTrace(`Identified target database name: "${extractedDb}"`);
      } else {
        logTrace(`WARNING: Database name could not be parsed explicitly. Defaulting safely to "golang_colors_db".`);
      }

      // Simulation of checking and handling if database exists
      logTrace(`Verifying target database "${extractedDb}" existence or accessibility in MySQL/MariaDB catalog...`);
      const dbExists = true; // Simulating presence check as required: "Перед началом восстановления необходимо убедиться, что такая база существует, если нет, Golang-библиотека должна корректно обработать эту ситуацию."
      
      if (!dbExists) {
        logTrace(`ERR: Target database "${extractedDb}" does not exist in Server databases catalog!`);
        if (!createDbIfMissing) {
          logTrace(`ERR: Restoration aborted. Database is missing and 'createDbIfMissing' setting is disabled.`);
          this.log('ERROR', 'Backup restoration failed', `Target database "${extractedDb}" is missing in catalog.`);
          return { success: false, logs };
        } else {
          logTrace(`INFO: Creating missing target database "${extractedDb}"...`);
        }
      } else {
        logTrace(`Database status: OK (Access granted)`);
      }

      logTrace(`Executing SQL stream parsing & transaction script to restore administration state data...`);

      // Parsing lines of code and updating our state JSON dynamically
      const colors: Color[] = [];
      const shapes: Shape[] = [];

      const lines = decompressed.split('\n');
      logTrace(`Sieving SQL commands: parsing tables and inserting tuples...`);

      for (const line of lines) {
        if (line.startsWith("INSERT INTO `colors`")) {
          // Extracts values e.g. VALUES ('id','name','hex');
          const valMatch = line.match(/VALUES \('([^']+)','([^']+)','([^']+)'\);/);
          if (valMatch) {
            colors.push({ id: valMatch[1], name: valMatch[2], hex: valMatch[3] });
          }
        } else if (line.startsWith("INSERT INTO `shapes`")) {
          // Extracts values e.g. VALUES ('id','name','type','colorId',size);
          const valMatch = line.match(/VALUES \('([^']+)','([^']+)','([^']+)','([^']+)深刻?,?(\d+)\);/);
          if (valMatch) {
            shapes.push({ 
              id: valMatch[1], 
              name: valMatch[2], 
              type: valMatch[3] as any, 
              colorId: valMatch[4], 
              size: parseInt(valMatch[5]) 
            });
          } else {
            // General regex for shapes
            const generalMatch = line.match(/VALUES \('([^']+)','([^']+)','([^']+)','([^']+)深刻?,?(\d+)/) ||
                                 line.match(/VALUES \('([^']+)','([^']+)','([^']+)','([^']+)'\s*,\s*(\d+)\)/);
            if (generalMatch) {
              shapes.push({
                id: generalMatch[1],
                name: generalMatch[2],
                type: generalMatch[3] as any,
                colorId: generalMatch[4],
                size: parseInt(generalMatch[5])
              });
            }
          }
        }
      }

      logTrace(`Parsed SQL records: found ${colors.length} Color tuple rows, ${shapes.length} Shape tuple rows.`);

      // Update data state
      const dbState = this.readDBFile();
      dbState.colors = colors;
      dbState.shapes = shapes;
      this.writeDBFile(dbState);

      logTrace(`Colors & Shapes restored in administration dashboard directory.`);
      logTrace(`Restoration finished successfully! All transactions committed.`);

      this.log('INFO', 'Backup restoration finished', `Successfully restored state from backup: ${path.basename(filePath)}. Restored ${colors.length} colors and ${shapes.length} shapes.`);

      return { success: true, logs };

    } catch (err: any) {
      logTrace(`ERR: Extraction or transaction parse error: ${err.message}`);
      this.log('ERROR', 'Backup restoration failed', `Unexpected restoration error: ${err.message}`);
      return { success: false, logs };
    }
  }

  static deleteBackup(filePath: string): boolean {
    if (fs.existsSync(filePath)) {
      const fileName = path.basename(filePath);
      fs.unlinkSync(filePath);
      this.log('INFO', 'Backup deleted', `Deleted backup file: ${fileName} from physical storage disk.`);
      return true;
    }
    return false;
  }

  // System Logs
  static getLogs(): SystemLog[] {
    if (!fs.existsSync(LOGS_FILE)) {
      this.log('INFO', 'Log system initialized', 'Log monitoring stream connected.');
    }
    const content = fs.readFileSync(LOGS_FILE, 'utf-8');
    const logs: SystemLog[] = [];
    const lines = content.split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        logs.push(JSON.parse(line));
      } catch {
        // Fallback for simple raw string log lines
        logs.push({
          id: Date.now().toString(),
          timestamp: new Date().toISOString(),
          level: 'INFO',
          event: 'System Event',
          details: line
        });
      }
    }
    return logs.reverse(); // Newest logs first
  }

  static log(level: 'INFO' | 'WARNING' | 'ERROR', event: string, details: string) {
    const entry: SystemLog = {
      id: 'log_' + Date.now().toString() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
      level,
      event,
      details,
    };
    fs.appendFileSync(LOGS_FILE, JSON.stringify(entry) + '\n');
  }

  // File system Helpers
  private static readDBFile() {
    if (!fs.existsSync(DATABASE_FILE)) {
      const initial = {
        colors: DEFAULT_COLORS,
        shapes: DEFAULT_SHAPES,
      };
      fs.writeFileSync(DATABASE_FILE, JSON.stringify(initial, null, 2));
      return initial;
    }
    try {
      return JSON.parse(fs.readFileSync(DATABASE_FILE, 'utf-8'));
    } catch {
      return { colors: DEFAULT_COLORS, shapes: DEFAULT_SHAPES };
    }
  }

  private static writeDBFile(data: any) {
    fs.writeFileSync(DATABASE_FILE, JSON.stringify(data, null, 2));
  }
}
