/** UI hint only. The Apple client appends a product token to WKWebView's user agent. */
export const isAppleApp = () => /\bTangWongApple\/\d/i.test(navigator.userAgent);

/** Native client hints control presentation and refresh policy only. */
export const isAndroidApp = () => /\bTangWongAndroid\/\d/i.test(navigator.userAgent);
export const isWindowsApp = () => /\bTangWongWindows\/\d/i.test(navigator.userAgent);
export const isNativeApp = () => isAppleApp() || isAndroidApp() || isWindowsApp();

export const isStandalone = () =>
  (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
