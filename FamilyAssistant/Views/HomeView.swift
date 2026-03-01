import SwiftUI

struct HomeView: View {
    @ObservedObject var viewModel: AppViewModel
    @State private var showComposer = false

    private var todayActions: [ActionItem] {
        Array(viewModel.records.first?.digest.familyWide.actionItems.prefix(3) ?? [])
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                headerCard
                    .transition(.move(edge: .top).combined(with: .opacity))

                actionCard
                    .transition(.opacity)

                statusCard
                    .transition(.opacity)
            }
            .padding(20)
            .padding(.bottom, 110)
            .animation(.easeOut(duration: 0.24), value: viewModel.records.count)
        }
        .appCanvas()
        .navigationTitle("Family Assistant")
        .safeAreaInset(edge: .bottom) {
            Button {
                withAnimation(.spring(response: 0.35, dampingFraction: 0.9)) {
                    showComposer = true
                }
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: "sparkles")
                    Text("Analyze New Update")
                        .fontWeight(.semibold)
                }
                .font(.headline)
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 56)
                .background(
                    LinearGradient(
                        colors: [AppTheme.textPrimary, AppTheme.textPrimary.opacity(0.85)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                .shadow(color: Color.black.opacity(0.18), radius: 18, y: 6)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 10)
            .background(.ultraThinMaterial)
        }
        .sheet(isPresented: $showComposer) {
            NavigationStack {
                NewAnalysisView(viewModel: viewModel) {
                    showComposer = false
                }
            }
            .presentationDetents([.large])
        }
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Today at a glance")
                .font(.title2.weight(.bold))
                .foregroundStyle(AppTheme.textPrimary)
            Text("Keep school updates actionable in under a minute.")
                .foregroundStyle(AppTheme.textSecondary)
            HStack(spacing: 10) {
                metricPill(title: "Kids", value: "\(viewModel.profile.children.count)")
                metricPill(title: "Digests", value: "\(viewModel.records.count)")
            }
            .padding(.top, 4)

            if !viewModel.profile.children.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(viewModel.profile.children) { child in
                            HStack(spacing: 6) {
                                ChildAvatarBadge(child: child, size: 24)
                                Text(child.name)
                                    .font(.caption.weight(.semibold))
                            }
                            .padding(.vertical, 8)
                            .padding(.horizontal, 10)
                            .background(Color.white.opacity(0.5))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private var actionCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Urgent actions")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            if todayActions.isEmpty {
                Text("No urgent actions yet. Run an analysis to populate this area.")
                    .foregroundStyle(AppTheme.textSecondary)
            } else {
                ForEach(todayActions) { item in
                    HStack(alignment: .top, spacing: 10) {
                        Circle()
                            .fill(AppTheme.textPrimary.opacity(0.85))
                            .frame(width: 7, height: 7)
                            .padding(.top, 8)
                        Text(item.text)
                            .foregroundStyle(AppTheme.textPrimary)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private var statusCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Workflow")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)
            Text("1. Add school info\n2. Analyze\n3. Get clear tasks by child")
                .foregroundStyle(AppTheme.textSecondary)
                .multilineTextAlignment(.leading)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private func metricPill(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(.headline.weight(.bold))
                .foregroundStyle(AppTheme.textPrimary)
            Text(title)
                .font(.caption)
                .foregroundStyle(AppTheme.textSecondary)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 12)
        .background(Color.white.opacity(0.45))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}
