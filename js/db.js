// Picks where data lives: Supabase when configured, otherwise this device (demo mode).
import { CONFIG } from './config.js?v=20261220234149';
import { localDb } from './db-local.js?v=20261220234149';
import { supaDb, remote as supaRemote } from './db-supabase.js?v=20261220234149';

const cloud = !!(CONFIG.supabaseUrl && CONFIG.supabaseKey && window.supabase);
export const db = cloud ? supaDb : localDb;
export const remote = cloud ? supaRemote : null;
