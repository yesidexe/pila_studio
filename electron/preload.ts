import { contextBridge, ipcRenderer } from 'electron';
import type { CacheStats, EffortMode, LLMSettings, LLMUsage } from './llmCore';

export interface ExternalJffPayload {
  filePath: string;
  fileName: string;
  content: string;
}

export interface ElectronAPI {
  setWindowTitle: (title: string) => Promise<void>;
  setWindowMode: (mode: 'launcher' | 'editor') => Promise<void>;
  quitApp: () => Promise<void>;
  getStartupFile: () => Promise<ExternalJffPayload | null>;
  onExternalFileOpen: (cb: (payload: ExternalJffPayload) => void) => () => void;
  openJffFile: () => Promise<{
    canceled: boolean;
    filePath?: string;
    fileName?: string;
    content?: string;
  }>;
  openInputsTxtFile: () => Promise<{ canceled: boolean; lines?: string[] }>;
  saveJffFile: (args: {
    filePath?: string | null;
    defaultName?: string;
    content: string;
  }) => Promise<{ canceled: boolean; filePath?: string; fileName?: string }>;
  saveImageFile: (args: {
    defaultName: string;
    dataUrl: string;
    isSvg?: boolean;
  }) => Promise<{ canceled: boolean; filePath?: string }>;
  getLLMSettings: () => Promise<LLMSettings>;
  saveLLMSettings: (settings: LLMSettings) => Promise<LLMSettings>;
  getCacheStats: () => Promise<CacheStats>;
  clearCache: () => Promise<CacheStats>;
  abortLLM: (requestId: string) => Promise<void>;
  streamLLMChat: (payload: {
    requestId: string;
    userPrompt: string;
    currentPdaDsl: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    mode?: EffortMode;
    channel?: 'pda' | 'general';
    bypassCache?: boolean;
  }) => Promise<{ ok: boolean; usage?: LLMUsage; error?: string }>;
  onLLMChunk: (
    cb: (data: { requestId: string; contentDelta?: string; reasoningDelta?: string }) => void
  ) => () => void;
  onLLMDone: (
    cb: (data: { requestId: string; usage: LLMUsage; stats: CacheStats }) => void
  ) => () => void;
  onLLMError: (
    cb: (data: { requestId: string; error: string; aborted?: boolean }) => void
  ) => () => void;
}

const api: ElectronAPI = {
  setWindowTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  setWindowMode: (mode) => ipcRenderer.invoke('window:set-mode', mode),
  quitApp: () => ipcRenderer.invoke('window:quit'),
  getStartupFile: () => ipcRenderer.invoke('file:get-startup'),
  onExternalFileOpen: (cb) => {
    const handler = (_: Electron.IpcRendererEvent, payload: ExternalJffPayload) => cb(payload);
    ipcRenderer.on('file:opened-external', handler);
    return () => ipcRenderer.removeListener('file:opened-external', handler);
  },
  openJffFile: () => ipcRenderer.invoke('file:open-jff'),
  openInputsTxtFile: () => ipcRenderer.invoke('file:open-inputs-txt'),
  saveJffFile: (args) => ipcRenderer.invoke('file:save-jff', args),
  saveImageFile: (args) => ipcRenderer.invoke('file:save-image', args),
  getLLMSettings: () => ipcRenderer.invoke('llm:get-settings'),
  saveLLMSettings: (settings) => ipcRenderer.invoke('llm:save-settings', settings),
  getCacheStats: () => ipcRenderer.invoke('llm:get-cache-stats'),
  clearCache: () => ipcRenderer.invoke('llm:clear-cache'),
  abortLLM: (requestId) => ipcRenderer.invoke('llm:abort', requestId),
  streamLLMChat: (payload) => ipcRenderer.invoke('llm:chat-stream', payload),
  onLLMChunk: (cb) => {
    const handler = (
      _: Electron.IpcRendererEvent,
      data: { requestId: string; contentDelta?: string; reasoningDelta?: string }
    ) => cb(data);
    ipcRenderer.on('llm:chunk', handler);
    return () => ipcRenderer.removeListener('llm:chunk', handler);
  },
  onLLMDone: (cb) => {
    const handler = (
      _: Electron.IpcRendererEvent,
      data: { requestId: string; usage: LLMUsage; stats: CacheStats }
    ) => cb(data);
    ipcRenderer.on('llm:done', handler);
    return () => ipcRenderer.removeListener('llm:done', handler);
  },
  onLLMError: (cb) => {
    const handler = (
      _: Electron.IpcRendererEvent,
      data: { requestId: string; error: string; aborted?: boolean }
    ) => cb(data);
    ipcRenderer.on('llm:error', handler);
    return () => ipcRenderer.removeListener('llm:error', handler);
  }
};

contextBridge.exposeInMainWorld('electronAPI', api);
