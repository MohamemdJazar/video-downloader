import { EventEmitter, requireNativeModule } from 'expo-modules-core';

type Native = {
  init(): Promise<string>;
  getInfo(url: string): Promise<string>;
  download(id: string, url: string, quality: string): Promise<string>;
  cancel(id: string): boolean;
  updateEngine(): Promise<string>;
  openFile(uri: string, mime: string): boolean;
  deleteFile(uri: string): boolean;
  addListener?: (name: string, cb: (e: any) => void) => { remove(): void };
};

const native = requireNativeModule<Native>('VideoEngine');
const emitter: any = typeof native.addListener === 'function' ? native : new EventEmitter(native as any);

export type Info = { title: string; uploader?: string; duration?: number; thumbnail?: string; site?: string; heights: number[] };
export type Saved = { uri: string; name: string; mime: string };

export const init = () => native.init();
export const getInfo = async (url: string): Promise<Info> => JSON.parse(await native.getInfo(url));
export const download = async (id: string, url: string, quality: string): Promise<Saved> => JSON.parse(await native.download(id, url, quality));
export const cancel = (id: string) => native.cancel(id);
export const updateEngine = () => native.updateEngine();
export const openFile = (uri: string, mime: string) => native.openFile(uri, mime);
export const deleteFile = (uri: string) => native.deleteFile(uri);
export const onProgress = (cb: (e: { id: string; percent: number; eta: number }) => void) => emitter.addListener('onProgress', cb);
