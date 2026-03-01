import SwiftUI

struct SettingsView: View {
    @ObservedObject var viewModel: AppViewModel

    @State private var language: String = ""
    @State private var phoneNumber: String = ""
    @State private var showDeleteAlert = false
    private let languageOptions = ["English", "Русский", "עברית"]

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Preferences")
                        .font(.headline)
                        .foregroundStyle(AppTheme.textPrimary)

                    Picker("Default language", selection: $language) {
                        ForEach(languageOptions, id: \.self) { option in
                            Text(option).tag(option)
                        }
                    }
                    .pickerStyle(.segmented)

                    TextField("+972501234567", text: $phoneNumber)
                        .keyboardType(.phonePad)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .padding(12)
                        .background(Color.white.opacity(0.6))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                    Button {
                        var profile = viewModel.profile
                        profile.preferredLanguage = language.trimmingCharacters(in: .whitespacesAndNewlines)
                        profile.phoneNumber = PhoneNumberSupport.normalize(phoneNumber)
                        viewModel.saveProfile(profile)
                        Task { await viewModel.syncRemoteRecords() }
                    } label: {
                        Text("Save settings")
                            .fontWeight(.semibold)
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 52)
                            .background(AppTheme.textPrimary)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .glassCard()

                VStack(alignment: .leading, spacing: 10) {
                    Text("Privacy")
                        .font(.headline)
                        .foregroundStyle(AppTheme.textPrimary)
                    Text("Data is stored locally on this device until you delete it.")
                        .foregroundStyle(AppTheme.textSecondary)
                    Button(role: .destructive) {
                        showDeleteAlert = true
                    } label: {
                        Text("Delete all local data")
                            .fontWeight(.semibold)
                            .frame(maxWidth: .infinity)
                            .frame(height: 52)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.red.opacity(0.9))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .glassCard()
            }
            .padding(20)
            .padding(.bottom, 36)
        }
        .appCanvas()
        .navigationTitle("Profile")
        .onAppear {
            let current = viewModel.profile.preferredLanguage
            language = languageOptions.contains(current) ? current : "English"
            phoneNumber = viewModel.profile.phoneNumber
        }
        .alert("Delete all local data?", isPresented: $showDeleteAlert) {
            Button("Delete", role: .destructive) {
                viewModel.clearAllData()
            }
            Button("Cancel", role: .cancel) {}
        }
    }
}
