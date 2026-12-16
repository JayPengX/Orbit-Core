# Orbit UI workspace

Each repository has a `demo/orbit-adaptive` branch. Open **Changes** to compare the implementation with that repository’s main branch. The ten Orbit apps use the same checkout of the shared kit. You can run them together locally without opening Showcase.

| Branch | What to review | Diff |
| --- | --- | --- |
| [Orbit-Core](https://github.com/JayPengX/Orbit-Core/tree/demo/orbit-adaptive) | App switcher, live activities, shared surfaces, sheet motion, keyboard focus and accessibility | [Changes](https://github.com/JayPengX/Orbit-Core/compare/main...demo/orbit-adaptive) |
| [Orbit-Weather](https://github.com/JayPengX/Orbit-Weather/tree/demo/orbit-adaptive) | Hour selection and forecast charts | [Changes](https://github.com/JayPengX/Orbit-Weather/compare/main...demo/orbit-adaptive) |
| [Orbit-Transit](https://github.com/JayPengX/Orbit-Transit/tree/demo/orbit-adaptive) | Arrival times, place names and current ride details | [Changes](https://github.com/JayPengX/Orbit-Transit/compare/main...demo/orbit-adaptive) |
| [Orbit-Money](https://github.com/JayPengX/Orbit-Money/tree/demo/orbit-adaptive) | Category grid, amount on Save and Undo for quick expenses | [Changes](https://github.com/JayPengX/Orbit-Money/compare/main...demo/orbit-adaptive) |
| [Orbit-Class](https://github.com/JayPengX/Orbit-Class/tree/demo/orbit-adaptive) | Current period and timer alignment | [Changes](https://github.com/JayPengX/Orbit-Class/compare/main...demo/orbit-adaptive) |
| [Orbit-Words](https://github.com/JayPengX/Orbit-Words/tree/demo/orbit-adaptive) | Stable layout when the answer appears | [Changes](https://github.com/JayPengX/Orbit-Words/compare/main...demo/orbit-adaptive) |
| [Orbit-Beats](https://github.com/JayPengX/Orbit-Beats/tree/demo/orbit-adaptive) | Playback controls and keyboard focus | [Changes](https://github.com/JayPengX/Orbit-Beats/compare/main...demo/orbit-adaptive) |
| [Orbit-Sports](https://github.com/JayPengX/Orbit-Sports/tree/demo/orbit-adaptive) | Score changes and schedule fallback | [Changes](https://github.com/JayPengX/Orbit-Sports/compare/main...demo/orbit-adaptive) |
| [Orbit-News](https://github.com/JayPengX/Orbit-News/tree/demo/orbit-adaptive) | Reading width, outlet names and retry controls | [Changes](https://github.com/JayPengX/Orbit-News/compare/main...demo/orbit-adaptive) |
| [Orbit-Law](https://github.com/JayPengX/Orbit-Law/tree/demo/orbit-adaptive) | Continue reading, source text and long amendment summaries | [Changes](https://github.com/JayPengX/Orbit-Law/compare/main...demo/orbit-adaptive) |
| [Orbit-Securities](https://github.com/JayPengX/Orbit-Securities/tree/demo/orbit-adaptive) | Quote updates, chart space and unavailable prices | [Changes](https://github.com/JayPengX/Orbit-Securities/compare/main...demo/orbit-adaptive) |
| [Apply-116](https://github.com/JayPengX/Apply-116/tree/demo/orbit-adaptive) | Side-by-side choices and deadlines on wide screens | [Changes](https://github.com/JayPengX/Apply-116/compare/main...demo/orbit-adaptive) |
| [Folder-Link](https://github.com/JayPengX/Folder-Link/tree/demo/orbit-adaptive) | Bilingual path review in the Windows form | [Changes](https://github.com/JayPengX/Folder-Link/compare/main...demo/orbit-adaptive) |
| [Per-User-Display](https://github.com/JayPengX/Per-User-Display/tree/demo/orbit-adaptive) | Account and previous settings before saving on Windows | [Changes](https://github.com/JayPengX/Per-User-Display/compare/main...demo/orbit-adaptive) |
| [Orbit-Showcase](https://github.com/JayPengX/Orbit-Showcase/tree/demo/orbit-adaptive) | Optional website variant with selectable examples and adjusted Ask Orbit placement | [Changes](https://github.com/JayPengX/Orbit-Showcase/compare/main...demo/orbit-adaptive) |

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
    git clone --depth 1 --single-branch --branch demo/orbit-adaptive "https://github.com/JayPengX/$repo.git"
  done
  npm install --no-save --no-package-lock playwright@1.49.1
  (cd Orbit-Class && npm ci && npm run build)
  cd Orbit-Core
  node tools/preview.mjs weather --suite --serve --live --port 8123
)
```

Open [the local Orbit window](http://localhost:8123/app/) and select an app. The preview uses the development account and requests live public data. Use the app icon to switch apps. Press Ctrl+C in the terminal to stop the preview.

The preview command runs locally. It does not merge branches, start a deployment or change the public sites.
