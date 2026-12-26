if ("serviceWorker" in navigator && window.top === window &&
    !/BlitzDesktop|BlitzMobile/.test(navigator.userAgent)) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    console.warn("ficx offline page unavailable");
  });
}
