# Changelog

## [0.1.0]

- Forked from upstream — huchukato/ComfyNodeDesigner
- Devin CLI added as an LLM provider (spawns `devin -p`, no API key needed)
- Face editor: new "Face" tab to design custom DOM-panel node faces (head widgets, segmented bars, Settings section, seed row, Lucide icons, accent color, font) — exports a self-contained `web/js/faces.js` + `WEB_DIRECTORY` in `__init__.py`
- Cross-platform release pipeline: macOS dmg+zip, Windows NSIS, Linux AppImage+deb
