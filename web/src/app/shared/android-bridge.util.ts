export interface ThaiRomDbAndroidBridge {
  openInChrome(url: string): void;
  readClipboardImageBase64(): string;
  readClipboardText(): string;
  signInWithGoogle(): void;
}

type AndroidBridgeWindow = Window & {
  ThaiRomDbAndroid?: ThaiRomDbAndroidBridge;
  __onAndroidGoogleSignInSuccess?: (idToken: string) => void;
  __onAndroidGoogleSignInError?: (message: string) => void;
};

export function getAndroidBridge(): ThaiRomDbAndroidBridge | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return (window as AndroidBridgeWindow).ThaiRomDbAndroid ?? null;
}

export function openInAndroidChrome(url: string): boolean {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return false;
  }
  bridge.openInChrome(url);
  return true;
}

export function readAndroidClipboardImage(): Blob | null {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return null;
  }
  const dataUrl = bridge.readClipboardImageBase64()?.trim();
  if (!dataUrl) {
    return null;
  }
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    return null;
  }
  const [, mimeType, base64] = match;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function readAndroidClipboardText(): string | null {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return null;
  }
  return bridge.readClipboardText() ?? '';
}

export function signInWithAndroidGoogle(timeoutMs = 60000): Promise<string> {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return Promise.reject(new Error('Android bridge is unavailable'));
  }

  return new Promise<string>((resolve, reject) => {
    const win = window as AndroidBridgeWindow;
    let settled = false;

    const cleanup = (): void => {
      delete win.__onAndroidGoogleSignInSuccess;
      delete win.__onAndroidGoogleSignInError;
      window.clearTimeout(timerId);
    };

    const timerId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('หมดเวลาในการเข้าสู่ระบบด้วย Google'));
    }, timeoutMs);

    win.__onAndroidGoogleSignInSuccess = (idToken: string): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(idToken);
    };

    win.__onAndroidGoogleSignInError = (message: string): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message || 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้'));
    };

    try {
      bridge.signInWithGoogle();
    } catch (error) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(error instanceof Error ? error : new Error('ไม่สามารถเข้าสู่ระบบด้วย Google ได้'));
      }
    }
  });
}
