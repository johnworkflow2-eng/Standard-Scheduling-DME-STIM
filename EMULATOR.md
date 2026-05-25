# Firebase Emulator Setup

## Prerequisites
Install these once before first use.

### 1. Java (JDK 17+)
Required by the Firebase Emulator Suite.
Download from: https://adoptium.net/temurin/releases/
- Choose: **JDK 25**, Windows, x64, `.msi` installer
- Run the installer — it sets PATH automatically

Verify install:
```powershell
java -version
```

If `java` is not found after install, add it to PATH manually (replace version as needed):
```powershell
$env:Path += ";C:\Users\kyle.bonifacio\AppData\Local\Programs\Eclipse Adoptium\jdk-25.0.3.9-hotspot\bin"
```

### 2. Node.js (v18+)
Download from: https://nodejs.org
Verify:
```powershell
node -v
```

### 3. Firebase CLI
```powershell
npm install -g firebase-tools
```
Verify:
```powershell
firebase --version
```

### 4. App dependencies (first time only)
```powershell
cd app
npm install
cd ..
```

---

## Quick Start
Run everything in one command (emulators + seeding + app):
```powershell
.\dev.ps1
```

Then open:
- **App**: http://localhost:3000
- **Emulator UI**: http://localhost:4000

---

## Login Credentials
| Username | Password | Role |
|----------|----------|------|
| teamlead | lead123 | Team Lead |
| agent1 | agent123 | Agent |
| agent2 | agent456 | Agent |

---

## Notes
- Emulator data **resets** every time you stop the emulators — `dev.ps1` re-seeds users on each run.
- Seeding is fast (only user login credentials, no case data).
- To persist Firestore data between restarts, after running `dev.ps1` export the emulator state:
  ```powershell
  firebase emulators:export ./emulator-data
  ```
  Then modify `dev.ps1` to include `--import=./emulator-data` in the `firebase emulators:start` command.
