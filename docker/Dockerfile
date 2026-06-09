# ─── Stage: Headless Chromium Container ───────────────────────────────────────
#
# WHAT IS THIS?
# This file defines what goes inside the Docker container.
# Think of it like a recipe: "start with Ubuntu, install Chrome, run it".
#
# WHY CHROMIUM AND NOT CHROME?
# Chrome is Google's proprietary build. Chromium is the open-source version.
# Both use the same engine. Chromium is freely available in Linux package managers.
#
# WHY --no-sandbox?
# Inside a Docker container, there's no "outer" OS to sandbox against.
# Chrome's sandbox is designed for regular OS environments.
# Inside Docker, it causes crashes. So we disable it.
# This is standard practice for containerized Chrome.

FROM ubuntu:22.04

# Prevent interactive prompts during apt install
ENV DEBIAN_FRONTEND=noninteractive

# Install Chromium and required dependencies
RUN apt-get update && apt-get install -y \
    chromium-browser \
    # Fonts — without these, text in Chrome renders as boxes
    fonts-liberation \
    fonts-noto-color-emoji \
    # Required for Chrome's GPU/rendering pipeline even in headless mode
    libgbm1 \
    libnss3 \
    libatk-bridge2.0-0 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libpango-1.0-0 \
    libcairo2 \
    libasound2 \
    # Cleanup to keep image small
    && rm -rf /var/lib/apt/lists/*

# WHY EXPOSE 9222?
# Chrome DevTools Protocol (CDP) runs on port 9222 by default.
# This is how Puppeteer "talks" to Chrome — sends commands, gets screenshots.
# It's like Chrome's own API that's always running but usually hidden.
EXPOSE 9222

# The command that runs when the container starts
# --headless=new          → new headless mode (better than old --headless)
# --remote-debugging-port → opens the CDP API on port 9222
# --no-sandbox            → required inside Docker (explained above)
# --disable-gpu           → no physical GPU in a container
# --window-size           → sets the virtual screen size
# about:blank             → start with a blank page
CMD ["chromium-browser", \
     "--headless=new", \
     "--remote-debugging-port=9222", \
     "--remote-debugging-address=0.0.0.0", \
     "--no-sandbox", \
     "--disable-gpu", \
     "--disable-dev-shm-usage", \
     "--window-size=1280,800", \
     "about:blank"]
