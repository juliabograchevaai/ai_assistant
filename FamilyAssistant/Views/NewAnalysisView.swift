import SwiftUI
import UniformTypeIdentifiers

struct NewAnalysisView: View {
    @ObservedObject var viewModel: AppViewModel
    var onFinished: (() -> Void)?

    @Environment(\.dismiss) private var dismiss

    @State private var noChildContext = false
    @State private var selectedChildIDs: Set<UUID> = []

    @State private var textInput = ""
    @State private var files: [InputFileSummary] = []
    @State private var showImporter = false
    @State private var showResult = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                contextCard
                inputCard
            }
            .padding(20)
            .padding(.bottom, 110)
        }
        .appCanvas()
        .navigationTitle("New Analysis")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button("Close") { dismiss() }
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button {
                Task {
                    let relatedNames = selectedChildNames()
                    let input = AnalysisInput(
                        prompt: relatedNames.isEmpty ? "" : "Update for \(relatedNames.joined(separator: ", "))",
                        textInput: textInput,
                        fileSummaries: files,
                        relatedChildNames: relatedNames,
                        relatedChildName: relatedNames.first
                    )
                    await viewModel.analyze(input: input)
                    showResult = viewModel.latestResult != nil
                    onFinished?()
                }
            } label: {
                HStack(spacing: 10) {
                    if viewModel.inProgress {
                        ProgressView().tint(.white)
                    } else {
                        Image(systemName: "bolt.fill")
                    }
                    Text(viewModel.inProgress ? "Analyzing..." : "Analyze")
                        .fontWeight(.semibold)
                }
                .font(.headline)
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 56)
                .background(
                    LinearGradient(
                        colors: [AppTheme.textPrimary, AppTheme.textPrimary.opacity(0.84)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
            .disabled(viewModel.inProgress || !isContextValid || (textInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && files.isEmpty))
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 10)
            .background(.ultraThinMaterial)
        }
        .navigationDestination(isPresented: $showResult) {
            if let record = viewModel.records.first {
                ResultView(digest: record.digest, recordID: record.id, viewModel: viewModel)
            } else if let digest = viewModel.latestResult {
                ResultView(digest: digest, recordID: nil, viewModel: nil)
            } else {
                Text("No result available")
            }
        }
        .fileImporter(
            isPresented: $showImporter,
            allowedContentTypes: [.pdf, .image],
            allowsMultipleSelection: true
        ) { result in
            guard case .success(let urls) = result else { return }
            withAnimation(.easeOut(duration: 0.18)) {
                for url in urls {
                    let kind: InputFileSummary.Kind = url.pathExtension.lowercased() == "pdf" ? .pdf : .image
                    files.append(
                        InputFileSummary(
                            fileName: url.lastPathComponent,
                            kind: kind,
                            extractedText: "Extracted text placeholder from \(url.lastPathComponent)."
                        )
                    )
                }
            }
        }
        .onAppear {
            // No implicit selection to keep context explicit.
        }
    }

    private var contextCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Who is this about?")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Button {
                        withAnimation(.easeInOut(duration: 0.15)) {
                            noChildContext = true
                            selectedChildIDs.removeAll()
                        }
                    } label: {
                        Text("General")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(noChildContext ? .white : AppTheme.textPrimary)
                            .padding(.vertical, 8)
                            .padding(.horizontal, 12)
                            .background(noChildContext ? AppTheme.textPrimary : Color.white.opacity(0.55))
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)

                    ForEach(viewModel.profile.children) { child in
                        multiChildChip(child)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private var inputCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Add information")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            TextEditor(text: $textInput)
                .frame(minHeight: 180)
                .padding(8)
                .background(Color.white.opacity(0.62))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            Button {
                showImporter = true
            } label: {
                HStack {
                    Image(systemName: "paperclip")
                    Text("Upload image/PDF").fontWeight(.semibold)
                }
                .foregroundStyle(AppTheme.textPrimary)
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(Color.white.opacity(0.55))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }

            if files.isEmpty {
                Text("No files attached yet")
                    .foregroundStyle(AppTheme.textSecondary)
            } else {
                ForEach(files) { file in
                    HStack {
                        Image(systemName: file.kind == .pdf ? "doc.richtext" : "photo")
                            .foregroundStyle(AppTheme.textPrimary.opacity(0.8))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(file.fileName).foregroundStyle(AppTheme.textPrimary)
                            Text(file.kind.rawValue.uppercased())
                                .font(.caption)
                                .foregroundStyle(AppTheme.textSecondary)
                        }
                        Spacer()
                    }
                    .padding(12)
                    .background(Color.white.opacity(0.45))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private func multiChildChip(_ child: ChildProfile) -> some View {
        let isSelected = selectedChildIDs.contains(child.id)
        return Button {
            noChildContext = false
            if isSelected {
                selectedChildIDs.remove(child.id)
            } else {
                if selectedChildIDs.isEmpty {
                    selectedChildIDs = [child.id]
                } else {
                    selectedChildIDs.insert(child.id)
                }
            }
        } label: {
            HStack(spacing: 6) {
                ChildAvatarBadge(child: child, size: 20)
                Text(child.name)
                    .font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(isSelected ? .white : AppTheme.textPrimary)
            .padding(.vertical, 8)
            .padding(.horizontal, 10)
            .background(isSelected ? AppTheme.textPrimary : Color.white.opacity(0.55))
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func selectedChildNames() -> [String] {
        if noChildContext {
            return []
        }
        return viewModel.profile.children.filter { selectedChildIDs.contains($0.id) }.map(\.name)
    }

    private var isContextValid: Bool {
        if noChildContext { return true }
        return !selectedChildIDs.isEmpty
    }
}
