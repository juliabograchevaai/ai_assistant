import SwiftUI

struct OnboardingView: View {
    @ObservedObject var viewModel: AppViewModel

    @State private var language = "English"
    @State private var phoneNumber = ""

    @State private var childName = ""
    @State private var childGrade = ""
    @State private var selectedAvatarKind: ChildAvatarKind = .boy
    @State private var selectedPresetID: String = AvatarCatalog.defaultPreset(for: .boy).id
    @State private var children: [ChildProfile] = []

    private let languageOptions = ["English", "Русский", "עברית"]

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                header
                languageCard
                phoneCard
                childrenCard
            }
            .padding(20)
            .padding(.bottom, 110)
        }
        .appCanvas()
        .safeAreaInset(edge: .bottom) {
            Button {
                var profile = FamilyProfile.empty
                profile.preferredLanguage = language
                profile.phoneNumber = PhoneNumberSupport.normalize(phoneNumber)
                profile.children = children
                viewModel.saveProfile(profile)
            } label: {
                Text("Start using assistant")
                    .font(.headline.weight(.semibold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 56)
                    .background(AppTheme.textPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
            .disabled(children.isEmpty)
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 10)
            .background(.ultraThinMaterial)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Welcome")
                .font(.largeTitle.weight(.bold))
                .foregroundStyle(AppTheme.textPrimary)
            Text("Add children and choose language.")
                .foregroundStyle(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var phoneCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("WhatsApp number")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            TextField("+972501234567", text: $phoneNumber)
                .keyboardType(.phonePad)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(12)
                .background(Color.white.opacity(0.6))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            Text("Use the same number that sends messages to your bot. This links WhatsApp and app inbox.")
                .font(.caption)
                .foregroundStyle(AppTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private var languageCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("App language")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            Picker("Language", selection: $language) {
                ForEach(languageOptions, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
            .pickerStyle(.segmented)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
    }

    private var childrenCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Children")
                .font(.headline)
                .foregroundStyle(AppTheme.textPrimary)

            HStack(spacing: 10) {
                TextField("Child name", text: $childName)
                    .padding(12)
                    .background(Color.white.opacity(0.6))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                TextField("Class / group", text: $childGrade)
                    .padding(12)
                    .background(Color.white.opacity(0.6))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }

            Picker("Avatar kind", selection: $selectedAvatarKind) {
                Text("Boy").tag(ChildAvatarKind.boy)
                Text("Girl").tag(ChildAvatarKind.girl)
            }
            .pickerStyle(.segmented)
            .onChange(of: selectedAvatarKind) { _, newKind in
                selectedPresetID = AvatarCatalog.defaultPreset(for: newKind).id
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(AvatarCatalog.presets(for: selectedAvatarKind)) { preset in
                        Button {
                            selectedPresetID = preset.id
                        } label: {
                            ChildAvatarBadge(
                                child: ChildProfile(
                                    name: childName.isEmpty ? "Kid" : childName,
                                    nickname: "",
                                    gradeOrGroup: "",
                                    avatarKind: selectedAvatarKind,
                                    avatarOrdinal: nil,
                                    avatarPresetID: preset.id,
                                    primaryOrganizationID: nil,
                                    activityGroupIDs: []
                                ),
                                size: 56
                            )
                            .padding(6)
                            .background(
                                selectedPresetID == preset.id ? Color.white.opacity(0.86) : Color.white.opacity(0.55)
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            Button {
                addChild()
            } label: {
                HStack {
                    Image(systemName: "plus")
                    Text("Add child")
                        .fontWeight(.semibold)
                }
                .foregroundStyle(AppTheme.textPrimary)
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(Color.white.opacity(0.55))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }

            if children.isEmpty {
                Text("No children added yet")
                    .foregroundStyle(AppTheme.textSecondary)
            } else {
                ForEach(children) { child in
                    HStack(spacing: 10) {
                        ChildAvatarBadge(child: child, size: 34)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(child.name)
                                .foregroundStyle(AppTheme.textPrimary)
                            Text(child.gradeOrGroup.isEmpty ? "No class" : child.gradeOrGroup)
                                .font(.caption)
                                .foregroundStyle(AppTheme.textSecondary)
                        }
                        Spacer()
                        Button(role: .destructive) {
                            children.removeAll { $0.id == child.id }
                        } label: {
                            Image(systemName: "trash")
                                .foregroundStyle(.red.opacity(0.85))
                        }
                        .buttonStyle(.plain)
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

    private func addChild() {
        let name = childName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }

        let sameKindCount = children.filter { ($0.avatarKind ?? .boy) == selectedAvatarKind }.count
        withAnimation(.easeOut(duration: 0.18)) {
            children.append(
                ChildProfile(
                    name: name,
                    nickname: "",
                    gradeOrGroup: childGrade.trimmingCharacters(in: .whitespacesAndNewlines),
                    avatarKind: selectedAvatarKind,
                    avatarOrdinal: sameKindCount + 1,
                    avatarPresetID: selectedPresetID,
                    primaryOrganizationID: nil,
                    activityGroupIDs: []
                )
            )
        }
        childName = ""
        childGrade = ""
    }
}
