# Tecora (React Native + Clerk)

This repository starts with a Clerk-gated shell and a cache-first data setup for future offline sync.

## Quick setup

1. Install dependencies (already done if you followed setup):

```bash
npm install
```

2. Copy environment values:

```bash
cp .env.example .env
```

3. Replace `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` with your Clerk publishable key.

4. Set `EXPO_PUBLIC_API_BASE_URL` to the Go backend base URL that exposes the work acceptance endpoints.

4. Run on Android:

```bash
npm run android
```

### Android setup for `npm run android`

The errors you saw are environment-level and expected when Android SDK is not configured:

- `Failed to resolve the Android SDK path`
- `Error: spawn adb ENOENT`

Set these in your shell profile (`~/.bashrc`, `~/.zshrc`, etc.):

```bash
export ANDROID_HOME=$HOME/Android/Sdk
export ANDROID_SDK_ROOT=$ANDROID_HOME
export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator
```

If your SDK is elsewhere, use that path. Restart shell, then run:

```bash
adb devices
```

If no device is listed:

- Enable USB debugging on your phone
- Connect via USB and accept the debug trust prompt
- Or run an emulator and leave it running

Then start Metro again:

```bash
npm run android
```

## What is included in v1

- `@clerk/clerk-expo` provider with session-based route gate.
- Login screen at `src/features/auth/login-screen.tsx`.
- Protected home screen at `src/features/home/protected-home.tsx`.
- Query cache + persisted AsyncStorage layer (`src/lib/query.ts`).
- Offline mutation queue skeleton (`src/data/sync/offline-queue.ts`).
- Data access abstraction scaffold (`src/data/repository/data-access.ts`).
- Work acceptance mobile submission flow with backend contract, offline queueing, and status polling (`src/features/acceptance/*`).
- Demo form updated to submit work acceptance payloads instead of staying local-only (`src/features/demo/demo-form-screen.tsx`).

## Work acceptance API contract

The React Native app now expects a backend that provides:

- `POST /work-orders/:id/acceptance`
- `GET /acceptances/:id`

`POST /work-orders/:id/acceptance` should accept:

- `workOrderId`
- `customerName`
- `customerEmail`
- `serviceDate`
- `serviceExpirationDate`
- `serviceType`
- `products`
- `notes`
- `approved`
- `signatureImageBase64`
- `signedAt`
- `signedByTechnicianId`

Expected `POST` response:

- HTTP `202 Accepted`
- `acceptanceId`
- `workOrderId`
- `status`
- `pdfStatus`
- `emailStatus`

Expected `GET /acceptances/:id` response:

- `acceptanceId`
- `workOrderId`
- `pdfStatus`
- `emailStatus`
- `pdfUrl`
- `emailSentAt`
- `updatedAt`

## Next session

- Replace the local-only repository placeholder with a real API-backed data layer.
- Upgrade offline strategy to a full local DB only when sync volume/complexity requires it.
