import Foundation

enum PhoneNumberSupport {
    static func normalize(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }

        let digits = trimmed.filter(\.isNumber)
        guard !digits.isEmpty else { return "" }
        return "+\(digits)"
    }
}
