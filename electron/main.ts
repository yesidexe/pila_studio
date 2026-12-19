import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMessagesForRequest,
  computeCacheKey,
  DEFAULT_LLM_SETTINGS,
  EffortMode,
  formatApiHttpError,
  LLMSettings,
  LLMUsage,
  MemoryLLMCache,
  normalizeLoadedSettings,
  parseOpenAiSseDataLine,
  resolveModelAndParams
} from './llmCore';

let mainWindow: BrowserWindow | null = null;
// API keys and session cache live in process memory for privacy by default.
let sessionSettings: LLMSettings = { ...DEFAULT_LLM_SETTINGS };
const cache = new MemoryLLMCache();
const activeStreams = new Map<string, AbortController>();

function extractJffArg(argv: string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (!arg.startsWith('-') && arg.toLowerCase().endsWith('.jff') && fs.existsSync(arg)) {
      return arg;
    }
  }
  return null;
}

let pendingStartupFilePath: string | null = extractJffArg(process.argv);

function readJffPayload(filePath: string): {
  filePath: string;
  fileName: string;
  content: string;
} {
  return {
    filePath,
    fileName: path.basename(filePath),
    content: fs.readFileSync(filePath, 'utf8')
  };
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../build/icon.png');
  const work = screen.getPrimaryDisplay().workAreaSize;
  const minW = Math.min(860, work.width - 24);
  const minH = Math.min(580, work.height - 24);
  const targetW = Math.min(1240, Math.max(minW, work.width - 48));
  const targetH = Math.min(800, Math.max(minH, work.height - 48));

  mainWindow = new BrowserWindow({
    width: targetW,
    height: targetH,
    minWidth: minW,
    minHeight: minH,
    title: 'Pila Studio',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  Menu.setApplicationMenu(null);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', (_, argv) => {
    const jff = extractJffArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (jff) {
        mainWindow.webContents.send('file:opened-external', readJffPayload(jff));
      }
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('window-all-closed', () => {
  sessionSettings = { ...DEFAULT_LLM_SETTINGS };
  cache.clear();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('window:set-title', (_, title: string) => {
  mainWindow?.setTitle(title);
});

ipcMain.handle('window:set-mode', () => {
  // Pila Studio opens directly in full workspace mode; kept as a safe no-op for IPC compatibility.
});

ipcMain.handle('window:quit', () => {
  app.quit();
});

ipcMain.handle('file:get-startup', () => {
  if (!pendingStartupFilePath || !fs.existsSync(pendingStartupFilePath)) {
    return null;
  }
  const payload = readJffPayload(pendingStartupFilePath);
  pendingStartupFilePath = null;
  return payload;
});

ipcMain.handle('file:open-jff', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Abrir autómata (.jff)',
    filters: [
      { name: 'Archivos de autómata (*.jff)', extensions: ['jff'] },
      { name: 'XML / Todos los archivos', extensions: ['xml', '*'] }
    ],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf8');
  return {
    canceled: false,
    filePath,
    fileName: path.basename(filePath),
    content
  };
});

ipcMain.handle('file:open-inputs-txt', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Cargar cadenas de prueba (.txt)',
    filters: [{ name: 'Archivos de texto (*.txt)', extensions: ['txt', '*'] }],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const raw = fs.readFileSync(result.filePaths[0], 'utf8');
  const lines = raw.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return { canceled: false, lines };
});

ipcMain.handle(
  'file:save-jff',
  async (_, args: { filePath?: string | null; defaultName?: string; content: string }) => {
    if (!mainWindow) return { canceled: true };
    let targetPath = args.filePath;

    if (!targetPath) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Guardar autómata (.jff)',
        defaultPath: args.defaultName || 'automaton.jff',
        filters: [{ name: 'Archivos de autómata (*.jff)', extensions: ['jff'] }]
      });
      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }
      targetPath = result.filePath.endsWith('.jff') ? result.filePath : `${result.filePath}.jff`;
    }

    fs.writeFileSync(targetPath, args.content, 'utf8');
    return {
      canceled: false,
      filePath: targetPath,
      fileName: path.basename(targetPath)
    };
  }
);

ipcMain.handle(
  'file:save-image',
  async (_, args: { defaultName: string; dataUrl: string; isSvg?: boolean }) => {
    if (!mainWindow) return { canceled: true };
    const ext = args.isSvg ? 'svg' : 'png';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar imagen del autómata',
      defaultPath: args.defaultName || `pda.${ext}`,
      filters: args.isSvg
        ? [{ name: 'Imagen vectorial SVG (*.svg)', extensions: ['svg'] }]
        : [{ name: 'Imagen PNG (*.png)', extensions: ['png'] }]
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    if (args.isSvg) {
      fs.writeFileSync(result.filePath, args.dataUrl, 'utf8');
    } else {
      const base64 = args.dataUrl.replace(/^data:image\/\w+;base64,/, '');
      fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
    }
    return { canceled: false, filePath: result.filePath };
  }
);

ipcMain.handle('llm:get-settings', () => sessionSettings);
ipcMain.handle('llm:save-settings', (_, next: LLMSettings) => {
  sessionSettings = normalizeLoadedSettings(next);
  return sessionSettings;
});
ipcMain.handle('llm:get-cache-stats', () => cache.getStats());
ipcMain.handle('llm:clear-cache', () => cache.clear());

ipcMain.handle('llm:abort', (_, requestId: string) => {
  const ctrl = activeStreams.get(requestId);
  if (ctrl) {
    ctrl.abort();
    activeStreams.delete(requestId);
  }
});

interface ChatStreamPayload {
  requestId: string;
  userPrompt: string;
  currentPdaDsl: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  mode?: EffortMode;
  channel?: 'pda' | 'general';
  bypassCache?: boolean;
}

async function fetchWithTransientRetry(
  endpoint: string,
  init: RequestInit,
  signal: AbortSignal
): Promise<Response> {
  const res = await fetch(endpoint, { ...init, signal });
  if ([429, 502, 503, 504].includes(res.status) && !signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    if (signal.aborted) return res;
    return fetch(endpoint, { ...init, signal });
  }
  return res;
}

ipcMain.handle('llm:chat-stream', async (event, payload: ChatStreamPayload) => {
  const settings = sessionSettings;
  const channel = payload.channel ?? 'pda';
  const activeMode = payload.mode ?? settings.effort;
  const { model, maxTokens, temperature, reasoningEffort, thinking, modeHint } =
    resolveModelAndParams(settings, activeMode);

  const cacheKey = computeCacheKey({
    baseUrl: settings.baseUrl,
    model,
    mode: activeMode,
    channel,
    currentPdaDsl: payload.currentPdaDsl,
    userPrompt: payload.userPrompt,
    history: payload.history
  });

  if (settings.cacheEnabled && !payload.bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      cache.recordLocalHit(cached);
      if (cached.reasoning) {
        event.sender.send('llm:chunk', {
          requestId: payload.requestId,
          reasoningDelta: cached.reasoning
        });
      }
      event.sender.send('llm:chunk', {
        requestId: payload.requestId,
        contentDelta: cached.content
      });
      const usage: LLMUsage = {
        promptTokens: 0,
        completionTokens: 0,
        cacheHitTokens: cached.savedPromptTokens + cached.savedCompletionTokens,
        cacheMissTokens: 0,
        localCacheHit: true,
        model,
        mode: activeMode
      };
      event.sender.send('llm:done', {
        requestId: payload.requestId,
        usage,
        stats: cache.getStats()
      });
      return { ok: true, usage };
    }
  }

  const baseUrl = settings.baseUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/+$/, '');
  const isLocalOllama = /localhost|127\.0\.0\.1/i.test(baseUrl);
  if (!settings.apiKey.trim() && !isLocalOllama) {
    const errMsg = 'Configura tu API Key en el botón de ajustes (⚙) para usar el asistente.';
    event.sender.send('llm:error', { requestId: payload.requestId, error: errMsg });
    return { ok: false, error: errMsg };
  }

  const messages = buildMessagesForRequest({
    history: payload.history,
    userPrompt: payload.userPrompt,
    currentPdaDsl: payload.currentPdaDsl,
    modeHint,
    channel
  });

  const body: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    max_tokens: maxTokens,
    stream_options: { include_usage: true }
  };
  if (temperature !== undefined) body.temperature = temperature;
  if (reasoningEffort) body.reasoning_effort = reasoningEffort;
  if (thinking) body.thinking = thinking;

  const controller = new AbortController();
  activeStreams.set(payload.requestId, controller);

  let fullContent = '';
  let fullReasoning = '';
  let finishReason: string | undefined;
  let usageInfo: LLMUsage = {
    promptTokens: 0,
    completionTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    localCacheHit: false,
    model,
    mode: activeMode
  };

  const processSseLine = (rawLine: string) => {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine.startsWith('data:')) return;
    const parsed = parseOpenAiSseDataLine(trimmedLine.slice(5));
    if (!parsed) return;

    if (parsed.errorMessage) {
      throw new Error(`Error del proveedor LLM: ${parsed.errorMessage}`);
    }
    if (parsed.finishReason) {
      finishReason = parsed.finishReason;
    }
    if (parsed.reasoningDelta) {
      fullReasoning += parsed.reasoningDelta;
      event.sender.send('llm:chunk', {
        requestId: payload.requestId,
        reasoningDelta: parsed.reasoningDelta
      });
    }
    if (parsed.contentDelta) {
      fullContent += parsed.contentDelta;
      event.sender.send('llm:chunk', {
        requestId: payload.requestId,
        contentDelta: parsed.contentDelta
      });
    }
    if (parsed.usage) {
      usageInfo = {
        ...usageInfo,
        promptTokens: parsed.usage.promptTokens,
        completionTokens: parsed.usage.completionTokens,
        cacheHitTokens: parsed.usage.cacheHitTokens,
        cacheMissTokens: parsed.usage.cacheMissTokens
      };
    }
  };

  try {
    const endpoint = `${baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (settings.apiKey.trim()) {
      headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
    }

    const res = await fetchWithTransientRetry(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
      },
      controller.signal
    );

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(formatApiHttpError(res.status, errorText));
    }

    if (!res.body) {
      throw new Error('La API devolvió un stream vacío.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processSseLine(line);
      }
    }

    if (buffer.trim()) {
      processSseLine(buffer);
    }

    if (!fullContent.trim()) {
      const reasonHint =
        finishReason === 'length'
          ? 'El pensamiento interno consumió el límite de tokens antes de redactar la respuesta. Prueba con esfuerzo Low u Off.'
          : 'El servidor cerró la conexión sin enviar texto de respuesta. Intenta nuevamente.';
      throw new Error(reasonHint);
    }

    if (settings.cacheEnabled && fullContent.trim() && finishReason !== 'length') {
      cache.set(
        cacheKey,
        {
          content: fullContent,
          reasoning: fullReasoning || undefined,
          savedPromptTokens: usageInfo.promptTokens,
          savedCompletionTokens: usageInfo.completionTokens,
          createdAt: Date.now()
        },
        usageInfo
      );
    } else {
      cache.recordServerUsageOnly(usageInfo);
    }

    event.sender.send('llm:done', {
      requestId: payload.requestId,
      usage: usageInfo,
      stats: cache.getStats()
    });
    return { ok: true, usage: usageInfo };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? 'Generación cancelada por el usuario.'
      : err instanceof Error
        ? err.message
        : 'Error inesperado al conectar con el modelo.';
    event.sender.send('llm:error', {
      requestId: payload.requestId,
      error: message,
      aborted: isAbort
    });
    return { ok: false, error: message };
  } finally {
    activeStreams.delete(payload.requestId);
  }
});
