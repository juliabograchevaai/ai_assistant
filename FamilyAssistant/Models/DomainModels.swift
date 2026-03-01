import Foundation

enum ChildAvatarKind: String, Codable, CaseIterable, Identifiable {
    case boy
    case girl

    var id: String { rawValue }
}

struct FamilyProfile: Codable, Identifiable {
    var id: UUID = UUID()
    var preferredLanguage: String
    var phoneNumber: String
    var timezoneIdentifier: String
    var children: [ChildProfile]
    var organizations: [Organization]
    var responsibilities: [ResponsibilityRule]

    static let empty = FamilyProfile(
        preferredLanguage: Locale.current.localizedString(forLanguageCode: Locale.current.language.languageCode?.identifier ?? "en") ?? "English",
        phoneNumber: "",
        timezoneIdentifier: TimeZone.current.identifier,
        children: [],
        organizations: [],
        responsibilities: []
    )
}

struct ChildProfile: Codable, Identifiable, Hashable {
    var id: UUID = UUID()
    var name: String
    var nickname: String
    var gradeOrGroup: String
    var avatarKind: ChildAvatarKind?
    var avatarOrdinal: Int?
    var avatarPresetID: String?
    var primaryOrganizationID: UUID?
    var activityGroupIDs: [UUID]
}

struct Organization: Codable, Identifiable, Hashable {
    enum Kind: String, Codable, CaseIterable, Identifiable {
        case school
        case kindergarten
        case afterschool
        case activity

        var id: String { rawValue }

        var title: String {
            switch self {
            case .school: return "School"
            case .kindergarten: return "Kindergarten"
            case .afterschool: return "After-school"
            case .activity: return "Activity"
            }
        }
    }

    var id: UUID = UUID()
    var name: String
    var kind: Kind
    var contactNames: [String]
}

struct ResponsibilityRule: Codable, Identifiable, Hashable {
    enum Category: String, Codable, CaseIterable, Identifiable {
        case payments
        case pickup
        case forms
        case supplies

        var id: String { rawValue }
    }

    var id: UUID = UUID()
    var category: Category
    var ownerName: String
}

struct AnalysisInput: Codable, Identifiable {
    var id: UUID = UUID()
    var createdAt: Date = Date()
    var prompt: String
    var textInput: String
    var fileSummaries: [InputFileSummary]
    var relatedChildNames: [String]? = nil
    var relatedChildName: String? = nil
}

struct InputFileSummary: Codable, Identifiable {
    enum Kind: String, Codable {
        case image
        case pdf
    }

    var id: UUID = UUID()
    var fileName: String
    var kind: Kind
    var extractedText: String
}

struct DigestResult: Codable, Identifiable {
    var id: UUID = UUID()
    var createdAt: Date = Date()
    var title: String
    var outputLanguage: String?
    var groupedByChild: [ChildDigest]
    var familyWide: ChildDigest
    var clarificationQuestions: [ClarificationQuestion]
}

struct ChildDigest: Codable, Identifiable {
    var id: UUID = UUID()
    var childName: String
    var summary: [String]
    var actionItems: [ActionItem]
    var deadlines: [DeadlineItem]
    var bringBuyItems: [BringBuyItem]
    var clarifyQuestions: [String]
}

struct ActionItem: Codable, Identifiable {
    var id: UUID = UUID()
    var text: String
    var confidence: Double
    var sourceSnippet: String
    var isDone: Bool?
}

struct DeadlineItem: Codable, Identifiable {
    var id: UUID = UUID()
    var text: String
    var dueDateText: String
    var confidence: Double
    var sourceSnippet: String
}

struct BringBuyItem: Codable, Identifiable {
    var id: UUID = UUID()
    var text: String
    var dueDateText: String
    var confidence: Double
    var sourceSnippet: String
}

struct ClarificationQuestion: Codable, Identifiable {
    var id: UUID = UUID()
    var question: String
    var options: [String]
    var selectedOption: String?

    var isAnswered: Bool {
        selectedOption != nil
    }
}

struct AnalysisRecord: Codable, Identifiable {
    var id: UUID = UUID()
    var input: AnalysisInput
    var digest: DigestResult
}
