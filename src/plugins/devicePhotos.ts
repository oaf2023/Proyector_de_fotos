import { registerPlugin } from '@capacitor/core';

export interface DevicePhoto {
  id: string;
  url: string;
  source?: string;
  timestamp?: number;
  mediaType?: 'image' | 'video';
}

export interface DevicePhotosResult {
  photos: DevicePhoto[];
}

export interface DevicePhotosPlugin {
  requestPermissions(): Promise<{ photos: string }>;
  loadPhotos(options?: { limit?: number }): Promise<DevicePhotosResult>;
}

export const DevicePhotos = registerPlugin<DevicePhotosPlugin>('DevicePhotos');