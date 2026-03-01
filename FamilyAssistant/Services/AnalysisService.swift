import Foundation

protocol AnalysisServicing {
    func analyze(input: AnalysisInput, profile: FamilyProfile) async -> DigestResult
}

final class BackendAnalysisService: AnalysisServicing {
    private let fallback: AnalysisServicing

    init(fallback: AnalysisServicing = LocalHeuristicAnalysisService()) {
        self.fallback = fallback
    }

    func analyze(input: AnalysisInput, profile: FamilyProfile) async -> DigestResult {
        guard let baseURL = BackendConfig.baseURL
        else {
            return await fallback.analyze(input: input, profile: profile)
        }

        do {
            let response = try await requestAnalyze(input: input, profile: profile, baseURL: baseURL)
            return mapToDigest(response: response, input: input, profile: profile)
        } catch {
            var local = await fallback.analyze(input: input, profile: profile)
            let localization = DigestLocalization(language: AppLanguage(preferredLanguage: profile.preferredLanguage))
            local.familyWide.summary.insert(
                errorMessage(localization: localization, error: error, baseURL: baseURL),
                at: 0
            )
            return local
        }
    }

    private func requestAnalyze(input: AnalysisInput, profile: FamilyProfile, baseURL: URL) async throws -> BackendAnalyzeResponse {
        let combinedText = ([input.textInput] + input.fileSummaries.map(\.extractedText))
            .joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let requestBody = BackendAnalyzeRequest(
            clientRecordID: input.id.uuidString,
            prompt: input.prompt,
            text: combinedText,
            targetLanguage: profile.preferredLanguage,
            childNames: requestedChildNames(input: input, profile: profile),
            ownerPhone: PhoneNumberSupport.normalize(profile.phoneNumber),
            sourceChannel: "app"
        )

        var request = URLRequest(url: baseURL.appending(path: "v1/analyze"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 45
        request.httpBody = try JSONEncoder().encode(requestBody)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw NetworkError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? "<empty>"
            throw NetworkError.httpStatus(http.statusCode, body)
        }

        do {
            return try JSONDecoder().decode(BackendAnalyzeResponse.self, from: data)
        } catch {
            let body = String(data: data, encoding: .utf8) ?? "<non-utf8>"
            throw NetworkError.decodingFailed("\(error.localizedDescription). body=\(body)")
        }
    }

    private func mapToDigest(response: BackendAnalyzeResponse, input: AnalysisInput, profile: FamilyProfile) -> DigestResult {
        let localization = DigestLocalization(language: AppLanguage(preferredLanguage: profile.preferredLanguage))

        let actionItemsWithDup = markDuplicates(response.actionItems, localization: localization)
        let deadlinesWithDup = markDuplicates(response.deadlines, localization: localization)
        let bringWithDup = markDuplicates(response.bringBuyItems, localization: localization)

        let mappedActions: [(action: ActionItem, child: String?)] = actionItemsWithDup.map {
            (
                action: ActionItem(text: $0.text, confidence: 0.8, sourceSnippet: $0.source, isDone: false),
                child: $0.child
            )
        }
        let familyActions = mappedActions.map { $0.action }

        let familyDeadlines = deadlinesWithDup.map {
            DeadlineItem(
                text: $0.text,
                dueDateText: $0.dueDateText ?? "Date not explicit",
                confidence: 0.78,
                sourceSnippet: $0.source
            )
        }

        let familyBring = bringWithDup.map {
            BringBuyItem(
                text: $0.text,
                dueDateText: $0.dueDateText ?? "Date not explicit",
                confidence: 0.78,
                sourceSnippet: $0.source
            )
        }

        let contextChildren = contextChildren(input: input, profile: profile)

        let children = contextChildren.map { child -> ChildDigest in
            let childActions = mappedActions.filter { matchesChild($0.child, childName: child.name) }.map {
                $0.action
            }
            let childDeadlines = deadlinesWithDup.filter { matchesChild($0.child, childName: child.name) }.map {
                DeadlineItem(text: $0.text, dueDateText: $0.dueDateText ?? "Date not explicit", confidence: 0.78, sourceSnippet: $0.source)
            }
            let childBring = bringWithDup.filter { matchesChild($0.child, childName: child.name) }.map {
                BringBuyItem(text: $0.text, dueDateText: $0.dueDateText ?? "Date not explicit", confidence: 0.78, sourceSnippet: $0.source)
            }

            return ChildDigest(
                childName: child.name,
                summary: childActions.isEmpty && childDeadlines.isEmpty && childBring.isEmpty ? [localization.noSummary] : response.summary,
                actionItems: childActions,
                deadlines: childDeadlines,
                bringBuyItems: childBring,
                clarifyQuestions: []
            )
        }

        let clarificationQuestions = response.clarificationQuestions.map {
            ClarificationQuestion(
                question: $0,
                options: localizedYesNo(localization.language),
                selectedOption: nil
            )
        }

        var summary = response.summary.ifEmpty([localization.noSummary])
        if hasDuplicates(actionItemsWithDup) || hasDuplicates(deadlinesWithDup) || hasDuplicates(bringWithDup) {
            summary.insert(localization.repeatedDetectedSummary, at: 0)
        }

        return DigestResult(
            title: input.prompt.isEmpty ? localization.defaultDigestTitle : input.prompt,
            outputLanguage: profile.preferredLanguage,
            groupedByChild: children,
            familyWide: ChildDigest(
                childName: localization.familyWideName,
                summary: summary,
                actionItems: familyActions,
                deadlines: familyDeadlines,
                bringBuyItems: familyBring,
                clarifyQuestions: response.clarificationQuestions
            ),
            clarificationQuestions: clarificationQuestions
        )
    }

    private func matchesChild(_ backendChild: String?, childName: String) -> Bool {
        guard let backendChild else { return false }
        return backendChild.caseInsensitiveCompare(childName) == .orderedSame
    }

    private func errorMessage(localization: DigestLocalization, error: Error, baseURL: URL) -> String {
        let details = (error as NSError).localizedDescription
        switch localization.language {
        case .russian:
            return "Backend недоступен (\(baseURL.absoluteString)): \(details). Показан локальный черновой анализ."
        case .english:
            return "Backend unavailable (\(baseURL.absoluteString)): \(details). Showing local fallback analysis."
        case .hebrew:
            return "ה־Backend לא זמין (\(baseURL.absoluteString)): \(details). מוצג ניתוח מקומי בסיסי."
        }
    }

    private func localizedYesNo(_ language: AppLanguage) -> [String] {
        switch language {
        case .russian: return ["Да", "Нет"]
        case .english: return ["Yes", "No"]
        case .hebrew: return ["כן", "לא"]
        }
    }

    private func markDuplicates(_ items: [BackendAnalyzeResponse.Item], localization: DigestLocalization) -> [BackendAnalyzeResponse.Item] {
        var seen: Set<String> = []
        return items.map { item in
            let key = normalizeDuplicateKey(item.source.isEmpty ? item.text : item.source)
            let isDup = !seen.insert(key).inserted
            guard isDup else { return item }
            return BackendAnalyzeResponse.Item(
                text: item.text + " (\(localization.repeatedTag))",
                dueDateText: item.dueDateText,
                child: item.child,
                source: item.source
            )
        }
    }

    private func hasDuplicates(_ items: [BackendAnalyzeResponse.Item]) -> Bool {
        let keys = items.map { normalizeDuplicateKey($0.source.isEmpty ? $0.text : $0.source) }
        return Set(keys).count < keys.count
    }

    private func normalizeDuplicateKey(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private func requestedChildNames(input: AnalysisInput, profile: FamilyProfile) -> [String] {
        if let related = input.relatedChildNames {
            return related
        }
        if let selected = input.relatedChildName?.trimmingCharacters(in: .whitespacesAndNewlines), !selected.isEmpty {
            return [selected]
        }
        return profile.children.map(\.name)
    }

    private func contextChildren(input: AnalysisInput, profile: FamilyProfile) -> [ChildProfile] {
        if let related = input.relatedChildNames {
            if related.isEmpty { return [] }
            let lower = Set(related.map { $0.lowercased() })
            return profile.children.filter { lower.contains($0.name.lowercased()) }
        }

        if let selected = input.relatedChildName?.trimmingCharacters(in: .whitespacesAndNewlines), !selected.isEmpty {
            return profile.children.filter { $0.name.caseInsensitiveCompare(selected) == .orderedSame }
        }

        return profile.children
    }
}

final class LocalHeuristicAnalysisService: AnalysisServicing {
    func analyze(input: AnalysisInput, profile: FamilyProfile) async -> DigestResult {
        let localization = DigestLocalization(language: AppLanguage(preferredLanguage: profile.preferredLanguage))
        let combined = ([input.textInput] + input.fileSummaries.map(\.extractedText)).joined(separator: "\n")
        let lines = combined
            .split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        let actions = lines.filter { containsAny($0.lowercased(), tokens: ["bring", "sign", "pay", "submit", "need to", "required", "must"]) }
        let dates = lines.filter { containsAny($0.lowercased(), tokens: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "tomorrow", "next week", "/", "."]) }
        let bring = lines.filter { containsAny($0.lowercased(), tokens: ["bring", "buy", "pack", "snack", "uniform", "notebook", "scissors"]) }

        return DigestResult(
            title: input.prompt.isEmpty ? localization.defaultDigestTitle : input.prompt,
            outputLanguage: profile.preferredLanguage,
            groupedByChild: [],
            familyWide: ChildDigest(
                childName: localization.familyWideName,
                summary: Array(lines.prefix(3)).ifEmpty([localization.noSummary]),
                actionItems: actions.map { ActionItem(text: $0, confidence: 0.6, sourceSnippet: $0, isDone: false) },
                deadlines: dates.map { DeadlineItem(text: $0, dueDateText: "Date not explicit", confidence: 0.6, sourceSnippet: $0) },
                bringBuyItems: bring.map { BringBuyItem(text: $0, dueDateText: "Date not explicit", confidence: 0.6, sourceSnippet: $0) },
                clarifyQuestions: []
            ),
            clarificationQuestions: []
        )
    }

    private func containsAny(_ line: String, tokens: [String]) -> Bool {
        tokens.contains { token in
            !token.isEmpty && line.contains(token)
        }
    }
}

private struct BackendAnalyzeRequest: Encodable {
    let clientRecordID: String
    let prompt: String
    let text: String
    let targetLanguage: String
    let childNames: [String]
    let ownerPhone: String
    let sourceChannel: String
}

private struct BackendAnalyzeResponse: Decodable {
    struct Item: Decodable {
        let text: String
        let dueDateText: String?
        let child: String?
        let source: String
    }

    let summary: [String]
    let actionItems: [Item]
    let deadlines: [Item]
    let bringBuyItems: [Item]
    let clarificationQuestions: [String]
}

private enum NetworkError: Error {
    case invalidResponse
    case httpStatus(Int, String)
    case decodingFailed(String)
}

extension NetworkError: LocalizedError {
    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "Invalid response from backend"
        case let .httpStatus(status, body):
            return "HTTP \(status): \(body)"
        case let .decodingFailed(details):
            return "Decoding failed: \(details)"
        }
    }
}

private extension Array {
    func ifEmpty(_ fallback: [Element]) -> [Element] {
        isEmpty ? fallback : self
    }
}
