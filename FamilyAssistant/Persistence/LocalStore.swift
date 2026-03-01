import Foundation

final class LocalStore {
    private enum Keys {
        static let profile = "family_profile_v1"
        static let records = "analysis_records_v1"
    }

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func loadProfile() -> FamilyProfile {
        guard let data = defaults.data(forKey: Keys.profile),
              let profile = try? JSONDecoder().decode(FamilyProfile.self, from: data)
        else {
            return .empty
        }
        return profile
    }

    func saveProfile(_ profile: FamilyProfile) {
        guard let data = try? JSONEncoder().encode(profile) else { return }
        defaults.set(data, forKey: Keys.profile)
    }

    func loadRecords() -> [AnalysisRecord] {
        guard let data = defaults.data(forKey: Keys.records),
              let records = try? JSONDecoder().decode([AnalysisRecord].self, from: data)
        else {
            return []
        }
        return records.sorted { $0.input.createdAt > $1.input.createdAt }
    }

    func saveRecords(_ records: [AnalysisRecord]) {
        guard let data = try? JSONEncoder().encode(records) else { return }
        defaults.set(data, forKey: Keys.records)
    }

    func clearAll() {
        defaults.removeObject(forKey: Keys.profile)
        defaults.removeObject(forKey: Keys.records)
    }
}
