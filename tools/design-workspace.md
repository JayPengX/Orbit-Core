# Orbit UI workspace

Each repository has a `design/orbit-ui` branch. Open **Changes** to compare the implementation with that repository’s main branch. The ten Orbit apps use the same checkout of the shared kit. You can run them together locally without opening Showcase.

| Branch | What to review | Diff |
| --- | --- | --- |
| [Orbit-Core](https://github.com/JayPengX/Orbit-Core/tree/design/orbit-ui) | App switcher, live activities, shared surfaces, sheet motion, keyboard focus and accessibility | [Changes](https://github.com/JayPengX/Orbit-Core/compare/main...design/orbit-ui) |
| [Orbit-Weather](https://github.com/JayPengX/Orbit-Weather/tree/design/orbit-ui) | Hour selection and forecast charts | [Changes](https://github.com/JayPengX/Orbit-Weather/compare/main...design/orbit-ui) |
| [Orbit-Transit](https://github.com/JayPengX/Orbit-Transit/tree/design/orbit-ui) | Arrival times, place names and current ride details | [Changes](https://github.com/JayPengX/Orbit-Transit/compare/main...design/orbit-ui) |
| [Orbit-Money](https://github.com/JayPengX/Orbit-Money/tree/design/orbit-ui) | Category grid, amount on Save and Undo for quick expenses | [Changes](https://github.com/JayPengX/Orbit-Money/compare/main...design/orbit-ui) |
| [Orbit-Class](https://github.com/JayPengX/Orbit-Class/tree/design/orbit-ui) | Current period and timer alignment | [Changes](https://github.com/JayPengX/Orbit-Class/compare/main...design/orbit-ui) |
| [Orbit-Words](https://github.com/JayPengX/Orbit-Words/tree/design/orbit-ui) | Stable layout when the answer appears | [Changes](https://github.com/JayPengX/Orbit-Words/compare/main...design/orbit-ui) |
| [Orbit-Beats](https://github.com/JayPengX/Orbit-Beats/tree/design/orbit-ui) | Playback controls and keyboard focus | [Changes](https://github.com/JayPengX/Orbit-Beats/compare/main...design/orbit-ui) |
| [Orbit-Sports](https://github.com/JayPengX/Orbit-Sports/tree/design/orbit-ui) | Score changes and schedule fallback | [Changes](https://github.com/JayPengX/Orbit-Sports/compare/main...design/orbit-ui) |
| [Orbit-News](https://github.com/JayPengX/Orbit-News/tree/design/orbit-ui) | Reading width, outlet names and retry controls | [Changes](https://github.com/JayPengX/Orbit-News/compare/main...design/orbit-ui) |
| [Orbit-Law](https://github.com/JayPengX/Orbit-Law/tree/design/orbit-ui) | Continue reading, source text and long amendment summaries | [Changes](https://github.com/JayPengX/Orbit-Law/compare/main...design/orbit-ui) |
| [Orbit-Securities](https://github.com/JayPengX/Orbit-Securities/tree/design/orbit-ui) | Quote updates, chart space and unavailable prices | [Changes](https://github.com/JayPengX/Orbit-Securities/compare/main...design/orbit-ui) |
| [Apply-116](https://github.com/JayPengX/Apply-116/tree/design/orbit-ui) | Side-by-side choices and deadlines on wide screens | [Changes](https://github.com/JayPengX/Apply-116/compare/main...design/orbit-ui) |
| [Folder-Link](https://github.com/JayPengX/Folder-Link/tree/design/orbit-ui) | Bilingual path review in the Windows form | [Changes](https://github.com/JayPengX/Folder-Link/compare/main...design/orbit-ui) |
| [Per-User-Display](https://github.com/JayPengX/Per-User-Display/tree/design/orbit-ui) | Account and previous settings before saving on Windows | [Changes](https://github.com/JayPengX/Per-User-Display/compare/main...design/orbit-ui) |
| [Orbit-Showcase](https://github.com/JayPengX/Orbit-Showcase/tree/design/orbit-ui) | Optional website variant with selectable examples and adjusted Ask Orbit placement | [Changes](https://github.com/JayPengX/Orbit-Showcase/compare/main...design/orbit-ui) |

## Check out the branches together

Run this in Bash with Git and Node.js 22. It creates a new folder and stops if that folder already exists. The Windows tools and websites have their own build instructions. The app preview needs the Class build and the other Orbit app folders beside Orbit-Core.

```bash
(
  set -e
  mkdir orbit-ui-review
  cd orbit-ui-review
  for repo in Orbit-Core Orbit-Weather Orbit-Transit Orbit-Money Orbit-Class Orbit-Words \
              Orbit-Beats Orbit-Sports Orbit-News Orbit-Law Orbit-Securities \
              Apply-116 Folder-Link Per-User-Display Orbit-Showcase; do
    git clone --depth 1 --single-branch --branch design/orbit-ui "https://github.com/JayPengX/$repo.git"
  done
  npm install --no-save --no-package-lock playwright@1.49.1
  (cd Orbit-Class && npm ci && npm run build)
  cd Orbit-Core
  node tools/preview.mjs weather --suite --serve --live --port 8123
)
```

Open [the local Orbit window](http://localhost:8123/app/) and select an app. The preview uses the development account and requests live public data. Use the app icon to switch apps. Press Ctrl+C in the terminal to stop the preview.

The preview command runs locally. It does not merge branches, start a deployment or change the public sites.
