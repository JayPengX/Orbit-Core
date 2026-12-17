# Orbit UI workspace

Orbit-Core and the ten Orbit apps took this look into main on 12-17; their new experiments go on each repo's `development` branch (`docs/ORBIT.md` › Stable and Development). These four repositories still have a `demo/orbit-adaptive` branch to review. Open **Changes** to compare it with that repository’s main branch.

| Branch | What to review | Diff |
| --- | --- | --- |
| [Apply-116](https://github.com/JayPengX/Apply-116/tree/demo/orbit-adaptive) | Side-by-side choices and deadlines on wide screens | [Changes](https://github.com/JayPengX/Apply-116/compare/main...demo/orbit-adaptive) |
| [Folder-Link](https://github.com/JayPengX/Folder-Link/tree/demo/orbit-adaptive) | Bilingual path review in the Windows form | [Changes](https://github.com/JayPengX/Folder-Link/compare/main...demo/orbit-adaptive) |
| [Per-User-Display](https://github.com/JayPengX/Per-User-Display/tree/demo/orbit-adaptive) | Account and previous settings before saving on Windows | [Changes](https://github.com/JayPengX/Per-User-Display/compare/main...demo/orbit-adaptive) |
| [Orbit-Showcase](https://github.com/JayPengX/Orbit-Showcase/tree/demo/orbit-adaptive) | Optional website variant with selectable examples and adjusted Ask Orbit placement | [Changes](https://github.com/JayPengX/Orbit-Showcase/compare/main...demo/orbit-adaptive) |

## Check out the branches together

Run this in Bash with Git. It creates a new folder and stops if that folder already exists. Each repository has its own build instructions.

```bash
(
  set -e
  mkdir orbit-ui-review
  cd orbit-ui-review
  for repo in Apply-116 Folder-Link Per-User-Display Orbit-Showcase; do
    git clone --depth 1 --single-branch --branch demo/orbit-adaptive "https://github.com/JayPengX/$repo.git"
  done
)
```

Cloning does not merge branches, start a deployment or change the public sites.
