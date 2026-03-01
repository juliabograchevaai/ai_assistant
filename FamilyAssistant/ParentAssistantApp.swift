import SwiftUI

@main
struct ParentAssistantApp: App {
    @StateObject private var viewModel = AppViewModel()

    var body: some Scene {
        WindowGroup {
            if viewModel.isProfileReady {
                MainTabView(viewModel: viewModel)
            } else {
                OnboardingView(viewModel: viewModel)
            }
        }
    }
}
