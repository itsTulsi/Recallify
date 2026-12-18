import { contextBridge, ipcRenderer } from 'electron';

export interface OverlayInitData {
  mode: 'region' | 'freeform';
  imageDataUrl: string;
  width: number;
  height: number;
  scaleFactor: number;
}

contextBridge.exposeInMainWorld('recallifyOverlay', {
  onInit: (cb: (data: OverlayInitData) => void) => {
    ipcRenderer.once('overlay:init', (_event, data: OverlayInitData) => cb(data));
  },
  complete: (dataUrl: string) => {
    ipcRenderer.send('overlay:complete', dataUrl);
  },
  cancel: () => {
    ipcRenderer.send('overlay:cancel');
  },
});
