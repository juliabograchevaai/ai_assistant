import SwiftUI

struct AvatarPreset: Identifiable, Hashable {
    enum HairStyle: String {
        case bob
        case curls
        case pony
        case short
        case spiky
    }

    let id: String
    let kind: ChildAvatarKind
    let hairStyle: HairStyle
    let hair: Color
    let shirt: Color
    let backgroundA: Color
    let backgroundB: Color
    let accent: Color
    let hasGlasses: Bool
}

enum AvatarCatalog {
    static let all: [AvatarPreset] = [
        // Boys (3)
        .init(id: "boy_1", kind: .boy, hairStyle: .short, hair: .init(red: 0.57, green: 0.32, blue: 0.17), shirt: .init(red: 0.98, green: 0.75, blue: 0.36), backgroundA: .init(red: 0.42, green: 0.77, blue: 0.97), backgroundB: .init(red: 0.56, green: 0.91, blue: 0.86), accent: .init(red: 0.99, green: 0.57, blue: 0.38), hasGlasses: false),
        .init(id: "boy_2", kind: .boy, hairStyle: .curls, hair: .init(red: 0.27, green: 0.16, blue: 0.09), shirt: .init(red: 0.53, green: 0.79, blue: 0.97), backgroundA: .init(red: 0.50, green: 0.74, blue: 0.97), backgroundB: .init(red: 0.34, green: 0.89, blue: 0.79), accent: .init(red: 0.99, green: 0.81, blue: 0.47), hasGlasses: false),
        .init(id: "boy_3", kind: .boy, hairStyle: .spiky, hair: .init(red: 0.66, green: 0.31, blue: 0.12), shirt: .init(red: 0.35, green: 0.74, blue: 0.54), backgroundA: .init(red: 0.98, green: 0.64, blue: 0.37), backgroundB: .init(red: 0.96, green: 0.49, blue: 0.52), accent: .init(red: 0.43, green: 0.75, blue: 0.98), hasGlasses: false),

        // Girls (3)
        .init(id: "girl_1", kind: .girl, hairStyle: .pony, hair: .init(red: 0.43, green: 0.22, blue: 0.11), shirt: .init(red: 0.98, green: 0.58, blue: 0.54), backgroundA: .init(red: 0.97, green: 0.55, blue: 0.66), backgroundB: .init(red: 0.78, green: 0.54, blue: 0.96), accent: .init(red: 0.99, green: 0.79, blue: 0.50), hasGlasses: false),
        .init(id: "girl_2", kind: .girl, hairStyle: .bob, hair: .init(red: 0.68, green: 0.35, blue: 0.14), shirt: .init(red: 0.98, green: 0.74, blue: 0.41), backgroundA: .init(red: 0.98, green: 0.67, blue: 0.44), backgroundB: .init(red: 0.99, green: 0.52, blue: 0.59), accent: .init(red: 0.47, green: 0.81, blue: 0.98), hasGlasses: false),
        .init(id: "girl_3", kind: .girl, hairStyle: .curls, hair: .init(red: 0.29, green: 0.18, blue: 0.11), shirt: .init(red: 0.56, green: 0.74, blue: 0.99), backgroundA: .init(red: 0.55, green: 0.75, blue: 0.98), backgroundB: .init(red: 0.74, green: 0.57, blue: 0.97), accent: .init(red: 0.99, green: 0.63, blue: 0.41), hasGlasses: false)
    ]

    static func preset(id: String?) -> AvatarPreset? {
        guard let id else { return nil }
        return all.first { $0.id == id }
    }

    static func presets(for kind: ChildAvatarKind) -> [AvatarPreset] {
        all.filter { $0.kind == kind }
    }

    static func defaultPreset(for kind: ChildAvatarKind) -> AvatarPreset {
        presets(for: kind).first!
    }
}
