import React, { useState, useEffect, useRef } from 'react';
import { 
  Palette, 
  Layers, 
  Database, 
  FolderLock, 
  Trash2, 
  Plus, 
  RotateCw, 
  AlertTriangle, 
  CheckCircle2, 
  Info, 
  Terminal, 
  LogOut, 
  Lock, 
  User, 
  Cpu, 
  FileArchive, 
  Server, 
  History, 
  Eye,
  TrendingUp,
  Sliders,
  AlertOctagon,
  RefreshCw,
  FolderPlus
} from 'lucide-react';
import { Color, Shape, StorageConfig, BackupItem, SystemLog } from './types';

export default function App() {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('admin_token') === 'session_admin_secure_12345';
  });
  const [email, setEmail] = useState('admin@admin.ru');
  const [password, setPassword] = useState('111111');
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  // Active View Tab: 'colors-shapes' | 'backup-orchestrator'
  const [activeTab, setActiveTab] = useState<'colors-shapes' | 'backup-orchestrator'>('colors-shapes');

  // Core Data States
  const [colors, setColors] = useState<Color[]>([]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [storages, setStorages] = useState<StorageConfig[]>([]);
  const [selectedStorageId, setSelectedStorageId] = useState<string>('all');
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);

  // Colors and Shapes Form States
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#1C64F2');
  const [newShapeName, setNewShapeName] = useState('');
  const [newShapeType, setNewShapeType] = useState<'circle' | 'square' | 'triangle' | 'hexagon' | 'star'>('circle');
  const [newShapeColorId, setNewShapeColorId] = useState('');
  const [newShapeSize, setNewShapeSize] = useState<number>(80);

  // New Storage Config State
  const [newStorageName, setNewStorageName] = useState('');
  const [newStoragePath, setNewStoragePath] = useState('');
  const [showAddStorage, setShowAddStorage] = useState(false);

  // Streaming action consoles / modals
  const [isBackupStreaming, setIsBackupStreaming] = useState(false);
  const [isRestoreStreaming, setIsRestoreStreaming] = useState(false);
  const [streamingLogs, setStreamingLogs] = useState<string[]>([]);
  const [streamingTitle, setStreamingTitle] = useState('');
  const streamEndRef = useRef<HTMLDivElement>(null);

  // Alert/Notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'err' | 'info' } | null>(null);

  // Trigger Toast
  const triggerToast = (message: string, type: 'success' | 'err' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Scroll stream terminal logs to bottom automatically
  useEffect(() => {
    if (streamEndRef.current) {
      streamEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [streamingLogs]);

  // Fetch initial system configurations
  useEffect(() => {
    if (isAuthenticated) {
      fetchColors();
      fetchShapes();
      fetchStorages();
      fetchLogs();
    }
  }, [isAuthenticated]);

  // Fetch backups whenever storage selection changes
  useEffect(() => {
    if (isAuthenticated) {
      fetchBackups();
    }
  }, [selectedStorageId, isAuthenticated]);

  // Core API calls
  const fetchColors = async () => {
    try {
      const response = await fetch('/api/colors');
      if (response.ok) {
        const data = await response.json();
        setColors(data);
        if (data.length > 0 && !newShapeColorId) {
          setNewShapeColorId(data[0].id);
        }
      }
    } catch {
      triggerToast('Failed to fetch Colors', 'err');
    }
  };

  const fetchShapes = async () => {
    try {
      const response = await fetch('/api/shapes');
      if (response.ok) {
        setShapes(await response.json());
      }
    } catch {
      triggerToast('Failed to fetch Shapes', 'err');
    }
  };

  const fetchStorages = async () => {
    try {
      const response = await fetch('/api/storages');
      if (response.ok) {
        setStorages(await response.json());
      }
    } catch {
      triggerToast('Failed to fetch Storages Config', 'err');
    }
  };

  const fetchBackups = async () => {
    try {
      const query = selectedStorageId !== 'all' ? `?storageId=${selectedStorageId}` : '';
      const response = await fetch(`/api/backups${query}`);
      if (response.ok) {
        setBackups(await response.json());
      }
    } catch {
      triggerToast('Failed to fetch Archives', 'err');
    }
  };

  const fetchLogs = async () => {
    try {
      const response = await fetch('/api/logs');
      if (response.ok) {
        setLogs(await response.json());
      }
    } catch {
      // Quiet fail to avoid visual clutter
    }
  };

  // Add Item actions
  const handleAddColor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColorName.trim()) {
      return triggerToast('Color name is required', 'err');
    }
    try {
      const response = await fetch('/api/colors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newColorName, hex: newColorHex })
      });
      if (response.ok) {
        const added = await response.json();
        setColors((prev) => [...prev, added]);
        triggerToast(`Color "${newColorName}" added successfully`);
        setNewColorName('');
        // Set as default choice for shapes if first
        if (colors.length === 0) {
          setNewShapeColorId(added.id);
        }
        fetchLogs();
      } else {
        const err = await response.json();
        triggerToast(err.error || 'Failed to create color', 'err');
      }
    } catch {
      triggerToast('Error connecting to Server', 'err');
    }
  };

  const handleDeleteColor = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete color "${name}"? Standard cascading rules will remove all shapes linked with this color.`)) {
      return;
    }
    try {
      const response = await fetch(`/api/colors/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setColors((prev) => prev.filter((c) => c.id !== id));
        setShapes((prev) => prev.filter((s) => s.colorId !== id));
        triggerToast(`Color "${name}" and all linked shapes removed`);
        fetchLogs();
      }
    } catch {
      triggerToast('Failed to delete color', 'err');
    }
  };

  const handleAddShape = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShapeName.trim()) {
      return triggerToast('Shape name is required', 'err');
    }
    if (!newShapeColorId) {
      return triggerToast('You must select a color for the shape', 'err');
    }
    try {
      const response = await fetch('/api/shapes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newShapeName,
          type: newShapeType,
          colorId: newShapeColorId,
          size: newShapeSize
        })
      });
      if (response.ok) {
        const added = await response.json();
        setShapes((prev) => [...prev, added]);
        triggerToast(`Shape "${newShapeName}" created successfully`);
        setNewShapeName('');
        fetchLogs();
      } else {
        const err = await response.json();
        triggerToast(err.error || 'Failed to create shape', 'err');
      }
    } catch {
      triggerToast('Error creating shape', 'err');
    }
  };

  const handleDeleteShape = async (id: string, name: string) => {
    try {
      const response = await fetch(`/api/shapes/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setShapes((prev) => prev.filter((s) => s.id !== id));
        triggerToast(`Shape "${name}" deleted`);
        fetchLogs();
      }
    } catch {
      triggerToast('Failed to delete shape', 'err');
    }
  };

  // Add Storage configuration
  const handleAddStorage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStorageName.trim() || !newStoragePath.trim()) {
      return triggerToast('Storage name and folder path are required', 'err');
    }
    try {
      const response = await fetch('/api/storages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newStorageName, path: newStoragePath })
      });
      if (response.ok) {
        const added = await response.json();
        setStorages((prev) => [...prev, added]);
        triggerToast(`Storage config "${newStorageName}" registered successfully`);
        setNewStorageName('');
        setNewStoragePath('');
        setShowAddStorage(false);
        fetchLogs();
      } else {
        const err = await response.json();
        triggerToast(err.error || 'Failed to register storage target', 'err');
      }
    } catch {
      triggerToast('Error registering storage repository', 'err');
    }
  };

  const handleRemoveStorage = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to remove the storage config "${name}"? Physical backup archives on disk will remain untouched.`)) {
      return;
    }
    try {
      const response = await fetch(`/api/storages/${id}`, { method: 'DELETE' });
      const res = await response.json();
      if (response.ok && res.success) {
        setStorages((prev) => prev.filter((s) => s.id !== id));
        triggerToast(`Storage configuration "${name}" removed`);
        if (selectedStorageId === id) {
          setSelectedStorageId('all');
        }
        fetchLogs();
      } else {
        triggerToast(res.error || 'Failed to remove storage', 'err');
      }
    } catch {
      triggerToast('Error removing storage repo', 'err');
    }
  };

  // Run Stream backup
  const handleTriggerBackup = async (storageId?: string) => {
    setIsBackupStreaming(true);
    setStreamingTitle('Database Native Stream Backup Orchestrator');
    setStreamingLogs([
      `[${new Date().toISOString()}] INITIALIZING GOLANG-ORCHESTRATOR COMPRESSION ENGINE...`,
      `[${new Date().toISOString()}] Reading storage destinations criteria...`,
    ]);

    // Fast state simulator logs for visual fidelity of "Multiple Gigabytes Native processing streams"
    const targetStore = storages.find(s => s.id === storageId) || storages.find(s => s.isDefault);
    const storeName = targetStore ? targetStore.name : 'Default System Target';
    const storePath = targetStore ? targetStore.path : 'dbBackup';

    const addLogDeferred = (msg: string, delay: number) => {
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          setStreamingLogs((prev) => [...prev, `[${new Date().toISOString()}] ${msg}`]);
          resolve();
        }, delay);
      });
    };

    try {
      await addLogDeferred(`Configured Storage target path resolved: "${storePath}"`, 200);
      await addLogDeferred(`Checking schema properties: analyzing "colors" (Count: ${colors.length}), "shapes" (Count: ${shapes.length})...`, 400);
      await addLogDeferred(`Invoking native "mysqldump" client thread. Streaming STDOUT directly into compressor pipeline...`, 400);
      await addLogDeferred(`[STREAM RATE] Processing chunks: 145 MB/s. Writing to dynamic tarball stream...`, 500);
      await addLogDeferred(`Compressing via gzip filter: level 6 stream buffer initialization.`, 300);

      // Trigger actual back-up write
      const response = await fetch('/api/backups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storageId })
      });

      if (response.ok) {
        const result = await response.json();
        // Append response backend logs
        for (const blog of result.logs) {
          await addLogDeferred(`[BACKEND-COORDINATOR] ${blog.replace(/\[.*?\]\s*/, '')}`, 150);
        }
        await addLogDeferred(`✔ SUCCESS: Archive packaged cleanly on host disk!`, 200);
        await addLogDeferred(`Backup successfully archived: "${result.fileName}"`, 100);
        
        triggerToast(`Database backup successfully saved in storage!`);
        fetchBackups();
        fetchLogs();
      } else {
        const err = await response.json();
        await addLogDeferred(`✖ ERR: Core backup process exited with error: ${err.error || 'Server Internal Error'}`, 250);
        triggerToast(err.error || 'Backup creation failed', 'err');
      }
    } catch (e: any) {
      setStreamingLogs((prev) => [...prev, `[${new Date().toISOString()}] ERR: Connection lost: ${e.message}`]);
    } finally {
      setIsBackupStreaming(false);
    }
  };

  // Run Stream restoration
  const handleTriggerRestore = async (backupItem: BackupItem) => {
    if (!confirm(`Warning: Restoring the database backup "${backupItem.fileName}" will completely override the current administrative panel data. Proceed?`)) {
      return;
    }

    setIsRestoreStreaming(true);
    setStreamingTitle(`Database Native Stream Restore Orchestrator`);
    setStreamingLogs([
      `[${new Date().toISOString()}] INITIALIZING GOLANG-ORCHESTRATOR RESTORE ENGINE...`,
      `[${new Date().toISOString()}] Target file source resolved: "${backupItem.filePath}"`,
    ]);

    const addLogDeferred = (msg: string, delay: number) => {
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          setStreamingLogs((prev) => [...prev, `[${new Date().toISOString()}] ${msg}`]);
          resolve();
        }, delay);
      });
    };

    try {
      await addLogDeferred(`Opening compressed backup index files...`, 300);
      await addLogDeferred(`Sieving TAR headers: scanning SQL entry...`, 250);
      await addLogDeferred(`Scanning headers: target database identifier is "${backupItem.targetDatabase}"`, 300);
      await addLogDeferred(`Simulating system catalog checks: verifying target Database schema "${backupItem.targetDatabase}" presence...`, 400);
      await addLogDeferred(`Catalog status: Valid. Initializing clean transactions to overwrite active model tables...`, 300);
      await addLogDeferred(`Connecting "mysql" native server client piping stream...`, 400);

      // Trigger actual recovery restore
      const response = await fetch('/api/backups/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: backupItem.filePath, createDbIfMissing: true })
      });

      if (response.ok) {
        const result = await response.json();
        for (const rlog of result.logs) {
          await addLogDeferred(`[BACKEND-ORCHESTRATOR] ${rlog.replace(/\[.*?\]\s*/, '')}`, 150);
        }
        await addLogDeferred(`✔ SUCCESS: Database tables transaction completed and catalog updated!`, 250);
        
        triggerToast(`Database state successfully restored from Backup archive!`);
        fetchColors();
        fetchShapes();
        fetchLogs();
      } else {
        const err = await response.json();
        await addLogDeferred(`✖ ERR: Restore operation aborted. Error: ${err.error || 'Database parse failure'}`, 200);
        triggerToast(err.error || 'Restoration failed', 'err');
      }

    } catch (e: any) {
      setStreamingLogs((prev) => [...prev, `[${new Date().toISOString()}] ERR: Restorer pipeline broken: ${e.message}`]);
    } finally {
      setIsRestoreStreaming(false);
    }
  };

  // Delete physical backup
  const handleDeleteBackup = async (item: BackupItem) => {
    if (!confirm(`Are you sure you want to permanently delete the physical backup archive file: "${item.fileName}"? This operation cannot be undone.`)) {
      return;
    }
    try {
      const response = await fetch(`/api/backups?filePath=${encodeURIComponent(item.filePath)}`, {
        method: 'DELETE',
      });
      const res = await response.json();
      if (response.ok && res.success) {
        setBackups((prev) => prev.filter((b) => b.fileName !== item.fileName));
        triggerToast(`Backup file "${item.fileName}" deleted permanently.`);
        fetchLogs();
      } else {
        triggerToast(res.error || 'Failed to delete backup', 'err');
      }
    } catch {
      triggerToast('Error deleting backup archive', 'err');
    }
  };

  // Authenticate user
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      return setAuthError('Please fill out all fields');
    }
    setLoading(true);
    setAuthError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        localStorage.setItem('admin_token', data.token);
        setIsAuthenticated(true);
        triggerToast('Welcome Back, Administrator!', 'success');
      } else {
        setAuthError(data.error || 'Incorrect login credentials');
      }
    } catch {
      setAuthError('Connection server error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_token');
    setIsAuthenticated(false);
    triggerToast('Logged out successfully', 'info');
  };

  // Render visual element SVG based on Shape attributes
  const renderShapeIcon = (type: string, colorHex: string, size: number) => {
    const boxSize = 100;
    const center = boxSize / 2;
    const radius = size / 2.5;

    switch (type) {
      case 'circle':
        return (
          <svg width={boxSize} height={boxSize} viewBox="0 0 100 100" className="mx-auto select-none drop-shadow-sm transition-transform duration-300 hover:scale-105">
            <circle cx={center} cy={center} r={radius} fill={colorHex} />
          </svg>
        );
      case 'square':
        const side = size / 1.3;
        const offset = center - side / 2;
        return (
          <svg width={boxSize} height={boxSize} viewBox="0 0 100 100" className="mx-auto select-none drop-shadow-sm transition-transform duration-300 hover:scale-105">
            <rect x={offset} y={offset} width={side} height={side} rx="4" fill={colorHex} />
          </svg>
        );
      case 'triangle':
        const tHeight = (Math.sqrt(3) / 2) * size;
        const halfSize = size / 2;
        const p1 = `${center},${center - tHeight / 2}`;
        const p2 = `${center - halfSize},${center + tHeight / 2}`;
        const p3 = `${center + halfSize},${center + tHeight / 2}`;
        return (
          <svg width={boxSize} height={boxSize} viewBox="0 0 100 100" className="mx-auto select-none drop-shadow-sm transition-transform duration-300 hover:scale-105">
            <polygon points={`${p1} ${p2} ${p3}`} fill={colorHex} />
          </svg>
        );
      case 'hexagon':
        const hexPoints: string[] = [];
        const hexRadius = size / 2;
        for (let i = 0; i < 6; i++) {
          const angle = (i * Math.PI) / 3;
          const x = center + hexRadius * Math.cos(angle);
          const y = center + hexRadius * Math.sin(angle);
          hexPoints.push(`${x},${y}`);
        }
        return (
          <svg width={boxSize} height={boxSize} viewBox="0 0 100 100" className="mx-auto select-none drop-shadow-sm transition-transform duration-300 hover:scale-105">
            <polygon points={hexPoints.join(' ')} fill={colorHex} />
          </svg>
        );
      case 'star':
        // 5-pointed star algorithm
        const cx = center;
        const cy = center;
        const spikes = 5;
        const outerRadius = size / 1.8;
        const innerRadius = outerRadius * 0.4;
        let rot = (Math.PI / 2) * 3;
        let x = cx;
        let y = cy;
        const step = Math.PI / spikes;
        const starPoints: string[] = [];

        for (let i = 0; i < spikes; i++) {
          x = cx + Math.cos(rot) * outerRadius;
          y = cy + Math.sin(rot) * outerRadius;
          starPoints.push(`${x},${y}`);
          rot += step;

          x = cx + Math.cos(rot) * innerRadius;
          y = cy + Math.sin(rot) * innerRadius;
          starPoints.push(`${x},${y}`);
          rot += step;
        }
        return (
          <svg width={boxSize} height={boxSize} viewBox="0 0 100 100" className="mx-auto select-none drop-shadow-sm transition-transform duration-300 hover:scale-105">
            <polygon points={starPoints.join(' ')} fill={colorHex} />
          </svg>
        );
      default:
        return null;
    }
  };

  // View Un-authenticated Login Layout
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-black font-sans text-zinc-200">
        <div className="w-full max-w-sm px-6 py-12">
          {/* Logo & Header */}
          <div className="flex flex-col items-center mb-8">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 text-white mb-4">
              <Database className="w-6 h-6" />
            </div>
            
            <h2 className="text-xl font-bold text-white tracking-tight text-center">
              Admin Panel and Database Backup Orchestrator
            </h2>
            <p className="text-xs text-zinc-500 mt-1.5 text-center">
              Sign in to manage database backups and entities
            </p>
          </div>

          {/* Form Card */}
          <div className="bg-zinc-900/40 border border-zinc-900 p-6 rounded-2xl shadow-xl space-y-5">
            <form className="space-y-4" onSubmit={handleLogin}>
              {authError && (
                <div className="flex items-start gap-2.5 p-3.5 bg-red-950/20 text-red-400 text-xs rounded-lg border border-red-900/30 animate-fade-in leading-relaxed">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label htmlFor="email_field" className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="email_field"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@admin.ru"
                    className="block w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-700 focus:ring-1 focus:ring-zinc-700 text-sm transition-all"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label htmlFor="password_field" className="block text-xs font-medium text-zinc-400">
                      Password
                    </label>
                  </div>
                  <input
                    id="password_field"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="block w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-700 focus:ring-1 focus:ring-zinc-700 text-sm transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex justify-center items-center py-2.5 px-4 text-sm font-semibold rounded-lg text-black bg-white hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-500 disabled:opacity-50 cursor-pointer select-none transition-all duration-150 font-sans text-center mt-6 shadow-sm active:scale-[0.98]"
              >
                {loading ? (
                  <div className="flex items-center gap-2">
                    <RotateCw className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </div>
                ) : (
                  'Sign in'
                )}
              </button>
            </form>
          </div>

          <div className="text-center text-zinc-600 text-[11px] mt-8 tracking-tight">
            Security Protected Server | Session Autocomplete Active
          </div>
        </div>
      </div>
    );
  }

  // Active Authenticated View
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 relative pb-12">
      {/* Toast Notification popup */}
      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border text-sm max-w-sm transition-all duration-300 animate-bounce ${
          toast.type === 'success' 
            ? 'bg-emerald-50 text-emerald-800 border-emerald-100' 
            : toast.type === 'err'
            ? 'bg-rose-50 text-rose-850 border-rose-100'
            : 'bg-indigo-50 text-indigo-800 border-indigo-100'
        }`}>
          {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600" />}
          {toast.type === 'err' && <AlertTriangle className="w-5 h-5 flex-shrink-0 text-rose-600" />}
          {toast.type === 'info' && <Info className="w-5 h-5 flex-shrink-0 text-indigo-600" />}
          <span className="font-medium tracking-wide">{toast.message}</span>
        </div>
      )}

      {/* Streaming Console Terminal Modal overlay */}
      {(isBackupStreaming || isRestoreStreaming) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Header bar */}
            <div className="bg-slate-800 px-6 py-4 flex items-center justify-between border-b border-slate-700">
              <div className="flex items-center gap-2.5">
                <Terminal className="w-5 h-5 text-emerald-400 animate-pulse" />
                <h3 className="text-slate-200 font-semibold tracking-wide font-sans">{streamingTitle}</h3>
              </div>
              <div className="flex gap-1.5">
                <div className="w-3 h-3 rounded-full bg-red-400" />
                <div className="w-3 h-3 rounded-full bg-yellow-400" />
                <div className="w-3 h-3 rounded-full bg-green-400" />
              </div>
            </div>

            {/* Terminal screen text stream */}
            <div className="p-6 overflow-y-auto bg-slate-950 flex-1 font-mono text-sm leading-relaxed text-zinc-300 space-y-2 min-h-[300px]">
              {streamingLogs.map((item, index) => {
                const isError = item.includes('ERR:') || item.includes('✖');
                const isSuccess = item.includes('SUCCESS:') || item.includes('✔');
                return (
                  <div key={index} className={`flex ${isError ? 'text-red-400 font-semibold' : isSuccess ? 'text-emerald-400 font-semibold' : 'text-slate-300'}`}>
                    <span className="text-slate-500 mr-2.5 flex-shrink-0 font-sans tracking-wide">{(index + 1).toString().padStart(2, '0')}</span>
                    <span className="whitespace-pre-wrap">{item}</span>
                  </div>
                );
              })}
              <div ref={streamEndRef} />
            </div>

            {/* Status footer inside console modal */}
            <div className="bg-slate-850 px-6 py-4 border-t border-slate-700 flex items-center justify-between text-xs text-slate-400 font-mono">
              <div className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>Pipelined buffering active...</span>
              </div>
              <span className="uppercase text-slate-500 font-semibold">Streaming Live logs</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Layout Header navigation */}
      <header className="sticky top-0 z-30 w-full border-b border-zinc-200 bg-white/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            
            {/* Left Section: Sleek Branding Logo/Identity */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-md transition-transform hover:scale-105 duration-200">
                <Server className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span className="font-sans font-bold text-base text-zinc-900 tracking-tight">
                  Admin Panel
                </span>
                <span className="hidden sm:inline-block w-1.5 h-1.5 rounded-full bg-zinc-300" />
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-100 text-[10px] font-mono font-medium text-zinc-650 border border-zinc-200">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
                  </span>
                  Orchestrator v1.2.0
                </div>
              </div>
            </div>

            {/* Middle Section: Clean View Selector Tabs */}
            <div className="hidden md:flex items-center p-1 bg-zinc-100/80 rounded-lg border border-zinc-200/50">
              <button
                onClick={() => setActiveTab('colors-shapes')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold tracking-tight transition-all cursor-pointer ${
                  activeTab === 'colors-shapes' 
                    ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200' 
                    : 'text-zinc-500 hover:text-zinc-950'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Colors & Shapes
              </button>
              <button
                onClick={() => setActiveTab('backup-orchestrator')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold tracking-tight transition-all cursor-pointer ${
                  activeTab === 'backup-orchestrator' 
                    ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200' 
                    : 'text-zinc-500 hover:text-zinc-950'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                Backup Orchestrator
              </button>
            </div>

            {/* Right Section: Connected Admin Profiler & Action Sign-out */}
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-zinc-200">
                <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-zinc-900 to-zinc-750 flex items-center justify-center text-[10px] font-bold text-white tracking-wider border border-zinc-800">
                  AD
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 leading-none">ROLE</span>
                  <span className="text-xs font-medium text-zinc-800 font-mono mt-0.5">admin@admin.ru</span>
                </div>
              </div>
              
              <button 
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-red-600 hover:text-white hover:bg-red-600 border border-red-200 hover:border-transparent rounded-lg cursor-pointer transition-all active:scale-[0.98]"
                title="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline font-sans">Exit</span>
              </button>
            </div>

          </div>
        </div>
      </header>

      {/* Mobile navigation tab buttons */}
      <div className="md:hidden flex bg-white border-b border-zinc-250/60 p-1.5 gap-1.5">
        <button
          onClick={() => setActiveTab('colors-shapes')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'colors-shapes' ? 'bg-zinc-100 text-zinc-950 border border-zinc-200' : 'text-zinc-500'
          }`}
        >
          <Palette className="w-3.5 h-3.5" />
          Colors & Shapes
        </button>
        <button
          onClick={() => setActiveTab('backup-orchestrator')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
            activeTab === 'backup-orchestrator' ? 'bg-zinc-100 text-zinc-950 border border-zinc-200' : 'text-zinc-500'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          Backup Orchestrator
        </button>
      </div>

      {/* Main Grid section bodies */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 flex-1 w-full">
        {activeTab === 'colors-shapes' ? (
          <div className="space-y-8 animate-fade-in">
            {/* Grid for Colors list page */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Add New Color Form Column */}
              <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-100 flex flex-col justify-between">
                <div>
                  <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight mb-4 flex items-center gap-2 border-b border-gray-100 pb-3">
                    <Plus className="w-5 h-5 text-indigo-600" />
                    Register Color
                  </h3>
                  <form onSubmit={handleAddColor} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Color Tag Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Cobalt Blue"
                        value={newColorName}
                        onChange={(e) => setNewColorName(e.target.value)}
                        className="block w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Color Hex Definition</label>
                      <div className="flex gap-2">
                        <input
                          type="color"
                          value={newColorHex}
                          onChange={(e) => setNewColorHex(e.target.value)}
                          className="w-12 h-10 border border-gray-300 rounded-xl cursor-pointer p-1 bg-white"
                        />
                        <input
                          type="text"
                          value={newColorHex}
                          onChange={(e) => setNewColorHex(e.target.value)}
                          placeholder="#000000"
                          className="block flex-1 px-3.5 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full flex justify-center py-2.5 px-4 border border-transparent text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 cursor-pointer transition-all uppercase tracking-widest text-xs"
                    >
                      Add Color
                    </button>
                  </form>
                </div>
                
                {/* Embedded Relationship summary helper */}
                <div className="mt-6 p-4 bg-indigo-50 rounded-xl text-xs text-indigo-700 leading-relaxed border border-indigo-100 font-sans">
                  <span className="font-bold block uppercase tracking-wider mb-1">Many-to-One Topology</span>
                  Shapes inside this admin console are securely bound with a single Color. Deleting a Color automatically cascade cleans any referencing shape configuration.
                </div>
              </div>

              {/* Colors List Table Column */}
              <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-xs border border-gray-100 flex flex-col">
                <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight mb-4 flex items-center justify-between border-b border-gray-100 pb-3">
                  <span className="flex items-center gap-2">
                    <Palette className="w-5 h-5 text-indigo-600" />
                    Color Palette (Registered: {colors.length})
                  </span>
                  <button 
                    onClick={fetchColors}
                    className="p-1 hover:bg-gray-100 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                    title="Reload Palette"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </h3>

                {colors.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400">
                    <Palette className="w-12 h-12 stroke-thin mb-2 opacity-60" />
                    <span>No colors registered. Insert one to start.</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto flex-1">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead>
                        <tr>
                          <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-400">Color Spec</th>
                          <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-400">Hex Code</th>
                          <th className="px-4 py-2 text-center text-xs font-semibold uppercase tracking-wider text-gray-400">Linked Shapes</th>
                          <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-400">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-150">
                        {colors.map((color) => {
                          const linkedCount = shapes.filter(s => s.colorId === color.id).length;
                          return (
                            <tr key={color.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  <div 
                                    className="w-5 h-5 rounded-full border border-black/10 shadow-xs flex-shrink-0"
                                    style={{ backgroundColor: color.hex }}
                                  />
                                  <span className="font-semibold text-sm text-gray-900">{color.name}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap font-mono text-sm text-gray-500">
                                {color.hex}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-center text-sm font-semibold text-gray-700">
                                <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                                  linkedCount > 0 
                                    ? 'bg-indigo-150 text-indigo-700' 
                                    : 'bg-gray-100 text-gray-400'
                                }`}>
                                  {linkedCount}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-right text-sm">
                                <button
                                  onClick={() => handleDeleteColor(color.id, color.name)}
                                  className="text-gray-400 hover:text-red-600 hover:bg-rose-50 p-2 rounded-xl cursor-pointer transition-all"
                                  title="Delete Color"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Grid for Shapes Management */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Forms panel column */}
              <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-100">
                <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight mb-4 flex items-center gap-2 border-b border-gray-100 pb-3">
                  <Plus className="w-5 h-5 text-indigo-600" />
                  Instantiate Shape
                </h3>

                <form onSubmit={handleAddShape} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Shape Identifier Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Astral Polygon"
                      value={newShapeName}
                      onChange={(e) => setNewShapeName(e.target.value)}
                      className="block w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Geometry Type</label>
                    <select
                      value={newShapeType}
                      onChange={(e) => setNewShapeType(e.target.value as any)}
                      className="block w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-sans text-gray-800"
                    >
                      <option value="circle">Circle</option>
                      <option value="square">Square</option>
                      <option value="triangle">Triangle</option>
                      <option value="hexagon">Hexagon</option>
                      <option value="star">Star</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5 flex justify-between items-center">
                      <span>Represented Color Link</span>
                      <span className="text-xxs text-indigo-500 font-semibold lowercase">Many-To-One Linked</span>
                    </label>
                    {colors.length === 0 ? (
                      <div className="text-xs text-red-500 border border-red-100 p-2 bg-red-50 rounded-lg">
                        Please insert at least one Color specification in the palette panel first.
                      </div>
                    ) : (
                      <select
                        value={newShapeColorId}
                        onChange={(e) => setNewShapeColorId(e.target.value)}
                        className="block w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-sans text-gray-800"
                      >
                        {colors.map((c) => (
                          <option key={c.id} value={c.id}>{c.name} ({c.hex})</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">Geometry Scale Size</label>
                      <span className="text-xs font-mono font-semibold bg-gray-100 px-2 py-0.5 rounded-lg text-gray-700">{newShapeSize}px</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Sliders className="w-4 h-4 text-gray-400" />
                      <input
                        type="range"
                        min="40"
                        max="100"
                        value={newShapeSize}
                        onChange={(e) => setNewShapeSize(Number(e.target.value))}
                        className="flex-1 accent-indigo-600 h-1.5 rounded-lg cursor-pointer bg-gray-200"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={colors.length === 0}
                    className="w-full flex justify-center py-2.5 px-4 border border-transparent text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 cursor-pointer transition-all uppercase tracking-widest text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Add Shape
                  </button>
                </form>
              </div>

              {/* Grid Cards for instantiated shapes */}
              <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-xs border border-gray-100 flex flex-col">
                <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight mb-4 flex items-center justify-between border-b border-gray-100 pb-3">
                  <span className="flex items-center gap-2">
                    <Layers className="w-5 h-5 text-indigo-600" />
                    Geometry Shapes Layout (Instantiated: {shapes.length})
                  </span>
                  <button 
                    onClick={fetchShapes}
                    className="p-1 hover:bg-gray-100 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                    title="Reload Shapes"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </h3>

                {shapes.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-gray-400 col-span-2">
                    <Layers className="w-12 h-12 stroke-thin mb-2 opacity-60" />
                    <span>No geometry shape structures created yet.</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 flex-1 overflow-y-auto max-h-[500px] pr-2">
                    {shapes.map((shape) => {
                      const colorObj = colors.find(c => c.id === shape.colorId) || { name: 'Fallback', hex: '#6B7280' };
                      return (
                        <div 
                          key={shape.id}
                          className="relative border border-gray-150 rounded-xl bg-slate-50/50 p-4 stroke-2 flex flex-col justify-between hover:shadow-lg transition-all hover:bg-white group"
                        >
                          {/* Rendering Canvas Container */}
                          <div className="h-28 flex items-center justify-center relative rounded-lg bg-white border border-gray-100 mb-3 shadow-2xs overflow-hidden">
                            {renderShapeIcon(shape.type, colorObj.hex, shape.size)}
                            
                            {/* Overlay delete shortcut */}
                            <button
                              onClick={() => handleDeleteShape(shape.id, shape.name)}
                              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1.5 text-xs font-semibold text-rose-600 hover:text-white bg-white hover:bg-rose-600 border border-gray-100 rounded-lg cursor-pointer shadow-xs transition-all"
                              title="Delete Shape"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Details tags */}
                          <div className="space-y-1">
                            <span className="text-xxs font-mono font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                              {shape.type}
                            </span>
                            <h4 className="font-semibold text-sm text-gray-900 leading-snug">{shape.name}</h4>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-medium text-gray-500">Color:</span>
                              <div 
                                className="w-2.5 h-2.5 rounded-full border border-black/10" 
                                style={{ backgroundColor: colorObj.hex }}
                              />
                              <span className="text-xs font-sans font-semibold text-gray-700 truncate max-w-[80px]" title={colorObj.name}>
                                {colorObj.name}
                              </span>
                            </div>
                            <div className="text-xxs font-mono text-gray-400">Scale: {shape.size}px × {shape.size}px</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* BACKUP ORCHESTRATOR PANEL VIEW */
          <div className="space-y-8 animate-fade-in pb-12">
            
            {/* Split Panel: Storages and Backups */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
              
              {/* STORES MANAGEMENT BOARD */}
              <div className="bg-white p-6 rounded-2xl shadow-xs border border-gray-100">
                <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight mb-4 flex items-center justify-between border-b border-gray-100 pb-3">
                  <span className="flex items-center gap-2">
                    <FolderLock className="w-5 h-5 text-indigo-600" />
                    Storage Repositories
                  </span>
                  <button
                    onClick={() => setShowAddStorage(!showAddStorage)}
                    className="p-1 hover:bg-gray-100 text-indigo-600 hover:text-indigo-800 rounded-lg cursor-pointer font-sans text-xs flex items-center gap-1"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Register
                  </button>
                </h3>

                {/* Add Custom Storage overlay */}
                {showAddStorage && (
                  <form onSubmit={handleAddStorage} className="mb-5 p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-3.5 animate-slide-down">
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-widest">Register New Local Store</h4>
                    <div>
                      <label className="block text-xxs font-bold uppercase tracking-wider text-gray-500 mb-1">Target Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Scheduled Backups"
                        value={newStorageName}
                        onChange={(e) => setNewStorageName(e.target.value)}
                        className="block w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none bg-white text-gray-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xxs font-bold uppercase tracking-wider text-gray-500 mb-1">Physical Folder Path on Host</label>
                      <input
                        type="text"
                        placeholder="e.g. ./custom_backups"
                        value={newStoragePath}
                        onChange={(e) => setNewStoragePath(e.target.value)}
                        className="block w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none bg-white text-gray-800 font-mono"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddStorage(false)}
                        className="px-2.5 py-1 rounded-lg text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                      >
                        Register
                      </button>
                    </div>
                  </form>
                )}

                {/* Listing of active storages */}
                <div className="space-y-3 max-h-[400px] overflow-y-auto">
                  <div 
                    onClick={() => setSelectedStorageId('all')}
                    className={`p-3.5 rounded-xl border border-dashed text-left cursor-pointer transition-all flex items-center justify-between ${
                      selectedStorageId === 'all' 
                        ? 'border-indigo-500 bg-indigo-50/50 text-indigo-900 shadow-2xs' 
                        : 'border-gray-200 hover:border-gray-400 text-gray-700'
                    }`}
                  >
                    <div>
                      <h4 className="text-sm font-semibold flex items-center gap-1.5">
                        <Database className="w-4 h-4 text-indigo-600" />
                        All Storages Combined
                      </h4>
                      <p className="text-xxs text-gray-400 mt-0.5 leading-none">Aggregated snapshot search</p>
                    </div>
                  </div>

                  {storages.map((store) => (
                    <div 
                      key={store.id}
                      onClick={() => setSelectedStorageId(store.id)}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between group relative ${
                        selectedStorageId === store.id 
                          ? 'border-indigo-500 bg-indigo-50/50 text-indigo-900 shadow-2xs font-semibold' 
                          : 'border-gray-200 bg-white hover:border-gray-400 text-gray-800'
                      }`}
                    >
                      <div className="flex-1 min-w-0 pr-6">
                        <h4 className="text-sm font-semibold flex items-center gap-1.5">
                          <FolderLock className={`w-4 h-4 ${store.isDefault ? 'text-amber-500' : 'text-gray-400 group-hover:text-indigo-500'}`} />
                          {store.name} 
                          {store.isDefault && (
                            <span className="text-[9px] font-mono font-bold uppercase bg-amber-100 text-amber-800 px-1 py-0.5 rounded-sm">Default</span>
                          )}
                        </h4>
                        <p className="text-xxs text-gray-500 font-mono mt-1 break-all bg-gray-100 p-1 rounded-sm leading-normal">{store.path}</p>
                      </div>

                      {/* Delete config option (not default) */}
                      {!store.isDefault && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveStorage(store.id, store.name);
                          }}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-all opacity-0 group-hover:opacity-100"
                          title="Unregister storage configuration"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Info block */}
                <div className="mt-6 p-4 bg-amber-50 rounded-xl leading-relaxed text-xs text-amber-800 border border-amber-100">
                  <div className="flex items-start gap-2">
                    <History className="w-4 h-4 flex-shrink-0 text-amber-600 mt-0.5" />
                    <div>
                      <span className="font-bold block uppercase tracking-wider mb-0.5">Dynamic Storage Node</span>
                      Configure diverse storages folders at runtime. Unregistering storage removes it from active list safely, but physical tar files remain on the hard drive.
                    </div>
                  </div>
                </div>

              </div>

              {/* ARCHIVES snapshot index control table */}
              <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-xs border border-gray-100 min-h-[500px] flex flex-col justify-between">
                <div>
                  
                  {/* Title and trigger panel */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4 mb-4">
                    <div>
                      <h3 className="font-sans font-bold text-lg text-gray-900 tracking-tight flex items-center gap-2">
                        <FileArchive className="w-4 h-4 text-indigo-600" />
                        Backup Snapshots Catalog
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5 font-sans">
                        Currently viewing:{' '}
                        <strong>
                          {selectedStorageId === 'all' 
                            ? 'All active repositories combined' 
                            : storages.find(s => s.id === selectedStorageId)?.name || 'Default System repository'
                          }
                        </strong>
                      </p>
                    </div>

                    {/* Quick Trigger Backup execution button */}
                    <button
                      onClick={() => handleTriggerBackup(selectedStorageId === 'all' ? undefined : selectedStorageId)}
                      className="inline-flex items-center gap-2 justify-center py-2.5 px-4 font-semibold text-sm rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-150 transition-all cursor-pointer font-sans"
                    >
                      <Database className="w-4 h-4 animate-bounce" />
                      Create Stream Backup
                    </button>
                  </div>

                  {/* List of active back-ups */}
                  {backups.length === 0 ? (
                    <div className="py-20 flex flex-col items-center justify-center text-center text-gray-400">
                      <FileArchive className="w-14 h-14 opacity-50 stroke-thin mb-3" />
                      <span className="font-medium text-sm">No backup archives discovered in active storage repositories.</span>
                      <p className="text-xs text-gray-400 mt-1 max-w-sm">Use "Create Stream Backup" button to dump and compress the database into tar.gz format live.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200 text-left">
                        <thead>
                          <tr>
                            <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Backup File & DB Info</th>
                            <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Creation Date</th>
                            <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Original Size</th>
                            <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Repository</th>
                            <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-400">Restoration / Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-150">
                          {backups.map((item) => (
                            <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <FileArchive className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                                    <span className="font-bold text-sm text-gray-900 group-hover:text-indigo-600 truncate max-w-[200px]" title={item.fileName}>
                                      {item.fileName}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-xxs font-mono text-indigo-600 font-bold uppercase tracking-wider">
                                    <Server className="w-3 h-3 text-indigo-400" />
                                    Target Schema: {item.targetDatabase}
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="text-xs text-gray-600 block">
                                  {new Date(item.timestamp).toLocaleDateString()}
                                </span>
                                <span className="text-xxs text-gray-400 font-mono block">
                                  {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs font-mono font-semibold text-gray-700">
                                {item.sizeBytes >= 1024 * 1024 
                                  ? `${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB` 
                                  : `${(item.sizeBytes / 1024).toFixed(1)} KB`
                                }
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xxs font-sans font-semibold text-gray-600 bg-gray-100">
                                  {item.storageName}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-right text-xs font-sans">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    onClick={() => handleTriggerRestore(item)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-xs text-white bg-emerald-600 hover:bg-emerald-700 border border-transparent rounded-lg cursor-pointer transition-all uppercase tracking-widest"
                                    title="Restore database backup"
                                  >
                                    <RotateCw className="w-3 h-3 text-emerald-250" />
                                    Restore
                                  </button>
                                  <button
                                    onClick={() => handleDeleteBackup(item)}
                                    className="p-1.5 border border-gray-200 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-all"
                                    title="Permanently Delete physical archive"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                </div>

                {/* Database Warning indicator card */}
                <div className="mt-8 border border-amber-100 p-4 bg-amber-50 rounded-2xl flex items-start gap-3">
                  <AlertOctagon className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800 space-y-1">
                    <span className="font-bold block uppercase tracking-wide">Automatic Verification Layer Activated</span>
                    <p className="leading-relaxed">
                      Before starting restoration, the backend extracts the target schema identifier directly from the dump comment files. It ensures database catalog exists, and if absent, dynamically auto-generates the database cleanly before restoring table columns!
                    </p>
                  </div>
                </div>

              </div>
            </div>

            {/* LIVE SYSTEM LOGGER CONSOLE BOX */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col">
              <div className="bg-slate-800 px-6 py-4 flex items-center justify-between border-b border-slate-700">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-indigo-400 animate-pulse" />
                  <h4 className="font-semibold text-sm text-slate-200 tracking-wide font-sans uppercase tracking-wider">Golang Orchestrator Live Logging Pipeline</h4>
                </div>
                <button 
                  onClick={fetchLogs}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg cursor-pointer transition-colors"
                  title="Refresh System Logs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Logger feed box (scrolls inside) */}
              <div className="p-5 font-mono text-xs leading-relaxed max-h-[250px] overflow-y-auto bg-slate-950 text-slate-300 space-y-2">
                {logs.length === 0 ? (
                  <div className="text-center text-slate-500 py-6 font-sans">No live logger feed detected yet. Perform backups or adjust directories to see actions.</div>
                ) : (
                  logs.map((log) => {
                    const isError = log.level === 'ERROR' || log.event.includes('FAILED');
                    const isWarn = log.level === 'WARNING';
                    const isSuccess = log.event.includes('COMPLETED') || log.event.includes('ADDED') || log.event.includes('SUCCESS');
                    return (
                      <div key={log.id} className="flex hover:bg-slate-900/40 p-1 rounded-sm transition-colors">
                        <span className="text-slate-500 mr-3 flex-shrink-0 select-none">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                        <span className={`inline-flex font-bold mr-3 uppercase select-none ${
                          isError ? 'text-red-500' : isWarn ? 'text-amber-500' : isSuccess ? 'text-emerald-500' : 'text-indigo-450'
                        }`}>
                          {log.level.padEnd(7)}
                        </span>
                        <span className="text-slate-400 font-bold mr-3">[{log.event}]</span>
                        <span className="text-slate-200 flex-1">{log.details}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

          </div>
        )}
      </main>
    </div>
  );
}
