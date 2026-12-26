# Install ficx

Open [ficx](https://blitz-ai-5ow4.onrender.com/app) and choose Install in Chrome or Share and Add to Home Screen in Safari. The installed web app opens /crm. It needs a connection for workspace data. Only the offline page, font and logo are stored by the service worker.

## Android

The signed release opens https://blitz-ai-5ow4.onrender.com/app over HTTPS. Sign in with email and password. The new package com.ficx.mobile installs separately from older test builds so their local data stays in place.

The Build desktop and mobile apps workflow produces an unsigned release artifact. Align it with zipalign, sign it locally with apksigner using the existing release key, then verify the signature and the server URL in assets/capacitor.config.json before publishing. Increase both Android version fields in the workflow for future releases. Keep the key and password protected outside the repository.

## Hosting

Use the existing free Render web service tracking main. The separate scheduled service in render.yaml is outside this release. Web updates reach both apps through the same server.

Run tests/pwa.mjs with Node, playwright-core and Chrome. Set CHROME_BIN to the browser executable. Set PWA_SITE to the HTTPS origin for a live check or omit it for a local check.
