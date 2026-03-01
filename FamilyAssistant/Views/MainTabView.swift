import SwiftUI

struct MainTabView: View {
    @ObservedObject var viewModel: AppViewModel

    var body: some View {
        TabView {
            NavigationStack {
                HomeView(viewModel: viewModel)
            }
            .tabItem {
                Label("Home", systemImage: "house")
            }

            NavigationStack {
                InboxView(viewModel: viewModel)
            }
            .tabItem {
                Label("Inbox", systemImage: "tray.full")
            }

            NavigationStack {
                CalendarView(viewModel: viewModel)
            }
            .tabItem {
                Label("Calendar", systemImage: "calendar")
            }

            NavigationStack {
                SettingsView(viewModel: viewModel)
            }
            .tabItem {
                Label("Profile", systemImage: "person.circle")
            }
        }
        .tint(AppTheme.textPrimary)
        .task {
            await viewModel.syncRemoteRecords()
        }
    }
}

struct InboxView: View {
    @ObservedObject var viewModel: AppViewModel

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                if viewModel.records.isEmpty {
                    Text("No digests yet")
                        .foregroundStyle(AppTheme.textSecondary)
                        .padding(.top, 24)
                }

                ForEach(viewModel.records) { record in
                    NavigationLink {
                        ResultView(digest: record.digest, recordID: record.id, viewModel: viewModel)
                    } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(record.digest.title)
                                .font(.headline)
                                .foregroundStyle(AppTheme.textPrimary)
                            Text(record.input.createdAt.formatted(date: .abbreviated, time: .shortened))
                                .font(.footnote)
                                .foregroundStyle(AppTheme.textSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .glassCard()
                    }
                    .buttonStyle(.plain)
                    .contextMenu {
                        Button(role: .destructive) {
                            viewModel.deleteRecord(id: record.id)
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
            }
            .padding(20)
        }
        .appCanvas()
        .navigationTitle("Inbox")
        .refreshable {
            await viewModel.syncRemoteRecords()
        }
    }
}

struct CalendarView: View {
    @ObservedObject var viewModel: AppViewModel

    private var deadlines: [DeadlineItem] {
        viewModel.records.flatMap { $0.digest.familyWide.deadlines }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if deadlines.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("No upcoming items")
                            .font(.headline)
                            .foregroundStyle(AppTheme.textPrimary)
                        Text("Analyze messages to fill your family agenda.")
                            .foregroundStyle(AppTheme.textSecondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .glassCard()
                } else {
                    ForEach(Array(deadlines.enumerated()), id: \.offset) { _, item in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(item.text)
                                .font(.headline)
                                .foregroundStyle(AppTheme.textPrimary)
                            Text(item.dueDateText)
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.textSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .glassCard()
                    }
                }
            }
            .padding(20)
            .padding(.bottom, 90)
        }
        .appCanvas()
        .navigationTitle("Calendar")
    }
}
