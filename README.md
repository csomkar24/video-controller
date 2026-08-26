# Video Controller

**Your Video. Your Speed. Your Control. Anytime, Anywhere.**

Video Controller is a browser extension that provides a convenient custom interface for controlling supported HTML5 video players. It combines playback-speed controls with essential video controls while keeping the original video's native controls available.

## Features

- Playback speed control from **0.10x to 12.00x**.
- Playback-rate slider with **±0.01x** and **±0.10x** adjustments.
- Explicitly apply a selected playback speed.
- Reset playback speed to **1.00x**.
- Save and apply **Favourite Speeds**.
- Active favourite indication when it matches the current playback rate.
- Play/pause, seeking, mute/unmute, and fullscreen controls.
- Video progress and playback-state synchronization.
- Standalone Video Controller with tab selection for tabs containing video players.
- Left/Right Arrow seeking while the Video Controller is active.
- Popup and controller interfaces for quick and detailed control.
- Persistent extension preferences and favourite speeds.
- Synchronization with changes made through supported native video-player controls.

## Playback Speed Behavior

Video Controller does not continuously force a playback speed. Speed changes are applied through explicit extension actions, such as applying the selected value, choosing a favourite, or using **Reset to 1x**.

When the playback speed is changed through the original video's native controls, the extension reflects the video's current rate rather than immediately overriding it.

## Popup

The popup controls the video in the currently active tab. The **Show Speed** setting controls whether the advanced playback-speed controls are visible in the popup. Favourite Speeds remain available, and **Reset to 1x** is available inside the Favourite Speeds section.

## Video Controller

The standalone Video Controller can be opened from the popup. It provides the playback-speed controls together with video controls such as progress seeking, play/pause, mute/unmute, fullscreen, and tab selection.

## Native Video Controls

The extension is designed to work alongside supported native video players. It does not intentionally disable or permanently hide native controls, allowing users to continue using the original player for playback, seeking, audio, fullscreen, and other available controls.

## Installation

1. Open the browser's extensions page.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Select the folder containing `manifest.json`.

For Chrome, open:

```text
chrome://extensions
```

## Compatibility

Video Controller is built around standard HTML5 media elements and includes handling for dynamic video players such as YouTube. Because websites implement their players differently, behavior can vary between sites and player implementations.

## Project Structure

```text
Video Controller/
├── manifest.json
├── background.js
├── content.js
├── popup.html
├── popup.css
├── popup.js
├── controller.html
├── controller.css
├── controller.js
├── assets/
│   └── logo.svg
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

