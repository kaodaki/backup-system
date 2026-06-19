import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { DB } from './server/db';

// Load environment variables from .env if present
import dotenv from 'dotenv';
dotenv.config();

async function startServer() {
  const app = express();
  app.use(express.json());

  const PORT = 3000;

  // API Authentication Endpoint
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body;
    if (email === 'admin@admin.ru' && password === '111111') {
      res.json({ success: true, token: 'session_admin_secure_12345', email });
    } else {
      res.status(401).json({ success: false, error: 'Wrong email or password' });
    }
  });

  // Colors CRUD
  app.get('/api/colors', (req, res) => {
    res.json(DB.getColors());
  });

  app.post('/api/colors', (req, res) => {
    const { name, hex } = req.body;
    if (!name || !hex) {
      return res.status(400).json({ error: 'Name and Hex color are required' });
    }
    const color = DB.addColor({ name, hex });
    res.json(color);
  });

  app.delete('/api/colors/:id', (req, res) => {
    const success = DB.deleteColor(req.params.id);
    res.json({ success });
  });

  // Shapes CRUD
  app.get('/api/shapes', (req, res) => {
    res.json(DB.getShapes());
  });

  app.post('/api/shapes', (req, res) => {
    const { name, type, colorId, size } = req.body;
    if (!name || !type || !colorId || !size) {
      return res.status(400).json({ error: 'Name, Type, Color and Size are required' });
    }
    const shape = DB.addShape({ 
      name, 
      type, 
      colorId, 
      size: Number(size) 
    });
    res.json(shape);
  });

  app.delete('/api/shapes/:id', (req, res) => {
    const success = DB.deleteShape(req.params.id);
    res.json({ success });
  });

  // Backup Storage repositories config endpoints
  app.get('/api/storages', (req, res) => {
    res.json(DB.getStorages());
  });

  app.post('/api/storages', (req, res) => {
    const { name, path: folderPath } = req.body;
    if (!name || !folderPath) {
      return res.status(400).json({ error: 'Storage name and folder path are required' });
    }
    try {
      const storage = DB.addStorage(name, folderPath);
      res.json(storage);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/storages/:id', (req, res) => {
    try {
      const success = DB.removeStorage(req.params.id);
      res.json({ success });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Backups Actions
  app.get('/api/backups', (req, res) => {
    const { storageId } = req.query;
    const backups = DB.getBackups(storageId ? String(storageId) : undefined);
    res.json(backups);
  });

  app.post('/api/backups', (req, res) => {
    const { storageId } = req.body;
    try {
      const result = DB.createBackup(storageId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/backups/restore', (req, res) => {
    const { filePath, createDbIfMissing } = req.body;
    if (!filePath) {
      return res.status(400).json({ error: 'Backup filePath is required for restoration' });
    }
    try {
      const result = DB.restoreBackup(filePath, createDbIfMissing);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/backups', (req, res) => {
    const { filePath } = req.query;
    if (!filePath) {
      return res.status(400).json({ error: 'filePath parameter is required' });
    }
    try {
      const success = DB.deleteBackup(String(filePath));
      res.json({ success });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/logs', (req, res) => {
    res.json(DB.getLogs());
  });

  // Vite development middleware vs Static Production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Express custom server listening at http://localhost:${PORT}`);
  });
}

startServer();
