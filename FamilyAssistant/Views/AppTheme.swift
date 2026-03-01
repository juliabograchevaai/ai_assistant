import SwiftUI

enum AppTheme {
    static let background = Color(red: 0.96, green: 0.97, blue: 0.99)
    static let accentA = Color(red: 0.49, green: 0.77, blue: 0.99)
    static let accentB = Color(red: 0.72, green: 0.93, blue: 0.85)
    static let textPrimary = Color(red: 0.10, green: 0.12, blue: 0.17)
    static let textSecondary = Color(red: 0.39, green: 0.43, blue: 0.52)
    static let cardFill = Color.white.opacity(0.62)
    static let cardBorder = Color.white.opacity(0.45)
}

struct GlassCardModifier: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(.ultraThinMaterial)
            .background(AppTheme.cardFill)
            .overlay(
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .stroke(AppTheme.cardBorder, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .shadow(color: Color.black.opacity(0.08), radius: 16, y: 6)
    }
}

extension View {
    func glassCard() -> some View {
        modifier(GlassCardModifier())
    }

    func appCanvas() -> some View {
        background(
            ZStack {
                AppTheme.background.ignoresSafeArea()
                LinearGradient(
                    colors: [AppTheme.accentA.opacity(0.24), AppTheme.accentB.opacity(0.18), .clear],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .ignoresSafeArea()
            }
        )
    }
}
