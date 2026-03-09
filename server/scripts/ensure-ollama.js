/**
 * Ollama が起動していなければ起動する。
 * 既に起動済みなら何もしない。
 */
import { execFile } from 'node:child_process';
import { platform } from 'node:os';

const OLLAMA_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const OLLAMA_EXE =
  platform() === 'win32'
    ? 'C:\\Users\\user\\AppData\\Local\\Programs\\Ollama\\ollama.exe'
    : 'ollama';

async function isOllamaRunning() {
  try {
    const res = await fetch(OLLAMA_URL, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  if (await isOllamaRunning()) {
    console.log('[ensure-ollama] Ollama is already running.');
    return;
  }

  console.log('[ensure-ollama] Starting Ollama...');
  const child = execFile(OLLAMA_EXE, ['serve'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  // Wait for Ollama to become ready
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await isOllamaRunning()) {
      console.log('[ensure-ollama] Ollama started successfully.');
      return;
    }
  }
  console.warn('[ensure-ollama] Warning: Ollama did not start within 15 seconds.');
}

main();
