import Foundation
import SwiftData

/// Rules for the multi-select pickers (从库添加, template editor) when a search
/// filter hides part of the list. Select-all has to act on what is on screen:
/// replacing the whole selection with the visible ids silently drops picks the
/// user made before typing, and the confirm button then counts rows that are
/// no longer visible.
enum LibrarySelectionRules {
    /// All visible, not-yet-disabled ids are selected.
    static func allSelected(selected: Set<PersistentIdentifier>, visible: [PersistentIdentifier]) -> Bool {
        !visible.isEmpty && visible.allSatisfy { selected.contains($0) }
    }

    /// Flip the visible ids, keeping any selection made outside the filter.
    static func toggled(selected: Set<PersistentIdentifier>, visible: [PersistentIdentifier]) -> Set<PersistentIdentifier> {
        var next = selected
        if allSelected(selected: selected, visible: visible) {
            visible.forEach { next.remove($0) }
        } else {
            visible.forEach { next.insert($0) }
        }
        return next
    }

    static func title(selected: Set<PersistentIdentifier>, visible: [PersistentIdentifier]) -> String {
        allSelected(selected: selected, visible: visible) ? "取消全选" : "全选"
    }

    /// Selections the current filter hides, so a picker can say the count is
    /// not what is on screen.
    static func hiddenSelectionCount(selected: Set<PersistentIdentifier>, visible: [PersistentIdentifier]) -> Int {
        let visibleSet = Set(visible)
        return selected.filter { !visibleSet.contains($0) }.count
    }
}
