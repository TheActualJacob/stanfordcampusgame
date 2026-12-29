#!/usr/bin/env node
/**
 * Holds every shared test-browser slot so nothing else uses the graphics chip.
 *   node tools/quiet.mjs --minutes 15          a quiet Mac for playing
 *   node tools/quiet.mjs -- <command ...>      a quiet Mac while a command runs
 */
import { spawn } from 'node:child_process'; import { takeAll } from './slots.mjs';
const a = process.argv.slice(2); await takeAll(); const c = a.indexOf('--');
if (c >= 0) process.exitCode = await new Promise(r => spawn(a[c + 1], a.slice(c + 2), { stdio: 'inherit' }).on('exit', r)); else await new Promise(r => setTimeout(r, +(a[a.indexOf('--minutes') + 1] || 15) * 60000));
process.exit();
