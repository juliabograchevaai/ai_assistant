# AI Family Assistant (iOS MVP)

This repository contains an iOS-first SwiftUI MVP for a parent assistant that converts school communication into actionable outputs.

## What the app does

- Collects input from typed/pasted text plus image/PDF uploads.
- Uses a family context layer (parent + kids) to structure analysis.
- Produces mandatory result sections:
  - What happened
  - What I must do
  - Important dates
  - Bring / Buy
  - Questions to clarify
- Asks clarification questions before finalizing when information is ambiguous.
- Stores history locally on device and allows full local delete.

## Current state

- iOS app uses backend `POST /v1/analyze`.
- WhatsApp webhook integration is implemented in backend.
- File text extraction in iOS uploader is still placeholder text for image/PDF attachments.
- No login; records are stored locally on device and in backend JSON storage for WhatsApp-linked flow.

## Suggested next implementation steps

1. Add OCR/PDF parsing (`VisionKit` + `PDFKit`) to replace placeholders.
2. Add stronger entity mapping (child/org/teacher) and confidence scoring.
3. Move backend from local/tunnel mode to static hosted URL (Render/VPS) for stable webhook.
4. Add unit tests for parser and digest assembly.

## Run locally

1. Install `xcodegen` (`brew install xcodegen`).
2. From `/Users/julia/Documents/New project`, run `xcodegen generate`.
3. Open `FamilyAssistant.xcodeproj` in Xcode.
4. Run on iOS simulator (iOS 17+ target).

## Backend

Backend service is in `/Users/julia/Documents/New project/backend`.
See `/Users/julia/Documents/New project/backend/README.md` for run and curl test commands.

## iOS -> Backend

- iOS client now calls backend `POST /v1/analyze`.
- Backend URL is now hardcoded in `/Users/julia/Documents/New project/FamilyAssistant/Services/BackendConfig.swift`.
- Current defaults:
  - Simulator: `http://127.0.0.1:8787`
  - Physical iPhone: `http://192.168.1.20:8787` (replace with your Mac local IP)

## Folder structure

- `FamilyAssistant/Models`: domain models for profile/input/output.
- `FamilyAssistant/Persistence`: local storage layer.
- `FamilyAssistant/Services`: analysis service abstraction + heuristic implementation.
- `FamilyAssistant/ViewModels`: state management.
- `FamilyAssistant/Views`: onboarding, compose, clarification, result, settings, home.
- `FamilyAssistant/ParentAssistantApp.swift`: app entry point.
