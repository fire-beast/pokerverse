import { config } from '../config';
import { FileStore } from './fileStore';
import { SupabaseStore } from './supabaseStore';
import type { Store } from './types';

export function createStore(): Store {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    return new SupabaseStore(config.supabaseUrl, config.supabaseServiceKey);
  }
  return new FileStore(config.dataDir);
}

export * from './types';
