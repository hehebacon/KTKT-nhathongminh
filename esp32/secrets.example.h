#pragma once

// Copy this file to secrets.h and fill it in on your own computer.
// NEVER commit secrets.h to GitHub.
#define WIFI_SSID "YOUR_WIFI_NAME"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

// Example: "https://your-project.pages.dev" (no trailing slash)
#define API_BASE_URL "https://YOUR-CLOUDFLARE-PAGES-DOMAIN"

// Must match Cloudflare Pages secret DEVICE_TOKEN.
#define DEVICE_TOKEN "PASTE_DEVICE_TOKEN_HERE"

// Paste the PEM root CA certificate used to validate your Pages domain.
// Obtain it from the TLS certificate chain for your deployed domain.
// Do not use setInsecure() for a device carrying authentication tokens.
static const char* CLOUDFLARE_ROOT_CA = R"PEM(
-----BEGIN CERTIFICATE-----
PASTE_ROOT_CA_PEM_HERE
-----END CERTIFICATE-----
)PEM";
