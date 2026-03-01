import Foundation

enum AppLanguage: Equatable {
    case russian
    case english
    case hebrew

    init(preferredLanguage: String) {
        let lang = preferredLanguage.lowercased()
        if lang.contains("russian") || lang.contains("рус") {
            self = .russian
        } else if lang.contains("hebrew") || lang.contains("עבר") || lang.contains("иврит") {
            self = .hebrew
        } else {
            self = .english
        }
    }
}

struct DigestLocalization {
    let language: AppLanguage

    var screenTitle: String {
        switch language {
        case .russian: return "Сводка"
        case .english: return "Digest"
        case .hebrew: return "סיכום"
        }
    }

    var sectionWhatHappened: String {
        switch language {
        case .russian: return "Что произошло"
        case .english: return "What happened"
        case .hebrew: return "מה קרה"
        }
    }

    var sectionActions: String {
        switch language {
        case .russian: return "Что мне нужно сделать"
        case .english: return "What I must do"
        case .hebrew: return "מה צריך לעשות"
        }
    }

    var sectionDates: String {
        switch language {
        case .russian: return "Важные даты"
        case .english: return "Important dates"
        case .hebrew: return "תאריכים חשובים"
        }
    }

    var sectionBringBuy: String {
        switch language {
        case .russian: return "Принести / Купить"
        case .english: return "Bring / Buy"
        case .hebrew: return "להביא / לקנות"
        }
    }

    var sectionClarify: String {
        switch language {
        case .russian: return "Что уточнить"
        case .english: return "Questions to clarify"
        case .hebrew: return "מה צריך להבהיר"
        }
    }

    var noSummary: String {
        switch language {
        case .russian: return "Краткая сводка не найдена"
        case .english: return "No summary available"
        case .hebrew: return "לא נמצאה תמצית"
        }
    }

    var noActions: String {
        switch language {
        case .russian: return "Действия не найдены"
        case .english: return "No action items found"
        case .hebrew: return "לא נמצאו משימות"
        }
    }

    var noDeadlines: String {
        switch language {
        case .russian: return "Явные сроки не найдены"
        case .english: return "No explicit deadlines found"
        case .hebrew: return "לא נמצאו מועדים ברורים"
        }
    }

    var noBringBuy: String {
        switch language {
        case .russian: return "Список покупок/вещей не найден"
        case .english: return "No bring/buy items found"
        case .hebrew: return "לא נמצאה רשימת קניות/ציוד"
        }
    }

    var noClarifications: String {
        switch language {
        case .russian: return "Открытых вопросов нет"
        case .english: return "No outstanding clarification questions"
        case .hebrew: return "אין שאלות פתוחות"
        }
    }

    var sourceLabel: String {
        switch language {
        case .russian: return "Источник"
        case .english: return "Source"
        case .hebrew: return "מקור"
        }
    }

    var forChildPrefix: String {
        switch language {
        case .russian: return "Для"
        case .english: return "For"
        case .hebrew: return "עבור"
        }
    }

    var familyWideName: String {
        switch language {
        case .russian: return "Для всей семьи"
        case .english: return "Family-wide"
        case .hebrew: return "לכל המשפחה"
        }
    }

    var defaultDigestTitle: String {
        switch language {
        case .russian: return "Школьная сводка"
        case .english: return "School Digest"
        case .hebrew: return "סיכום בית ספר"
        }
    }

    var unclearChildPrompt: String {
        switch language {
        case .russian: return "Подтвердите, относится ли это к ребенку:"
        case .english: return "Confirm if any updates apply to child:"
        case .hebrew: return "נא לאשר אם זה שייך לילד/ה:"
        }
    }

    var classWideQuestion: String {
        switch language {
        case .russian: return "Часть сообщений относится ко всему классу. Для какого ребенка применить задачи?"
        case .english: return "Some messages look class-wide. Which child should receive these action items?"
        case .hebrew: return "חלק מההודעות לכל הכיתה. לאיזה ילד/ה לשייך את המשימות?"
        }
    }

    var allKidsOption: String {
        switch language {
        case .russian: return "Все дети"
        case .english: return "All kids"
        case .hebrew: return "כל הילדים"
        }
    }

    var clarificationsApplied: String {
        switch language {
        case .russian: return "Уточнения применены."
        case .english: return "Clarifications applied."
        case .hebrew: return "ההבהרות הוחלו."
        }
    }

    var repeatedTag: String {
        switch language {
        case .russian: return "повтор"
        case .english: return "duplicate"
        case .hebrew: return "כפול"
        }
    }

    var repeatedDetectedSummary: String {
        switch language {
        case .russian: return "Обнаружены повторяющиеся сообщения."
        case .english: return "Repeated messages detected."
        case .hebrew: return "זוהו הודעות חוזרות."
        }
    }

    var doneLabel: String {
        switch language {
        case .russian: return "Готово"
        case .english: return "Done"
        case .hebrew: return "בוצע"
        }
    }

    func dueDateText(from value: String) -> String {
        switch (language, value) {
        case (.russian, "Tomorrow"): return "Завтра"
        case (.russian, "Next week"): return "На следующей неделе"
        case (.russian, "Date not explicit"): return "Дата не указана"
        case (.hebrew, "Tomorrow"): return "מחר"
        case (.hebrew, "Next week"): return "בשבוע הבא"
        case (.hebrew, "Date not explicit"): return "אין תאריך מפורש"
        default: return value
        }
    }
}
