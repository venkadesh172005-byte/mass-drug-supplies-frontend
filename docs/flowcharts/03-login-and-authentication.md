# Login and Authentication Flow

> Note: The current codebase does not enforce a login gate on startup. `Users.tsx` manages `staffUsers` and operator switching in `localStorage` without PIN verification.

```mermaid
flowchart TD
    Launch(["App Launch"]) --> Splash["Nexus Infotech SplashScreen"]
    Splash --> AppShell["Direct Entry to App Shell (No Auth Gate)"]
    AppShell --> UsersPage["Users & Audit Logs (/users)"]
    UsersPage --> CreateStaff["Add Staff User (Name, Role, PIN)"]
    CreateStaff --> StaffDB[("db.staffUsers")]
    UsersPage --> SwitchOp["Select Active Operator"]
    SwitchOp --> LocalOp["Save to localStorage (medledger.active-user)"]
    UsersPage --> ViewMatrix["View Static ROLE_PERMISSIONS Matrix"]
```
