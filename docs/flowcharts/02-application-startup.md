# Application Startup Flow

```mermaid
flowchart TD
    Start(["Launch App / Open URL"]) --> Main["src/main.tsx Executes"]
    Main --> Theme["loadAndApplyThemeFromDb()"]
    Theme --> Render["Mount HashRouter + App.tsx"]
    Render --> Splash["Render SplashScreen Overlay (Nexus Infotech)"]
    Render --> InitBg["Background Init: loadShortcutsFromDb & Dexie Ready"]
    Splash --> Timer["Wait 2400ms + 450ms Fade-Out"]
    Timer --> UnmountSplash["Unmount SplashScreen (showSplash = false)"]
    UnmountSplash --> Dashboard["Display Dashboard (/) or Active Route"]
    Main -->|"PROD Build"| SW["Register Service Worker (sw.js)"]
```
