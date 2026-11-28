import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const SYSTEM_CHROME_PATHS = [
  // Linux
  '/opt/google/chrome/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  // macOS
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  // Windows
  ...(process.env.PROGRAMFILES
    ? [path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe')]
    : []),
  ...(process.env['PROGRAMFILES(X86)']
    ? [path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe')]
    : []),
  ...(process.env.LOCALAPPDATA
    ? [path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')]
    : []),
];

const SYSTEM_EDGE_PATHS = [
  // Linux
  '/usr/bin/microsoft-edge-stable',
  '/usr/bin/microsoft-edge',
  '/opt/microsoft/msedge/msedge',
  // macOS
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  // Windows
  ...(process.env['PROGRAMFILES(X86)']
    ? [path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe')]
    : []),
  ...(process.env.PROGRAMFILES
    ? [path.join(process.env.PROGRAMFILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe')]
    : []),
];

export function resolveBrowserTarget() {
  const explicitPath = process.env.UE_BROWSER_PATH?.trim();
  if (explicitPath) {
    if (!fs.existsSync(explicitPath)) {
      throw new Error(`UE_BROWSER_PATH does not exist: ${explicitPath}`);
    }
    return { kind: 'executablePath', executablePath: explicitPath, label: 'UE_BROWSER_PATH' };
  }

  const explicitChannel = process.env.UE_BROWSER_CHANNEL?.trim();
  if (explicitChannel) {
    return { kind: 'channel', channel: explicitChannel, label: 'UE_BROWSER_CHANNEL' };
  }

  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) {
      return { kind: 'playwright', executablePath: pwPath, label: 'playwright-chromium' };
    }
  } catch {
    // Ignore when Playwright Chromium cache is absent or inaccessible
  }

  for (const chromePath of SYSTEM_CHROME_PATHS) {
    if (chromePath && fs.existsSync(chromePath)) {
      return { kind: 'executablePath', executablePath: chromePath, label: 'system-chrome' };
    }
  }

  for (const edgePath of SYSTEM_EDGE_PATHS) {
    if (edgePath && fs.existsSync(edgePath)) {
      return { kind: 'executablePath', executablePath: edgePath, label: 'system-edge' };
    }
  }

  throw new Error(
    [
      'No usable Chromium/Chrome/Edge browser binary found.',
      'Please choose one of:',
      '  1. Install Google Chrome or Microsoft Edge on your machine;',
      '  2. Set UE_BROWSER_PATH=/path/to/chrome-or-edge;',
      '  3. Run: npx playwright install chromium',
    ].join('\n')
  );
}

export function getChromiumLaunchOptions() {
  const target = resolveBrowserTarget();
  if (target.kind === 'channel') {
    return { channel: target.channel };
  }
  if (target.kind === 'executablePath') {
    return { executablePath: target.executablePath };
  }
  return {};
}

export function getPlaywrightUseOptions() {
  const target = resolveBrowserTarget();
  if (target.kind === 'channel') {
    return { channel: target.channel };
  }
  if (target.kind === 'executablePath') {
    return { launchOptions: { executablePath: target.executablePath } };
  }
  return {};
}
