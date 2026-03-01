import SwiftUI

struct ResultView: View {
    @State private var localDigest: DigestResult
    var recordID: UUID?
    var viewModel: AppViewModel?

    init(digest: DigestResult, recordID: UUID?, viewModel: AppViewModel?) {
        _localDigest = State(initialValue: digest)
        self.recordID = recordID
        self.viewModel = viewModel
    }

    private var localization: DigestLocalization {
        DigestLocalization(language: AppLanguage(preferredLanguage: localDigest.outputLanguage ?? "English"))
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                sectionCard(localization.sectionWhatHappened) {
                    rows(localDigest.familyWide.summary, empty: localization.noSummary)
                }

                sectionCard(localization.sectionActions) {
                    if localDigest.familyWide.actionItems.isEmpty {
                        Text(localization.noActions)
                            .foregroundStyle(AppTheme.textSecondary)
                    } else {
                        ForEach(localDigest.familyWide.actionItems) { item in
                            VStack(alignment: .leading, spacing: 5) {
                                HStack(alignment: .top, spacing: 10) {
                                    doneToggle(for: item)
                                    Text(item.text)
                                        .foregroundStyle((item.isDone ?? false) ? AppTheme.textSecondary : AppTheme.textPrimary)
                                        .strikethrough(item.isDone ?? false)
                                }
                                Text("\(localization.sourceLabel): \(item.sourceSnippet)")
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.textSecondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 4)
                        }
                    }
                }

                sectionCard(localization.sectionDates) {
                    if localDigest.familyWide.deadlines.isEmpty {
                        Text(localization.noDeadlines)
                            .foregroundStyle(AppTheme.textSecondary)
                    } else {
                        ForEach(localDigest.familyWide.deadlines) { item in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.text)
                                Text(item.dueDateText)
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.textSecondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }

                sectionCard(localization.sectionBringBuy) {
                    if localDigest.familyWide.bringBuyItems.isEmpty {
                        Text(localization.noBringBuy)
                            .foregroundStyle(AppTheme.textSecondary)
                    } else {
                        ForEach(localDigest.familyWide.bringBuyItems) { item in
                            Text(item.text)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }

                sectionCard(localization.sectionClarify) {
                    rows(localDigest.familyWide.clarifyQuestions, empty: localization.noClarifications)
                }

                ForEach(localDigest.groupedByChild) { childDigest in
                    sectionCard("\(localization.forChildPrefix) \(childDigest.childName)") {
                        if childDigest.actionItems.isEmpty {
                            Text(localization.noActions)
                                .foregroundStyle(AppTheme.textSecondary)
                        } else {
                            ForEach(childDigest.actionItems) { item in
                                HStack(alignment: .top, spacing: 10) {
                                    doneToggle(for: item)
                                    Text(item.text)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .foregroundStyle((item.isDone ?? false) ? AppTheme.textSecondary : AppTheme.textPrimary)
                                        .strikethrough(item.isDone ?? false)
                                }
                            }
                        }
                    }
                }
            }
            .padding(20)
            .padding(.bottom, 40)
        }
        .appCanvas()
        .navigationTitle(localization.screenTitle)
    }

    @ViewBuilder
    private func sectionCard<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    @ViewBuilder
    private func rows(_ values: [String], empty: String) -> some View {
        if values.isEmpty {
            Text(empty)
                .foregroundStyle(AppTheme.textSecondary)
        } else {
            ForEach(values, id: \.self) { row in
                Text(row)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    @ViewBuilder
    private func doneToggle(for item: ActionItem) -> some View {
        let isDone = item.isDone ?? false
        Button {
            if let index = localDigest.familyWide.actionItems.firstIndex(where: { $0.id == item.id }) {
                localDigest.familyWide.actionItems[index].isDone = !isDone
            }
            for childIndex in localDigest.groupedByChild.indices {
                if let childActionIndex = localDigest.groupedByChild[childIndex].actionItems.firstIndex(where: { $0.id == item.id }) {
                    localDigest.groupedByChild[childIndex].actionItems[childActionIndex].isDone = !isDone
                }
            }
            guard let recordID, let viewModel else { return }
            withAnimation(.easeInOut(duration: 0.16)) {
                viewModel.toggleActionDone(recordID: recordID, actionID: item.id)
            }
        } label: {
            Image(systemName: isDone ? "checkmark.circle.fill" : "circle")
                .font(.title3)
                .foregroundStyle(isDone ? Color.green : AppTheme.textSecondary)
                .padding(.top, 1)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(localization.doneLabel)
    }
}
