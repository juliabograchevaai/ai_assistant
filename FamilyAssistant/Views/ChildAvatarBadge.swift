import SwiftUI

struct ChildAvatarBadge: View {
    let child: ChildProfile
    var size: CGFloat = 30

    var body: some View {
        if let preset = AvatarCatalog.preset(id: child.avatarPresetID) {
            CartoonAvatar(preset: preset, size: size)
        } else {
            fallbackInitials
        }
    }

    private var fallbackInitials: some View {
        let token = initials(from: child.name)
        return ZStack {
            Circle()
                .fill(
                    LinearGradient(
                        colors: [.init(red: 0.42, green: 0.77, blue: 0.97), .init(red: 0.74, green: 0.57, blue: 0.97)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
            Circle().stroke(Color.white.opacity(0.55), lineWidth: 1)
            Text(token)
                .font(.system(size: size * 0.34, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
        }
        .frame(width: size, height: size)
        .shadow(color: Color.black.opacity(0.12), radius: 4, y: 2)
    }

    private func initials(from name: String) -> String {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "?" }
        let parts = trimmed.split(separator: " ").map(String.init)
        if parts.count >= 2 {
            return String(parts[0].prefix(1)).uppercased() + String(parts[1].prefix(1)).uppercased()
        }
        return String(trimmed.prefix(2)).uppercased()
    }
}

private struct CartoonAvatar: View {
    let preset: AvatarPreset
    let size: CGFloat

    private let skin = Color(red: 0.95, green: 0.87, blue: 0.80) // universal neutral stylized tone

    var body: some View {
        ZStack {
            Circle()
                .fill(
                    LinearGradient(
                        colors: [preset.backgroundA, preset.backgroundB],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )

            VStack(spacing: 0) {
                Spacer(minLength: size * 0.16)

                ZStack {
                    hairShape
                    faceShape
                    faceDetails
                }
                .frame(width: size * 0.72, height: size * 0.70)

                shirtShape
                    .frame(width: size * 0.70, height: size * 0.26)
                    .offset(y: -size * 0.08)
            }
        }
        .frame(width: size, height: size)
        .overlay(Circle().stroke(Color.white.opacity(0.56), lineWidth: 1))
        .shadow(color: Color.black.opacity(0.12), radius: 4, y: 2)
    }

    private var hairShape: some View {
        Group {
            switch preset.hairStyle {
            case .bob:
                RoundedRectangle(cornerRadius: size * 0.17, style: .continuous)
                    .fill(preset.hair)
                    .frame(width: size * 0.68, height: size * 0.46)
                    .offset(y: -size * 0.10)
            case .curls:
                HStack(spacing: -size * 0.06) {
                    ForEach(0..<4, id: \.self) { _ in
                        Circle().fill(preset.hair).frame(width: size * 0.24, height: size * 0.24)
                    }
                }
                .offset(y: -size * 0.16)
            case .pony:
                ZStack {
                    RoundedRectangle(cornerRadius: size * 0.18, style: .continuous)
                        .fill(preset.hair)
                        .frame(width: size * 0.58, height: size * 0.36)
                        .offset(y: -size * 0.12)
                    Circle()
                        .fill(preset.hair)
                        .frame(width: size * 0.16, height: size * 0.16)
                        .offset(x: size * 0.24, y: -size * 0.22)
                }
            case .short:
                Capsule()
                    .fill(preset.hair)
                    .frame(width: size * 0.58, height: size * 0.20)
                    .offset(y: -size * 0.20)
            case .spiky:
                HStack(spacing: size * 0.02) {
                    ForEach(0..<5, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: size * 0.04, style: .continuous)
                            .fill(preset.hair)
                            .frame(width: size * 0.09, height: size * 0.17)
                    }
                }
                .offset(y: -size * 0.23)
            }
        }
    }

    private var faceShape: some View {
        Circle()
            .fill(skin)
            .frame(width: size * 0.52, height: size * 0.52)
            .overlay(
                Circle()
                    .stroke(Color.white.opacity(0.35), lineWidth: 0.8)
            )
            .offset(y: -size * 0.03)
    }

    private var faceDetails: some View {
        ZStack {
            // eyes
            HStack(spacing: size * 0.12) {
                Circle().fill(Color.black.opacity(0.82)).frame(width: size * 0.045, height: size * 0.045)
                Circle().fill(Color.black.opacity(0.82)).frame(width: size * 0.045, height: size * 0.045)
            }
            .offset(y: -size * 0.05)

            // cheeks
            HStack(spacing: size * 0.21) {
                Circle().fill(preset.accent.opacity(0.28)).frame(width: size * 0.07, height: size * 0.05)
                Circle().fill(preset.accent.opacity(0.28)).frame(width: size * 0.07, height: size * 0.05)
            }
            .offset(y: size * 0.02)

            // mouth
            Capsule()
                .fill(Color(red: 0.72, green: 0.28, blue: 0.33).opacity(0.9))
                .frame(width: size * 0.11, height: size * 0.022)
                .offset(y: size * 0.10)

            if preset.hasGlasses {
                HStack(spacing: size * 0.03) {
                    Circle().stroke(Color.black.opacity(0.55), lineWidth: 1).frame(width: size * 0.13, height: size * 0.13)
                    Circle().stroke(Color.black.opacity(0.55), lineWidth: 1).frame(width: size * 0.13, height: size * 0.13)
                }
                .offset(y: -size * 0.05)
            }
        }
    }

    private var shirtShape: some View {
        RoundedRectangle(cornerRadius: size * 0.14, style: .continuous)
            .fill(
                LinearGradient(
                    colors: [preset.shirt, preset.shirt.opacity(0.8)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
    }
}
