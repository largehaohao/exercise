import Foundation
import SwiftData

@Model
final class SessionItem {
    var session: TrainingSession?
    var exercise: Exercise?
    var name: String
    var categoryName: String
    var groupLabel: String
    var completed: Bool
    var note: String?
    var sortOrder: Int

    init(
        session: TrainingSession? = nil,
        exercise: Exercise? = nil,
        name: String,
        categoryName: String,
        groupLabel: String,
        completed: Bool = false,
        note: String? = nil,
        sortOrder: Int = 0
    ) {
        self.session = session
        self.exercise = exercise
        self.name = name
        self.categoryName = categoryName
        self.groupLabel = groupLabel
        self.completed = completed
        self.note = note
        self.sortOrder = sortOrder
    }
}
