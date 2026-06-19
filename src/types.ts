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
  size: number;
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
