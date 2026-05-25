# Quick Setup Guide

## Prerequisites
- Node.js 18+ installed
- Git installed
- Firebase account

## Installation

### 1. Clone & Install
```bash
git clone <repository-url>
cd Prototype-Enlyte
cd app
npm install
```

### 2. Firebase Configuration

Create `app/.env` file with your Firebase credentials:
```env
REACT_APP_FIREBASE_API_KEY=your_api_key
REACT_APP_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
REACT_APP_FIREBASE_PROJECT_ID=your_project_id
REACT_APP_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
REACT_APP_FIREBASE_APP_ID=your_app_id
REACT_APP_FIREBASE_MEASUREMENT_ID=your_measurement_id
```

Get credentials from: **Firebase Console → Project Settings → Your Apps → Web App**

### 3. Firebase Security Rules

Deploy secure Firestore rules:
```bash
firebase login
firebase use your_project_id
firebase deploy --only firestore:rules
```

**IMPORTANT**: Your `firestore.rules` must authenticate users, not `allow read, write: if true;`

### 4. Run Application

```bash
cd app
npm start
```

App opens at `http://localhost:3000`

## Project Structure
- `app/` - React frontend (deploy to Vercel)
- `functions/` - Firebase Cloud Functions (backend)
- `firestore.rules` - Database security rules

## Login Credentials
Default users are stored in Firebase Authentication. Contact admin for test credentials.

## Troubleshooting

**Error: Firebase not initialized**
- Check `.env` file exists in `app/` folder
- Verify all `REACT_APP_FIREBASE_*` variables are set

**Error: Permission denied**
- Deploy Firestore security rules (step 3)
- Ensure user is authenticated

**Port 3000 already in use**
```bash
# Windows
netstat -ano | findstr :3000
taskkill /PID <process_id> /F
```
