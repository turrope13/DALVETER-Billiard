# Architecture

Original `src/game/` simulation/rules/AI/store/view; four React UI components in `src/components/`, Three.js renderer and original CSS. Standalone entry mounts TableCanvas and ClubChrome, Vite builds static bundle. No server, auth/DB, Grok runtime or P2P in baseline. Maintain physics/rules separately from orchestration/rendering; staged improvements preserve tested local game.
