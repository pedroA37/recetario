import { describe, expect, it } from 'vitest';
import { detectInstallMethod, type InstallEnvironment } from './installMethod.ts';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  ipadOS: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

function env(userAgent: string, overrides: Partial<InstallEnvironment> = {}): InstallEnvironment {
  return { userAgent, maxTouchPoints: 0, standalone: false, canPrompt: false, ...overrides };
}

describe('detectInstallMethod', () => {
  it('reconoce la app ya instalada antes que cualquier otra cosa', () => {
    expect(detectInstallMethod(env(UA.androidChrome, { standalone: true, canPrompt: true }))).toBe('installed');
  });

  it('usa el diálogo nativo cuando el navegador lo ofrece', () => {
    expect(detectInstallMethod(env(UA.androidChrome, { canPrompt: true }))).toBe('prompt');
    expect(detectInstallMethod(env(UA.windowsEdge, { canPrompt: true }))).toBe('prompt');
  });

  it('da instrucciones de iOS en iPhone con Safari o con Chrome', () => {
    expect(detectInstallMethod(env(UA.iphoneSafari))).toBe('ios');
    expect(detectInstallMethod(env(UA.iphoneChrome))).toBe('ios');
  });

  it('distingue iPadOS (que se presenta como Mac) por la pantalla táctil', () => {
    expect(detectInstallMethod(env(UA.ipadOS, { maxTouchPoints: 5 }))).toBe('ios');
  });

  it('da instrucciones de Safari para Mac', () => {
    expect(detectInstallMethod(env(UA.macSafari))).toBe('macos-safari');
  });

  it('da instrucciones manuales en Android si el diálogo todavía no apareció', () => {
    expect(detectInstallMethod(env(UA.androidChrome))).toBe('android');
  });

  it('da instrucciones de escritorio en Chrome o Edge sin diálogo', () => {
    expect(detectInstallMethod(env(UA.macChrome))).toBe('desktop-chromium');
    expect(detectInstallMethod(env(UA.windowsEdge))).toBe('desktop-chromium');
  });

  it('avisa que Firefox de escritorio no permite instalar', () => {
    expect(detectInstallMethod(env(UA.linuxFirefox))).toBe('unsupported');
  });
});
