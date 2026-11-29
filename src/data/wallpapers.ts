import { ResolutionPreset } from '../types/wallpaper';

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: '4k', label: '4K Ultra HD', width: 3840, height: 2160, category: 'widescreen' },
  { id: '5k', label: '5K Studio Display', width: 5120, height: 2880, category: 'widescreen' },
  { id: 'qhd', label: 'QHD Monitor', width: 2560, height: 1440, category: 'widescreen' },
  { id: 'fhd', label: 'Full HD', width: 1920, height: 1080, category: 'widescreen' },
  { id: 'uwqhd', label: 'Ultrawide WQHD', width: 3440, height: 1440, category: 'ultrawide' },
  { id: 'uw5k', label: 'Ultrawide 5K2K', width: 5120, height: 2160, category: 'ultrawide' },
];
