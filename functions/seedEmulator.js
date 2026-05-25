// Seed Firestore emulator with user login credentials only.
// Run AFTER `firebase emulators:start` is running.
// Usage (from repo root): node functions/seedEmulator.js

process.env.FIRESTORE_EMULATOR_HOST = "localhost:8080";

const admin = require("firebase-admin");
admin.initializeApp({ projectId: "delivery-confirmation-overall" });
const db = admin.firestore();

// Helper for server timestamp
const ts = () => admin.firestore.FieldValue.serverTimestamp();

// User login credentials
const USERS = [
  { username: "teamlead", password: "lead123",  name: "Demo Team Lead", employeeNumber: "EMP-001", role: "Team Lead" },
  { username: "agent1",   password: "agent123", name: "Demo Agent One", employeeNumber: "EMP-002", role: "Agent" },
  { username: "agent2",   password: "agent456", name: "Demo Agent Two", employeeNumber: "EMP-003", role: "Agent" },
];

// Seed function
async function seed() {
  console.log("=== Seeding Firestore Emulator ===\n");

  console.log("Seeding users...");
  for (const u of USERS) {
    await db.collection("users").doc(u.username).set({ ...u, createdAt: ts() }, { merge: true });
  }
  console.log(`  ✓ ${USERS.length} users\n`);

  console.log("=== Done! ===\n");
  console.log("Login credentials:");
  console.log("  teamlead / lead123   (Team Lead)");
  console.log("  agent1   / agent123  (Agent)");
  console.log("  agent2   / agent456  (Agent)");
  
  process.exit(0);
}

seed().catch((err) => {
  console.error("\nSeed failed:", err);
  process.exit(1);
});
