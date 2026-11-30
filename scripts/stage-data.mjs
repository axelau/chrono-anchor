import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('public/data', { recursive: true, force: true });
mkdirSync('public', { recursive: true });
cpSync('data', 'public/data', { recursive: true });
