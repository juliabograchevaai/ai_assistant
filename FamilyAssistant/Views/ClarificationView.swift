import SwiftUI

struct ClarificationView: View {
    @ObservedObject var viewModel: AppViewModel
    let input: AnalysisInput
    let onDone: () -> Void

    @State private var questions: [ClarificationQuestion] = []

    var body: some View {
        Form {
            ForEach(Array(questions.enumerated()), id: \.element.id) { index, question in
                Section(question.question) {
                    Picker("Answer", selection: binding(for: index)) {
                        Text("Select").tag(Optional<String>.none)
                        ForEach(question.options, id: \.self) { option in
                            Text(option).tag(Optional(option))
                        }
                    }
                    .pickerStyle(.menu)
                }
            }

            Section {
                Button("Finalize digest") {
                    Task {
                        await viewModel.finalizeWithClarifications(input: input, answers: questions)
                        onDone()
                    }
                }
                .disabled(!questions.allSatisfy { $0.selectedOption != nil })
            }
        }
        .navigationTitle("Confirm Details")
        .onAppear {
            questions = viewModel.currentQuestions
        }
    }

    private func binding(for index: Int) -> Binding<String?> {
        Binding(
            get: { questions[index].selectedOption },
            set: { questions[index].selectedOption = $0 }
        )
    }
}
