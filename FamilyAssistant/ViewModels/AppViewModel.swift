import Foundation
import Combine

@MainActor
final class AppViewModel: ObservableObject {
    @Published var profile: FamilyProfile
    @Published var records: [AnalysisRecord]
    @Published var inProgress = false
    @Published var currentQuestions: [ClarificationQuestion] = []
    @Published var latestResult: DigestResult?

    private let store: LocalStore
    private let analyzer: AnalysisServicing
    private let remoteRecordsService = RemoteRecordsService()
    private let remoteProfileService = RemoteProfileService()

    init(store: LocalStore = LocalStore(), analyzer: AnalysisServicing = BackendAnalysisService()) {
        self.store = store
        self.analyzer = analyzer
        self.profile = AppViewModel.normalizedProfile(store.loadProfile())
        self.records = store.loadRecords()
    }

    var isProfileReady: Bool {
        !profile.children.isEmpty
    }

    func saveProfile(_ updated: FamilyProfile) {
        let normalized = AppViewModel.normalizedProfile(updated)
        profile = normalized
        store.saveProfile(normalized)
        Task {
            await syncProfileToBackend()
        }
    }

    func analyze(input: AnalysisInput) async {
        inProgress = true
        defer { inProgress = false }

        let digest = await analyzer.analyze(input: input, profile: profile)
        // Clarification step is disabled for current MVP flow.
        currentQuestions = []
        persist(input: input, digest: digest)
        await syncRemoteRecords()
    }

    func finalizeWithClarifications(input: AnalysisInput, answers: [ClarificationQuestion]) async {
        inProgress = true
        defer { inProgress = false }

        var digest = await analyzer.analyze(input: input, profile: profile)
        let localization = DigestLocalization(language: AppLanguage(preferredLanguage: profile.preferredLanguage))
        digest.clarificationQuestions = answers
        if answers.allSatisfy({ $0.selectedOption != nil }) {
            digest.familyWide.summary.insert(localization.clarificationsApplied, at: 0)
        }
        persist(input: input, digest: digest)
        currentQuestions = []
    }

    func deleteRecord(id: UUID) {
        records.removeAll { $0.id == id }
        store.saveRecords(records)
    }

    func toggleActionDone(recordID: UUID, actionID: UUID) {
        guard let recordIndex = records.firstIndex(where: { $0.id == recordID }),
              let actionIndex = records[recordIndex].digest.familyWide.actionItems.firstIndex(where: { $0.id == actionID })
        else {
            return
        }

        let current = records[recordIndex].digest.familyWide.actionItems[actionIndex].isDone ?? false
        records[recordIndex].digest.familyWide.actionItems[actionIndex].isDone = !current

        for childIndex in records[recordIndex].digest.groupedByChild.indices {
            if let childActionIndex = records[recordIndex].digest.groupedByChild[childIndex].actionItems.firstIndex(where: { $0.id == actionID }) {
                records[recordIndex].digest.groupedByChild[childIndex].actionItems[childActionIndex].isDone = !current
            }
        }

        if latestResult?.id == records[recordIndex].digest.id {
            latestResult = records[recordIndex].digest
        }

        store.saveRecords(records)
    }

    func clearAllData() {
        profile = .empty
        records = []
        currentQuestions = []
        latestResult = nil
        store.clearAll()
    }

    func syncRemoteRecords() async {
        guard let baseURL = BackendConfig.baseURL else { return }
        let phone = PhoneNumberSupport.normalize(profile.phoneNumber)
        guard !phone.isEmpty else { return }

        do {
            let remote = try await remoteRecordsService.fetchRecords(phone: phone, baseURL: baseURL)
            mergeRemoteRecords(remote)
        } catch {
            // Best-effort sync only. UI continues to work with local data.
        }
    }

    func syncProfileToBackend() async {
        guard let baseURL = BackendConfig.baseURL else { return }
        let phone = PhoneNumberSupport.normalize(profile.phoneNumber)
        guard !phone.isEmpty else { return }
        do {
            try await remoteProfileService.upsertProfile(
                phone: phone,
                preferredLanguage: profile.preferredLanguage,
                baseURL: baseURL
            )
        } catch {
            // Keep profile local-first; backend sync is best-effort.
        }
    }

    private func persist(input: AnalysisInput, digest: DigestResult) {
        let record = AnalysisRecord(id: input.id, input: input, digest: digest)
        records.insert(record, at: 0)
        store.saveRecords(records)
        latestResult = digest
    }

    private static func normalizedProfile(_ profile: FamilyProfile) -> FamilyProfile {
        var normalized = profile
        var boyCounter = 0
        var girlCounter = 0
        normalized.phoneNumber = PhoneNumberSupport.normalize(profile.phoneNumber)

        normalized.children = profile.children.map { child in
            var c = child
            let kind = c.avatarKind ?? .boy
            c.avatarKind = kind
            switch kind {
            case .boy:
                boyCounter += 1
                c.avatarOrdinal = boyCounter
            case .girl:
                girlCounter += 1
                c.avatarOrdinal = girlCounter
            }
            return c
        }
        return normalized
    }

    private func mergeRemoteRecords(_ remoteRecords: [RemoteRecord]) {
        guard !remoteRecords.isEmpty else { return }

        var byID: [UUID: AnalysisRecord] = [:]
        for record in records {
            byID[record.id] = record
        }
        for remote in remoteRecords {
            guard let id = UUID(uuidString: remote.id) else { continue }
            if byID[id] == nil {
                byID[id] = mapRemoteRecord(remote)
            }
        }

        let merged = byID.values.sorted { $0.input.createdAt > $1.input.createdAt }
        if merged.count != records.count {
            records = merged
            store.saveRecords(records)
        }
    }

    private func mapRemoteRecord(_ remote: RemoteRecord) -> AnalysisRecord {
        let actionItems = remote.analysis.actionItems.map {
            ActionItem(text: $0.text, confidence: 0.8, sourceSnippet: $0.source, isDone: false)
        }
        let deadlines = remote.analysis.deadlines.map {
            DeadlineItem(
                text: $0.text,
                dueDateText: ($0.dueDateText?.isEmpty == false ? $0.dueDateText! : "Date not explicit"),
                confidence: 0.78,
                sourceSnippet: $0.source
            )
        }
        let bring = remote.analysis.bringBuyItems.map {
            BringBuyItem(
                text: $0.text,
                dueDateText: ($0.dueDateText?.isEmpty == false ? $0.dueDateText! : "Date not explicit"),
                confidence: 0.78,
                sourceSnippet: $0.source
            )
        }

        let digest = DigestResult(
            id: UUID(uuidString: remote.id) ?? UUID(),
            createdAt: remote.createdAt,
            title: remote.input.prompt.isEmpty ? "Summary" : remote.input.prompt,
            outputLanguage: remote.analysis.targetLanguage,
            groupedByChild: [],
            familyWide: ChildDigest(
                childName: "General",
                summary: remote.analysis.summary.isEmpty ? ["No summary"] : remote.analysis.summary,
                actionItems: actionItems,
                deadlines: deadlines,
                bringBuyItems: bring,
                clarifyQuestions: remote.analysis.clarificationQuestions
            ),
            clarificationQuestions: []
        )

        let input = AnalysisInput(
            id: UUID(),
            createdAt: remote.createdAt,
            prompt: remote.input.prompt,
            textInput: remote.input.text,
            fileSummaries: [],
            relatedChildNames: remote.input.childNames,
            relatedChildName: remote.input.childNames.first
        )

        return AnalysisRecord(id: UUID(uuidString: remote.id) ?? UUID(), input: input, digest: digest)
    }
}
